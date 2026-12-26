"""News about a university, a company or an academic: the institution's own news pages, the Turkish press and the world press.

Only the headline, date, publisher and link are kept, never the text of the story. Press search: Serper (when a key is
saved), then GDELT's open archive. The institution's own pages are read directly. A part that cannot be read keeps its
saved copy, so one failing source never empties the page.
"""
from __future__ import annotations

import asyncio
import itertools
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
LIMIT = 50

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


async def _page(url: str, seconds: int = 20):
    from .net import fetch_smart
    if not await _allowed(url):
        return None
    try:
        page = await asyncio.wait_for(fetch_smart(url, allow_stealth=False), seconds)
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


_SERPER_GATE = asyncio.Semaphore(4)  # the free plan answers a handful of searches a second and refuses the rest


async def _serper(query: str, world: bool, pages: int = 2, kind: str = "news") -> list[dict]:
    """Plain words only: the free plan refuses quotation marks, OR and longer pages (HTTP 400)."""
    from . import websearch
    key = websearch._keys()["serper_key"]
    if not key:
        raise RuntimeError("anahtarı yok")
    place = {"gl": "us", "hl": "en"} if world else {"gl": "tr", "hl": "tr"}

    async def read(client, page: int) -> list[dict]:
        for attempt in range(3):
            async with _SERPER_GATE:
                r = await client.post(f"https://google.serper.dev/{kind}", headers={"X-API-KEY": key, "Content-Type": "application/json"},
                                      json={"q": query, **place, **({"page": page} if page > 1 else {})})
            if r.status_code != 429 or attempt == 2:
                break
            await asyncio.sleep(1 + attempt)
        if r.status_code >= 400:
            raise RuntimeError(f"HTTP {r.status_code}")
        return [x for x in r.json().get("news" if kind == "news" else "organic") or [] if isinstance(x, dict)]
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


async def _press(names: list[str], world: bool, skip_domain: str = "") -> list[dict]:
    """Stories about an institution. Raises when no source answered."""
    either = f'"{names[0]}"' if len(names) == 1 else "(" + " OR ".join(f'"{n}"' for n in names) + ")"
    rows, failed = None, []
    for label, search in (("Serper", lambda: _serper(names[0], world)), ("GDELT", lambda: _gdelt(either, world))):
        try:
            rows = await search()
            break
        except Exception as exc:  # noqa: BLE001 — the next source is tried
            failed.append(f"{label} {exc if isinstance(exc, RuntimeError) else type(exc).__name__}")
    if rows is None:
        raise RuntimeError("Haber araması yanıt vermedi (" + ", ".join(failed) + ")")
    out = []
    for row in rows:
        if skip_domain and registrable(urlsplit(row["url"]).hostname or "") == skip_domain:
            continue
        if world and detect_language(row["title"])[0] == "tr":
            continue
        if row.get("fulltext") or any(_phrase(n, f"{row['title']} {row.get('snippet', '')}") for n in names):
            out.append(row)
    return _tidy(_plain(out))


def _plain(rows: list[dict]) -> list[dict]:
    return [{k: r[k] for k in ("title", "url", "date", "source")} for r in rows]


# ------------------------------------------------------------------ an academic
# Pages that are not news: social networks, forums, contact sellers, publication indexes.
_NOT_NEWS = re.compile(r"(?:^|\.)(?:linkedin|instagram|facebook|twitter|x|youtube|tiktok|threads|pinterest|eksisozluk|rocketreach|zoominfo|signalhire|"
                       r"researchgate|academia|semanticscholar|google|wikipedia|dergipark|yok\.gov|orcid|sciencedirect|springer|ieee|mdpi|"
                       r"doktortakvimi|kitapyurdu|amazon|hepsiburada|trendyol)\.", re.I)
_COMPANY_TAIL = re.compile(r"\b(?:a\.?\s?ş\.?|ltd\.?|şti\.?|inc\.?|gmbh|san\.?|tic\.?|limited şirketi|anonim şirketi)(?=\W|$).*", re.I)
_COMMON_CAPS = {"tubitak", "turkiye", "ankara", "istanbul", "izmir", "proje", "projesi", "teydeb", "ardeb", "bilimsel", "arastirma", "universitesi",
                "yazilim", "sistem", "sistemi", "horizon", "erasmus", "avrupa", "teknoloji"}


