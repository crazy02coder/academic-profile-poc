"""Öğrenci Danışmanı'nın üniversite geneli başlıkları — sayfası bilinen kurumda doğrudan o sayfadan.

Ücret ve burs, Erasmus, Work and Travel ve öğrenci toplulukları için adresi catalogs/pages.py'de olan kurumda genel
tarama yapılmaz: sayfalar (gerekirse tarayıcıyla) ve bağladıkları belgeler (PDF, Excel, görsel/OCR) okunur.
Topluluklarda ad listesi, diğerlerinde sayfanın başlık altı metinleri bilgi kartı olur. Her kayıt kaynak adresi ve
alınma tarihi taşır; sayfada yazmayan bilgi uydurulmaz. Sonuç öğrenci görünümünün kayıt biçimindedir.
"""
from __future__ import annotations

import asyncio
import re
import time
from urllib.parse import urlsplit

from . import career, uni_dataset
from .catalogs import pages
from .text import clean, fold

SECTIONS = ("fees", "erasmus", "work_travel", "clubs")
MAX_DOCS = 4
_CLUB = re.compile(r"\b(?:toplulugu|topluluk|kulubu|kulup|club|society|takimi)\b")
_NOT_CLUB = re.compile(r"\b(?:ogrenci (?:topluluklari|kulupleri)|topluluklarimiz|kuluplerimiz|listesi|koordinator|yonetmeli|yonerge|"
                       r"basvuru|duyuru|etkinlik takvimi|yonetici|panel|giris|sayisi|hakkinda|kurulus|profil|bilgileri|duzenle|okutarak|"
                       r"tiklay|uye ol|iletisim)\w*\b")
_MONEY = re.compile(r"\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d+\s*(?:TL|₺|USD|EUR|\$|€)|[₺$€]\s*\d")
_PAGED = re.compile(r"[?&](?:page|sayfa|p)=\d+")
_TOPIC = {"fees": r"ucret|burs|indirim|katki|harc|tuition|fee|scholar",
          "erasmus": r"erasmus|hareketlilik|mobility|hibe|grant|basvuru|kriter|takvim",
          "work_travel": r"work|travel|staj|intern|iaeste|yaz",
          "clubs": r"toplulu|kulup|club"}


def _slug_name(url: str) -> str:
    """Bağlantı adresinin son parçasından ad: /yapay-zeka-ogrenci-toplulugu → "Yapay Zeka Ogrenci Toplulugu"."""
    last = urlsplit(url).path.rstrip("/").rsplit("/", 1)[-1]
    return " ".join(w.capitalize() for w in re.split(r"[-_]+", last) if w and not w.isdigit())


def _clubs(rows: list[str]) -> list[str]:
    """Topluluk adları: kısa, topluluk/kulüp sözcüğü taşıyan, menü/duyuru metni olmayan satırlar. Bir ad başka bir adın
    uzantısıysa ("Software Club Yazılım, YZ & Teknoloji") kısa olan kalır."""
    names, seen = [], set()
    for text in rows:
        name = clean(re.sub(r"^\s*\d+[.)-]\s*", "", text))
        key = fold(name)
        if 3 <= len(name) <= 80 and len(name.split()) <= 9 and _CLUB.search(key) and not _NOT_CLUB.search(key) and key not in seen:
            seen.add(key)
            names.append(name)
    keys = [fold(n) for n in names]
    return [n for n, k in zip(names, keys) if not any(k != o and k.startswith(o + " ") for o in keys)]


async def _club_names(url: str, domain: str, blocks: list[dict], links: list[dict]) -> list[str]:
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
    if len(names) < 10:
        try:
            rendered = await asyncio.wait_for(sv._render_shared(url, domain), 45)
        except Exception:  # noqa: BLE001 — tarayıcı yoksa düz okuma sonucu kalır
            rendered = None
        if rendered:
            career._HTML[url] = (rendered[0], url)
            page = await asyncio.to_thread(sv._page, rendered[0], url, domain) or {}
            links = page.get("links") or links
            more = _clubs(await asyncio.to_thread(rows))
            names = more if len(more) > len(names) else names
    return names


