"""Sayfa okuyucu (öğrenci topluluk listeleri için) ve yayından tez önerisi.

read_page: sayfanın başlığı, başlık altı blokları ve bağlantıları (disk önbelleği; 403 veren ya da metni boş gelen sayfa
tarayıcıyla; PDF'in metni tek blok). raw_rows: aynı sayfanın kısa metin öğeleri (ad listeleri için).
Tez önerisi: yalnız yayının başlığı, özeti, yılı, yazarları ve anahtar kelimeleriyle tek model çağrısı.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import time

from . import shared_cache
from .config import ROOT
from .text import clean, fold

CACHE = ROOT / "data" / "career"
TASKS: dict[str, asyncio.Task] = {}


def _load(key: str):
    try:
        shared_cache.local(CACHE / f"{key}.json")
        return json.loads((CACHE / f"{key}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _save(key: str, value) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / f"{key}.json").write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    shared_cache.wrote(CACHE / f"{key}.json")


# ------------------------------------------------------------------ sayfa okuma
_HTML: dict[str, tuple[str, str]] = {}  # son okunan sayfaların (tarayıcıyla açılmış olabilir) HTML'i: raw_rows için


async def read_page(client, url: str, domain: str, render: bool = True, fresh: bool = False) -> tuple[str, list[dict], list[dict]]:
    """Sayfanın başlığı, başlık altı blokları ve bağlantıları. Önce düz okuma (disk önbelleğiyle; fresh=True önbelleği
    atlar); düz isteği reddeden (403) site ya da metni boş gelen sayfa (render=True) tarayıcıyla okunur. PDF, Excel ve
    PDF'in ilk sayfalarının metni tek blok olur."""
    from . import student_view as sv
    from .org_assets import read_public
    hit = None if fresh else sv._cached_page(url)
    if hit:
        raw, mime, final = hit
    else:
        try:
            raw, mime, final = await read_public(client, url, 8_000_000)
        except Exception:  # noqa: BLE001 — düz isteği reddeden site (403): tarayıcıyla bir kez denenir
            rendered = await asyncio.wait_for(sv._render_shared(url, domain), 45)
            if not rendered or len(rendered[0]) < 2000:
                raise
            raw, mime, final = rendered[0].encode("utf-8"), "text/html", url
        sv._cache_page(url, raw, mime, final)
    if raw.startswith(b"%PDF") or "pdf" in (mime or ""):
        def pdf_text() -> str:
            import io
            from pypdf import PdfReader
            return clean(" ".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(raw)).pages[:12]))
        text = await asyncio.wait_for(asyncio.to_thread(pdf_text), 30)
        return "", ([{"heading": "", "text": text[:30000]}] if text else []), []
    from .catalogs import base
    html = base.decode(raw)
    blocks = await asyncio.to_thread(sv._body_blocks, html)
    if render and sum(len(b["text"]) for b in blocks) < 400:
        try:
            rendered = await asyncio.wait_for(sv._render_shared(final, domain), 30)
        except Exception:  # noqa: BLE001 — tarayıcı yoksa düz okuma sonucu kalır
            rendered = None
        if rendered:
            html = rendered[0]
            blocks = await asyncio.to_thread(sv._body_blocks, html)
    if len(_HTML) > 64:
        _HTML.pop(next(iter(_HTML)))
    _HTML[url] = (html, final)
    page = await asyncio.to_thread(sv._page, html, final, domain) or {}
    return clean(page.get("title") or ""), blocks, page.get("links") or []