def _name_forms(name: str) -> list[str]:
    """How the press writes a name: "Murat Ali Yülek" is also "Murat Yülek", "Ali Yülek" and "Murat A. Yülek"."""
    words = name.split()
    if len(words) < 3:
        return [name]
    *given, last = words
    forms = [name, f"{given[0]} {last}"]
    forms += [" ".join([*some, last]) for n in range(len(given) - 1, 0, -1) for some in itertools.combinations(given, n)]
    forms.append(" ".join([given[0], *(g[0] for g in given[1:]), last]))
    forms.append(" ".join([*(f"{g[0]}." for g in given[:-1]), given[-1], last]))  # "B. Gökhan Topal"
    return list(dict.fromkeys(forms))


# "Yülek'in “Ulusların Yükselişi” adlı kitabı": a title in quotation marks next to the word for book
_QUOTED = r"[“\"«‘']([^“”\"«»‘’'\n]{6,90})[”\"»’']"
_BOOK_WORD = r"(?:kitap|kitab|eser|book)"
_BOOK_IN_TEXT = re.compile(rf"{_QUOTED}[^.“”\"\n]{{0,45}}?\b{_BOOK_WORD}|\b{_BOOK_WORD}\w*[^.“”\"\n]{{0,45}}?{_QUOTED}", re.I)


def _book_names(title: str) -> list[str]:
    """The whole title and its part before the subtitle; one-word titles ("Singapur") prove nothing."""
    whole = clean(title).strip(" .“”\"'")
    main = re.split(r"\s*[:.–—(]\s*", whole)[0]
    return [t for t in dict.fromkeys((whole, main)) if len(t) >= 10 and len(fold(t).split()) >= 2]


class _Ties:
    """What connects a story to this person and not to a namesake: universities, workplaces, projects and books."""

    def __init__(self, profile: dict, university_names: list[str], publications: list[dict] = ()):
        yok = profile.get("yok") or {}
        sections = yok.get("sections") or {}
        self.name = " ".join(strip_titles(profile.get("name") or "").split())
        self.universities = list(university_names)
        for row in [*(yok.get("career") or []), *(yok.get("education") or [])]:
            self.universities.append(tr_title(row.get("place") or ""))
        self.workplaces = []
        for row in sections.get("experience") or []:
            place = str(row.get("place") or row.get("title") or "").split(",")[0]
            place = _COMPANY_TAIL.sub("", place).strip(" .-–")
            place = re.sub(r"(?i)(?<=\w)\s+teknoloji geliştirme bölgesi.*$", "", place)  # "Ostim Teknopark Teknoloji Geliştirme Bölgesi Yönetici"
            # "SDT- Uzay ve Savunma Teknolojileri": the press uses the short name in front
            short = re.split(r"\s*[-–(/]\s*", place)[0].strip()
            self.workplaces += [x for x in (short, place) if len(x) >= 3]
        self.projects = [clean(row.get("title") or "") for row in [*(sections.get("projects") or []), *(yok.get("tr_projects") or [])]]
        self.projects = [re.sub(r"^[\dA-Z]*\d[\dA-Z]*\s*-\s*", "", t) for t in self.projects if len(t) >= 12]
        own = set(fold(self.name).split())
        # Project names written in capitals ("MİLGEM", "GENESIS") in the project titles
        caps = [w for t in self.projects if not t.isupper() for w in re.findall(r"\b[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ0-9-]{4,}\b", t)]
        self.codes = [w for w in caps if fold(w) not in _COMMON_CAPS | own]
        self.books = [name for row in publications if row.get("type") == "book" or
                      row.get("type") != "book-chapter" and "Bilimsel Kitap" in (row.get("labels") or [])
                      for name in _book_names(row.get("title") or "")]
        for key in ("universities", "workplaces", "projects", "codes", "books"):
            first: dict[str, str] = {}
            for value in getattr(self, key):
                if fold(value):
                    first.setdefault(fold(value), value)
            setattr(self, key, list(first.values()))
        self.known_as = university_names

        self.forms = _name_forms(self.name)
        self.short = self.forms[1] if len(self.forms) > 1 else self.name
        if len(self.forms) > 1:
            # Somebody with two first names goes by one of them; the e-mail address (gokhan.topal@…) tells which.
            mail = set(re.split(r"[^a-z]+", str(yok.get("email") or profile.get("email") or "").split("@")[0].lower()))
            self.short = next((f for f in self.forms[1:] if len(f.split()) == 2 and set(fold(f).split()) <= mail), self.short)
        # The university's own company or office: "OSTİMTech", "OSTİM Teknopark"
        brands = {fold(n).split()[0] for n in university_names if len(fold(n).split()[0]) >= 4}
        self.brand = re.compile(rf" (?:{'|'.join(map(re.escape, brands))}) ?(?:tech|tto|teknopark|teknokent|teknoloji transfer) ") if brands else None

    def _former_surname(self, text: str) -> bool:
        """"Rukiye Savran Kızıltepe" may appear as "Rukiye Savran"; "Murat Ali Kaya" is somebody else, so no surname may follow."""
        words = self.name.split()
        if len(words) != 3:
            return False
        first, second, last = map(fold, words)
        found = re.findall(r"\w+|[^\w\s]", text)
        return any(fold(a) == first and fold(b) == second and (fold(c) == last or not c[:1].isupper())
                   for a, b, c in zip(found, found[1:], [*found[2:], "."]))

    def named(self, text: str) -> bool:
        return any(_phrase(form, text) for form in self.forms) or self._former_surname(text)

    def about(self, text: str) -> bool:
        """The person and a tie are both in the text; for a shortened name the tie must stand near it."""
        if _phrase(self.name, text):
            return self.tied(text)
        if len(self.forms) == 1 or not self.named(text):
            return False
        if self._former_surname(text):
            return self.tied(text)
        plain = f" {fold(text)} "
        for form in self.forms[1:]:
            for m in re.finditer(re.escape(f" {fold(form)} "), plain):
                if self.tied(plain[max(0, m.start() - 1500):m.end() + 1500]):
                    return True
        return False

    def learn_books(self, text: str) -> None:
        """Books missing from the record (a translation, a new edition), read from a story that is surely about this person."""
        for m in _BOOK_IN_TEXT.finditer(text):
            if self.named(text[max(0, m.start() - 160):m.end() + 160]):
                known = {fold(b) for b in self.books}
                self.books += [b for b in _book_names(m[1] or m[2]) if fold(b) not in known]

    def tied(self, text: str) -> bool:
        if any(_phrase(p, text) for p in (*self.universities, *self.workplaces, *self.codes, *self.books)):
            return True
        if self.brand and self.brand.search(f" {fold(text)} "):
            return True
        words = set(fold(text).split())
        for title in self.projects:
            parts = {w for w in fold(title).split() if len(w) > 3}
            if len(parts) >= 4 and len(parts & words) >= max(4, round(len(parts) * 0.8)):
                return True
        return False