async def collect(uid: str, section: str, home: str, refresh: bool = False) -> dict | None:
    """Bilinen sayfası yoksa None (çağıran genel taramaya geçer)."""
    from .config import USER_AGENT
    from .discover import registrable
    from .org_assets import public_client
    from .student_view import CACHE_VERSION, COLLECTION_VERSION, GROUPS
    urls = pages.known(home).get(section) or []
    if section not in SECTIONS or not urls:
        return None
    ready = None if refresh else await uni_dataset.load(uid, f"section-{section}")
    if ready and ready.get("checked_at", 0) >= pages.SINCE:  # tablo ya da okuma kuralları değiştiyse eski kayıt kullanılmaz
        return ready
    stamp, label = time.strftime("%Y-%m-%d"), GROUPS[section][0]
    items, links, errors, seen_text = [], [], [], set()
    queue, seen, docs = [(u, "") for u in urls], set(urls), 0
    async with public_client(timeout=20, headers={"User-Agent": USER_AGENT, "Accept-Language": "tr"}) as client:
        while queue:
            url, hint = queue.pop(0)
            domain = registrable(urlsplit(url).hostname or "")
            try:
                title, blocks, found = await asyncio.wait_for(career.read_page(client, url, domain, render=True, fresh=refresh), 60)
            except Exception as exc:  # noqa: BLE001 — okunamayan sayfa kayda hata olarak yazılır, diğerleri sürer
                errors.append(f"{url}: {type(exc).__name__}")
                continue
            title = clean(title or hint or label)[:160]
            links.append({"title": title, "url": url})
            base = {"period": "", "context_quote": "", "source_url": url, "source_title": title, "type": section, "alinma_tarihi": stamp}
            if section == "clubs":
                names = await _club_names(url, domain, blocks, found)
                items += [{**base, "title": n, "detail": "", "quote": n, "evidence_kind": "table"} for n in names
                          if fold(n) not in seen_text and not seen_text.add(fold(n))]
                for link in found:  # sayfalı liste (?page=2 …): aynı adresin diğer sayfaları da okunur
                    target = link.get("url") or ""
                    if target not in seen and _PAGED.search(target) and urlsplit(target).path == urlsplit(url).path and len(seen) < 40:
                        seen.add(target)
                        queue.append((target, title))
            else:
                for block in blocks:
                    head = clean((block.get("heading") or "").split(" · ")[-1]) or title
                    if section == "fees":  # tutar taşıyan satırlar (program — ücret) tek, aranabilir ücret tablosunda
                        rows = [clean(x) for x in re.split(r"\n", block.get("text") or "") if _MONEY.search(x) and 4 < len(clean(x)) <= 200]
                        if len(rows) >= 2:
                            items += [{**base, "title": row, "detail": "", "quote": row, "period": head[:120], "evidence_kind": "table"}
                                      for row in rows if fold(row) not in seen_text and not seen_text.add(fold(row))]
                            continue
                    body = clean(block.get("text") or "")
                    if len(body) < 40 or fold(body)[:200] in seen_text:
                        continue
                    seen_text.add(fold(body)[:200])
                    items.append({**base, "title": head[:160], "detail": body[:900], "quote": body[:400], "evidence_kind": "text"})
            for link in found:  # sayfanın bağladığı belge (ücret tablosu PDF'i, takvim, ilan): en çok MAX_DOCS
                target, name = link.get("url") or "", clean(link.get("title") or "")
                if (docs < MAX_DOCS and target not in seen and re.search(r"\.(?:pdf|xlsx|png|jpe?g)(?:$|[?#])", target.lower())
                        and re.search(_TOPIC[section], fold(name + " " + target))):
                    docs += 1
                    seen.add(target)
                    queue.append((target, name or "Belge"))
    return {"version": CACHE_VERSION, "collection_version": COLLECTION_VERSION, "uid": uid, "section": section, "faculty": "",
            "department": "", "groups": {section: {"title": label, "items": items, "links": links}}, "checked_at": time.time(),
            "pages_read": len(links), "home": home, "status": "ok" if items else "empty", "errors": errors, "cached": False,
            "web": [], "mode": "known"}
