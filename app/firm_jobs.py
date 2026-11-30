"""Firmanın açık iş ve staj ilanları (staj, tam zamanlı, yarı zamanlı, burs…), tek listede.

Kaynaklar (hepsi herkese açık, giriş gerektirmez):
  1. Savunma Kariyer (savunmakariyer.com, eski Vizyoner Genç): savunma sanayii firmalarının ilanları. Tüm açık ilanlar
     tek listede gelir; firma adıyla eşlenir.
  2. Firmanın kendi ilan sistemi: Greenhouse, Lever, SmartRecruiters, Workable herkese açık JSON verir. Hangi sistemi
     kullandığı firmanın sitesindeki kariyer bağlantısından bulunur (firma başına ayar yok). Yalnız Türkiye ilanları.
  3. Bunlar yoksa firmanın kariyer sayfasının bağlantısı.

Kayıt: data/jobs/<firma>.json (yerel → git → kaynak). İlanlar çabuk kapandığı için Yenile'de git'teki kopya en çok
1 günlükse kullanılır (shared_cache.RECENT_DAYS). Kendiliğinden tazelenmez.
"""
from __future__ import annotations

import asyncio
import json
import re
import time
from html import unescape
from urllib.parse import urljoin, urlsplit

import httpx

from . import shared_cache
from .config import ROOT, USER_AGENT
from .text import clean, fold

DIR = ROOT / "data" / "jobs"
SK_API = "https://savunmakariyer.com/api/career-core/public/jobs"
SK_JOB = "https://savunmakariyer.com/ilanlar/ilanDetay/"
VERSION = 3
TR_PLACES = re.compile(r"turk|türk|istanbul|ankara|izmir|bursa|kocaeli|gebze|manisa|antalya|konya|kayseri|eskisehir|adana|"
                       r"sakarya|tekirdag|gaziantep|mersin|samsun|trabzon|denizli|sivas|izmit|eskişehir", re.I)
# İlan sistemi bağlantısı → (sistem, kimlik)
ATS = (("greenhouse", re.compile(r"(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/(?:embed/job_board\?for=)?([A-Za-z0-9_-]+)")),
       ("lever", re.compile(r"jobs(?:\.eu)?\.lever\.co/([A-Za-z0-9_-]+)")),
       ("smartrecruiters", re.compile(r"(?:jobs|careers)\.smartrecruiters\.com/([A-Za-z0-9_-]+)")),
       ("workable", re.compile(r"apply\.workable\.com/(?!api/)([A-Za-z0-9_-]+)|//(?!apply\.|www\.)([A-Za-z0-9_-]+)\.workable\.com")),
       # Büyük firmaların sistemleri: kimlik adresin tamamıdır (sunucu + site)
       ("workday", re.compile(r"([a-z0-9-]+\.wd\d+\.myworkdayjobs\.com/(?:[a-z]{2}-[A-Z]{2}/)?(?!wday/)[A-Za-z0-9_-]+)")),
       ("oracle", re.compile(r"([a-z0-9-]+\.fa\.[a-z0-9-]+\.oraclecloud\.com/hcmUI/CandidateExperience/[a-z]{2}(?:-[A-Z]{2})?/sites/[A-Za-z0-9_-]+)")),
       # SuccessFactors herkese açık liste vermez: yalnız kariyer sayfası olarak gösterilir
       ("successfactors", re.compile(r"((?:career\d*|jobs)\.(?:sap)?successfactors\.(?:com|eu)/[^\"'\s<>]+)")))
NAMES = {"greenhouse": "Greenhouse", "lever": "Lever", "smartrecruiters": "SmartRecruiters", "workable": "Workable",
         "workday": "Workday", "oracle": "Oracle", "successfactors": "SuccessFactors", "page": "Kariyer sayfası"}
# Arama sonucunda kariyer sayfası sayılmayan ilan siteleri (bunlardan ilan alınmaz)
BOARDS = re.compile(r"kariyer\.net|linkedin\.|indeed\.|glassdoor\.|yenibiris\.|secretcv\.|eleman\.net|isbul\.|iskur\.|"
                    r"youthall\.|toptalent\.|wikipedia\.|facebook\.|instagram\.|twitter\.|x\.com|youtube\.|ekşi|eksisozluk", re.I)
