"""News about a university, a company or an academic: the institution's own news pages, the Turkish press and the world press.

Only the headline, date, publisher and link are kept, never the text of the story. Press search: Serper (when a key is
saved), then GDELT's open archive. The institution's own pages are read directly. A part that cannot be read keeps its
saved copy, so one failing source never empties the page.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpx

from . import shared_cache
from .config import ROOT, USER_AGENT
from .discover import registrable, tr_title
from .text import clean, detect_language, fold, strip_titles

logger = logging.getLogger("akademik_iz")
DIR = ROOT / "data" / "news"
TTL, RETRY = 12 * 3600, 900  # a normal copy; a copy in which a source failed
PARTS = ("own", "tr", "world")
LIMIT = 30

_NEWS = re.compile(r"haber|news|basin|press|bulten|medya|media|duyuru|announce", re.I)
_RANK = (("haber", 0), ("news", 1), ("press", 2), ("basin", 2), ("bulten", 3), ("medya", 4), ("media", 4), ("duyuru", 5), ("announce", 5))
_SKIP = re.compile(r"foto|galeri|gallery|video|youtube|logo|\.(?:pdf|jpe?g|png|docx?|zip)$|e-?bulten|newsletter|subscri|abone|iletisim|contact|login|"
                   r"kurumsal-kimlik|/tag/|/etiket/|/author/|/yazar/|/page/|\?page=|[?&]p=|/feed/?$", re.I)
_NOTICE = re.compile(r"duyuru|announce", re.I)
_ALL = re.compile(r"^(?:tum|butun|all|diger|daha fazla|more)\b.{0,20}\b(?:haber\w*|duyuru\w*|news|announcements?)\b|^(?:haberler|haber arsivi|news)$")
_MONTHS = {m: i for i, names in enumerate((
    "ocak oca january jan", "subat sub february feb", "mart march mar", "nisan nis april apr", "mayis may", "haziran haz june jun",
    "temmuz tem july jul", "agustos agu august aug", "eylul eyl september sep sept", "ekim eki october oct",
    "kasim kas november nov", "aralik ara december dec"), 1) for m in names.split()}
_AGO = re.compile(r"\b(\d+|a|an|bir) (minute|min|hour|day|week|month|year|dakika|saat|gun|hafta|ay|yil)s? (?:ago|once)\b")
_AGO_DAYS = {"day": 1, "gun": 1, "week": 7, "hafta": 7, "month": 30, "ay": 30, "year": 365, "yil": 365}


def parse_date(text: str) -> str:
    """ISO date in a short text or an address ("25 Aralık 2026", "25.12.2026", "Dec 20, 2026", "3 gün önce"); "" when there is none."""
    raw = str(text or "")
    found = None
    if m := re.search(r"(?<!\d)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)", raw):
        found = (m[1], m[2], m[3])
    elif m := re.search(r"(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})(?!\d)", raw):
        found = (m[3], m[2], m[1])
    else:
        words = fold(raw)
        if m := _AGO.search(words):
            n = int(m[1]) if m[1].isdigit() else 1
            return (date.today() - timedelta(days=n * _AGO_DAYS.get(m[2], 0))).isoformat()
        for m in re.finditer(r"\b(\d{1,2}) ([a-z]+) (20\d{2})\b|\b([a-z]+) (\d{1,2}) (20\d{2})\b", words):
            month = _MONTHS.get(m[2] or m[4])
            if month:
                found = (m[3] or m[6], month, m[1] or m[5])
                break
    if not found:
        return ""
    try:
        day = date(*map(int, found))
    except ValueError:
        return ""
    return day.isoformat() if day <= date.today() + timedelta(days=1) else ""


def _item(title: str, url: str, when: str = "", source: str = "") -> dict:
    return {"title": clean(title)[:220], "url": url, "date": when, "source": source or (urlsplit(url).hostname or "").removeprefix("www.")}


def _tidy(rows: list[dict], limit: int = LIMIT) -> list[dict]:
    """Newest first (undated last); the same address or headline is listed once."""
    seen, out = set(), []
    for row in sorted(rows, key=lambda r: r["date"] or "0", reverse=True):
        keys = {row["url"].split("#")[0].rstrip("/"), fold(row["title"])}
        if row["title"] and not keys & seen:
            seen |= keys
            out.append(row)
    return out[:limit]


# ------------------------------------------------------------------ the institution's own pages
_ROBOTS: dict[str, tuple[float, RobotFileParser]] = {}


async def _allowed(url: str) -> bool:
    """robots.txt of the site; a site without one (or with an unreachable one) allows reading."""
    from .org_assets import public_client
    parts = urlsplit(url)
    root = f"{parts.scheme}://{parts.netloc}"
    saved = _ROBOTS.get(root)
    if not saved or time.time() - saved[0] > 86400:
        rules = RobotFileParser()
        try:
            async with public_client(timeout=6, follow_redirects=True, headers={"User-Agent": USER_AGENT}) as client:
                r = await client.get(f"{root}/robots.txt")
            rules.parse(r.text.splitlines() if r.status_code == 200 and "<html" not in r.text[:500].lower() else [])
        except (httpx.HTTPError, ValueError, OSError):
            rules.parse([])
        saved = _ROBOTS[root] = (time.time(), rules)
    return saved[1].can_fetch("*", url)


async def _page(url: str):
    from .net import fetch_smart
    if not await _allowed(url):
        return None
    try:
        page = await asyncio.wait_for(fetch_smart(url, allow_stealth=False), 20)
    except Exception as exc:  # noqa: BLE001 — one unreadable page must not stop the others
        logger.info("Haber sayfası okunamadı (%s).", type(exc).__name__)
        return None
    return page if page and page.status < 400 and page.html else None


def _anchors(page, domain: str) -> list[tuple]:
    out = []
    for a in page.selector.css("a[href]"):
        href = (a.attrib.get("href") or "").strip()
        if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
            continue
        url = urljoin(page.url, href).split("#")[0]
        if url.startswith(("https://", "http://")) and registrable(urlsplit(url).hostname or "") == domain:
            out.append((url, a))
    return out


def _listings(anchors: list[tuple], home: str) -> list[str]:
    """Addresses of the pages that list the news: the last part of the path (or the host) is the word for news itself."""
    ranked = {}
    for url, a in anchors:
        parts = urlsplit(url)
        path = parts.path.strip("/").lower()
        last, host = path.rsplit("/", 1)[-1], (parts.hostname or "").split(".")[0]
        label = fold(clean(a.get_all_text(separator=" ")) or a.attrib.get("title", ""))
        if _SKIP.search(url) or url.rstrip("/") == home.rstrip("/"):
            continue
        named = _NEWS.search(last) and last.count("-") <= 2 and not re.search(r"\d{3,}", last)
        hosted = _NEWS.search(host) and path.count("/") == 0 and len(path) <= 3
        labelled = len(label) <= 40 and _ALL.search(label)
        if named or hosted or labelled:
            key = last if named else host if hosted else label
            rank = next((r for word, r in _RANK if word in key), 6)
            ranked[url] = min(ranked.get(url, 99), rank * 10 + path.count("/"))
    return sorted(ranked, key=ranked.get)


# "Haber 10 Ekim 2026 Title": the card's own label and date in front of the headline
_LABEL = re.compile(r"^(?:(?:haberler|haber|duyuru|news)\s+)?(?:\d{1,2}[ .]+(?:\d{1,2}|[^\W\d]{3,9})[ .]+20\d{2}\s+)", re.I)


def _is_story(url: str) -> bool:
    path = urlsplit(url).path.strip("/")
    last = path.rsplit("/", 1)[-1]
    if _SKIP.search(url) or not path:
        return False
    return last.count("-") >= 3 or bool(re.search(r"(?:haber|news|duyuru|press|announce|basin)[^/]*/.*\w", path, re.I)) or \
        bool(re.search(r"(?:haber|news|duyuru)\w*[-_/=]?\d+|[?&](?:id|haberid|newsid)=\d+", url, re.I))


def _story_date(url: str, a) -> str:
    """Date in the address, else in the smallest box around the link that still belongs to this story alone."""
    if when := parse_date(urlsplit(url).path):
        return when
    node = a
    for _ in range(5):
        for stamp in node.css("time[datetime]"):
            if when := parse_date(stamp.attrib.get("datetime", "")):
                return when
        if when := parse_date(node.get_all_text(separator=" ")[:600]):
            return when
        node = node.parent
        if node is None or len({x.attrib.get("href") for x in node.css("a[href]") if len(clean(x.get_all_text(separator=" "))) > 20}) > 1:
            return ""
    return ""


def _stories(anchors: list[tuple], news_only: bool) -> list[dict]:
    out = []
    for url, a in anchors:
        if not _is_story(url) or (news_only and not _NEWS.search(url)):
            continue
        heads = a.css("h1,h2,h3,h4,h5,h6,[class*=title],[class*=baslik]")
        title = clean(heads[0].get_all_text(separator=" ")) if heads else ""
        title = title or clean(a.get_all_text(separator=" ")) or clean(a.attrib.get("title", ""))
        title = _LABEL.sub("", title)
        if len(title) < 20 or len(title.split()) < 3 or len(title) > 320 or _ALL.search(fold(title)):
            continue
        out.append(_item(title, url, _story_date(url, a)))
    return out


def _feed(xml: str, domain: str) -> list[dict]:
    try:
        root = ET.fromstring(xml.strip().encode())
    except (ET.ParseError, ValueError):
        return []
    out = []
    for node in root.iter("item"):
        title, url = clean(node.findtext("title") or ""), (node.findtext("link") or "").strip()
        if not title or registrable(urlsplit(url).hostname or "") != domain:
            continue
        try:
            when = parsedate_to_datetime(node.findtext("pubDate") or "").date().isoformat()
        except (TypeError, ValueError):
            when = ""
        out.append(_item(title, url, when))
    return out


async def _wp_feed(url: str, domain: str) -> list[dict]:
    from .org_assets import public_client
    feed = url.split("?")[0].rstrip("/") + "/feed/"
    if not await _allowed(feed):
        return []
    try:
        async with public_client(timeout=10, follow_redirects=True, headers={"User-Agent": USER_AGENT}) as client:
            r = await client.get(feed)
    except (httpx.HTTPError, ValueError, OSError):
        return []
    return _feed(r.text, domain) if r.status_code == 200 and "<rss" in r.text[:600] else []


async def own_news(website: str) -> list[dict]:
    """Headlines on the institution's own site. Raises when the site cannot be read."""
    if not website:
        return []
    website = website if "://" in website else f"https://{website}"
    domain = registrable(urlsplit(website).hostname or "")
    base = f"{urlsplit(website).scheme}://{urlsplit(website).netloc}"
    pages = [p for p in await asyncio.gather(_page(website), _page(f"{base}/tr")) if p]
    if not pages:
        raise RuntimeError("Kurumun sitesi okunamadı")
    anchors = [x for p in pages for x in _anchors(p, domain)]
    lists = _listings(anchors, website)
    # Exam programmes and tenders would bury the news: notice boards are read only when there is no news list.
    lists = ([u for u in lists if not _NOTICE.search(u)] or lists)[:3] or [f"{base}/haberler", f"{base}/tr/haberler", f"{base}/news"]
    rows = _stories(anchors, news_only=True)

    async def read(url: str) -> list[dict]:
        page = await _page(url)
        if not page:
            return []
        fed = await _wp_feed(url, domain) if "wp-content" in page.html else []
        links = _anchors(page, domain)
        found = fed or _stories(links, news_only=False)
        if len(found) < 3:  # a media centre that only links to the real list
            deeper = [u for u in _listings(links, website) if u not in lists][:1]
            for u in deeper:
                if inner := await _page(u):
                    found += _stories(_anchors(inner, domain), news_only=False)
        return found
    for found in await asyncio.gather(*(read(u) for u in lists)):
        rows += found
    stories = [r for r in rows if not _NOTICE.search(r["url"])]
    return _tidy(stories if len(stories) >= 3 else rows)


