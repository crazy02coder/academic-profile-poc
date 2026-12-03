"""Firma künyesi (Vikipedi şirket bilgi kutusu + Wikidata + yerel Ar-Ge listesi) ve firma asistanı.

Vikipedi sayfası yalnız başlığı firma adıyla başlıyor ve şirket bilgi kutusu taşıyorsa kabul edilir;
aynı adlı kişi/yer sayfaları firmaya bağlanmaz. Bulunamayan alan boş kalır, tahmin edilmez.
"""
from __future__ import annotations
from .config import KEEP

import asyncio
from collections import Counter
from html.parser import HTMLParser
import json
import re
import time
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

import httpx

from . import firms, shared_cache
from .config import ROOT
from .text import fold
from .uni_facts import WIKI_UA, _claims, _count, _infobox, _pick

TTL = KEEP
VERSION = 12
COMPANY_BOX = r"\{\{\s*(?:Şirket bilgi kutusu|Bilgi kutusu şirket|Infobox company|Kuruluş bilgi kutusu)"
CURRENCY = {"Q172872": "TL", "Q4917": "USD", "Q4916": "EUR"}
_LOCKS: dict[str, asyncio.Lock] = {}
_GEO_LOCK = asyncio.Lock()
_GEO_LAST = 0.0


class _CompanyPage(HTMLParser):
    """Resmî şirket sitesinden yalnızca yapılandırılmış künyeyi ve ilgili bağlantıları alır."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta: dict[str, str] = {}
        self.jsonld: list[str] = []
        self.links: list[str] = []
        self.text: list[str] = []
        self.address_parts: list[str] = []
        self._address_tags: list[str] = []
        self._hidden = 0
        self._script = False
        self._script_type = ""
        self._script_text: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta" and a.get("content"):
            key = a.get("property") or a.get("name") or ""
            if key:
                self.meta[key.casefold()] = a["content"].strip()
        elif tag == "script":
            self._script = True
            self._script_type = a.get("type", "").casefold()
            self._script_text = []
            self._hidden += 1
        elif tag in {"style", "noscript"}:
            self._hidden += 1
        elif tag == "address" or (a.get("itemprop") == "address" and tag not in {"area", "base", "br", "img", "input", "link", "meta", "source"}):
            self._address_tags.append(tag)
        elif tag == "a" and a.get("href"):
            self.links.append(a["href"])
        itemprop = a.get("itemprop", "")
        if itemprop in {"streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry"} and a.get("content"):
            self.address_parts.append(a["content"])

    def handle_data(self, data):
        if self._script:
            self._script_text.append(data)
        elif not self._hidden:
            text = data.strip()
            if text:
                self.text.append(text)
                if self._address_tags:
                    self.address_parts.append(text)

    def handle_endtag(self, tag):
        if tag == "script" and self._script:
            if "ld+json" in self._script_type:
                self.jsonld.append("".join(self._script_text))
            self._script = False
            self._script_type = ""
            self._script_text = []
            self._hidden = max(0, self._hidden - 1)
        elif tag in {"style", "noscript"}:
            self._hidden = max(0, self._hidden - 1)
        elif self._address_tags and self._address_tags[-1] == tag:
            self._address_tags.pop()


def _nested(value):
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from _nested(child)
    elif isinstance(value, list):
        for child in value:
            yield from _nested(child)


def _address(value) -> str:
    if isinstance(value, list):
        value = next((x for x in value if isinstance(x, dict)), value[0] if value else {})
    if isinstance(value, dict):
        return ", ".join(str(value.get(k, "")).strip() for k in
                          ("streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry")
                          if value.get(k))
    return str(value or "").strip()


def _schema_facts(parser: _CompanyPage) -> dict:
    found = {}
    for raw in parser.jsonld:
        try:
            obj = json.loads(raw)
        except (ValueError, TypeError):
            continue
        for item in _nested(obj):
            types = item.get("@type", [])
            types = [types] if isinstance(types, str) else types
            if not any(any(t in str(kind).casefold() for kind in ("organization", "corporation", "localbusiness"))
                       for t in types):
                continue
            if item.get("foundingDate"):
                found["founded"] = str(item["foundingDate"])[:4]
            if item.get("address"):
                found["address"] = _address(item["address"])
            if item.get("numberOfEmployees"):
                count = item["numberOfEmployees"]
                if isinstance(count, dict):
                    lo, hi = count.get("minValue"), count.get("maxValue")
                    value = count.get("value")
                    display = f"{lo}–{hi}" if lo and hi else value
                else:
                    display = count
                if display:
                    found["employees"] = {"value": str(display), "year": ""}
            if item.get("industry"):
                found["industry"] = ", ".join(item["industry"]) if isinstance(item["industry"], list) else str(item["industry"])
            if item.get("description"):
                found["description"] = str(item["description"])[:700]
            same = item.get("sameAs") or []
            for url in [same] if isinstance(same, str) else same:
                if "linkedin.com/company/" in str(url).casefold():
                    found["linkedin_url"] = str(url)
    description = parser.meta.get("og:description") or parser.meta.get("description")
    if description:
        found.setdefault("description", description[:700])
    if not found.get("address") and parser.address_parts:
        found["address"] = ", ".join(dict.fromkeys(x.strip(" ,;\n") for x in parser.address_parts if x.strip(" ,;\n")))[:350]
    if not found.get("address"):
        plain = re.sub(r"\s+", " ", " ".join(parser.text))
        match = re.search(r"(?:adres|address|genel müdürlük|genel merkez|headquarters)\s*[:：-]\s*(.{18,240}?)(?=\s+(?:telefon|tel\.?|phone|fax|faks|e-?posta|email|çalışma saatleri|working hours)\b|$)", plain, re.I)
        if match:
            found["address"] = match.group(1).strip(" ,;.-")
    return found


async def _official_site(local: dict) -> tuple[dict, list[dict]]:
    website = local.get("website") or ""
    if not website:
        return {}, []
    from . import org_assets
    parsed = urlsplit(website)
    root = f"{parsed.scheme}://{parsed.netloc}/"
    links, facts = [], {}
    try:
        async with org_assets.public_client(timeout=15, headers={"User-Agent": WIKI_UA}) as client:
            body, _, final = await org_assets.fetch_home_page(client, root, max_bytes=3_000_000)
            parser = _CompanyPage()
            parser.feed(body.decode("utf-8", errors="replace"))
            facts.update(_schema_facts(parser))
            links.append({"label": "Resmî şirket sitesi", "url": final})
            if "address" not in facts:
                domain = urlsplit(final).hostname or ""
                contacts = [urljoin(final, href) for href in parser.links
                            if re.search(r"iletisim|contact|about|hakkimizda|corporate", href, re.I)
                            and ((host := (urlsplit(urljoin(final, href)).hostname or "")) == domain or host.endswith("." + domain))]
                contacts.extend(urljoin(root, path) for path in ("tr/iletisim", "iletisim", "contact") if len(contacts) < 2)
                seen = {final}
                for contact in contacts:
                    if contact in seen or len(seen) > 2:
                        continue
                    seen.add(contact)
                    try:
                        raw, _, contact_final = await org_assets.read_public(client, contact, max_bytes=2_000_000)
                        page = _CompanyPage()
                        page.feed(raw.decode("utf-8", errors="replace"))
                        facts.update({k: v for k, v in _schema_facts(page).items() if k not in facts})
                        if facts.get("address"):
                            links.append({"label": "Resmî iletişim sayfası", "url": contact_final})
                            break
                    except (httpx.HTTPError, ValueError, OSError):
                        pass
    except (httpx.HTTPError, ValueError, OSError, UnicodeError):
        return {}, []
    return facts, links


SCHOOLS = re.compile(r"(?:eğitim|education)\s*(?::|·)\s*([^·|]+)|(?:graduat(?:ed|ion) from|mezun(?:u)?(?: olduğu)?|studied at)\s+([^,.·|]+)", re.I)
AREA_RULES = (
    ("Mühendislik", r"engineer|mühendis|muhendis|engineering"),
    ("Yazılım ve bilgi teknolojileri", r"software|developer|yazılım|yazilim|bilgi teknoloj|computer science|embedded"),
    ("Üretim ve kalite", r"production|manufactur|quality|üretim|uretim|kalite|imalat"),
    ("Araştırma ve geliştirme", r"research|r\s*&\s*d|arge|ar-ge|araştırma|arastirma"),
    ("Operasyon", r"operation|operasyon|supply chain|tedarik|lojistik"),
    ("Satış ve iş geliştirme", r"sales|business development|satış|satis|iş geliştirme|is gelistirme"),
    ("Finans", r"finance|financial|finans|muhasebe|accounting"),
    ("İnsan kaynakları", r"human resources|\bhr\b|insan kaynakları|ik uzman"),
)


def _school_from(text: str) -> str:
    m = SCHOOLS.search(text or "")
    if not m:
        return ""
    value = (m.group(1) or m.group(2) or "").strip()
    value = re.split(r"\s+(?:Currently|Currently working|Deneyim:|Experience:|Konum:|Location:)|[,;.]", value, maxsplit=1, flags=re.I)[0]
    value = value.split("/")[0].strip(" :–-")
    if len(value) < 4 or len(value) > 100:
        return ""
    if re.search(r"üniversite|universit|university|college|institute|school|academy|yüksekokul|yüksek eğitim", value, re.I):
        aliases = {
            "middle east technical university": "Orta Doğu Teknik Üniversitesi",
            "odtu": "Orta Doğu Teknik Üniversitesi", "metu": "Orta Doğu Teknik Üniversitesi",
            "bogazici university": "Boğaziçi Üniversitesi", "bogazici universitesi": "Boğaziçi Üniversitesi",
            "bilkent university": "Bilkent Üniversitesi", "bilkent universitesi": "Bilkent Üniversitesi",
            "istanbul technical university": "İstanbul Teknik Üniversitesi", "itu": "İstanbul Teknik Üniversitesi",
            "gazi university": "Gazi Üniversitesi", "hacettepe university": "Hacettepe Üniversitesi",
            "ankara university": "Ankara Üniversitesi", "ege university": "Ege Üniversitesi",
            "adnan menderes university": "Aydın Adnan Menderes Üniversitesi",
            "ostim university": "OSTİM Teknik Üniversitesi", "ostim technical university": "OSTİM Teknik Üniversitesi",
            "yildiz technical university": "Yıldız Teknik Üniversitesi",
        }
        return aliases.get(fold(value), value)
    return ""


def _area_labels(text: str) -> list[str]:
    return [label for label, pattern in AREA_RULES if re.search(pattern, text or "", re.I)]


async def _linkedin_public(local: dict) -> tuple[dict, list[dict]]:
    """Arama motorunun herkese açık LinkedIn sayfa örnekleri; çalışan sayısı gibi toplamlar uydurulmaz."""
    from . import websearch
    name = next(iter(local.get("catalog_names") or []), local["name"])
    slug = re.sub(r"[^a-z0-9]+", "-", fold(name)).strip("-")
    alias = next(iter(local.get("aliases") or []), local["name"])
    queries = tuple(dict.fromkeys((f'{name} employees universities alumni LinkedIn',
                                  f'{alias} LinkedIn employees universities alumni',
                                  f'site:linkedin.com/company/{slug} founded industry',
                                  f'site:linkedin.com/in {alias} "Eğitim"')))
    results = []
    # LinkedIn profil sonuçlarında kaynaklı snippet veren Serper'i öncele. Brave sayfası 429 sonrası
    # ürün altbilgisini HTTP 200 ile döndürebildiğinden web_results() burada yanlışlıkla boş başarı sayabiliyor.
    for query in queries:
        for provider in websearch.provider_order():
            try:
                batch = await websearch._provider(provider, query)
            except Exception:  # noqa: BLE001 — sıradaki arama sağlayıcısına geç
                continue
            candidates = [row for row in batch if isinstance(row, dict)]
            has_linkedin = any("linkedin.com" in str(row.get("url") or row.get("href") or "").casefold()
                               or "linkedin.com" in str(row.get("title") or "").casefold()
                               for row in candidates)
            if has_linkedin:
                results.extend(candidates)
                break
    company_url, company_facts = "", {}
    profiles, sources = {}, []
    for row in results:
        url = str(row.get("url") or row.get("href") or "")
        parsed = urlsplit(url)
        host = (parsed.hostname or "").lower()
        if not (host == "linkedin.com" or host.endswith(".linkedin.com")):
            continue
        title, snippet = str(row.get("title") or ""), str(row.get("snippet") or "")
        if parsed.path.startswith(("/login", "/signup", "/uas/login")):
            target = (parse_qs(parsed.query).get("session_redirect") or [""])[0]
            target_parts = urlsplit(target)
            target_host = (target_parts.hostname or "").lower()
            if (target_host == "linkedin.com" or target_host.endswith(".linkedin.com")) and "/company/" in target_parts.path:
                company_url = company_url or target
                sources.append({"label": "LinkedIn şirket sayfası", "url": target})
            continue
        if re.search(r"/company/", parsed.path):
            company_url = company_url or url
            sources.append({"label": "LinkedIn şirket sayfası", "url": url})
            text = f"{title}. {snippet}"
            size = re.search(r"(\d[\d,.]*\s*(?:[-–]\s*\d[\d,.]*|\+)?\s*[kKmM]?)\s+employees|(?:çalışan|calisan)\s*[:·]?\s*(\d[\d,.]*\s*(?:[-–]\s*\d[\d,.]*|\+)?\s*[kKmM]?)", text, re.I)
            if size:
                company_facts["employees"] = {"value": re.sub(r"\s+", "", size.group(1) or size.group(2)).replace("-", "–"), "year": ""}
            founded = re.search(r"(?:founded|established|kuruluş|kuruldu)\s*[:·]?\s*((?:18|19|20)\d{2})", text, re.I)
            if founded:
                company_facts["founded"] = founded.group(1)
            hq = re.search(r"(?:headquarters|headquartered|merkez(?:i)?|genel merkez)\s*[:·,-]?\s*([\wÇĞİÖŞÜçğıöşü .,'-]{3,70}?)(?=\s+(?:industry|company size|founded|type|şirket|sektör)\b|[|·]|$)", text, re.I)
            if hq:
                company_facts["hq"] = hq.group(1).strip(" ,.-")
            industry = re.search(r"(?:industry|sektör)\s*[:·]?\s*([\wÇĞİÖŞÜçğıöşü &/,-]{3,80}?)\.? (?=\s*(?:company size|founded|headquarters|type)\b|[|·]|$)", text, re.I)
            if industry:
                company_facts["industry"] = industry.group(1).strip(" ,.-")
            continue
        if not re.search(r"/in/", parsed.path):
            continue
        haystack = fold(title + " " + snippet)
        compact = re.sub(r"[^a-z0-9]", "", haystack)
        aliases = [name, *(local.get("aliases") or []), *(local.get("catalog_names") or [])]
        if not any(fold(alias) and (fold(alias) in haystack or re.sub(r"[^a-z0-9]", "", fold(alias)) in compact)
                   for alias in aliases):
            continue
        key = re.sub(r"[?#].*$", "", url)
        profiles[key] = {"text": f"{title}. {snippet}", "url": url}
    school_counts, area_counts = Counter(), Counter()
    for profile in profiles.values():
        text = profile["text"]
        if school := _school_from(text):
            school_counts[school] += 1
        area_counts.update(set(_area_labels(text)))
    search_url = "https://www.linkedin.com/search/results/people/?" + urlencode({"keywords": name})
    company_search_url = "https://www.linkedin.com/search/results/companies/?" + urlencode({"keywords": name})
    if profiles:
        sources.append({"label": "LinkedIn herkese açık profil araması", "url": search_url})
    return ({"company_url": company_url, "company_facts": company_facts, "profile_sample": len(profiles),
             "profile_search_url": search_url, "company_search_url": company_search_url,
             "schools": [{"name": name, "count": count} for name, count in school_counts.most_common(12)],
             "profile_areas": [{"name": name, "count": count} for name, count in area_counts.most_common(8)]}, sources)


async def _job_areas(fid: str) -> list[dict]:
    """Önbellekteki herkese açık LinkedIn ilan başlıklarından alan dağılımı."""
    path = ROOT / "data" / "jobs" / f"{fid}.json"
    try:
        await asyncio.to_thread(shared_cache.local, path)
    except Exception:  # noqa: BLE001 — LinkedIn ilan cache'i yoksa künye yine gösterilir
        return []
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    counts = Counter()
    for row in (saved.get("data") or {}).get("items", []):
        counts.update(set(_area_labels(f"{row.get('title', '')} {row.get('description', '')}")))
    return [{"name": name, "count": count} for name, count in counts.most_common(8)]


async def _geocode(address: str, name: str, country: str) -> list[float] | None:
    """Yalnız açıkça verilmiş adresi OSM'de çözer; şehir merkezini şirket adresi gibi göstermemek için adres şart."""
    global _GEO_LAST
    if len(address or "") < 12 or not re.search(r"\d|cadde|caddesi|sokak|bulvar|mahalle|street|road|avenue", address, re.I):
        return None
    async with _GEO_LOCK:
        wait = 1.1 - (time.monotonic() - _GEO_LAST)
        if wait > 0:
            await asyncio.sleep(wait)
        try:
            async with httpx.AsyncClient(timeout=10, headers={"User-Agent": "AcademicIz/2.0 (company address map)"}) as client:
                r = await client.get("https://nominatim.openstreetmap.org/search", params={
                    "q": f"{name}, {address}, {country}", "format": "jsonv2", "limit": 1})
            _GEO_LAST = time.monotonic()
            if r.status_code != 200:
                return None
            row = next(iter(r.json()), None)
            if not row:
                return None
            lat, lon = float(row["lat"]), float(row["lon"])
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                return None
            return [round(lat, 6), round(lon, 6)]
        except (httpx.HTTPError, ValueError, KeyError):
            _GEO_LAST = time.monotonic()
            return None