_CAREER_LINK = re.compile(r"kariyer|career|insan-kaynak|insan kaynak|human-resources|jobs|is-ilan|iş ilan|bize-katil|join-us", re.I)


# Firmanın kendi kariyer sitesi (bilinen sistem değil): ilan bağlantısı / ilan adı / ilan listesi sayfası işaretleri
_JOB_PATH = re.compile(r"/(?:ilan|ilanlar|ilan-detay|is-ilani|is-ilanlari|job|jobs|position|positions|pozisyon|pozisyonlar|"
                       r"vacanc\w*|opening\w*|basvur|başvur|apply|career/\d|kariyer/\d)(?:[/?#=_-]|$)", re.I)
_JOB_WORD = re.compile(r"muhendis|uzman|sorumlu|yonetici|mudur|sef|hemsire|teknisyen|tekniker|stajyer|staj|asistan|operator|"
                       r"developer|engineer|specialist|manager|intern|analist|danisman|temsilci|personel|eleman|doktor|hekim|"
                       r"\bebe\b|sekreter|muhasebe|satis|surucu|koordinator|egitmen|ogretmen|gelistirici|tasarimci|"
                       r"technician|analyst|consultant|lead|director|officer|assistant|representative|isci|usta|kaynakci|"
                       r"forklift|depo|lojistik|planlama|kalite|bakim|uretim|arge|ar-ge", re.I)
_NAV = re.compile(r"^(?:kariyer|career|basvur|başvur|giris|giriş|login|uye ol|hakkimizda|iletisim|ana sayfa|home|tum ilanlar|"
                  r"tüm ilanlar|ilanlar|açık pozisyonlar|acik pozisyonlar|jobs|open positions|apply|cv|ozgecmis)$", re.I)
_LIST_LINK = re.compile(r"acik pozisyon|açık pozisyon|is ilan|iş ilan|ilanlar|basvur|başvur|open position|vacanc|job opening|"
                        r"current opening|jobs|kariyer firsat|kariyer fırsat", re.I)
_TITLE_KEYS = ("title", "jobtitle", "job_title", "positionname", "position", "name", "ilanadi", "baslik", "pozisyon", "pozisyonadi",
               "jobname", "requisitiontitle", "text")
_URL_KEYS = ("url", "link", "applyurl", "jobUrl", "joburl", "detailurl", "href", "permalink", "hostedurl", "absolute_url", "slug")
_LOC_KEYS = ("location", "city", "sehir", "il", "joblocation", "worklocation", "locationname", "cityname", "lokasyon")


def _path(fid: str):
    return DIR / f"{fid}.json"


def _kind(*texts: str) -> str:
    """İlan türü: staj, yarı zamanlı, burs, tam zamanlı (varsayılan)."""
    t = fold(" ".join(x for x in texts if x))
    if re.search(r"intern|staj|trainee|smart start|working student|mesleki egitim|7\+1|3\+1", t):
        return "Staj"
    if re.search(r"scholar|burs|doktora|phd", t):
        return "Burs"
    if re.search(r"part.?time|yari zaman", t):
        return "Yarı zamanlı"
    if re.search(r"contract|sozlesmeli|temporary|gecici|proje bazli", t):
        return "Sözleşmeli"
    return "Tam zamanlı"


def _row(title, url, *, location="", kind="", posted="", deadline="", source="", company="") -> dict:
    return {"title": clean(unescape(str(title or "")))[:200], "url": url, "location": clean(str(location or ""))[:120],
            "kind": kind or "Tam zamanlı", "posted": str(posted or "")[:10], "deadline": str(deadline or "")[:10],
            "source": source, "company": clean(str(company or ""))[:120]}


def _client(timeout: float = 20) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=timeout, follow_redirects=True,
                             headers={"User-Agent": USER_AGENT, "Accept": "application/json", "Accept-Language": "tr"})