# ------------------------------------------------------------------ press
def _phrase(name: str, text: str) -> bool:
    return bool(name) and f" {fold(name)} " in f" {fold(text)} "


async def _serper(query: str, world: bool, pages: int = 2) -> list[dict]:
    """Plain words only: the free plan refuses quotation marks, OR and longer pages (HTTP 400)."""
    from . import websearch
    key = websearch._keys()["serper_key"]
    if not key:
        raise RuntimeError("anahtarı yok")
    place = {"gl": "us", "hl": "en"} if world else {"gl": "tr", "hl": "tr"}

    async def read(client, page: int) -> list[dict]:
        r = await client.post("https://google.serper.dev/news", headers={"X-API-KEY": key, "Content-Type": "application/json"},
                              json={"q": query, **place, **({"page": page} if page > 1 else {})})
        if r.status_code >= 400:
            raise RuntimeError(f"HTTP {r.status_code}")
        return [x for x in r.json().get("news") or [] if isinstance(x, dict)]
    async with httpx.AsyncClient(timeout=12) as client:
        first, *more = await asyncio.gather(*(read(client, n + 1) for n in range(pages)), return_exceptions=True)
    if isinstance(first, BaseException):
        raise first
    found = first + [x for page in more if isinstance(page, list) for x in page]
    return [{**_item(x.get("title", ""), x.get("link", ""), parse_date(x.get("date", "")), clean(x.get("source", ""))),
             "snippet": clean(x.get("snippet", ""))} for x in found if str(x.get("link", "")).startswith("http")]