async def _wiki_page(client, name: str) -> tuple[dict, str, str]:
    api = "https://tr.wikipedia.org/w/api.php"
    base = {"action": "query", "prop": "revisions|pageprops", "rvprop": "content", "rvslots": "main",
            "format": "json", "redirects": 1}
    titles = [name, f"{name} (şirket)"]
    s = await client.get(api, params={"action": "query", "list": "search", "srsearch": f"{name} şirket",
                                      "srlimit": 3, "format": "json"})
    titles += [h["title"] for h in s.json().get("query", {}).get("search", [])]
    seen = set()
    for title in titles:
        if title in seen or not fold(title).startswith(fold(name)):
            continue
        seen.add(title)
        r = await client.get(api, params={**base, "titles": title})
        page = next(iter(r.json().get("query", {}).get("pages", {}).values()), {})
        text = (page.get("revisions") or [{}])[0].get("slots", {}).get("main", {}).get("*", "")
        box = _infobox(text, COMPANY_BOX)
        if box:
            return box, page.get("title", ""), page.get("pageprops", {}).get("wikibase_item", "")
    return {}, "", ""


async def _wikidata(client, qid: str) -> dict:
    if not qid:
        return {}
    r = await client.get("https://www.wikidata.org/w/api.php", params={
        "action": "wbgetentities", "ids": qid, "props": "claims", "format": "json"})
    e = r.json().get("entities", {}).get(qid, {})
    out, labels = {}, set()
    if c := _claims(e, "P571"):
        out["founded"] = c[0]["mainsnak"]["datavalue"]["value"]["time"][1:5]

    def latest(prop):
        rows = []
        for c in _claims(e, prop):
            when = (c.get("qualifiers", {}).get("P585") or [{}])[0].get("datavalue", {}).get("value", {}).get("time", "")
            rows.append((when, c["mainsnak"]["datavalue"]["value"]))
        return max(rows, key=lambda x: x[0]) if rows else None

    if emp := latest("P1128"):
        out["employees"] = {"value": int(float(emp[1]["amount"])), "year": emp[0][1:5]}
    if rev := latest("P2139"):
        unit = rev[1].get("unit", "").rsplit("/", 1)[-1]
        out["revenue"] = {"value": float(rev[1]["amount"]), "currency": CURRENCY.get(unit, ""), "year": rev[0][1:5]}
    if c := _claims(e, "P856"):
        out["website"] = c[0]["mainsnak"]["datavalue"]["value"]
    if c := _claims(e, "P625"):
        point = c[0]["mainsnak"]["datavalue"]["value"]
        out["coords"] = [round(float(point["latitude"]), 6), round(float(point["longitude"]), 6)]
    hq = [c["mainsnak"]["datavalue"]["value"]["id"] for c in _claims(e, "P159")[:1]]
    industry = [c["mainsnak"]["datavalue"]["value"]["id"] for c in _claims(e, "P452")[:3]]
    labels |= set(hq) | set(industry)
    if labels:
        lr = await client.get("https://www.wikidata.org/w/api.php", params={
            "action": "wbgetentities", "ids": "|".join(labels), "props": "labels", "languages": "tr|en", "format": "json"})
        names = {k: (v.get("labels", {}).get("tr") or v.get("labels", {}).get("en") or {}).get("value", "")
                 for k, v in lr.json().get("entities", {}).items()}
        if hq:
            out["hq"] = names.get(hq[0], "")
        out["industry"] = ", ".join(n for n in (names.get(i, "") for i in industry) if n)
    return {k: v for k, v in out.items() if v}


