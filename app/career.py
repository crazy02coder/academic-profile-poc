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


async def programs(uid: str, llm, refresh: bool = False) -> dict:
    from . import student_view
    data = await student_view.get(uid, llm, refresh, section="graduate")
    group = (data.get("groups") or {}).get("graduate") or {}
    # Sayfa, program başlıklarına göre bölünür: her program kendi başlığı altındaki metinle ayrı karttır; böylece bir
    # programın ALES/ücret bilgisi başka programa yazılmaz. Program başlığı taşımayan sayfa tek kart kalır.
    pages: dict[str, dict] = {}
    current: dict[str, str] = {}
    for item in group.get("items") or []:
        url = item.get("source_url") or ""
        if not url:
            continue
        page_title = item.get("source_title") or item.get("title") or url
        heading = clean(item.get("title") or "")
        if _PROGRAM.search(fold(heading)) and len(heading) <= 140:
            current[url] = heading
        name = current.get(url, "")
        key = f"{url}#{fold(name)}" if name else url
        page = pages.setdefault(key, {"title": name or page_title, "page": page_title if name else "", "url": url, "parts": [], "official": item.get("official", True)})
        page["parts"].append(" ".join(x for x in (item.get("title"), item.get("quote") or item.get("detail")) if x))
    stamp = time.strftime("%Y-%m-%d", time.localtime(data.get("checked_at") or time.time()))
    model, out, outside = None, [], []
    for page in list(pages.values())[:24]:
        url = page["url"]
        text = "\n".join(dict.fromkeys(page["parts"]))
        key = "page-" + hashlib.sha256(text.encode()).hexdigest()[:24]  # metin değişmediyse model yeniden çağrılmaz
        row = None if refresh else _load(key)
        if row is None:
            row = _rules(text)
            if any(not row[f] for f in FIELDS):
                if model is None:
                    try:
                        model = await llm() if callable(llm) else llm
                    except Exception:  # noqa: BLE001 — model yoksa kural sonucu yeter
                        model = False
                try:
                    row.update(await _model_fill(model, text, row))
                except Exception:  # noqa: BLE001
                    pass
            _save(key, row)
        evidence = next((row[f] for f in ("son_basvuru", "ucret", "kontenjan", "ales_sarti", "dil_sarti") if row.get(f)), "") or text[:300]
        entry = {**row, "title": clean(page["title"])[:200], "page": clean(page["page"])[:160], "kaynak_url": url, "alinma_tarihi": stamp, "kanit_metni": evidence,
                 "official": page["official"], "text": fold(text)[:4000]}
        (outside if re.search(_OUTSIDE, fold(page["title"] + " " + text[:600])) and not re.search(r"yuksek lisans|doktora", fold(page["title"])) else out).append(entry)
    return {"uid": uid, "status": data.get("status") or "", "home": data.get("home") or "", "checked_at": stamp,
            "programs": out, "outside": outside, "links": (group.get("links") or [])[:20]}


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
