"""Öğrenci Danışmanı'nın üniversite geneli başlıkları — sayfası bilinen kurumda (catalogs/pages.py) genel tarama yok.

Öğrenci toplulukları: topluluk sayfası okunur, adlar liste olarak çıkarılır (sayfalı listelerin diğer sayfaları da;
kartlar betikle çiziliyorsa tarayıcıyla). Sonuç saklanır, "Yeniden tara" ile yenilenir. Sonuç öğrenci görünümünün
kayıt biçimindedir.
"""
from __future__ import annotations

import asyncio
import json
import re
import time
from urllib.parse import parse_qsl, urlsplit

from . import career
from .catalogs import pages
from . import shared_cache
from .config import ROOT
from .text import clean, fold

SECTIONS = ("clubs",)
LABELS = {"clubs": "Öğrenci toplulukları"}
CACHE = ROOT / "data" / "student-view" / "clubs"
_CLUB = re.compile(r"\b(?:toplulugu|topluluk|kulubu|kulup|club|society|takimi)\b")
_NOT_CLUB = re.compile(r"\b(?:ogrenci (?:topluluklari|kulupleri)|topluluklarimiz|kuluplerimiz|listesi|koordinator|yonetmeli|yonerge|"
                       r"basvuru|duyuru|etkinlik takvimi|yonetici|panel|giris|sayisi|hakkinda|kurulus|profil|bilgileri|duzenle|okutarak|"
                       r"tiklay|uye ol|iletisim|topluluk adi|kulup adi)\w*\b")
_PAGED = re.compile(r"[?&](?:page|sayfa|p)=\d+")


def _slug_name(url: str) -> str:
    """Bağlantı adresinin son parçasından ad: /yapay-zeka-ogrenci-toplulugu → "Yapay Zeka Ogrenci Toplulugu"."""
    last = urlsplit(url).path.rstrip("/").rsplit("/", 1)[-1]
    return " ".join(w.capitalize() for w in re.split(r"[-_]+", last) if w and not w.isdigit())


def _clubs(rows: list[str]) -> list[str]:
    """Topluluk adları: kısa, topluluk/kulüp sözcüğü taşıyan, menü/duyuru metni olmayan satırlar. Bir ad başka bir adın
    uzantısıysa ("Software Club Yazılım, YZ & Teknoloji") kısa olan kalır."""
    names, seen = [], set()
    for text in rows:
        name = clean(re.sub(r"^\s*\d+[.)-]?\s+", "", text))
        key = fold(name)
        if 3 <= len(name) <= 80 and len(name.split()) <= 9 and _CLUB.search(key) and not _NOT_CLUB.search(key) and key not in seen:
            seen.add(key)
            names.append(name)
    keys = [fold(n) for n in names]
    return [n for n, k in zip(names, keys) if not any(k != o and k.startswith(o + " ") for o in keys)]


def _next_page(url: str, target: str) -> bool:
    """target, url ile aynı listenin başka bir sayfası mı: yol aynı, sorgu yalnız sayfa numarasında farklı."""
    a, b = urlsplit(url), urlsplit(target)
    if a.path != b.path or not _PAGED.search("?" + b.query):
        return False
    strip = lambda q: {k: v for k, v in parse_qsl(q) if k not in ("page", "sayfa", "p")}  # noqa: E731
    return strip(a.query) == strip(b.query)


async def _club_names(url: str, domain: str, blocks: list[dict], links: list[dict], render: bool = True) -> list[str]:
    """Sayfanın satırları, ara başlıkları ve topluluk sayfalarına giden bağlantıları; kartlar betikle çiziliyorsa sayfa
    tarayıcıyla açılıp yeniden okunur."""
    from . import student_view as sv

    def rows() -> list[str]:
        out = [t for t, _ in career.raw_rows(url)] + [b.get("heading") or "" for b in blocks]
        out += [line for b in blocks for line in re.split(r"\n| · ", b.get("text") or "")]
        for link in links:
            target, text = link.get("url") or "", clean(link.get("title") or "")
            if _CLUB.search(fold(target.replace("-", " ").replace("_", " "))):
                out.append(text if _CLUB.search(fold(text)) else _slug_name(target))
        return out
    names = _clubs(await asyncio.to_thread(rows))
    if render and len(names) < 10:
        try:
            rendered = await asyncio.wait_for(sv._render_shared(url, domain), 45)
        except Exception:  # noqa: BLE001 — tarayıcı yoksa düz okuma sonucu kalır
            rendered = None
        if rendered:
            career._HTML[url] = (rendered[0], url)
            links = (await asyncio.to_thread(sv._page, rendered[0], url, domain) or {}).get("links") or links
            more = _clubs(await asyncio.to_thread(rows))
            names = more if len(more) > len(names) else names
    return names


