"""Firma → akademisyen (ters yön): resmi Ar-Ge / Tasarım Merkezi listesindeki bir firmayla çalışan akademisyenler.

Üç kanıt kaynağı birleştirilir:
  * OpenAlex  — firmada çalışan biriyle ortak yayını olan Türk üniversitesi yazarları (kurum türü "education")
  * TR Dizin  — yazar adresinde firma geçen yayınlardaki üniversiteli ortak yazarlar
  * Profiller — bu uygulamada profili çıkarılmış akademisyenlerin sanayi iş birlikleri (YÖK deneyim, proje…)
Sonuçlar data/firms/<firma>.json'da 7 gün saklanır; OpenAlex kotası dolduğunda eksik sonuç saklanmaz.
"""
from __future__ import annotations

import asyncio
import json
import re
import time
from collections import Counter

import httpx

from . import history as history_store
from . import industry, patents, shared_cache, trsources
from .config import KEEP, OPENALEX_PARAMS, ROOT, USER_AGENT
from .text import clean, fold, name_tokens, word_match

FIRMS_DIR = ROOT / "data" / "firms"
TTL = KEEP  
CACHE_V = 2  # önbellek biçimi: değişince eski firma sonuçları yeniden toplanır
OPENALEX = "https://api.openalex.org"
UNIVERSITY = re.compile(r"[üu]niversit|university", re.I)


def _fid(key: tuple) -> str:
    return "-".join(key)


def _groups() -> dict[str, dict]:
    groups, _ = industry._index()
    return {_fid(k): g for k, g in groups.items()}


def _public(fid: str, g: dict) -> dict:
    return {"id": fid, "name": g["name"], "centers": g["centers"], "cities": sorted(x for x in g["cities"] if x),
            "sectors": sorted(x for x in g["sectors"] if x), "kinds": sorted(x for x in g["kinds"] if x),
            "areas": _areas().get(fid, {}), "catalog": bool(g.get("catalog")),
            "catalog_types": sorted(x for x in g.get("catalog_types", set()) if x),
            "countries": sorted(x for x in g.get("countries", set()) if x),
            "catalog_names": sorted(x for x in g.get("catalog_names", set()) if x),
            "aliases": sorted(x for x in g.get("aliases", set()) if x),
            "sources": sorted(x for x in g.get("sources", set()) if x),
            "website": next((x for x in sorted(g.get("websites", set())) if x), "")}


# ------------------------------------------------------------------ çalışma alanları (scripts/build_firm_areas.py üretir)
AREAS_PATH = ROOT / "data" / "firm_areas.json"
_areas_cache: tuple[float, dict] = (0, {})


def _areas() -> dict:
    global _areas_cache
    try:
        mtime = AREAS_PATH.stat().st_mtime
    except OSError:
        return {}
    if _areas_cache[0] != mtime:
        _areas_cache = (mtime, json.loads(AREAS_PATH.read_text()).get("firms", {}))
    return _areas_cache[1]


# ------------------------------------------------------------------ uygulamadaki profiller
_LOCAL: dict[str, tuple[float, list]] = {}
_PROFILE_LINKS_CACHE: tuple[float, dict] = (0, {})


def _profile_links() -> dict[str, list[dict]]:
    """Firma adı → profili çıkarılmış ve o firmayla iş birliği bulunan akademisyenler."""
    global _PROFILE_LINKS_CACHE
    if time.monotonic() - _PROFILE_LINKS_CACHE[0] < 30:
        return _PROFILE_LINKS_CACHE[1]
    out: dict[str, list[dict]] = {}
    for chat in history_store.list_all():
        jid = chat.get("job_id") or ""
        try:
            path = history_store.RUNS_DIR / f"{history_store._safe(jid)}.json"
        except ValueError:
            continue
        if not path.exists():
            continue
        mtime = path.stat().st_mtime
        cached = _LOCAL.get(jid)
        if not cached or cached[0] != mtime:
            try:
                r = json.loads(path.read_text())
            except ValueError:
                continue
            ind = r.get("industry")
            if ind is None or r.get("industry_v") != industry.VERSION:
                ind = industry.collaborations(r.get("publications") or [], r.get("profile") or {})
            cached = _LOCAL[jid] = (mtime, [e for e in ind if e.get("official")])
        for e in cached[1]:
            out.setdefault(e["name"], []).append({
                "name": chat.get("name"), "title": chat.get("title"), "institution": chat.get("institution"),
                "chat_id": chat.get("id"), "evidence": [{"type": v["type"], "text": v["text"]} for v in e["evidence"]]})
    _PROFILE_LINKS_CACHE = (time.monotonic(), out)
    return out


