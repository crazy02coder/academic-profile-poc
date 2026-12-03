"""LinkedIn'de firma başına en çok 25 açık ilanı Scrapling ile okur ve data/jobs altında önbellekler."""
from __future__ import annotations

import asyncio
import json
import logging
import random
import re
import time
from urllib.parse import urlencode

from . import shared_cache, tr_places
from .config import ROOT
from .text import clean, fold

DIR = ROOT / "data" / "jobs"
VERSION = 7
MAX_JOBS = 25
log = logging.getLogger(__name__)

# LinkedIn şirket kimliği bilinen markalarda, kelime araması yerine doğrudan firma filtresi kullanılır.
COMPANY_IDS = {
    "aselsan": "9612", "roketsan": "33252", "havelsan": "164133", "tusaş": "1073818",
    "turkish aerospace": "1073818", "türk havacılık ve uzay sanayii": "1073818", "baykar": "10655712", "trendyol": "2231757",
    "turkcell": "166558", "türk telekom": "166556",
}
STOP = {"a", "as", "s", "ltd", "sti", "san", "ve", "tic", "anonim", "sirketi", "company", "inc",
        "savunma", "sanayi", "sanayii", "elektronik", "muhendislik", "holding", "grup", "group", "systems",
        "turkiye", "turkey", "nin", "in", "un", "the", "otomobili"}


def _path(fid: str):
    return DIR / f"{fid}.json"


def _same_company(wanted: str, found: str, aliases: list[str] | None = None) -> bool:
    b = set(re.findall(r"[a-z0-9]+", fold(found)))
    for candidate in [wanted, *(aliases or [])]:
        a = [x for x in re.findall(r"[a-z0-9]+", fold(candidate)) if x not in STOP and len(x) > 1]
        # Tek kelimelik ad o kelimeyle, çok kelimeli ad ilk iki kelimesiyle birlikte eşleşir ("Türkiye'nin Otomobili"
        # yalnız "Türkiye" geçen her firmayı tutmasın).
        if a and (set(a[:2]) <= b if len(a) > 1 else a[0] in b):
            return True
    # LinkedIn often uses an international acronym/brand for the same Turkish company.
    known = {"turk havacilik ve uzay sanayii": {"tusas", "tai", "turkish aerospace"},
             "aselsan": {"aselsan"}, "tusas motor sanayii (tei)": {"tei", "tusas motor"}}
    key = fold(wanted)
    return any(set(re.findall(r"[a-z0-9]+", fold(alias))) & b for alias in known.get(key, set()))


def _search_url(name: str, aliases: list[str] | None = None) -> str:
    names = [name, *(aliases or [])]
    company_id = next((value for label, value in COMPANY_IDS.items()
                       if any(fold(label) == fold(candidate) for candidate in names)), "")
    params = {"keywords": "jobs", "geoId": "102105699"} if company_id else {
        "keywords": name, "location": "Türkiye", "geoId": "102105699"}
    if company_id:
        params["f_C"] = company_id
    return "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search/?" + urlencode(params)


def _blocked(page) -> bool:
    url = (page.url or "").lower()
    html = (page.html or "").lower()
    return any(x in url for x in ("authwall", "login", "checkpoint")) or any(
        x in html[:50000] for x in ("authwall", "checkpoint", "captcha"))


def _job_ids(html: str) -> list[str]:
    patterns = (r"jobPosting:(\d{8,12})", r'"jobPostingId"\s*:\s*"?(\d{8,12})',
                r'"jobPosting".{0,60}?"id"\s*:\s*"?(\d{8,12})', r"currentJobId=(\d{8,12})",
                r"/jobs/view/(?:[^\"'\s?]+?-)?(\d{8,12})(?:[/?\"'\s]|$)")
    found = []
    for pattern in patterns:
        for value in re.findall(pattern, html):
            if value not in found:
                found.append(value)
    return found[:MAX_JOBS]


def _texts(selector, css: str) -> list[str]:
    try:
        return [clean(x) for x in selector.css(css).getall() if clean(x)]
    except Exception:  # LinkedIn changes markup frequently; a missing selector is not a fatal scrape error.
        return []