_GDELT_LOCK = asyncio.Lock()
_GDELT_NEXT = 0.0


async def _gdelt(query: str, world: bool) -> list[dict]:
    """GDELT asks for at most one request every five seconds; requests wait in line, a refusal is not retried."""
    global _GDELT_NEXT
    async with _GDELT_LOCK:
        await asyncio.sleep(max(0.0, _GDELT_NEXT - time.monotonic()))
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                r = await client.get("https://api.gdeltproject.org/api/v2/doc/doc", params={
                    "query": f"{query} {'-' if world else ''}sourcelang:turkish", "mode": "artlist", "format": "json",
                    "maxrecords": 30, "timespan": "3months", "sort": "datedesc"})
        finally:
            _GDELT_NEXT = time.monotonic() + 6
    if r.status_code != 200 or not r.text.lstrip().startswith("{"):
        raise RuntimeError(f"HTTP {r.status_code}")
    return [_item(x.get("title", ""), x.get("url", ""), parse_date(re.sub(r"^(\d{4})(\d\d)(\d\d).*", r"\1-\2-\3", x.get("seendate", ""))), x.get("domain", ""))
            | {"fulltext": True} for x in r.json().get("articles") or []]


async def _press(names: list[str], world: bool, with_any: list[str] | None = None, skip_domain: str = "") -> list[dict]:
    """Stories naming one of `names` (and, for a person, one of the institution names). Raises when no source answered."""
    either = lambda values: " OR ".join(f'"{v}"' for v in values)  # noqa: E731
    query = " ".join([names[-1] if with_any else names[0], *(with_any or [])[-1:]])
    gdelt = " ".join(f"({either(v)})" if len(v) > 1 else either(v) for v in (names, with_any or []) if v)
    rows, failed = None, []
    for label, call in (("Serper", _serper(query, world, 1 if with_any else 2)), ("GDELT", _gdelt(gdelt, world))):
        if rows is not None:
            call.close()
            continue
        try:
            rows = await call
        except Exception as exc:  # noqa: BLE001 — the next source is tried
            failed.append(f"{label} {type(exc).__name__ if not isinstance(exc, RuntimeError) else exc}")
    if rows is None:
        raise RuntimeError("Haber araması yanıt vermedi (" + ", ".join(failed) + ")")
    out = []
    for row in rows:
        text = f"{row['title']} {row.get('snippet', '')}"
        if registrable(urlsplit(row["url"]).hostname or "") == skip_domain and skip_domain:
            continue
        if world and detect_language(row["title"])[0] == "tr":
            continue
        row["_named"] = any(_phrase(n, text) for n in names)
        row["_placed"] = not with_any or any(_phrase(n, text) for n in with_any)
        if row["_named"] or row.get("fulltext") or with_any:
            out.append(row)
    if with_any:
        out = await _same_person(out[:15], names, with_any)
    return _tidy([{k: r[k] for k in ("title", "url", "date", "source")} for r in out])