def firm_list(q: str = "", sector: str = "", city: str = "", area: str = "") -> dict:
    """SSB kataloğundaki firmalar + seçilmiş AB ve Türkiye şirketleri; arama/filtre için küçük sabit liste."""
    groups = {fid: g for fid, g in _groups().items() if g.get("catalog")}
    if not groups:
        return {"available": False, "items": [], "sectors": [], "cities": []}
    links = _profile_links()
    items = []
    for fid, g in groups.items():
        if q and not word_match(q, g["name"], *g.get("catalog_names", []), *g.get("aliases", []), *g.get("centers", [])):
            continue
        if sector and sector not in g["sectors"]:
            continue
        if city and city not in g["cities"]:
            continue
        if area and not any(x["name"] == area for x in _areas().get(fid, {}).get("tags", [])):
            continue
        cached = _cached(fid, fetch=False)
        pub = _public(fid, g)
        items.append(pub | {"profiles": len(links.get(g["name"], [])),
                            "academics": cached.get("academic_count") if cached else None})
    category_order = {"ssb": 0, "eu": 1, "turkiye": 2}
    items.sort(key=lambda x: (min((category_order.get(c, 9) for c in x["catalog_types"]), default=9),
                              -x["profiles"], -(x["academics"] or 0), fold(x["name"])))
    info = industry.centers_info()
    return {"available": True, "info": info, "total": len(groups), "count": len(items), "items": items[:300],
            "sectors": sorted({s for g in groups.values() for s in g["sectors"] if s}),
            "cities": sorted({c for g in groups.values() for c in g["cities"] if c}),
            "areas": []}


# ------------------------------------------------------------------ dış kaynaklar
def _names(g: dict) -> list[str]:
    """Firmanın aranacak adları: listedeki marka adı + kısaltma/yabancı adları (industry.ALIASES)."""
    return [g["name"]] + [alias for alias, target in industry.ALIASES.items() if industry.match(target) is g]


QUOTA = "OpenAlex günlük kotası doldu (gece 03:00'te yenilenir)"


async def _openalex(client, g: dict) -> tuple[list[dict], str]:
    """(akademisyen-yayın satırları, hata).

    İki yol birleştirilir: firmanın OpenAlex kurum kaydı (varsa) ve yayınlardaki ham yazar adresleri
    ("R&D Dept, Aydin Yazilim ve Elektronik San. A.S., Ankara"). Birçok firmanın kurum kaydı yoktur.
    """
    r = await client.get(f"{OPENALEX}/institutions", params={
        "search": g["name"], "filter": "country_code:TR", "per-page": 25, **OPENALEX_PARAMS,
        "select": "id,display_name,type,works_count"})
    if r.status_code == 429:
        return [], QUOTA
    if r.status_code != 200:
        return [], f"OpenAlex {r.status_code}"
    ids = {i["id"].rsplit("/", 1)[-1] for i in r.json().get("results") or []
           if industry.match(i.get("display_name") or "") is g}
    filters = ([f"institutions.id:{'|'.join(ids)}"] if ids else []) + \
        [f'raw_affiliation_strings.search:"{n}"' for n in _names(g)]

    at_firm = _at_firm(g, ids)
    works: dict[str, dict] = {}
    gate, quota = asyncio.Semaphore(3), False

    async def one(f: str) -> None:
        # Süzgeçler (kurum kaydı + her ad için ham adres araması) aynı anda, en çok üç istek; sayfalar sırayla.
        nonlocal quota
        for page in (1, 2):
            async with gate:
                if quota:
                    return
                r = await client.get(f"{OPENALEX}/works", params={
                    "filter": f"{f},institutions.type:education", "per-page": 200, "page": page,
                    "sort": "publication_year:desc", **OPENALEX_PARAMS,
                    "select": "id,doi,display_name,publication_year,authorships,cited_by_count,abstract_inverted_index"})
            if r.status_code == 429:
                quota = True
                return
            batch = (r.json().get("results") or []) if r.status_code == 200 else []
            works.update((w["id"], w) for w in batch)
            if len(batch) < 200:
                break
    await asyncio.gather(*(one(f) for f in filters))
    return _openalex_rows(works.values(), at_firm), QUOTA if quota else ""


TURKEY = re.compile(r"t[uü]rk[iı]ye|turkey|\bTR\b", re.I)
NOT_FIRM_ADDRESS = re.compile(r"[üu]niversit|university|college|hospital|hastane|fak[üu]lte|faculty|school of|klinik|clinic", re.I)
# Marka ardından gelebilen kurumsal kelimeler ("Aselsan Research Center", "Arçelik Ar-Ge")
UNIT_WORDS = {"research", "center", "centre", "merkezi", "arge", "ar", "rd", "dept", "department", "division", "group",
              "grubu", "technologies", "technology", "teknoloji", "teknolojileri", "company", "co", "turkey", "turkiye"}