# ------------------------------------------------------------------ 1. Savunma Kariyer
async def _savunma_all(client) -> list[dict]:
    """Savunma Kariyer'deki tüm açık ilanlar (sayfa sayfa, en çok 5 sayfa); bir çağrıda bir kez alınır."""
    out = []
    for page in range(1, 6):
        r = await client.post(SK_API, json={"page": page, "size": 100, "sortDirection": "DESC"},
                              headers={"Origin": "https://savunmakariyer.com", "Referer": "https://savunmakariyer.com/ilanlar"})
        r.raise_for_status()
        data = (r.json() or {}).get("data") or {}
        for j in data.get("content") or []:
            if j.get("deleted") or not j.get("id") or not j.get("jobTitle"):
                continue
            loc = j.get("jobLocation")
            loc = ", ".join(clean(str(x.get("name") if isinstance(x, dict) else x)) for x in loc) if isinstance(loc, list) else \
                (loc.get("name") if isinstance(loc, dict) else loc)
            out.append(_row(j["jobTitle"], SK_JOB + str(j["id"]), location=loc or "", posted=j.get("createdAt"),
                            deadline=j.get("endDate"), source="Savunma Kariyer", company=j.get("companyName"),
                            kind=_kind(j.get("jobType", "").replace("_", " "), j["jobTitle"])))
        if page >= int(data.get("totalPages") or 1):
            break
    return out


def _same_company(firm: str, company: str) -> bool:
    stop = {"as", "a", "s", "ltd", "sti", "san", "ve", "tic", "anonim", "sirketi", "teknoloji", "teknolojileri", "savunma",
            "sanayi", "sanayii", "elektronik", "muhendislik", "holding", "grup", "group"}
    a = [w for w in re.findall(r"[a-z0-9]+", fold(firm)) if w not in stop and len(w) > 1]
    b = set(re.findall(r"[a-z0-9]+", fold(company)))
    return bool(a) and a[0] in b


# ------------------------------------------------------------------ 2. firmanın ilan sistemi
def _ats_in(text: str) -> tuple[str, str]:
    """Metindeki (sayfa ya da adres) ilk ilan sistemi bağlantısı: (sistem, kimlik)."""
    for name, rx in ATS:
        if name == "workable" and "workable" not in text:
            continue
        slugs = [g for m in rx.finditer(text) for g in m.groups() if g and g not in {"www", "apply", "embed"}]
        if slugs:
            return name, slugs[0]
    return "", ""


def _tr_site(url: str) -> bool:
    host = urlsplit(url or "").hostname or ""
    return host.endswith(".tr") or bool(re.search(r"/tr(?:[-_/]|$)|turkiye|turkey", url or "", re.I))


async def _career_search(name: str) -> tuple[str, str, str]:
    """Kariyer sayfasını aramayla bulur ("<firma> kariyer"): (sistem, kimlik, sayfa). Sonuçta ilan sistemi adresi varsa
    doğrudan o; yoksa firmanın adını taşıyan, Türkiye'ye ait kariyer sayfası (ilan siteleri sayılmaz)."""
    from .websearch import web_results
    try:
        rows = await web_results(f"{name} kariyer iş ilanları", None, 10)
    except Exception:  # noqa: BLE001 — arama yoksa yalnız Wikidata sitesi kullanılır
        return "", "", ""
    token = next((w for w in re.findall(r"[a-z0-9]+", fold(name)) if len(w) > 2), "")
    pages = []
    for r in rows:
        url = str(r.get("url") or "")
        if not url.startswith(("http://", "https://")):
            continue
        system, slug = _ats_in(url)
        if system and system != "successfactors":
            return system, slug, url
        if BOARDS.search(url):
            continue
        host = fold(urlsplit(url).hostname or "")
        text = fold(f"{url} {r.get('title', '')}")
        if token and token in host and _CAREER_LINK.search(text):
            pages.append((0 if _tr_site(url) else 1, url))
    if not pages:
        return "", "", ""
    page = sorted(pages)[0][1]
    system, slug, _ = await _ats_from_site(page)
    return system, slug, page