def _search_cards(html: str, wanted: str, aliases: list[str] | None = None) -> list[dict]:
    """Herkese açık LinkedIn sonuç kartlarını ayrıştırır; kartlar doğrudan ilan kimliğini taşır."""
    if not html or len(html.strip()) < 100:
        return []  # LinkedIn bazen HTTP 200 ile boş bir Scrapling kabuğu döndürüyor.
    from .net import parse
    sel = parse(html, "https://www.linkedin.com/jobs-guest/jobs/api/")
    if getattr(sel, "_root", None) is None:
        return []
    rows = []
    for card in sel.css("li"):
        title = next(iter(_texts(card, ".base-search-card__title::text")), "")
        href = next(iter(_texts(card, "a.base-card__full-link::attr(href)")), "")
        if not title or not href:
            continue
        company = " ".join(_texts(card, ".base-search-card__subtitle::text"))
        if company and not _same_company(wanted, company, aliases):
            continue
        match = re.search(r"/jobs/view/(?:[^/?#]+-)?(\d{8,12})", href)
        if not match:
            continue
        jid = match.group(1)
        if any(row["id"] == jid for row in rows):
            continue
        rows.append({"id": jid, "title": title[:200], "url": f"https://www.linkedin.com/jobs/view/{jid}/",
                     "company": company or wanted,
                     "location": next(iter(_texts(card, ".job-search-card__location::text")), "")[:160],
                     "posted": next(iter(_texts(card, "time::attr(datetime)")), "")[:10]})
        if len(rows) >= MAX_JOBS:
            break
    return rows


def _detail(page, wanted: str, job: dict, aliases: list[str] | None = None) -> dict | None:
    jid = job["id"]
    if _blocked(page) or not page.html or len(page.html.strip()) < 100:
        return None
    from .net import parse
    sel = parse(page.html, page.url)
    title = next(iter(_texts(sel, "h1::text")), "") or next(iter(_texts(sel, ".top-card-layout__title::text")), "") or job["title"]
    company = next(iter(_texts(sel, ".top-card-layout__second-subline a::text")), "") or \
        next(iter(_texts(sel, ".topcard__org-name-link::text")), "") or \
        next(iter(_texts(sel, ".topcard__flavor a::text")), "") or job.get("company", "")
    if not title or company and not _same_company(wanted, company, aliases):
        return None
    location = next(iter(_texts(sel, ".top-card-layout__second-subline .topcard__flavor--bullet::text")), "") or \
        next(iter(_texts(sel, ".topcard__flavor--bullet::text")), "") or job.get("location", "")
    descriptions = _texts(sel, ".show-more-less-html__markup ::text") or _texts(sel, ".description__text ::text")
    description = "\n".join(dict.fromkeys(descriptions))[:16000]
    criteria = {}
    for item in sel.css("li.description__job-criteria-item"):
        label = clean(" ".join(item.css("h3::text").getall()))
        value = clean(" ".join(item.css("span::text").getall()))
        if label and value:
            criteria[label] = value
    posted = next(iter(_texts(sel, "time::attr(datetime)")), "")[:10] or job.get("posted", "")
    alltext = fold(title + " " + description)
    kind = "Staj" if re.search(r"intern|staj|trainee", alltext) else "Yarı zamanlı" if re.search(r"part.?time|yari zaman", alltext) else "Tam zamanlı"
    return {"id": jid, "title": title[:200], "url": f"https://www.linkedin.com/jobs/view/{jid}/",
            "company": company or wanted, "location": location[:160], "kind": kind, "posted": posted,
            "criteria": criteria, "description": description, "source": "LinkedIn"}


async def _fetch(url: str):
    # LinkedIn guest endpoints are public HTML; Scrapling's static fetch avoids the blocked full search UI.
    from .net import fetch_static
    return await fetch_static(url, timeout=20)