def firm_address(address: str, g: dict, in_turkey: bool = False) -> bool:
    """Ham yazar adresi bu firmayı mı gösteriyor? Tek kelimelik marka şehir ya da soyadı olabilir ("Agra, India"; "Doğu Anadolu").

    Adres Türkiye'de olmalı (metinde yazmıyorsa in_turkey: OpenAlex yazarı yalnızca Türkiye'ye bağlamış), üniversite/hastane
    adresi olmamalı; marka ya şirket ekiyle ya listedeki devam kelimesiyle ya da kurumsal bir kelimeyle birlikte veya adres
    parçasında tek başına yazılmalı.
    """
    if not address or not (in_turkey or TURKEY.search(address)) or NOT_FIRM_ADDRESS.search(address):
        return False
    for part in address.split(","):
        if industry.match(part) is not g:
            continue
        folded = " ".join(industry._words(part))
        if any(alias in folded and industry.match(target) is g for alias, target in industry.ALIASES.items()):
            return True  # "Ford Otosan" → Ford Otomotiv
        words = industry._words(re.sub(r"\([^)]*\)", " ", part))
        key = list(g["key"])
        i = next((n for n in range(len(words)) if words[n:n + len(key)] == key), None)
        if i is None:
            return True  # kısaltma/yabancı ad eşleşmesi (industry.ALIASES)
        after = [w for w in words[i + len(key):] if w not in industry.LEGAL]
        suffixed = i + len(key) < len(words) and words[i + len(key)] in industry.FIRM_SUFFIX
        if suffixed or not after or after[0] in g["nexts"] or after[0] in UNIT_WORDS:
            return True
    return False


def _at_firm(g: dict, ids: set[str]):
    """Yazar bu firmada mı: firmanın kurum kaydı ya da firma_address kuralını geçen ham adres."""
    def check(a) -> bool:
        if any(i.get("id", "").rsplit("/", 1)[-1] in ids for i in a.get("institutions") or []):
            return True
        in_turkey = (a.get("countries") or []) == ["TR"]
        return any(firm_address(s, g, in_turkey) for s in a.get("raw_affiliation_strings") or [])
    return check


async def openalex_areas(client, g: dict) -> dict | None:
    """Firmanın yayınlarından çalışma alanları; yazarlardan biri firmada değilse yayın sayılmaz. Kota/ağ hatasında None."""
    r = await client.get(f"{OPENALEX}/institutions", params={
        "search": g["name"], "filter": "country_code:TR", "per-page": 25, **OPENALEX_PARAMS, "select": "id,display_name"})
    if r.status_code != 200:
        return None
    ids = {i["id"].rsplit("/", 1)[-1] for i in r.json().get("results") or [] if industry.match(i.get("display_name") or "") is g}
    filters = ([f"institutions.id:{'|'.join(ids)}"] if ids else []) + \
        [f'raw_affiliation_strings.search:"{n}"' for n in _names(g)]
    at_firm = _at_firm(g, ids)
    works: dict[str, dict] = {}
    for f in filters:
        r = await client.get(f"{OPENALEX}/works", params={
            "filter": f, "per-page": 200, "sort": "publication_year:desc", "select": "id,authorships,primary_topic", **OPENALEX_PARAMS})
        if r.status_code != 200:
            return None
        works.update((w["id"], w) for w in r.json().get("results") or [] if any(at_firm(a) for a in w.get("authorships") or []))
    subfields, topics = Counter(), Counter()
    for w in works.values():
        t = w.get("primary_topic") or {}
        if t.get("display_name"):
            topics[t["display_name"]] += 1
        if (t.get("subfield") or {}).get("display_name"):
            subfields[t["subfield"]["display_name"]] += 1
    return {"papers": len(works), "tags": [{"name": k, "count": n} for k, n in subfields.most_common(6)],
            "topics": [{"name": k, "count": n} for k, n in topics.most_common(8)]}


def _openalex_rows(works, at_firm) -> list[dict]:
    rows = []
    for w in works:
        firm_people, academics = [], []
        for a in w.get("authorships") or []:
            name = clean((a.get("author") or {}).get("display_name") or "")
            if not name:
                continue
            if at_firm(a):
                firm_people.append(name)
                continue
            uni = next((i for i in a.get("institutions") or [] if i.get("type") == "education" and i.get("country_code") == "TR"), None)
            if uni:
                academics.append((name, (a.get("author") or {}).get("id", ""), clean(uni.get("display_name") or "")))
        if not firm_people:
            continue  # ham adres araması firmayı başka bağlamda (ör. teşekkür) bulmuş olabilir
        paper = {"title": clean(w.get("display_name") or ""), "year": w.get("publication_year"),
                 "url": w.get("doi") or w["id"], "source": "OpenAlex", "firm_people": firm_people[:6],
                 "citations": w.get("cited_by_count"),
                 "abstract": " ".join(word for _, word in sorted((position, word) for word, positions in (w.get("abstract_inverted_index") or {}).items() for position in positions))}
        rows += [{"name": n, "openalex": aid, "institution": inst, "paper": paper} for n, aid, inst in academics]
    return rows