def _local(fid: str) -> dict | None:
    g = firms._groups().get(fid)
    if not g:
        return None
    pub = firms._public(fid, g)
    cached = firms._cached(fid) or {}
    rows = cached.get("rows") or []
    return {"name": pub["name"], "sectors": pub["sectors"], "cities": pub["cities"], "kinds": pub["kinds"],
            "website": pub.get("website", ""), "countries": pub.get("countries", []),
            "catalog_names": pub.get("catalog_names", []), "aliases": pub.get("aliases", []),
            "centers": len(pub["centers"]), "areas": [t["name"] for t in (pub.get("areas") or {}).get("tags", [])[:6]],
            "academics": len({r.get("name") for r in rows if r.get("name")}), "papers": len(rows),
            "universities": len({r.get("institution") for r in rows if r.get("institution")})}


def _fact_path(fid: str):
    # Shared-cache folder: data/firms is already synced local → shared Git → live sources.
    return ROOT / "data" / "firms" / f"facts-{fid}.json"


def _saved(path):
    try:
        row = json.loads(path.read_text(encoding="utf-8"))
        return row if row.get("v") == VERSION else None
    except (OSError, ValueError, AttributeError):
        return None


async def facts(fid: str, refresh: bool = False) -> dict | None:
    local = _local(fid)
    if not local:
        return None
    path = _fact_path(fid)
    if refresh:
        remote_fresh = await asyncio.to_thread(shared_cache.recent, path)
        cached = _saved(path) if remote_fresh else None
    else:
        await asyncio.to_thread(shared_cache.local, path)
        cached = _saved(path)
    if cached and time.time() - cached.get("ts", 0) < TTL:
        return {**cached["data"], "local": local}
    async with _LOCKS.setdefault(fid, asyncio.Lock()):
        # Another request may have completed while this one waited.
        if not refresh:
            cached = _saved(path)
            if cached and time.time() - cached.get("ts", 0) < TTL:
                return {**cached["data"], "local": local}
        stale = _saved(path)
        out = {"v": VERSION, "id": fid, "identity": {}, "sources": [], "source_links": [], "linkedin": {}, "errors": []}

        async def wiki():
            try:
                async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers={"User-Agent": WIKI_UA}) as client:
                    box, title, qid = await _wiki_page(client, local["name"])
                    wd = await _wikidata(client, qid)
                    return box, title, qid, wd
            except (httpx.HTTPError, ValueError, KeyError) as exc:
                out["errors"].append(f"Vikipedi/Wikidata: {type(exc).__name__}")
                return {}, "", "", {}

        async def site_safe():
            try:
                return await _official_site(local)
            except Exception as exc:  # noqa: BLE001 — başka kaynakların sonucunu düşürme
                out["errors"].append(f"Resmî site: {type(exc).__name__}")
                return {}, []

        async def linkedin_safe():
            try:
                return await _linkedin_public(local)
            except Exception as exc:  # noqa: BLE001 — LinkedIn araması bağımsız bir ek kaynaktır
                out["errors"].append(f"LinkedIn araması: {type(exc).__name__}")
                return {}, []

        (box, title, qid, wd), (site, site_links), (linkedin, linkedin_links) = await asyncio.gather(
            wiki(), site_safe(), linkedin_safe())
        year = re.search(r"\b(1[89]\d{2}|20\d{2})\b", _pick(box, "kurulus", "kurulus tarihi"))
        employees = _count(_pick(box, "calisan", "calisan sayisi", "personel")) or wd.get("employees")
        employees = employees or site.get("employees") or (linkedin.get("company_facts") or {}).get("employees")
        revenue_text = _pick(box, "gelir", "ciro", "satis", "net gelir", "hasilat")
        address = _pick(box, "adres", "merkez adresi", "genel merkez adresi") or site.get("address", "")
        website = wd.get("website") or local.get("website", "")
        ident = {
            "founded": year.group(1) if year else wd.get("founded") or site.get("founded") or (linkedin.get("company_facts") or {}).get("founded", ""),
            "hq": _pick(box, "merkez", "genel merkez") or wd.get("hq") or (linkedin.get("company_facts") or {}).get("hq", ""),
            "address": address,
            "founder": _pick(box, "kurucu", "kurucular"),
            "people": _pick(box, "kilit kisiler", "onemli kisiler"),
            "industry": next((v for v in (_pick(box, "endustri", "sektor", "faaliyet alani"), wd.get("industry", ""))
                              if v and "listesi" not in fold(v) and "list of" not in fold(v)), "") or site.get("industry", "") or (linkedin.get("company_facts") or {}).get("industry", ""),
            "products": _pick(box, "urunler", "urun", "hizmetler"),
            "owner": _pick(box, "sahibi", "ana sirket", "ortaklar"),
            "type": _pick(box, "tur", "sirket turu"),
            "employees": employees or site.get("employees"),
            "revenue": {"text": revenue_text} if revenue_text else wd.get("revenue"),
            "website": website,
            "coords": wd.get("coords"),
            "description": site.get("description", ""),
            "wikipedia": f"https://tr.wikipedia.org/wiki/{title.replace(' ', '_')}" if title else "",
        }
        if not ident["founded"]:
            ident.pop("founded")
        if address:
            ident["coords"] = await _geocode(address, local["name"], ", ".join(local.get("countries") or [])) or ident.get("coords")
        if not ident.get("coords"):
            ident.pop("coords", None)
        out["identity"] = {k: v for k, v in ident.items() if v}
        out["linkedin"] = linkedin
        out["linkedin"]["company_url"] = linkedin.get("company_url") or site.get("linkedin_url", "")
        out["linkedin"]["company_search_url"] = linkedin.get("company_search_url") or "https://www.linkedin.com/search/results/companies/?" + urlencode({"keywords": local["name"]})
        out["linkedin"]["job_areas"] = await _job_areas(fid)
        if not out["linkedin"]["job_areas"]:
            out["linkedin"]["job_areas"] = linkedin.get("profile_areas") or []
        out["linkedin"]["job_areas_source"] = "LinkedIn ilanları" if linkedin.get("job_areas") else "Herkese açık LinkedIn profil örneklemi"
        links = list(site_links)
        links.extend(linkedin_links)
        if out["linkedin"].get("company_url"):
            links.append({"label": "LinkedIn şirket sayfası", "url": out["linkedin"]["company_url"]})
        elif out["linkedin"].get("company_search_url"):
            links.append({"label": "LinkedIn şirket araması", "url": out["linkedin"]["company_search_url"]})
        if ident.get("wikipedia"):
            links.append({"label": "Vikipedi", "url": ident["wikipedia"]})
        if qid:
            links.append({"label": "Wikidata", "url": f"https://www.wikidata.org/wiki/{qid}"})
        if ident.get("coords"):
            lat, lon = ident["coords"]
            links.append({"label": "OpenStreetMap", "url": f"https://www.openstreetmap.org/?mlat={lat}&mlon={lon}#map=17/{lat}/{lon}"})
        unique = {}
        for link in links:
            url = str(link.get("url") or "")
            if url.startswith(("https://", "http://")):
                unique.setdefault(url, link)
        out["source_links"] = list(unique.values())[:14]
        out["sources"] = [s for s, ok in (("Vikipedi", bool(box)), ("Wikidata", bool(wd)),
                                             ("Resmî şirket sitesi", bool(site_links)),
                                             ("LinkedIn", bool(linkedin.get("profile_sample") or linkedin.get("company_url"))),
                                             ("OpenStreetMap", bool(ident.get("coords")))) if ok]
        out["checked_at"] = time.time()
        # If every live source failed, show the last known facts and keep them intact.
        if stale and out["errors"] and not out["identity"].get("description") and not linkedin.get("profile_sample"):
            return {**stale["data"], "local": local, "errors": out["errors"]}
        if not out["errors"] or out["source_links"] or out["linkedin"].get("profile_sample"):
            path.parent.mkdir(parents=True, exist_ok=True)
            stamp = time.time()
            path.write_text(json.dumps({"v": VERSION, "ts": stamp, "data": out}, ensure_ascii=False), encoding="utf-8")
            shared_cache.wrote(path)
    return {**out, "local": local}


# ------------------------------------------------------------------ firma asistanı


async def answer(fid: str, llm, question: str, messages: list[dict]) -> dict:
    """Her soru doğrudan Gemini'ye (Google aramasıyla) gider; firmanın kayıtlı verisi gönderilmez (bkz. gemini_ask)."""
    from . import gemini_ask
    local = _local(fid)
    if not local:
        return {"answer": "Firma resmî listede bulunamadı.", "ok": False}
    try:
        country = ", ".join(local.get("countries") or ["Türkiye"])
        got = await gemini_ask.ask(question, f"Firma: {local['name']} ({country})", messages)
    except RuntimeError as exc:
        return {"answer": str(exc), "ok": False}
    except Exception:  # noqa: BLE001
        return {"answer": "Gemini şu anda yanıt vermiyor. Biraz sonra yeniden deneyin.", "ok": False}
    sources = "".join(f"\n• {x['title']}" for x in got["sources"])
    return {"answer": got["answer"] + (f"\n\nKaynaklar:{sources}" if sources else ""), "ok": True, "sources": got["sources"]}