_NEWS_PATH = re.compile(r"/(?:haber|news|duyuru|gundem|guncel|basin|etkinlik)[\w-]*/", re.I)


def _page_date(selector) -> str:
    """The date a story gives itself: its meta tags, else the first date written in the text."""
    for node in selector.css("meta[content]"):
        key = (node.attrib.get("property") or node.attrib.get("name") or node.attrib.get("itemprop") or "").lower()
        if key in {"article:published_time", "datepublished", "date", "publishdate", "dc.date"} and (found := parse_date(node.attrib["content"])):
            return found
    body = selector.css("article") or selector.css("main") or selector.css("body")
    text = body[0].get_all_text(separator=" ", ignore_tags=("script", "style", "nav", "header", "footer")) if body else ""
    m = re.search(r"\b\d{1,2}[./]\d{1,2}[./]20\d\d\b|\b\d{1,2}\s+(?:Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)\s+20\d\d\b", text[:4000], re.I)
    return parse_date(m[0]) if m else ""


async def _person_press(ties: _Ties, world: bool, own_site: str = "", found_own: list[dict] | None = None) -> list[dict]:
    """News search for recent stories, web search for older ones that the news search no longer lists.
    Stories of the university's own site that come up are put in `found_own`."""
    word, name = ("news", ties.short) if world else ("haber", ties.short)
    university = (ties.known_as[-1:] if world else ties.known_as[:1]) or ties.universities[:1]
    former = [u for u in ties.universities if u not in ties.known_as and fold(u) not in {fold(x) for x in university}]
    firms = [w for i, w in enumerate(ties.workplaces) if not any(fold(v) in fold(w) for v in ties.workplaces[:i])]
    searches = [("news", name), ("news", " ".join([name, *university])), ("organic", " ".join([name, *university, word]))]
    searches += [("organic", f"{name} {firm} {word}") for firm in firms[:1 if world else 3]]
    if not world:
        searches += [("organic", f"{name} {u} {word}") for u in former[:2]]
        searches += [("organic", f"{name} {' '.join(t.split()[:6])} {word}") for t in (ties.codes or ties.projects)[:2]]
    searches.append(("organic", f"{name} {'book' if world else 'kitabı'}"))
    if ties.short != ties.name:
        searches += [("news", ties.name), ("organic", " ".join([ties.name, word]))]
        if not world:
            searches.append(("news", ties.forms[-1]))
    if ties.known_as and not world:
        searches.append(("news", f"{name} {ties.known_as[0].split()[0]}"))  # "Gökhan Topal OSTİM"
    searches = list(dict.fromkeys(searches))
    answers = await asyncio.gather(*(_serper(q, world, 1, "news" if kind == "news" else "search") for kind, q in searches), return_exceptions=True)
    rows = [row for answer in answers if isinstance(answer, list) for row in answer]
    if all(isinstance(a, BaseException) for a in answers):
        try:
            rows = await _gdelt(f'"{name}"', world)
        except Exception:  # noqa: BLE001
            raise RuntimeError("Haber araması yanıt vermedi") from None
    seen, picked = set(), []
    for row in rows:
        host, key = urlsplit(row["url"]).hostname or "", row["url"].split("#")[0].rstrip("/")
        if key in seen or not row["date"] and not _NEWS_PATH.search(urlsplit(row["url"]).path) or _NOT_NEWS.search(host) or re.search(r"^/?$|/(?:author|yazar|yazarlar)/|/article/view/|\.pdf$", urlsplit(row["url"]).path):
            continue
        if world and detect_language(row["title"])[0] == "tr":
            continue
        seen.add(key)
        picked.append(row)
    # Stories whose headline or excerpt already names the person are opened first.
    picked.sort(key=lambda r: not ties.named(f"{r['title']} {r.get('snippet', '')}"))
    gate = asyncio.Semaphore(8)

    texts: dict[str, str] = {}

    async def check(row: dict) -> bool:
        text = texts[row["url"]] = f"{row['title']} {row.get('snippet', '')}"
        if row["date"] and ties.about(text):
            return True
        async with gate:
            page = await _page(row["url"], 10)
        if page and not row["date"]:
            row["date"] = _page_date(page.selector)
        if page:
            text += " " + page.selector.get_all_text(separator=" ", ignore_tags=("script", "style", "nav", "footer"))
        texts[row["url"]] = text
        return ties.about(text)
    # Pages without a date come after the dated stories and never take their place
    picked = [r for r in picked if r["date"]][:45] + [r for r in picked if not r["date"]][:12]
    keep = await asyncio.gather(*(check(r) for r in picked))
    # Second look: books named in the accepted stories settle the ones that mention nothing but the book.
    for row, ok in zip(picked, keep):
        if ok:
            ties.learn_books(texts[row["url"]])
    keep = [ok or ties.about(texts[r["url"]]) for r, ok in zip(picked, keep)]
    rows = [r for r, ok in zip(picked, keep) if ok and r["date"]]
    mine = [r for r in rows if own_site and registrable(urlsplit(r["url"]).hostname or "") == own_site]
    if found_own is not None:
        found_own += _plain(mine)
    return _tidy(_plain([r for r in rows if r not in mine]))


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
    if old and not refresh and key not in _RUNNING and time.time() - old["checked_at"] < (RETRY if old.get("errors") else TTL):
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
                else:  # searches answer a little differently every time: a story found once stays in the list
                    data[part] = _tidy(value + (old.get(part) or []))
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