async def _trdizin_pages(client, names: list[str], pages: int, doc_type: str = "") -> list[dict]:
    """Her ad için TR Dizin sonuç sayfaları: adlar aynı anda (en çok üç istek), bir adın sayfaları sırayla ve yalnız
    önceki sayfa doluysa. Eskiden bütün istekler tek sıra halindeydi; çok adlı firmalarda açılış bu yüzden uzuyordu."""
    gate = asyncio.Semaphore(3)

    async def one(name: str) -> list[dict]:
        out = []
        for page in range(1, pages + 1):
            async with gate:
                batch = await trsources.trdizin_search(client, name, 100, page, doc_type=doc_type)
            out += batch
            if len(batch) < 100:
                break
        return out
    return [h for part in await asyncio.gather(*(one(name) for name in names)) for h in part]


async def _trdizin(client, g: dict) -> tuple[list[dict], str]:
    rows = []
    try:
        hits = await _trdizin_pages(client, _names(g), 2)
    except httpx.HTTPError as exc:
        return [], f"TR Dizin: {type(exc).__name__}"

    def texts(a):
        return ((a.get("institution") or {}).get("rootTitle") or []) + (a.get("institutionName") or [])

    def at_firm(a):
        return any(industry.match(part) is g for t in texts(a) for part in re.split(r"[,;/]", t or ""))

    for s in hits:
        if s.get("docType") == "PROJECT":
            continue  # TÜBİTAK projeleri _ardeb'de (ekip + özetteki firma)
        authors = s.get("authors") or []
        firm_people = [clean(a.get("name") or "") for a in authors if at_firm(a)]
        if not firm_people:
            continue
        abstracts = s.get("abstracts") or []
        title = next((x.get("title") for x in abstracts if x.get("title")), "")
        paper = {"title": clean(title), "year": s.get("publicationYear"), "url": f"{trsources.TRDIZIN_PAGE}{s.get('id')}",
                 "source": "TR Dizin", "firm_people": firm_people[:6], "citations": s.get("orderCitationCount"), "abstract": next((x.get("abstract") for x in abstracts if x.get("abstract")), "")}
        for a in authors:
            # Adres metninin üniversite geçen parçası ("Bilgi Teknolojileri Grubu, Wageningen University, …")
            uni = next((part for t in texts(a) for part in (t or "").split(",") if UNIVERSITY.search(part)), "")
            if uni and not at_firm(a) and a.get("name"):
                rows.append({"name": clean(a["name"]), "institution": clean(uni), "paper": paper})
    return rows, ""


async def _ardeb(client, g: dict) -> tuple[list[dict], list[dict], str]:
    """TÜBİTAK (ARDEB) projeleri: özetinde firma iş birliği ifadesiyle geçen projeler ve proje ekibi.

    Dönüş: (akademisyen satırları, projeler, hata).
    """
    hits: dict = {}
    try:
        hits.update((h.get("id"), h) for h in await _trdizin_pages(client, _names(g), 3, "PROJECT"))
    except httpx.HTTPError as exc:
        return [], [], f"TÜBİTAK ARDEB: {type(exc).__name__}"
    rows, projects = [], []
    for s in hits.values():
        abstracts = s.get("abstracts") or []
        text = " ".join(f"{x.get('title') or ''}. {x.get('abstract') or ''}" for x in abstracts)
        quote = next((sent for found, sent in industry.mentions(text) if found is g), "")
        if not quote:
            continue
        team = [{"name": clean(a.get("name") or ""), "role": trsources.PROJECT_ROLES[a.get("duty")]}
                for a in sorted(s.get("authors") or [], key=lambda a: a.get("order") or 0)
                if a.get("duty") in trsources.PROJECT_ROLES and a.get("name")]
        title = clean(next((x.get("title") for x in abstracts if x.get("title")), ""))
        project = {"title": title, "year": s.get("publicationYear"), "url": f"{trsources.TRDIZIN_PAGE}{s.get('id')}",
                   "group": s.get("projectGroup") or "", "number": s.get("projectnumber") or "", "quote": quote, "team": team}
        projects.append(project)
        for m in team:
            paper = {"title": title, "year": project["year"], "url": project["url"], "source": "TÜBİTAK ARDEB",
                     "firm_people": [], "role": m["role"], "quote": quote}
            rows.append({"name": m["name"], "institution": "", "paper": paper})
    projects.sort(key=lambda x: -(x["year"] or 0))
    return rows, projects, ""


async def _teydeb(g: dict) -> tuple[list[dict], str]:
    """Firmanın TÜBİTAK TEYDEB tamamlanmış projeleri (PRODİS); kuruluş adı resmi listedeki firmayla eşleşmeli."""
    try:
        rows = await trsources.teydeb_projects(g["name"])
    except httpx.HTTPError as exc:
        return [], f"TÜBİTAK TEYDEB: {type(exc).__name__}"
    rows = [r for r in rows if industry.match(r.get("firm") or "") is g]
    return sorted(rows, key=lambda r: -(r["year"] or 0)), ""