async def _linkedin_jobs(name: str, aliases: list[str] | None = None) -> tuple[list[dict], str, str]:
    """LinkedIn public jobs search → public detail pages. Returns jobs, search URL and a readable error."""
    url = _search_url(name, aliases)
    try:
        search = await _fetch(url)
        if search.status == 429 or len(search.html.strip()) < 100:
            await asyncio.sleep(2)
            search = await _fetch(url)
    except Exception as exc:  # network errors are surfaced in the jobs panel, not as an empty success
        log.warning("LinkedIn araması alınamadı (%s): %s", type(exc).__name__, exc)
        return [], url, f"LinkedIn araması alınamadı ({type(exc).__name__})."
    if search.status >= 400 or _blocked(search):
        log.info("LinkedIn erişim duvarı: HTTP %s", search.status)
        return [], url, "LinkedIn ilan aramasını giriş/erişim duvarına yönlendirdi; sonuçlar alınamadı."
    jobs = _search_cards(search.html, name, aliases)
    if not jobs:
        ids = _job_ids(search.html)
        jobs = [{"id": jid, "title": "", "url": f"https://www.linkedin.com/jobs/view/{jid}/",
                 "company": name, "location": "", "posted": ""} for jid in ids]
    if not jobs:
        return [], url, "LinkedIn araması boş yanıt verdi; Yenile ile tekrar deneyin."
    rows, detail_errors = [], 0
    for job in jobs:
        try:
            page = await _fetch(f"https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{job['id']}")
            if page.status == 429:
                await asyncio.sleep(2)
                page = await _fetch(f"https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{job['id']}")
            row = _detail(page, name, job, aliases)
            if row:
                rows.append(row)
            elif page.status >= 400:
                detail_errors += 1
        except Exception as exc:  # one unreachable posting should not discard the others
            log.debug("LinkedIn ilanı okunamadı (%s)", type(exc).__name__)
            detail_errors += 1
        await asyncio.sleep(random.uniform(1.0, 1.6))
    error = "LinkedIn bazı ilan detaylarını hız sınırı nedeniyle vermedi; bulunan ilanlar listelendi." if detail_errors and rows else ""
    if detail_errors and not rows:
        error = "LinkedIn ilan detaylarını hız sınırı nedeniyle vermedi; biraz sonra Yenile ile tekrar deneyin."
    return rows, url.replace("jobs-guest/jobs/api/seeMoreJobPostings/search/", "jobs/search/"), error


def _placed(data: dict) -> dict:
    """Konum "İlçe, İl" biçiminde; il biliniyorsa haritadaki noktası (place). LinkedIn'in yazımı location_raw'da kalır."""
    items = []
    for row in data.get("items") or []:
        raw = row.get("location_raw") or row.get("location") or ""
        spot = tr_places.place(raw)
        items.append({**row, "location": spot["label"] or raw, "location_raw": raw, "place": spot if spot["province"] else None})
    return {**data, "items": items}


async def firm_jobs(fid: str, name: str, website: str = "", refresh: bool = False,
                    aliases: list[str] | None = None) -> dict:
    """Firma için yalnız LinkedIn iş ilanları; sonuç/erişim hatası data/jobs/<firma>.json içinde saklanır."""
    path = _path(fid)
    if not refresh or await asyncio.to_thread(shared_cache.recent, path):
        if await asyncio.to_thread(shared_cache.local, path):
            try:
                saved = json.loads(path.read_text(encoding="utf-8"))
                if saved.get("v") == VERSION:
                    return {**_placed(saved["data"]), "checked_at": saved.get("ts")}
            except (OSError, ValueError, KeyError):
                pass
    rows, search_url, error = await _linkedin_jobs(name, aliases)
    data = {"items": rows, "sources": ["LinkedIn"] if rows else [], "career_url": search_url,
            "error": error, "source": "LinkedIn"}
    if not error or rows:
        stamp = time.time()
        try:
            DIR.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps({"v": VERSION, "ts": stamp, "data": data}, ensure_ascii=False), encoding="utf-8")
            shared_cache.wrote(path)
        except OSError as exc:
            log.warning("LinkedIn ilan önbelleği yazılamadı (%s)", type(exc).__name__)
        return {**_placed(data), "checked_at": stamp}
    return {**_placed(data), "checked_at": time.time()}