async def _same_person(rows: list[dict], names: list[str], places: list[str]) -> list[dict]:
    """Namesakes: a story stays only when the person's name and the institution are both in it; the story is opened to check."""
    gate = asyncio.Semaphore(5)

    async def check(row: dict) -> bool:
        if row["_named"] and row["_placed"] or row.get("fulltext"):
            return True
        async with gate:
            page = await _page(row["url"])
        text = page.selector.get_all_text(separator=" ", ignore_tags=("script", "style", "nav", "footer")) if page else ""
        return any(_phrase(n, text) for n in names) and any(_phrase(n, text) for n in places)
    keep = await asyncio.gather(*(check(r) for r in rows))
    return [r for r, ok in zip(rows, keep) if ok]


# ------------------------------------------------------------------ saved copy + the three pages
_RUNNING: dict[str, asyncio.Task] = {}


def _path(key: str) -> Path:
    return DIR / f"{re.sub(r'[^a-z0-9-]', '', key.lower())[:120]}.json"


def _saved(path: Path) -> dict:
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
        return {**saved["data"], "checked_at": saved["ts"]}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


async def _collect(key: str, refresh: bool, build) -> dict:
    path = _path(key)
    await asyncio.to_thread(shared_cache.local, path)
    old = _saved(path)
    if old and not refresh and time.time() - old["checked_at"] < (RETRY if old.get("errors") else TTL):
        return old
    if key not in _RUNNING:
        async def run() -> dict:
            jobs = await build()
            values = await asyncio.gather(*(asyncio.wait_for(jobs[p], 60) for p in PARTS), return_exceptions=True)
            data = {"errors": []}
            for part, value in zip(PARTS, values):
                if isinstance(value, BaseException):
                    logger.warning("Haber bölümü alınamadı (%s, %s): %s", key, part, type(value).__name__)
                    data["errors"].append(part)
                    data[part] = old.get(part) or []
                else:
                    data[part] = value
            return shared_cache.save_record(path, data)
        task = _RUNNING[key] = asyncio.create_task(run())
        task.add_done_callback(lambda _: _RUNNING.pop(key, None))
    return await asyncio.shield(_RUNNING[key])