def _merge(rows: list[dict], local: list[dict]) -> list[dict]:
    people: dict[tuple, dict] = {}
    seen_papers: dict[tuple, set] = {}
    title_keys: dict[str, str] = {}
    person_keys: dict[str, tuple] = {}
    for row in rows:
        name = row["name"]
        if name not in person_keys:
            person_keys[name] = tuple(sorted(name_tokens(name)))
        key = person_keys[name]
        if not key:
            continue
        p = people.setdefault(key, {"name": row["name"], "institution": "", "papers": [], "sources": set(),
                                    "evidence": [], "chat_id": "", "title": "", "openalex": ""})
        p["institution"] = p["institution"] or row.get("institution", "")
        p["openalex"] = p["openalex"] or row.get("openalex", "")
        p["sources"].add(row["paper"]["source"])
        title = row["paper"]["title"]
        if title not in title_keys:
            title_keys[title] = fold(title)
        seen = seen_papers.setdefault(key, set())
        if title_keys[title] not in seen:
            seen.add(title_keys[title]); p["papers"].append(row["paper"])
    for row in local:
        key = tuple(sorted(name_tokens(row["name"] or "")))
        p = people.setdefault(key, {"name": row["name"], "institution": row.get("institution") or "", "papers": [],
                                    "sources": set(), "evidence": [], "chat_id": "", "title": "", "openalex": ""})
        p.update(chat_id=row["chat_id"], title=row.get("title") or "", evidence=row["evidence"])
        p["institution"] = row.get("institution") or p["institution"]
        p["sources"].add("Profil")
    out = []
    for p in people.values():
        p["papers"].sort(key=lambda x: -(x["year"] or 0))
        out.append(p | {"sources": sorted(p["sources"])})
    return sorted(out, key=lambda p: (not p["chat_id"], -len(p["papers"]), fold(p["name"])))


# ------------------------------------------------------------------ önbellek ve giriş noktası
def _path(fid: str, kind: str = ""):
    return FIRMS_DIR / f"{re.sub(r'[^a-z0-9-]', '', fid)}{'.' + kind if kind else ''}.json"


_FILE_CACHE: dict[str, tuple[int, dict]] = {}


def _cached(fid: str, kind: str = "", fetch: bool = True) -> dict | None:
    """Firmanın kaydı. fetch=False: yalnız yerel dosya (listeler yüzlerce firmayı dolaşır; her biri için git'e
    sorulursa sayfa dakikalarca bekler). Tek firma açılınca fetch=True: yerel → git."""
    path = _path(fid, kind)
    if fetch:
        shared_cache.local(path)
    try:
        stamp = path.stat().st_mtime_ns
        key = str(path)
        previous = _FILE_CACHE.get(key)
        if previous and previous[0] == stamp:
            data = previous[1]
        else:
            data = json.loads(path.read_text())
            _FILE_CACHE[key] = (stamp, data)
    except (OSError, ValueError):
        return None
    return data if data.get("v") == CACHE_V and time.time() - data.get("ts", 0) < (300 if data.get("errors") else TTL) else None


async def firm_snapshot(fid: str, refresh: bool = False) -> dict | None:
    """Render immediately from disk/local profiles; external collection is a separate request."""
    group = _groups().get(fid)
    if not group:
        return None
    cached = _cached(fid)
    try:
        stale = cached or await asyncio.to_thread(lambda: json.loads(_path(fid).read_text()))
        if stale.get("v") != CACHE_V:
            stale = {}
    except (OSError, ValueError):
        stale = {}
    local = _PROFILE_LINKS_CACHE[1].get(group["name"], [])
    rows = stale.get("rows") or []
    people = await asyncio.to_thread(_merge, rows, local)
    sources = Counter(source for person in people for source in person["sources"])
    return {"firm": _public(fid, group), "academics": people, "by_source": dict(sources),
            "errors": [], "papers": len({fold(row["paper"]["title"]) for row in rows}),
            "ardeb": stale.get("ardeb") or [], "updated": time.strftime("%Y-%m-%d %H:%M", time.localtime(stale["ts"])) if stale.get("ts") else "", "pending": bool(refresh or not cached or not _PROFILE_LINKS_CACHE[0])}


_DETAIL_TASKS: dict[str, asyncio.Task] = {}


async def firm_detail(fid: str, refresh: bool = False) -> dict | None:
    task = _DETAIL_TASKS.get(fid)
    if task is None:
        task = _DETAIL_TASKS[fid] = asyncio.create_task(_build_firm_detail(fid, refresh))
        task.add_done_callback(lambda done: _DETAIL_TASKS.pop(fid, None) if _DETAIL_TASKS.get(fid) is done else None)
    return await asyncio.shield(task)


