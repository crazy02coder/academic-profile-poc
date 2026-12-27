"""Portraits of people in lists: who the person is in YÖK, the portrait from YÖK, else from the university's own staff page.

A person is linked only by the same ORCID (with a shared surname) or by the exact same name in the same university when
YÖK has a single such person there; anything less certain stays without a portrait. Bytes are kept in data/yok-photos.
"""
from __future__ import annotations

import asyncio
import io
import json
import logging
import re
import time

from . import yokdir
from .config import ROOT, USER_AGENT
from .text import name_tokens

logger = logging.getLogger(__name__)
DIR = ROOT / "data" / "yok-photos"
NONE_TTL = 30 * 86400
RETRY = 600  # seconds before a source that did not answer is asked again
GUID = re.compile(r"[A-Za-z0-9-]{8,64}")
_INDEX: dict = {"at": 0.0, "mtime": 0.0, "guid": {}, "orcid": {}, "name": {}}
_LINK: dict[tuple, tuple[float, str]] = {}   # asked person -> (time, YÖK id or "")
_FAILED: dict[str, float] = {}
_WAITING: dict[str, dict[object, dict]] = {"yok": {}, "site": {}}
_TASKS: dict[str, asyncio.Task] = {}
_PAGES: dict[tuple, tuple[float, dict]] = {}


def stored(guid: str) -> bytes | None:
    """Kept portrait; b"" when the person is known to have none, None when it was not looked up yet."""
    try:
        return (DIR / f"{guid}.img").read_bytes()
    except OSError:
        pass
    try:
        return b"" if time.time() - (DIR / f"{guid}.none").stat().st_mtime < NONE_TTL else None
    except OSError:
        return None


def keep(guid: str, raw: bytes) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    (DIR / f"{guid}.{'img' if raw else 'none'}").write_bytes(raw)
    if raw:
        (DIR / f"{guid}.none").unlink(missing_ok=True)


def _bare(orcid) -> str:
    return str(orcid or "").rstrip("/").rsplit("/", 1)[-1].upper()


def _tokens(name: str) -> tuple:
    return tuple(sorted(name_tokens(name)))


def _index() -> dict:
    """Everybody in the staff lists and searches read from YÖK so far."""
    try:
        mtime = yokdir.DIR.stat().st_mtime
    except OSError:
        return _INDEX
    if _INDEX["guid"] and (mtime == _INDEX["mtime"] or time.time() - _INDEX["at"] < 60):
        return _INDEX
    guids, orcids, names = {}, {}, {}
    for kind in ("staff", "unistaff", "depstaff", "people2", "search2"):
        for path in yokdir.DIR.glob(f"{kind}-*.json"):
            try:
                rows = json.loads(path.read_text(encoding="utf-8")).get("data")
            except (OSError, ValueError, AttributeError):
                continue
            for p in rows if isinstance(rows, list) else []:
                guid = p.get("yok_id") if isinstance(p, dict) else ""
                if not guid or guid in guids:
                    continue
                guids[guid] = {k: p.get(k) or "" for k in ("name", "university", "faculty", "department", "orcid", "yok_id")}
                if p.get("orcid"):
                    orcids[_bare(p["orcid"])] = guid
                names.setdefault((_tokens(p.get("name") or ""), yokdir.uni_id(p.get("university") or "")), set()).add(guid)
    _INDEX.update(at=time.time(), mtime=mtime, guid=guids, orcid=orcids, name=names)
    return _INDEX


def _find(index: dict, p: dict) -> str:
    mine, orcid = _tokens(p["name"]), _bare(p.get("orcid"))
    guid = index["orcid"].get(orcid) if orcid else None
    if guid and name_tokens(p["name"])[-1:] and name_tokens(p["name"])[-1] in _tokens(index["guid"][guid]["name"]):
        return guid
    if len(mine) < 2 or not p.get("university"):
        return ""
    same = index["name"].get((mine, yokdir.uni_id(p["university"])), set())
    if len(same) != 1:
        return ""
    guid = next(iter(same))
    theirs = _bare(index["guid"][guid]["orcid"])
    return "" if orcid and theirs and theirs != orcid else guid