async def for_person(jid: str, profile: dict, refresh: bool = False, publications: list[dict] = ()) -> dict:
    """An academic: a story must carry the name and one of the person's universities, workplaces, projects or books."""
    from . import history, hogwarts, yokdir
    institution = ((profile.get("yok") or {}).get("path") or [""])[0] or profile.get("institution") or ""
    uid = yokdir.uni_id(institution) if institution else ""

    async def build() -> dict:
        known = bool(uid and await yokdir._university(uid))
        places, site = await _university_names(uid) if known else ([], "")
        ties = _Ties(profile, places or ([tr_title(institution)] if institution else []), publications)
        if len(ties.name.split()) < 2 or jid == hogwarts.JOB_ID:
            return {p: _nothing() for p in PARTS}

        domain = registrable(urlsplit(site).hostname or "") if site else ""
        on_site: list[dict] = []
        press = asyncio.create_task(_person_press(ties, False, domain, on_site))

        async def own() -> list[dict]:
            data = await for_university(uid, refresh) if known else None
            rows = [r for r in (data or {}).get("own") or [] if ties.named(r["title"])]
            await asyncio.wait([press], timeout=50)  # the search also brings stories of the university's site that name the person inside
            return _tidy(rows + on_site)
        return {"own": own(), "tr": asyncio.shield(press), "world": _person_press(ties, True)}
    key = history.profile_key((profile.get("links") or {}).get("yok")) or jid
    return await _collect(f"person-v4-{key}", refresh, build)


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