async def _build_firm_detail(fid: str, refresh: bool = False) -> dict | None:
    g = _groups().get(fid)
    if not g:
        return None
    local = (await asyncio.to_thread(_profile_links)).get(g["name"], [])
    cached = _cached(fid) if not refresh or shared_cache.recent(_path(fid)) else None
    if cached:
        rows, errors, ts = cached["rows"], cached["errors"], cached["ts"]
        ardeb = cached["ardeb"]
    else:
        async with httpx.AsyncClient(timeout=30, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}) as client:
            results = await asyncio.gather(_openalex(client, g), _trdizin(client, g), _ardeb(client, g),
                                           return_exceptions=True)
        rows, errors, ardeb = [], [], []
        for label, res in zip(("OpenAlex", "TR Dizin", "TÜBİTAK ARDEB"), results):
            if isinstance(res, Exception):
                errors.append(f"{label}: {type(res).__name__}")
                continue
            rows += res[0]
            if label == "TÜBİTAK ARDEB":
                ardeb = res[1]
            if res[-1]:
                errors.append(res[-1])
        ts = time.time()
        # Retain partial responses briefly so revisiting does not repeat slow failed calls.
        # A refresh failure must never overwrite a complete cached response.
        previous = _cached(fid)
        if not errors or not previous or previous.get("errors"):
            FIRMS_DIR.mkdir(parents=True, exist_ok=True)
            count = len({tuple(sorted(name_tokens(r["name"]))) for r in rows})
            target = _path(fid)
            temporary = target.with_suffix(".tmp")
            temporary.write_text(json.dumps({"v": CACHE_V, "ts": ts, "rows": rows, "errors": errors, "ardeb": ardeb,
                                             "academic_count": count}, ensure_ascii=False))
            temporary.replace(target)
            shared_cache.wrote(target)
    academics = await asyncio.to_thread(_merge, rows, local)
    by_source: dict[str, int] = {}
    for p in academics:
        for s in p["sources"]:
            by_source[s] = by_source.get(s, 0) + 1
    return {"firm": _public(fid, g), "academics": academics, "by_source": by_source, "errors": errors,
            "papers": len({fold(r["paper"]["title"]) for r in rows}), "ardeb": ardeb,
            "updated": time.strftime("%Y-%m-%d %H:%M", time.localtime(ts))}


async def firm_teydeb(fid: str, refresh: bool = False) -> dict | None:
    """Firmanın TEYDEB projeleri ayrı yüklenir: PRODİS sayfa başına ~15 sn sürüyor, firma sayfasını bekletmesin."""
    g = _groups().get(fid)
    if not g:
        return None
    cached = _cached(fid, "teydeb") if not refresh or shared_cache.recent(_path(fid, "teydeb")) else None
    if cached:
        return {"projects": cached["projects"], "error": ""}
    projects, error = await _teydeb(g)
    if not error:
        FIRMS_DIR.mkdir(parents=True, exist_ok=True)
        _path(fid, "teydeb").write_text(json.dumps({"v": CACHE_V, "ts": time.time(), "projects": projects}, ensure_ascii=False))
        shared_cache.wrote(_path(fid, "teydeb"))
    return {"projects": projects, "error": error}


# ------------------------------------------------------------------ AB projeleri (CORDIS açık verisi)
CORDIS = "https://cordis.europa.eu/search"
CORDIS_V = 2  # saved records without this version were read with the old response format and wrongly say "0 projects"
CORDIS_PAGE = 50  # CORDIS silently falls back to 10 rows for unsupported sizes such as 100


def _as_list(value) -> list:
    return value if isinstance(value, list) else [value] if value else []


def _cordis_page(payload: dict) -> tuple[list[dict], int]:
    """(projects, total) of one CORDIS answer. Since late 2026 the rows are under content.hits[].source; the older
    hits.hit[].project form is still read. An unknown form raises, so that it is never saved as "no projects"."""
    content = payload.get("content")
    if isinstance(content, dict) and isinstance(content.get("header"), dict):
        rows = [h.get("source") or {} for h in _as_list(content.get("hits")) if isinstance(h, dict)]
        return rows, int(content["header"].get("total") or 0)
    if isinstance(payload.get("hits"), dict) or isinstance(payload.get("result"), dict):
        hits = _as_list((payload.get("hits") or {}).get("hit"))
        total = ((payload.get("result") or {}).get("header") or {}).get("totalHits") or len(hits)
        return [h.get("project") or {} for h in hits if isinstance(h, dict)], int(total)
    raise ValueError("unknown CORDIS response")


def _cordis_orgs(project: dict) -> list[dict]:
    links = (project.get("relations") or {}).get("associations") or {}
    rows = _as_list(links.get("organization")) if isinstance(links, dict) else [x for x in links if isinstance(x, dict) and x.get("contenttype") == "organization"]
    return [x for x in rows if isinstance(x, dict)]


def _cordis_attrs(org: dict) -> dict:
    return org.get("attributes") or org.get("@attributes") or {}