async def _ats_from_site(website: str) -> tuple[str, str, str]:
    """Firmanın sitesinden (ana sayfa → kariyer sayfası) ilan sistemi ve kariyer sayfası adresi: (sistem, kimlik, sayfa)."""
    from .org_assets import public_client, read_public
    if not re.match(r"https?://", website or ""):
        return "", "", ""
    career = ""
    async with public_client(timeout=15, follow_redirects=False, headers={"User-Agent": USER_AGENT, "Accept-Language": "tr"}) as client:
        pages = [website]
        for depth in range(2):
            url = pages[depth] if depth < len(pages) else ""
            if not url:
                break
            try:
                body, _, final = await read_public(client, url, 2_000_000)
            except Exception:  # noqa: BLE001 — site açılmazsa ilan sistemi bulunamaz
                break
            html = body.decode("utf-8", "ignore")
            name, slug = _ats_in(final + " " + html)
            if name:
                return name, slug, career or final
            if depth == 0:
                links = re.findall(r"<a[^>]+href=[\"']([^\"'#]+)[\"'][^>]*>(.*?)</a>", html, re.S | re.I)
                for href, text in links:
                    if _CAREER_LINK.search(href) or _CAREER_LINK.search(re.sub(r"<[^>]+>", " ", text)):
                        career = urljoin(final, href)
                        if urlsplit(career).scheme in {"http", "https"}:
                            pages.append(career)
                            break
    return "", "", career


def _links(html: str, base: str) -> list[tuple[str, str]]:
    out = []
    for href, text in re.findall(r"<a[^>]+href=[\"']([^\"'#]+)[\"'][^>]*>(.*?)</a>", html, re.S | re.I):
        url = urljoin(base, unescape(href))
        if urlsplit(url).scheme in {"http", "https"}:
            out.append((url, clean(unescape(re.sub(r"<[^>]+>", " ", text)))))
    return out


def _html_jobs(html: str, base: str, source: str) -> list[dict]:
    """Sayfadaki ilan bağlantıları: adresi ilan adresine ya da metni iş adına benzeyen bağlantılar (en az iki)."""
    rows = []
    for url, text in _links(html, base):
        t = fold(text)
        if not 6 <= len(text) <= 140 or _NAV.match(t) or BOARDS.search(url):
            continue
        path_hit = bool(_JOB_PATH.search(urlsplit(url).path + "?" + urlsplit(url).query)) and url.rstrip("/") != base.rstrip("/")
        if path_hit or (_JOB_WORD.search(t) and len(text.split()) <= 12):
            rows.append(_row(text, url, source=source, kind=_kind(text)))
    return rows if len(rows) >= 2 else []


def _pick(d: dict, keys) -> str:
    low = {str(k).lower(): v for k, v in d.items()}
    for k in keys:
        v = low.get(k.lower())
        if isinstance(v, dict):
            v = v.get("name") or v.get("title") or v.get("text") or ""
        if isinstance(v, (str, int, float)) and str(v).strip():
            return str(v).strip()
    return ""


def _json_jobs(data, base: str, source: str) -> list[dict]:
    """Sayfanın arkadan aldığı JSON'daki ilan listesi: başlık alanı olan nesnelerden oluşan liste (en az iki).
    Liste ilan listesi sayılır: yolunda ilan/iş/pozisyon geçiyorsa ya da başlıkların çoğu iş adına benziyorsa."""
    best = []

    def walk(node, trail):
        nonlocal best
        if isinstance(node, dict):
            for k, v in node.items():
                walk(v, trail + " " + str(k))
        elif isinstance(node, list):
            dicts = [x for x in node if isinstance(x, dict)]
            titled = [(x, _pick(x, _TITLE_KEYS)) for x in dicts]
            titled = [(x, t) for x, t in titled if 4 <= len(t) <= 160]
            if len(titled) >= 2:
                words = sum(bool(_JOB_WORD.search(fold(t))) for _, t in titled) / len(titled)
                if re.search(r"job|ilan|position|pozisyon|vacanc|requisition|opening|career|kariyer", trail, re.I) or words >= 0.4:
                    rows = []
                    for x, t in titled:
                        link = _pick(x, _URL_KEYS)
                        link = urljoin(base, link) if link else base
                        rows.append(_row(t, link, location=_pick(x, _LOC_KEYS), source=source,
                                         posted=_pick(x, ("createdAt", "publishDate", "postedDate", "publishedAt", "startDate", "yayinTarihi")),
                                         deadline=_pick(x, ("endDate", "deadline", "expireDate", "closingDate", "sonBasvuruTarihi")),
                                         kind=_kind(t, _pick(x, ("jobType", "employmentType", "type", "calismaSekli")))))
                    if len(rows) > len(best):
                        best = rows
            for x in dicts:
                walk(x, trail)

    walk(data, "")
    return best