async def _club_items(urls: list[str], refresh: bool) -> tuple[list[dict], list[dict], list[str]]:
    from .config import USER_AGENT
    from .discover import registrable
    from .org_assets import public_client
    stamp, items, links, errors, seen_names = time.strftime("%Y-%m-%d"), [], [], [], set()
    queue, seen = [(u, "") for u in urls], set(urls)
    async with public_client(timeout=20, headers={"User-Agent": USER_AGENT, "Accept-Language": "tr"}) as client:
        while queue:
            url, hint = queue.pop(0)
            domain = registrable(urlsplit(url).hostname or "")
            try:
                title, blocks, found = await asyncio.wait_for(career.read_page(client, url, domain, render=True, fresh=refresh), 60)
            except Exception as exc:  # noqa: BLE001 — okunamayan sayfa hata olarak yazılır, diğerleri sürer
                errors.append(f"{url}: {type(exc).__name__}")
                continue
            title = clean(title or hint or LABELS["clubs"])[:160]
            links.append({"title": title, "url": url})
            for name in await _club_names(url, domain, blocks, found, render=not hint):  # sonraki sayfalar tarayıcıyla açılmaz
                if fold(name) not in seen_names:
                    seen_names.add(fold(name))
                    items.append({"title": name, "detail": "", "quote": name, "period": "", "context_quote": "", "source_url": url,
                                  "source_title": title, "type": "clubs", "evidence_kind": "table", "alinma_tarihi": stamp})
            for link in found:  # sayfalı liste (?page=2 …): yalnız sayfa numarası farklı olan bağlantılar (harf/kategori süzgeci değil)
                target = link.get("url") or ""
                if target not in seen and _next_page(url, target) and len(seen) < 25:
                    seen.add(target)
                    queue.append((target, title))
    return items, links, errors


async def collect(uid: str, section: str, home: str, refresh: bool = False) -> dict | None:
    """Bilinen sayfası yoksa None (çağıran genel taramaya geçer)."""
    from .student_view import CACHE_VERSION, COLLECTION_VERSION, GROUPS
    urls = (pages.known(home).get(section) or []) if section in SECTIONS else []
    if not urls:
        return None
    path = CACHE / f"{uid}.json"
    if section == "clubs" and not refresh:
        try:
            shared_cache.local(path)
            saved = json.loads(path.read_text(encoding="utf-8"))
            if saved.get("urls") == urls:
                return saved["data"]
        except (OSError, ValueError, KeyError):
            pass
    items, errors = [], []
    links = [{"title": f"{LABELS[section]} — resmî sayfa{f' {i}' if len(urls) > 1 else ''}{' (PDF)' if url.lower().split('?')[0].endswith('.pdf') else ''}",
              "url": url} for i, url in enumerate(urls, 1)]
    if section == "clubs":
        items, links, errors = await _club_items(urls, refresh)
    data = {"version": CACHE_VERSION, "collection_version": COLLECTION_VERSION, "uid": uid, "section": section, "faculty": "",
            "department": "", "groups": {section: {"title": GROUPS[section][0], "items": items, "links": links}}, "checked_at": time.time(),
            "pages_read": len(links) if section == "clubs" else 0, "home": home, "status": "ok", "errors": errors, "cached": False,
            "web": [], "mode": "known"}
    if section == "clubs" and items:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"urls": urls, "data": data}, ensure_ascii=False), encoding="utf-8")
        shared_cache.wrote(path)
    return data