async def _cordis_search(client: httpx.AsyncClient, term: str, pages: int) -> dict[str, dict]:
    """{project id: project} for an exact phrase (an organisation name or its EU number), all pages up to the limit."""
    async def page(n: int) -> tuple[list[dict], int]:
        r = await client.get(CORDIS, params={"q": f"contenttype='project' AND '{term}'", "p": n, "num": CORDIS_PAGE, "format": "json"})
        r.raise_for_status()
        return _cordis_page(r.json())

    rows, total = await page(1)
    for n in range(2, min(pages, -(-total // CORDIS_PAGE)) + 1):
        rows = rows + (await page(n))[0]
    return {str(p["id"]): p for p in rows if p.get("id")}


async def _cordis(g: dict) -> tuple[list[dict], str]:
    """Firmanın katılımcı ya da koordinatör olduğu AB (Horizon, FP7…) projeleri. Kayıt, yalnız katılımcı kuruluşlardan
    biri resmi listedeki bu firmayla eşleşiyorsa alınır (adın geçtiği başka projeler elenir)."""
    hits: dict[str, dict] = {}
    try:
        async with httpx.AsyncClient(timeout=30, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}) as client:
            for name in _names(g)[:3]:
                quoted = name.replace("'", " ")
                hits |= await _cordis_search(client, quoted, 4)
    except (httpx.HTTPError, ValueError) as exc:
        return [], f"CORDIS: {type(exc).__name__}"
    out = []
    for pid, project in hits.items():
        orgs = _cordis_orgs(project)
        own = next((o for o in orgs if industry.match(clean(o.get("legalName") or "")) is g), None)
        if not own:
            continue
        attrs = _cordis_attrs(own)

        def money(value):
            try:
                return round(float(value)) or None
            except (TypeError, ValueError):
                return None
        partners = [{"name": clean(o.get("legalName") or ""), "country": ((o.get("address") or {}).get("country") or ""),
                     "role": _cordis_attrs(o).get("type") or ""} for o in orgs if o is not own and o.get("legalName")]
        out.append({"id": pid, "acronym": clean(project.get("acronym") or ""), "title": clean(project.get("title") or ""),
                    "start": (project.get("startDate") or "")[:10], "end": (project.get("endDate") or "")[:10],
                    "status": clean(project.get("status") or ""), "role": "Koordinatör" if attrs.get("type") == "coordinator" else "Katılımcı",
                    "firm_grant": money(attrs.get("ecContribution")), "total_grant": money(project.get("ecMaxContribution")),
                    "total_cost": money(project.get("totalCost")), "objective": clean(project.get("objective") or project.get("teaser") or "")[:4000],
                    "partners": partners[:60], "turkish": [x["name"] for x in partners if x["country"] == "TR"][:20],
                    "url": f"https://cordis.europa.eu/project/id/{pid}"})
    return sorted(out, key=lambda x: x["start"], reverse=True), ""


async def firm_cordis(fid: str, refresh: bool = False) -> dict | None:
    g = _groups().get(fid)
    if not g:
        return None
    cached = _cached(fid, "cordis") if not refresh or shared_cache.recent(_path(fid, "cordis")) else None
    if cached and cached.get("cv") == CORDIS_V:
        return {"projects": cached["projects"], "error": ""}
    projects, error = await _cordis(g)
    if not error:
        FIRMS_DIR.mkdir(parents=True, exist_ok=True)
        _path(fid, "cordis").write_text(json.dumps({"v": CACHE_V, "cv": CORDIS_V, "ts": time.time(), "projects": projects}, ensure_ascii=False))
        shared_cache.wrote(_path(fid, "cordis"))
    return {"projects": projects, "error": error}


async def firm_web_projects(fid: str, refresh: bool = False) -> dict | None:
    """Firmanın bilinen projeleri: arama motoru sonuçları (başlık, kısa açıklama, adres); 7 gün saklanır."""
    from .websearch import web_results
    g = _groups().get(fid)
    if not g:
        return None
    cached = _cached(fid, "web") if not refresh or shared_cache.recent(_path(fid, "web")) else None
    if cached:
        return {"items": cached["items"], "error": ""}
    found = await asyncio.gather(web_results(f"{g['name']} projeleri", None, 8), web_results(f"{g['name']} Ar-Ge projesi geliştirdi", None, 6),
                                 return_exceptions=True)
    items, seen = [], set()
    for part in found:
        for row in part if isinstance(part, list) else []:
            url, title = row.get("url") or "", clean(row.get("title") or "")
            if not url or url in seen or not title or fold(g["name"]).split()[0] not in fold(f"{title} {row.get('snippet') or ''}"):
                continue
            seen.add(url)
            items.append({"title": title[:200], "snippet": clean(row.get("snippet") or row.get("body") or "")[:400], "url": url})
    if items:
        FIRMS_DIR.mkdir(parents=True, exist_ok=True)
        _path(fid, "web").write_text(json.dumps({"v": CACHE_V, "ts": time.time(), "items": items[:12]}, ensure_ascii=False))
        shared_cache.wrote(_path(fid, "web"))
    return {"items": items[:12], "error": ""}


async def firm_patents(fid: str, refresh: bool = False) -> dict | None:
    """Firmanın patentleri (EPO); buluş sahipleri arasında firma sayfasındaki akademisyenler işaretlenir."""
    g = _groups().get(fid)
    if not g:
        return None
    if not patents.enabled():
        return {"enabled": False, "items": [], "total": 0, "error": ""}
    cached = _cached(fid, "patents") if not refresh or shared_cache.recent(_path(fid, "patents")) else None
    if cached and cached.get("pv") == patents.VERSION:
        return {"enabled": True, "items": cached["items"], "total": cached["total"], "error": ""}
    detail = _cached(fid) or {}
    academics = sorted({r["name"] for r in detail.get("rows", [])} | {p["name"] for p in _profile_links().get(g["name"], [])})
    try:
        d = await patents.firm_patents(_names(g), academics)
    except patents.PatentError as exc:
        return {"enabled": True, "items": [], "total": 0, "error": str(exc)}
    except httpx.HTTPError as exc:
        return {"enabled": True, "items": [], "total": 0, "error": f"EPO'ya ulaşılamadı ({type(exc).__name__})"}
    FIRMS_DIR.mkdir(parents=True, exist_ok=True)
    _path(fid, "patents").write_text(json.dumps({"v": CACHE_V, "pv": patents.VERSION, "ts": time.time(), **d}, ensure_ascii=False))
    shared_cache.wrote(_path(fid, "patents"))
    return {"enabled": True, **d, "error": ""}


# ------------------------------------------------------------------ üniversitenin AB projeleri (CORDIS)
async def university_cordis(uid: str, name: str, refresh: bool = False) -> dict:
    """Üniversitenin katılımcı ya da koordinatör olduğu AB projeleri (Horizon, FP7…). Yenile'ye kadar saklanır.

    CORDIS lists many universities under an English name (METU), so the EU organisation number (PIC) from the HEI
    register is searched first; the Turkish and English names cover records without it."""
    path = ROOT / "data" / "cordis-uni" / f"{uid}.json"
    if (not refresh or await asyncio.to_thread(shared_cache.recent, path)) and await asyncio.to_thread(shared_cache.local, path):  # yerel, yoksa ortak depo; tazelemek için Yenile
        try:
            saved = json.loads(path.read_text(encoding="utf-8"))
            if saved["data"].get("v") == CORDIS_V:
                return {**saved["data"], "checked_at": saved.get("ts")}
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            pass
    from . import uni_extra, yokdir
    try:
        hei = await uni_extra.erasmus(uid) or {}
    except Exception:  # noqa: BLE001 - the register only helps; the names still work
        hei = {}
    pic, uni = str(hei.get("pic") or ""), await yokdir._university(uid) or {}
    names = {k: v for v in (name, uni.get("name_en") or "", hei.get("label") or "") if len((k := fold(v)).split()) > 1}
    hits: dict[str, dict] = {}
    try:
        async with httpx.AsyncClient(timeout=30, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}) as client:
            for term in ([pic] if pic else []) + [k.upper() for k in names]:  # CORDIS'te Türk kurum adları çoğunlukla Türkçe harfsiz yazılır
                hits |= await _cordis_search(client, term, 12)
    except (httpx.HTTPError, ValueError) as exc:
        return {"projects": [], "error": f"CORDIS: {type(exc).__name__}", "fetched": ""}

    def is_own(o: dict) -> bool:
        return bool(pic and str(o.get("id") or "") == pic) or (
            (o.get("address") or {}).get("country") == "TR" and fold(clean(o.get("legalName") or "")) in names)

    out = []
    for pid, project in hits.items():
        orgs = _cordis_orgs(project)
        own = next((o for o in orgs if is_own(o)), None)
        if not own:
            continue
        attrs = _cordis_attrs(own)
        try:
            grant = round(float(attrs.get("ecContribution"))) or None
        except (TypeError, ValueError):
            grant = None
        out.append({"id": pid, "acronym": clean(project.get("acronym") or ""), "title": clean(project.get("title") or ""),
                    "start": (project.get("startDate") or "")[:10], "end": (project.get("endDate") or "")[:10],
                    "role": "Koordinatör" if attrs.get("type") == "coordinator" else "Katılımcı", "grant": grant,
                    "partners": sum(1 for o in orgs if o is not own),
                    "url": f"https://cordis.europa.eu/project/id/{pid}"})
    data = {"v": CORDIS_V, "projects": sorted(out, key=lambda x: x["start"], reverse=True), "error": "", "fetched": time.strftime("%Y-%m-%d")}
    path.parent.mkdir(parents=True, exist_ok=True)
    stamp = time.time()
    path.write_text(json.dumps({"ts": stamp, "data": data}, ensure_ascii=False), encoding="utf-8")
    shared_cache.wrote(path)
    return {**data, "checked_at": stamp}
