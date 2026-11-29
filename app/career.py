"""Meslek bakışı ve yayından tez önerisi.

Meslek bakışı: lisansüstü program sayfaları öğrenci bakışının sayfa bulma yoluyla (student_view "graduate") gelir;
alanlar önce kuralla çıkarılır, boş kalanlar için sayfa başına tek şemalı model çağrısı yapılır. Her değer sayfadaki
birebir cümledir (kanıt); sayfada geçmeyen model yanıtı atılır. Sonuç sayfa metninin özetiyle (hash) diskte saklanır:
metin değişmedikçe model yeniden çağrılmaz.

Tez önerisi: yalnız yayının başlığı, özeti, yılı, yazarları ve anahtar kelimeleriyle tek model çağrısı; yayın başına
saklanır. Kullanıcının adı/bölümü sunucuya gelmez (mesaj taslağını arayüz doldurur).
"""
from __future__ import annotations

import hashlib
import json
import re
import time

from .config import ROOT
from .text import clean, fold

CACHE = ROOT / "data" / "career"
FIELDS = ("ogretim_sekli", "tezli_mi", "ales_sarti", "dil_sarti", "ucret", "kontenjan", "son_basvuru")
EXTRA = ("hazirlik", "gun_saat", "donem")
_MONEY = r"\d[\d.,]*\s*(?:tl|try|usd|eur|euro|dolar|₺|\$|€)"
_DATE = r"\d{1,2}[./]\d{1,2}[./]\d{2,4}|\d{1,2}\s+(?:ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)"
# alan → cümlede aranan kalıp (katlanmış metin üzerinde)
_RULES = {
    "ales_sarti": r"\bales\b",
    "dil_sarti": r"\byds\b|yokdil|toefl|yabanci dil|ingilizce yeterlik",
    "ucret": rf"(?:ucret|fee|harc)[^.]*?{_MONEY}|{_MONEY}[^.]*?(?:ucret|fee|harc)",
    "kontenjan": r"kontenjan[^.]*?\d|\d[^.]*?kontenjan",
    "son_basvuru": rf"(?:son basvuru|basvuru tarih|basvurular|deadline)[^.]*?(?:{_DATE})",
    "hazirlik": r"bilimsel hazirlik",
    "gun_saat": r"pazartesi|sali\b|carsamba|persembe|cuma\b|cumartesi|pazar\b|hafta sonu|hafta ici|\b\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}",
    "donem": r"\d+\s*(?:yariyil|donem|semester)",
}
_PROGRAM = re.compile(r"yuksek lisans|doktora|tezli|tezsiz|master|\bphd\b|\bmba\b|butunlesik|sanatta yeterlik")
_OUTSIDE = r"sertifika|surekli egitim|\bsem\b|ozel ogrenci|yasam boyu|kurs program"


def _file(key: str):
    return CACHE / f"{key}.json"


