"""A person's page on the university site, recognised by identity and never by name alone.

A page belongs to the person when it carries their YÖK id, their institutional e-mail or their ORCID. Names only decide
which staff pages are opened first, because sites shorten or spell names differently from YÖK."""
from __future__ import annotations

import asyncio
import re
from html import unescape
from urllib.parse import unquote, urlparse

from .discover import Profile
from .net import fetch_smart
from .text import name_score

_YOK_ID = re.compile(r"akademik\.yok\.gov\.tr/[^\"'\s<>]*?author(?:Guid)?Id=([0-9A-Fa-f]{16})", re.I)
_ORCID = re.compile(r"orcid\.org/(\d{4}-\d{4}-\d{4}-\d{3}[\dXx])", re.I)
MAX_PAGES, BATCH = 40, 2  # small sites drop connections when more pages are opened at once
_FOUND: dict[str, str] = {}
_RUNNING: dict[str, asyncio.Task] = {}


def person_id(profile: Profile) -> str:
    m = re.search(r"author(?:Guid)?Id=([0-9A-Fa-f]{16})", profile.links.get("yok", "") or "")
    return m[1].upper() if m else ""


def belongs(html: str, profile: Profile) -> bool:
    """True when the page carries this person's identifier and nobody else's (a staff list carries many)."""
    text = unquote(unescape(html or ""))
    guid, orcid = person_id(profile), (profile.links.get("orcid") or "").upper()
    ids = {x.upper() for x in _YOK_ID.findall(text)}
    if guid and ids:
        return ids == {guid}
    orcids = {x.upper() for x in _ORCID.findall(text)}
    if orcid and orcids:
        return orcids == {orcid}
    email = str((profile.yok or {}).get("email") or "").strip().lower()
    if "@" not in email:
        return False
    domain = re.escape(email.split("@", 1)[1])
    same_domain = {x.lower() for x in re.findall(rf"[\w.+-]+@{domain}", text, re.I)}
    return email in same_domain and len(same_domain) <= 3  # the person's own address beside general office addresses


async def _check(url: str, profile: Profile) -> str:
    page = None
    for pause in (0, 1.5):  # a refused connection is tried once more
        await asyncio.sleep(pause)
        try:
            page = await asyncio.wait_for(fetch_smart(url, allow_stealth=False), 20)
            break
        except Exception:  # noqa: BLE001
            continue
    if page is None:
        return ""
    return (page.url or url) if page.status < 400 and belongs(page.html, profile) else ""


async def verified(url: str, profile: Profile) -> bool:
    if not (url or "").startswith(("https://", "http://")) or "akademik.yok.gov.tr" in url:
        return False
    return bool(await _check(url, profile))


async def _search(profile: Profile) -> str:
    from . import directory, main, yokdir
    path = [x for x in (profile.yok or {}).get("path") or [] if x]
    if len(path) < 2:
        return ""
    deps = await main.university_site_departments(yokdir.uni_id(path[0]), path[1])
    rows = [d for d in deps.get("departments") or [] if d.get("url")]
    if len(path) > 2:
        rows.sort(key=lambda d: -main._unit_score(path[2], d["name"]))
    units = [d["url"] for d in rows[:1]] + [deps.get("faculty_url")] + [d["url"] for d in rows[1:]]
    seen: set[str] = set()
    name = profile.name or profile.query_name
    for unit in dict.fromkeys(u for u in units if u):
        try:
            people = await asyncio.wait_for(directory.site_people(unit), 40)
        except Exception:  # noqa: BLE001 — the next unit is tried
            continue
        people = sorted(people, key=lambda r: -name_score(name, r.get("name") or ""))
        urls = [u for r in people if (u := r.get("url") or "").startswith("http") and "akademik.yok.gov.tr" not in u
                and urlparse(u).path.strip("/") and u not in seen]
        urls = list(dict.fromkeys(urls))
        # The closest name is opened alone: it is nearly always the right page.
        for batch in [urls[:1]] + [urls[i:i + BATCH] for i in range(1, len(urls), BATCH)]:
            if len(seen) >= MAX_PAGES:
                return ""
            seen.update(batch)
            if hit := next((u for u in await asyncio.gather(*(_check(u, profile) for u in batch)) if u), ""):
                return hit
    return ""


async def find(profile: Profile, wait: float = 60) -> str:
    """Address of the person's own page, or "". Callers that ask for the same person share one search."""
    if await verified(profile.source_url, profile):
        return profile.source_url
    key = person_id(profile) or profile.links.get("orcid", "")
    if not key:
        return ""
    if key in _FOUND:
        return _FOUND[key]
    task = _RUNNING.get(key)
    if task is None:
        task = _RUNNING[key] = asyncio.create_task(asyncio.wait_for(_search(profile), 120))

        def done(t: asyncio.Task):
            _RUNNING.pop(key, None)
            if not t.cancelled() and t.exception() is None and t.result():
                _FOUND[key] = t.result()
        task.add_done_callback(done)
    try:
        return await asyncio.wait_for(asyncio.shield(task), wait)
    except Exception:  # noqa: BLE001 — not found in time; the search itself goes on for the other callers
        return ""


async def read(url: str, name: str, log) -> Profile:
    """What a verified page says about the person."""
    from .discover import _read_profile_page
    page = Profile(query_name=name, name=name)
    await _read_profile_page(page, url, name, log, {})
    page.found = True
    return page