async def _page_jobs(career: str) -> list[dict]:
    """Firmanın kendi kariyer sitesindeki ilanlar (bilinen sistem değil). Önce sayfa düz okunur (gerekirse "açık
    pozisyonlar" bağlantısına bir adım gidilir); ilan çıkmazsa sayfa REA ile tarayıcıda açılır ve sayfanın arkadan
    aldığı JSON ile çizilmiş sayfa taranır. Giriş, bot duvarı ya da CAPTCHA aşılmaz."""
    from . import rea
    from .org_assets import public_client, read_public
    if not re.match(r"https?://", career or ""):
        return []
    source = (urlsplit(career).hostname or "").removeprefix("www.")
    pages, seen = [career], {}
    async with public_client(timeout=15, follow_redirects=False, headers={"User-Agent": USER_AGENT, "Accept-Language": "tr"}) as client:
        while pages and len(seen) < 2:
            url = pages.pop(0)
            if url in seen:
                continue
            seen[url] = True
            try:
                body, _, final = await read_public(client, url, 3_000_000)
            except Exception:  # noqa: BLE001
                continue
            html = body.decode("utf-8", "ignore")
            if rows := _html_jobs(html, final, source):
                return rows
            host = urlsplit(final).hostname
            pages += [u for u, t in _links(html, final) if urlsplit(u).hostname == host and _LIST_LINK.search(fold(t + " " + u))][:1]
    if not rea.available():
        return []
    for url in list(seen)[::-1] or [career]:
        try:
            cap = await rea.recon(url, settle_ms=3000)
        except Exception:  # noqa: BLE001 — tarayıcı açılamazsa kariyer sayfası bağlantısı kalır
            return []
        best = []
        for t in cap.json_endpoints:
            rows = _json_jobs(t.json(), cap.final_url or url, source)
            if len(rows) > len(best):
                best = rows
        if best:
            return best
        if cap.dom and (rows := _html_jobs(cap.dom, cap.final_url or url, source)):
            return rows
    return []


async def _ats_jobs(client, system: str, slug: str) -> list[dict]:
    """İlan sisteminin açık listesinden Türkiye ilanları."""
    rows = []
    if system == "smartrecruiters":
        r = await client.get(f"https://api.smartrecruiters.com/v1/companies/{slug}/postings", params={"country": "tr", "limit": 100})
        r.raise_for_status()
        for p in r.json().get("content") or []:
            loc = p.get("location") or {}
            rows.append(_row(p.get("name"), f"https://jobs.smartrecruiters.com/{slug}/{p.get('id')}", location=loc.get("city") or "",
                             posted=p.get("releasedDate"), source="SmartRecruiters",
                             kind=_kind((p.get("experienceLevel") or {}).get("label", ""), (p.get("typeOfEmployment") or {}).get("label", ""), p.get("name", ""))))
        return rows
    if system == "greenhouse":
        r = await client.get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs")
        r.raise_for_status()
        for p in r.json().get("jobs") or []:
            loc = (p.get("location") or {}).get("name") or ""
            rows.append(_row(p.get("title"), p.get("absolute_url"), location=loc, posted=p.get("updated_at"), source="Greenhouse",
                             kind=_kind(p.get("title", ""))))
    elif system == "lever":
        r = await client.get(f"https://api.lever.co/v0/postings/{slug}", params={"mode": "json"})
        r.raise_for_status()
        for p in r.json() if isinstance(r.json(), list) else []:
            cat = p.get("categories") or {}
            posted = time.strftime("%Y-%m-%d", time.localtime(p["createdAt"] / 1000)) if p.get("createdAt") else ""
            rows.append(_row(p.get("text"), p.get("hostedUrl"), location=cat.get("location") or "", posted=posted, source="Lever",
                             kind=_kind(cat.get("commitment", ""), p.get("text", ""))))
    elif system == "workable":
        r = await client.get(f"https://apply.workable.com/api/v1/widget/accounts/{slug}")
        r.raise_for_status()
        for p in r.json().get("jobs") or []:
            loc = ", ".join(x for x in (p.get("city"), p.get("country")) if x)
            rows.append(_row(p.get("title"), p.get("url") or p.get("shortlink"), location=loc, posted=p.get("published_on") or p.get("created_at"),
                             source="Workable", kind=_kind(p.get("employment_type", ""), p.get("title", ""))))
    elif system == "workday":
        host, site = slug.split("/", 1)[0], slug.rsplit("/", 1)[-1]
        tenant = host.split(".", 1)[0]
        api = f"https://{host}/wday/cxs/{tenant}/{site}/jobs"
        for text in ("Turkey", "Türkiye"):
            for offset in range(0, 100, 20):
                r = await client.post(api, json={"appliedFacets": {}, "limit": 20, "offset": offset, "searchText": text})
                r.raise_for_status()
                posts = r.json().get("jobPostings") or []
                for p in posts:
                    rows.append(_row(p.get("title"), f"https://{host}/{site}{p.get('externalPath', '')}", location=p.get("locationsText") or "",
                                     source="Workday", kind=_kind(p.get("title", ""))))
                if len(posts) < 20:
                    break
    elif system == "oracle":
        host, site = slug.split("/", 1)[0], slug.rsplit("/", 1)[-1]
        r = await client.get(f"https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions",
                             params={"onlyData": "true", "expand": "requisitionList",
                                     "finder": f"findReqs;siteNumber={site},limit=200,sortBy=POSTING_DATES_DESC"})
        r.raise_for_status()
        for block in r.json().get("items") or []:
            for p in block.get("requisitionList") or []:
                rows.append(_row(p.get("Title"), f"https://{host}/hcmUI/CandidateExperience/tr/sites/{site}/job/{p.get('Id')}",
                                 location=p.get("PrimaryLocation") or "", posted=p.get("PostedDate"), source="Oracle",
                                 kind=_kind(p.get("Title", ""))))
    return [x for x in rows if TR_PLACES.search(x["location"] or "")]