async def _nothing() -> list[dict]:
    return []


async def for_firm(fid: str, refresh: bool = False) -> dict | None:
    from . import firm_facts, firms
    group = firms._groups().get(fid)
    if not group:
        return None

    async def build() -> dict:
        info = await firm_facts.facts(fid) or {}
        site = (info.get("identity") or {}).get("website") or (info.get("local") or {}).get("website") or ""
        # The brand and its longest other name; short abbreviations ("tai") mean other things in the press.
        others = sorted((n for n in firms._names(group)[1:] if len(n) > 6 and fold(n) != fold(group["name"])), key=len)
        names = [group["name"], *[tr_title(n.title()) for n in others[:1]]]
        domain = registrable(urlsplit(site if "://" in site else f"https://{site}").hostname or "") if site else ""
        return {"own": own_news(site), "tr": _press(names, False, skip_domain=domain), "world": _press(names, True, skip_domain=domain)}
    return await _collect(f"firm-{fid}", refresh, build)


async def _university_names(uid: str) -> tuple[list[str], str]:
    from . import uni_facts
    info = await uni_facts.facts(uid, scan_staff=False) or {}
    name, english = tr_title(info.get("name", "")), (info.get("research") or {}).get("name", "")
    names = [n for n in (name, english) if n]
    return list({fold(n): n for n in names}.values()), (info.get("identity") or {}).get("website", "")