def _load(key: str):
    try:
        return json.loads(_file(key).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _save(key: str, value) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    _file(key).write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")


def _sentences(text: str) -> list[str]:
    return [s for s in (clean(x) for x in re.split(r"(?<=[.!?])\s+|\n+| · ", text)) if 8 <= len(s) <= 400]


def _rules(text: str) -> dict:
    """Kural tabanlı çıkarım: her alan, kalıbı taşıyan ilk cümlenin kendisidir."""
    out = dict.fromkeys(FIELDS + EXTRA, "")
    low = fold(text)
    if re.search(r"uzaktan|online|cevrimici", low):
        out["ogretim_sekli"] = "Uzaktan"
    elif re.search(r"ikinci ogretim|aksam|hafta sonu", low):
        out["ogretim_sekli"] = "Akşam / hafta sonu"
    elif re.search(r"orgun", low):
        out["ogretim_sekli"] = "Örgün"
    if "tezsiz" in low:
        out["tezli_mi"] = "Tezsiz" + (" ve tezli" if re.search(r"\btezli\b", low) else "")
    elif re.search(r"\btezli\b", low):
        out["tezli_mi"] = "Tezli"
    for sentence in _sentences(text):
        folded = fold(sentence)
        for field, pattern in _RULES.items():
            if not out[field] and re.search(pattern, folded):
                out[field] = sentence
    return out


async def _model_fill(llm, text: str, found: dict) -> dict:
    """Boş kalan alanlar için sayfa başına tek çağrı. Yanıt yalnız sayfada birebir geçiyorsa kabul edilir."""
    missing = [f for f in FIELDS if not found[f]]
    if not missing or not llm or not getattr(llm, "available", False):
        return {}
    schema = {"type": "object", "properties": {f: {"type": "string"} for f in missing}}
    answer = await llm.json(
        "Aşağıdaki üniversite sayfası metninden yalnız istenen alanları çıkar. Her alanın değeri metinden BİREBİR "
        "kopyalanmış tek bir cümle ya da ifade olsun. Metinde yazmıyorsa alanı boş bırak; tahmin etme.\n"
        "Alanlar: ogretim_sekli (örgün/uzaktan/akşam), tezli_mi, ales_sarti, dil_sarti, ucret, kontenjan, son_basvuru.\n\n"
        f"İstenen alanlar: {', '.join(missing)}\n\nMETİN:\n{text[:9000]}", schema=schema, fast=True, timeout=60) or {}
    low = fold(text)
    return {f: clean(str(v))[:400] for f, v in answer.items() if f in missing and v and fold(str(v)) and fold(str(v)) in low}


QUERIES = ("yüksek lisans programları", "doktora programları", "tezsiz yüksek lisans", "uzaktan eğitim yüksek lisans",
           "lisansüstü başvuru koşulları ALES", "lisansüstü öğrenim ücreti kontenjan", "enstitü programlar",
           "sürekli eğitim merkezi sertifika programı", "özel öğrenci başvuru")
UNI_TTL = 7 * 24 * 3600


async def _discover(home: str) -> list[dict]:
    """Program sayfalarını kurumun kendi alan adında (enstitü alt alan adları dahil) arama motoruyla bulur.
    Anahtarlı servis (Serper / Google CSE) varsa o, yoksa diğer sağlayıcılar. Program adı taşıyan sayfalar öne alınır."""
    import asyncio
    from urllib.parse import urlsplit
    from .discover import registrable
    from .student_view import _url_key
    from .websearch import provider_order, site_results_race
    if not provider_order():
        return []
    domain = registrable(urlsplit(home).hostname or "")
    found = await asyncio.gather(*(site_results_race(home, q, None, k=6) for q in QUERIES), return_exceptions=True)
    rows, seen = [], set()
    for part in found:
        for row in part if isinstance(part, list) else []:
            url = row.get("url") or ""
            key = _url_key(url) if url else ""
            if not key or key in seen or registrable(urlsplit(url).hostname or "") != domain:
                continue
            seen.add(key)
            rows.append({"url": url, "title": clean(row.get("title") or "")[:200]})
    rows.sort(key=lambda r: not _PROGRAM.search(fold(r["title"] + " " + r["url"])))
    return rows[:16]


async def _read(client, url: str, domain: str) -> tuple[str, list[dict]]:
    """Sayfanın başlığı ve başlık altı blokları. Önce düz okuma (disk önbelleğiyle); metin çıkmazsa (betikle çizilen
    sayfa) tarayıcıyla okunur. PDF ise ilk sayfalarının metni tek blok olur."""
    import asyncio
    import io as _io
    from . import student_view as sv
    from .org_assets import read_public
    hit = sv._cached_page(url)
    if hit:
        raw, mime, final = hit
    else:
        raw, mime, final = await read_public(client, url, 3_000_000)
        sv._cache_page(url, raw, mime, final)
    if mime == "application/pdf" or raw.startswith(b"%PDF"):
        def pdf_text():
            from pypdf import PdfReader
            return clean(" ".join(p.extract_text() or "" for p in PdfReader(_io.BytesIO(raw)).pages[:6]))
        text = await asyncio.wait_for(asyncio.to_thread(pdf_text), 15)
        return "", [{"heading": "", "text": text[:9000]}] if text else []
    try:
        html = raw.decode("utf-8")
    except UnicodeDecodeError:
        html = raw.decode("windows-1254", errors="replace")
    blocks = await asyncio.to_thread(sv._body_blocks, html)
    if sum(len(b["text"]) for b in blocks) < 400:
        try:
            rendered = await asyncio.wait_for(sv._render_shared(final, domain), 45)
        except Exception:  # noqa: BLE001 — tarayıcı yoksa düz okuma sonucu kalır
            rendered = None
        if rendered:
            html = rendered[0]
            blocks = await asyncio.to_thread(sv._body_blocks, html)
    page = sv._page(html, final, domain) or {}
    return clean(page.get("title") or ""), blocks


def _segments(page_title: str, blocks: list[dict]) -> list[dict]:
    """Sayfayı program başlıklarına böler. Başlığı program adı olan sayfa tek programdır; içinde birden çok program
    başlığı geçen sayfada her başlık ayrı programdır. Program başlığı taşımayan metin "" adıyla (sayfa geneli) döner."""
    own = clean(page_title.split("|")[0].split(" - ")[0])
    whole = bool(_PROGRAM.search(fold(own)))
    out: dict[str, list[str]] = {}
    for block in blocks:
        text = block.get("text") or ""
        if len(text) < 25 or re.search(r"cookie|cerez|tum haklar|all rights reserved|feedback and suggestions", fold(text)):
            continue
        heading = clean((block.get("heading") or "").split(" · ")[-1])
        name = own if whole else (heading if _PROGRAM.search(fold(heading)) and len(heading) <= 140 else "")
        out.setdefault(name, []).append(f"{heading}: {text}" if heading and heading != name else text)
    return [{"name": name, "text": "\n".join(dict.fromkeys(parts))} for name, parts in out.items()]


async def programs(uid: str, llm, refresh: bool = False) -> dict:
    """Üniversitenin lisansüstü programları. Sayfalar kurumun alan adında arama motoruyla bulunur, tek tek okunur,
    program başlıklarına bölünür; alanlar kuralla, boş kalanlar bölüm başına tek model çağrısıyla çıkarılır.
    Sonuç bir hafta saklanır ("Yeniden tara" yeniler). Hiçbir alanı çıkmayan ve program adı taşımayan sayfa kart olmaz."""
    import asyncio
    from urllib.parse import urlsplit
    from .config import USER_AGENT
    from .discover import registrable
    from .org_assets import public_client, university_home
    saved = None if refresh else _load(f"uni-{uid}")
    if saved and time.time() - saved.get("ts", 0) < UNI_TTL:
        return saved["data"]
    home = await university_home(uid)
    stamp = time.strftime("%Y-%m-%d")
    empty = {"uid": uid, "status": "", "home": home or "", "checked_at": stamp, "programs": [], "outside": [], "links": []}
    if not home:
        return empty
    domain = registrable(urlsplit(home).hostname or "")
    rows = await _discover(home)
    gate = asyncio.Semaphore(3)
    async with public_client(timeout=15, headers={"User-Agent": USER_AGENT, "Accept-Language": "tr"}) as client:
        async def one(row):
            async with gate:
                try:
                    return row, await asyncio.wait_for(_read(client, row["url"], domain), 70)
                except Exception:  # noqa: BLE001 — okunamayan sayfa atlanır
                    return row, ("", [])
        pages = await asyncio.gather(*(one(r) for r in rows))
    model, out, outside, links, calls = None, [], [], [], 0
    for row, (title, blocks) in pages:
        title = title or row["title"]
        made = False
        for seg in _segments(title, blocks):
            text = seg["text"]
            if len(text) < 120:
                continue
            key = "page-" + hashlib.sha256(text.encode()).hexdigest()[:24]  # metin değişmediyse model yeniden çağrılmaz
            found = None if refresh else _load(key)
            if found is None:
                found = _rules(text)
                if seg["name"] and any(not found[f] for f in FIELDS) and calls < 20:
                    if model is None:
                        try:
                            model = await llm() if callable(llm) else llm
                        except Exception:  # noqa: BLE001 — model yoksa kural sonucu yeter
                            model = False
                    try:
                        calls += 1
                        found.update(await _model_fill(model, text, found))
                    except Exception:  # noqa: BLE001
                        pass
                _save(key, found)
            facts = [f for f in FIELDS + EXTRA if found.get(f)]
            if not seg["name"] and len(facts) < 2:
                continue  # program adı da bilgisi de olmayan genel metin (iletişim kutusu vb.) kart olmaz
            evidence = next((found[f] for f in ("son_basvuru", "ucret", "kontenjan", "ales_sarti", "dil_sarti") if found.get(f)), "") or text[:300]
            entry = {**found, "title": (seg["name"] or title)[:200], "page": title[:160] if seg["name"] and seg["name"] != title else "",
                     "kaynak_url": row["url"], "alinma_tarihi": stamp, "kanit_metni": evidence, "official": True, "text": fold(text)[:4000]}
            is_outside = re.search(_OUTSIDE, fold(entry["title"] + " " + text[:400])) and not _PROGRAM.search(fold(entry["title"]))
            (outside if is_outside else out).append(entry)
            made = True
        if not made:
            links.append({"title": title[:160], "url": row["url"]})
    out.sort(key=lambda x: (-sum(bool(x.get(f)) for f in FIELDS), x["title"]))
    data = {**empty, "programs": out[:60], "outside": outside[:20], "links": links[:20], "searched": bool(rows)}
    if rows:
        _save(f"uni-{uid}", {"ts": time.time(), "data": data})
    return data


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


# ------------------------------------------------------------------ meslek → alan terimleri
async def terms(llm, job: str, dept: str) -> dict:
    """Meslek ve lisans bölümü için alan terimleri (Türkçe ve İngilizce): tek model çağrısı, meslek başına diskte saklanır.
    Model yoksa yalnız yazılan kelimelerle döner (saklanmaz)."""
    job, dept = clean(job)[:60], clean(dept)[:80]
    plain = {"tr": [x for x in (job, dept) if x], "en": [], "model": False}
    if not job and not dept:
        return plain
    key = "terms-" + hashlib.sha256(f"{fold(job)}|{fold(dept)}".encode()).hexdigest()[:24]
    hit = _load(key)
    if hit:
        return hit
    try:
        model = await llm() if callable(llm) else llm
    except Exception:  # noqa: BLE001
        model = None
    if not model or not getattr(model, "available", False):
        return plain
    schema = {"type": "object", "required": ["tr", "en"], "properties": {"tr": {"type": "array", "items": {"type": "string"}},
                                                                             "en": {"type": "array", "items": {"type": "string"}}}}
    try:
        answer = await model.json(
            "Bir meslek sahibi lisansüstü program ve danışman arıyor. Mesleğinin ve lisans bölümünün ait olduğu akademik alanı "
            "anlatan 4-7 Türkçe ve 4-7 İngilizce terim ver (alan ve alt alan adları; ör. mimar → mimarlık, yapı, kentsel tasarım / "
            "architecture, building, urban design). Derece adları (yüksek lisans, doktora) ve genel kelimeler verme.\n"
            f"Meslek: {job or '—'}\nLisans bölümü: {dept or '—'}", schema=schema, fast=True, timeout=40) or {}
    except Exception:  # noqa: BLE001
        return plain
    tidy = lambda rows: list(dict.fromkeys(clean(str(x))[:50] for x in (rows or []) if clean(str(x))))[:8]  # noqa: E731
    result = {"tr": tidy(plain["tr"] + list(answer.get("tr") or [])), "en": tidy(answer.get("en")), "model": True}
    if result["en"]:
        _save(key, result)
    return result