async def look(people: list[dict]) -> list[dict]:
    """State of each person's portrait: ready (with the YÖK id), wait (being read) or none."""
    index = await asyncio.to_thread(_index)
    out = []
    for p in people:
        guid = p.get("yok_id") or ""
        if not GUID.fullmatch(guid):
            guid = _find(index, p)
        if not guid:
            key = (_tokens(p["name"]), yokdir.uni_id(p.get("university") or ""), _bare(p.get("orcid")))
            at, guid = _LINK.get(key, (0.0, ""))
            words = p["name"].replace(".", " ").split()
            if not at and p.get("university") and len(words) > 1 and all(len(w) > 1 for w in words):
                _push("yok", key, p)
                out.append({"state": "wait", "yok_id": ""})
                continue
        if not guid:
            out.append({"state": "none", "yok_id": ""})
            continue
        raw = stored(guid)
        if raw is None and time.time() - _FAILED.get(guid, 0) > RETRY:
            if guid not in _WAITING["site"]:
                _push("yok", guid, p)
            out.append({"state": "wait", "yok_id": guid})
        else:
            out.append({"state": "ready" if raw else "none", "yok_id": guid})
    return out


def _push(lane: str, key, p: dict) -> None:
    """The newest question goes first: it belongs to the page the user is looking at now."""
    waiting = _WAITING[lane]
    waiting.pop(key, None)
    waiting[key] = p
    while len(waiting) > 240:
        waiting.pop(next(iter(waiting)))
    if lane not in _TASKS or _TASKS[lane].done():
        _TASKS[lane] = asyncio.create_task(_work(lane))


async def _work(lane: str) -> None:
    waiting = _WAITING[lane]
    while waiting:
        key = next(reversed(waiting))
        p = waiting[key]
        try:
            await (_from_site(key) if lane == "site" else _from_yok(key) if isinstance(key, str) else _link(key, p))
        except Exception as exc:  # noqa: BLE001 — a portrait is an extra; the list works without it
            logger.warning("Portrait could not be read: %s", type(exc).__name__)
            if isinstance(key, str):
                _FAILED[key] = time.time()
            else:
                _LINK[key] = (time.time(), "")
        finally:
            waiting.pop(key, None)


async def _link(key: tuple, p: dict) -> None:
    """Somebody outside the lists read so far: one name search in YÖK, judged by the same rule."""
    if yokdir.paused():
        return
    await asyncio.wait_for(yokdir.search_people(p["name"][:120]), 30)
    _INDEX["at"] = 0.0
    guid = _find(await asyncio.to_thread(_index), p)
    _LINK[key] = (time.time(), guid)
    if guid and stored(guid) is None:
        _push("yok", guid, p)


async def _from_yok(guid: str) -> None:
    from .main import _yok_photo_bytes
    if stored(guid) is not None:
        return
    raw = await _yok_photo_bytes(guid)
    if raw:
        keep(guid, raw)
    elif raw is None:
        _FAILED[guid] = time.time()
    elif guid in _INDEX["guid"]:
        _push("site", guid, _INDEX["guid"][guid])
    else:
        keep(guid, b"")


async def _from_site(guid: str) -> None:
    """The staff card with exactly this name on the page of the person's own department or faculty."""
    from PIL import Image

    from .main import university_site_photos
    from .org_assets import public_client, read_public
    p = _INDEX["guid"][guid]
    page = (yokdir.uni_id(p["university"]), p["faculty"], p["department"])
    at, photos = _PAGES.get(page, (0.0, {}))
    if time.time() - at > 86400:
        photos = (await asyncio.wait_for(university_site_photos(*page, background=True), 75)).get("photos") or {}
        _PAGES[page] = (time.time(), photos)
    urls = {url for name, url in photos.items() if _tokens(name) == _tokens(p["name"])}
    raw = b""
    alone = len(_INDEX["name"].get((_tokens(p["name"]), page[0]), ())) == 1  # a namesake in the same university: no guess
    if len(urls) == 1 and alone:
        async with public_client(timeout=15, headers={"User-Agent": USER_AGENT}) as client:
            data, mime, _ = await read_public(client, urls.pop(), 3_000_000)
        if (mime or "").startswith("image/") and len(data) >= 800:
            with Image.open(io.BytesIO(data)) as portrait:
                portrait.verify()
            raw = data
    keep(guid, raw)