async def for_university(uid: str, refresh: bool = False) -> dict | None:
    from . import hogwarts, yokdir
    if not await yokdir._university(uid):
        return None

    async def build() -> dict:
        names, site = await _university_names(uid)
        if uid == hogwarts.UNI_ID or not names:
            return {p: _nothing() for p in PARTS}
        domain = registrable(urlsplit(site).hostname or "") if site else ""
        return {"own": own_news(site), "tr": _press(names[:1], False, skip_domain=domain), "world": _press(names, True, skip_domain=domain)}
    return await _collect(f"uni-{uid}", refresh, build)


async def for_person(jid: str, profile: dict, refresh: bool = False) -> dict:
    """An academic: stories must carry both the name and the university. Saved on this computer only."""
    from . import history, hogwarts, yokdir
    institution = ((profile.get("yok") or {}).get("path") or [""])[0] or profile.get("institution") or ""
    uid = yokdir.uni_id(institution) if institution else ""

    async def build() -> dict:
        words = strip_titles(profile.get("name") or "").split()
        if len(words) < 2 or not institution or jid == hogwarts.JOB_ID:
            return {p: _nothing() for p in PARTS}
        names = list(dict.fromkeys([" ".join(words), f"{words[0]} {words[-1]}"]))
        known = bool(await yokdir._university(uid))
        places = (await _university_names(uid))[0] if known else []
        places = places or [tr_title(institution)]

        async def own() -> list[dict]:
            data = await for_university(uid, refresh) if known else None
            return [r for r in (data or {}).get("own") or [] if any(_phrase(n, r["title"]) for n in names)]
        return {"own": own(), "tr": _press(names, False, places[:1]), "world": _press(names, True, places)}
    key = history.profile_key((profile.get("links") or {}).get("yok")) or jid
    return await _collect(f"person-{key}", refresh, build)


# ------------------------------------------------------------------ one story, for the dialog
_PREVIEWS: dict[str, dict] = {}


def _listed(url: str) -> bool:
    """Only addresses that a saved news list holds may be opened through this server."""
    for path in DIR.glob("*.json"):
        saved = _saved(path)
        if any(row.get("url") == url for part in PARTS for row in saved.get(part) or []):
            return True
    return False


async def preview(url: str) -> dict | None:
    """What the publisher offers for link previews: its own short summary, picture and date. The story itself is not copied."""
    from .org_assets import public_url
    if url in _PREVIEWS:
        return _PREVIEWS[url]
    if not await asyncio.to_thread(_listed, url) or not await public_url(url):
        return None
    page = await _page(url)
    if not page:
        return {"read": False, "summary": "", "image": "", "date": "", "author": ""}
    meta = {}
    for node in page.selector.css("meta[content]"):
        key = (node.attrib.get("property") or node.attrib.get("name") or node.attrib.get("itemprop") or "").lower()
        meta.setdefault(key, clean(node.attrib.get("content", "")))

    def first(*keys: str) -> str:
        return next((meta[k] for k in keys if meta.get(k)), "")
    summary = first("og:description", "twitter:description", "description")
    title = first("og:title", "twitter:title")
    if fold(summary) == fold(title) or len(summary) < 25:
        summary = ""
    if len(summary) > 420:
        summary = summary[:420].rsplit(" ", 1)[0] + "…"
    image = urljoin(page.url, first("og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"))
    if not image.startswith("https://") or image.rstrip("/") == page.url.rstrip("/") or re.search(r"logo|default|placeholder|favicon", image, re.I):
        image = ""  # a site logo is not the picture of the story
    author = first("article:author", "author")
    out = {"read": True, "summary": summary, "image": image,
           "date": parse_date(first("article:published_time", "datepublished", "publishdate", "date")),
           "author": "" if author.startswith("http") or len(author) > 80 else author}
    if len(_PREVIEWS) > 500:
        _PREVIEWS.clear()
    _PREVIEWS[url] = out
    return out