def raw_rows(url: str) -> list[tuple[str, str]]:
    """Önbellekteki ham sayfanın kısa metin öğeleri (başlık, bağlantı, liste maddesi, tablo satırı/hücresi): (metin, bağlantı adresi)."""
    from urllib.parse import urljoin
    from . import student_view as sv
    from .catalogs import base
    if url in _HTML:
        html, final = _HTML[url]
    else:
        hit = sv._cached_page(url)
        if not hit or hit[0].startswith(b"%PDF"):
            return []
        html, final = base.decode(hit[0]), hit[2]
    tree = base.parse(html)
    for bad in tree.xpath("//script|//style|//noscript"):
        bad.drop_tree()
    out, seen = [], set()
    for el in tree.xpath("//h1|//h2|//h3|//h4|//h5|//h6|//a|//li|//td|//tr|//option|//p|//strong|//b|//span|//button"):
        text = base.txt(el)
        if 5 < len(text) <= 160 and text not in seen:
            seen.add(text)
            href = (el.get("href") or "") if el.tag == "a" else ""
            out.append((text, urljoin(final or url, href) if href and not href.startswith(("#", "javascript", "mailto")) else ""))
    return out


# ------------------------------------------------------------------ yayından tez önerisi
async def thesis_idea(llm, paper: dict) -> dict:
    title, abstract = clean(paper.get("title") or "")[:500], clean(paper.get("abstract") or "")[:6000]
    if not title:
        raise ValueError("Yayın başlığı gerekli.")
    key = "idea-" + hashlib.sha256(f"{fold(title)}|{fold(abstract)[:2000]}".encode()).hexdigest()[:24]
    hit = _load(key)
    if hit:
        return hit
    model = await llm() if callable(llm) else llm
    if not model or not getattr(model, "available", False):
        raise RuntimeError("Yapay zekâ bağlantısı yok; öneri üretilemedi.")
    schema = {"type": "object", "required": ["yonler"], "properties": {"yonler": {"type": "array", "items": {
        "type": "object", "required": ["baslik", "oneri", "dayanak", "mesaj"],
        "properties": {"baslik": {"type": "string"}, "oneri": {"type": "string"}, "dayanak": {"type": "string"}, "mesaj": {"type": "string"}}}}}}
    meta = f"Başlık: {title}\nYıl: {paper.get('year') or '—'}\nYazarlar: {', '.join((paper.get('authors') or [])[:12]) or '—'}\n" \
           f"Anahtar kelimeler: {', '.join((paper.get('keywords') or [])[:12]) or '—'}\nÖzet: {abstract or 'YOK (yalnız başlığa dayan)'}"
    answer = await model.json(
        "Bir lisansüstü öğrenci aşağıdaki yayından tez konusu çıkarmak istiyor. Yalnız verilen başlık ve özete dayanarak "
        "2-3 somut tez yönü öner. Kurallar: yayında olmayan yöntem, bulgu ya da sayı uydurma; özet yoksa yalnız başlığa dayan.\n"
        "Her yön için: baslik (kısa ad); oneri ('Bu makalenin … yöntemi/yaklaşımı kullanılarak … yönünde bir tez çalışması "
        "yapılabilir' biçiminde 1-2 cümle); dayanak (başlıktan ya da özetten BİREBİR kopyalanmış, önerinin dayandığı tek cümle "
        "ya da ifade); mesaj (hocaya yazılacak mesajın ortasına girecek, 'bu çalışmadan yola çıkarak … üzerine bir tez "
        "çalışması yapmak istiyorum' anlamında tek cümle; övgü ve kullanıcı adına iddia içermesin).\n\n" + meta,
        schema=schema, timeout=90) or {}
    source = fold(title + " " + abstract)
    directions = []
    for d in (answer.get("yonler") or [])[:3]:
        basis = clean(str(d.get("dayanak") or ""))
        directions.append({"title": clean(str(d.get("baslik") or ""))[:160], "text": clean(str(d.get("oneri") or ""))[:700],
                           "basis": basis[:500] if basis and fold(basis) in source else "",  # yayında geçmeyen dayanak gösterilmez
                           "message": clean(str(d.get("mesaj") or ""))[:400]})
    directions = [d for d in directions if d["title"] and d["text"]]
    if not directions:
        raise RuntimeError("Model geçerli bir öneri döndürmedi.")
    result = {"title": title, "has_abstract": bool(abstract), "directions": directions, "created": time.strftime("%Y-%m-%d")}
    _save(key, result)
    return result