# ------------------------------------------------------------------ birleşik
async def firm_jobs(fid: str, name: str, website: str = "", refresh: bool = False) -> dict:
    """Firmanın açık ilanları: {"items", "sources", "career_url", "checked_at", "error"}."""
    path = _path(fid)
    if not refresh or await asyncio.to_thread(shared_cache.recent, path):
        if await asyncio.to_thread(shared_cache.local, path):
            try:
                saved = json.loads(path.read_text(encoding="utf-8"))
                if saved.get("v") == VERSION:
                    return {**saved["data"], "checked_at": saved.get("ts")}
            except (OSError, ValueError, KeyError):
                pass
    items, sources, errors = [], [], []
    async with _client() as client:
        async def savunma():
            try:
                return [x for x in await _savunma_all(client) if _same_company(name, x["company"])]
            except (httpx.HTTPError, ValueError) as exc:
                errors.append(f"Savunma Kariyer: {type(exc).__name__}")
                return []

        async def own():
            # 1) Wikidata'daki site; 2) bulunamazsa ya da site Türkiye'ye ait değilse kariyer sayfası aranır
            system, slug, career = await _ats_from_site(website)
            if not system or not _tr_site(website):
                found = await _career_search(name)
                if found[0] or found[2]:
                    if found[0] or not system:
                        system, slug, career = found
            if system == "successfactors":
                career = career or "https://" + slug
                system = ""
            if not system:
                rows = await _page_jobs(career) if career else []
                return rows, career, "page" if rows else ""
            try:
                return await _ats_jobs(client, system, slug), career, system
            except (httpx.HTTPError, ValueError) as exc:
                errors.append(f"{system}: {type(exc).__name__}")
                return [], career, system

        sk, (ats, career, system) = await asyncio.gather(savunma(), own())
    if sk:
        items += sk
        sources.append("Savunma Kariyer")
    if ats:
        items += ats
        sources.append(NAMES[system])
    seen, unique = set(), []
    for x in items:
        k = fold(x["title"]) + "|" + fold(x["location"])
        if x["url"] and k not in seen:
            seen.add(k)
            unique.append(x)
    unique.sort(key=lambda x: x["posted"], reverse=True)
    data = {"items": unique, "sources": sources, "career_url": career or website or "", "error": "; ".join(errors)}
    if not errors or unique:  # eksik ya da hatalı sonuç saklanmaz: bir sonraki açılışta yeniden denenir
        stamp = time.time()
        try:
            DIR.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps({"v": VERSION, "ts": stamp, "data": data}, ensure_ascii=False), encoding="utf-8")
            shared_cache.wrote(path)
        except OSError:
            pass
        return {**data, "checked_at": stamp}
    return {**data, "checked_at": time.time()}
