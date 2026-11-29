"""Meslek Danışmanı (lisansüstü program kataloğu + program ayrıntısı) ve yayından tez önerisi.

KATALOG — yalnız program listesi, model çağrısı yok. Kayıt: id, ad, alan, duzey, ogretim, dil, enstitu, grup,
kaynak_url, alinma_tarihi, kaynak_turu. duzey/ogretim/dil yalnız programın adında (kendi satırında) açıkça yazıyorsa
dolar; yazmıyorsa "bilinmiyor" (tahmin yok, başlıktan devralma yok). Kaynak sırası: catalogs modülünün graduate()
işlevi → enstitü/lisansüstü liste sayfaları (student_view'in kayıtlı bağlantı dizini ve "graduate" başlığının kayıtlı
bağlantıları) → son çare en çok 3 arama sorgusu. 7 gün saklanır; aynı üniversite için süren taramaya eklenilir (TASKS).

AYRINTI — yalnız tıklanan program: sayfası okunur, programa ait bölüm ayrılır, alanlar kuralla çıkarılır, boş alan için
en çok tek model çağrısı yapılır (sayfada birebir geçmeyen yanıt atılır). Yanıt iki bloktur: "program" (o programa ait
olduğu kesin) ve "enstitu_geneli" (enstitünün genel başvuru/ücret/takvim sayfaları; enstitü başına bir kez okunur).

Tez önerisi: yalnız yayının başlığı, özeti, yılı, yazarları ve anahtar kelimeleriyle tek model çağrısı.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import re
import time

from .config import ROOT
from .text import clean, fold

CACHE = ROOT / "data" / "career"
TASKS: dict[str, asyncio.Task] = {}
EMPTY_TTL = 3600  # yalnız BOŞ katalog bir saat sonra yeniden denenir; dolu kayıt kullanıcı yenileyene kadar kalır
ENOUGH = 3  # bir kaynak en az bu kadar program verirse sonraki kaynağa gidilmez
FIELDS = ("ogretim_sekli", "tezli_mi", "ales_sarti", "dil_sarti", "ucret", "kontenjan", "son_basvuru")
EXTRA = ("hazirlik",)


def _load(key: str):
    try:
        return json.loads((CACHE / f"{key}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _save(key: str, value) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / f"{key}.json").write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")


# ------------------------------------------------------------------ program adı → kayıt (kural tabanlı, tam kelime)
_DROP2 = {"yuksek lisans", "sanatta yeterlik", "lisans sonrasi", "uzaktan ogretim", "uzaktan egitim", "ikinci ogretim",
          "anabilim dali", "bilim dali", "with thesis", "without thesis", "non thesis"}
_DROP1 = {"tezli", "tezsiz", "doktora", "butunlesik", "programi", "programlari", "program", "ingilizce", "turkce", "orgun",
          "uzaktan", "io", "phd", "msc", "abd", "english", "ph d", "m s", "m a", "m b a", "mba", "ms", "ma", "lisansustu"}
# meslek grubu → program ADINDA aranan terimler (katlanmış, tam kelime ya da tam söz öbeği)
GROUPS = {
    "saglik": ("Sağlık", "saglik sagligi tip tibbi hemsirelik hemsireligi eczacilik ebelik fizyoterapi rehabilitasyon beslenme diyetetik "
               "odyoloji anatomi fizyoloji farmakoloji histoloji embriyoloji klinik cerrahi pediatri psikiyatri epidemiyoloji "
               "dis|hekimligi veteriner gerontoloji ergoterapi"),
    "hukuk": ("Hukuk", "hukuk hukuku adalet"),
    "egitim": ("Eğitim", "egitim egitimi egitiminde ogretim ogretimi ogretmenligi ogretmenlik rehberlik pedagoji okul|oncesi"),
    "yazilim_bilisim": ("Yazılım ve bilişim", "bilgisayar yazilim bilisim yapay|zeka veri siber bilgi|guvenligi enformatik "
                        "bilgi|sistemleri bilgi|teknolojileri oyun|teknolojileri robotik"),
    "mimarlik_tasarim": ("Mimarlık ve tasarım", "mimarlik mimari tasarim tasarimi sehir|planlama kentsel peyzaj restorasyon"),
    "muhendislik": ("Mühendislik", "muhendislik muhendisligi muhendisliginde mekatronik nanoteknoloji"),
    "isletme_finans_yonetim": ("İşletme, finans ve yönetim", "isletme isletmeciligi finans finansal yonetim yonetimi mba muhasebe iktisat "
                               "ekonomi ekonomisi bankacilik pazarlama lojistik girisimcilik ticaret ticareti sigortacilik denetim"),
    "fen": ("Fen bilimleri", "matematik fizik kimya biyoloji istatistik genetik biyoteknoloji biyokimya astronomi jeoloji"),
    "sosyal": ("Sosyal bilimler", "psikoloji sosyoloji tarih tarihi felsefe iletisim siyaset uluslararasi|iliskiler kamu|yonetimi "
               "sosyal|hizmet cografya arkeoloji antropoloji dil|ve|edebiyati edebiyat ilahiyat gazetecilik halkla|iliskiler turizm"),
    "sanat": ("Sanat", "sanat sanati sanatlari muzik resim heykel sinema tiyatro grafik seramik moda fotograf"),
    "diger": ("Diğer", ""),
}
_TERMS = [(key, [t.replace("|", " ") for t in terms.split()]) for key, (_, terms) in GROUPS.items()]


def _levels(folded: str) -> list[str]:
    """Adda açıkça yazan düzey(ler). [] = program kalıbına uymuyor; ["bilinmiyor"] = program ama düzeyi/tez türü yazmıyor."""
    if re.search(r"\bsanatta yeterlik\b", folded):
        return ["sanatta_yeterlik"]
    if re.search(r"\bbutunlesik\b|\blisans sonrasi doktora\b", folded):
        return ["butunlesik_doktora"]
    out = []
    master = re.search(r"\byuksek lisans\b|\bmaster\b|\bmba\b|\bmsc\b|\bm s\b|\bm a\b|\bm b a\b|\bms\b|\bma\b|\blisansustu programi\b", folded)
    if re.search(r"\btezli\b|\bwith thesis\b", folded):
        out.append("tezli_yl")
    if re.search(r"\btezsiz\b|\bnon thesis\b|\bwithout thesis\b", folded):
        out.append("tezsiz_yl")
    if re.search(r"\bdoktora\b|\bphd\b|\bph d\b", folded):
        out.append("doktora")
    if out:
        # "X (MS, Ph.D.)" / "X Yüksek Lisans ve Doktora": tez türü yazmayan yüksek lisans da ayrı kayıt olur
        return (["bilinmiyor"] if master and not {"tezli_yl", "tezsiz_yl"} & set(out) else []) + out
    if re.search(r"\bsertifika\b|\bcertificate\b", folded):
        return ["sertifika"]
    return ["bilinmiyor"] if master else []


def _alan(name: str) -> str:
    """Düzey, öğretim şekli ve dil sözcüklerinden arındırılmış program adı."""
    words = [w for w in re.split(r"[\s/()\[\],;:–—-]+", clean(name)) if w]
    folded, keep, i = [fold(w) for w in words], [], 0
    while i < len(words):
        if i + 1 < len(words) and f"{folded[i]} {folded[i + 1]}" in _DROP2:
            i += 2
        elif folded[i] in _DROP1 or not folded[i] or folded[i].isdigit():
            i += 1
        else:
            keep.append(words[i])
            i += 1
    while keep and fold(keep[-1]) in {"ve", "veya"}:
        keep.pop()
    return " ".join(keep)


def group_of(alan: str) -> str:
    """Program adında en önce geçen terimin grubu (eşitlikte tablo sırası). Hiçbiri geçmiyorsa "diger"."""
    text = f" {fold(alan)} "
    best = (len(text), "diger")
    for key, terms in _TERMS:
        for term in terms:
            at = text.find(f" {term} ")
            if 0 <= at < best[0]:
                best = (at, key)
    return best[1]


def _records(name: str, url: str, institute: str, kind: str, stamp: str) -> list[dict]:
    """Bir satır → kayıt(lar). "X (Tezli/Tezsiz)" iki kayıt olur. Program kalıbına uymayan satır kayıt olmaz."""
    name = clean(name).split(" · ")[-1]
    name = re.sub(r"\(yeni sekme[^)]*\)?|^[>•·*\-\s]+|\s*Ders Kataloğu\s*$", "", name)
    name = clean(re.split(r"\s+[₺$€]?\d", name)[0])
    name = re.sub(r"\b(.{6,40}?)\s+\1(?=\s|$)", r"\1", name)  # kartta iki kez yazan etiket ("Tezli Yüksek Lisans Tezli Yüksek Lisans X")  # tablo satırı: adın ardından gelen kontenjan / ücret sayıları ada girmez
    folded = fold(name)
    levels = _levels(folded)
    alan = _alan(name)
    if (not levels or len(name) > 130 or len(fold(alan)) < 3 or len(alan.split()) > 7 or re.search(r"\d{3}", name)
            or re.search(r"\b(tezli|tezsiz|profesyonel|doktora)\b.*\b\1\b", folded)  # yan yana yapışmış iki satır
            or re.search(r"\b(?:basvuru|duyuru|sonuc|takvim|yonetmeli|yonerge|kriter|surec|aciklama|seminer|mezun|kilavuz|rehber|programlari|programs|"
                         r"ogrenci|hakkinda|kontenjan|icin|olan|uzere|gerekli|kabul|derecesi|egitimine|andi|belge|home|requirement|dersler|dersleri|listesi|sunlardir|mufredat|sekildedir|konusunun|kredi|tum|ucret|sinav|kayit|ilke|esas|dersi|tezi|tezleri|projesi|calismasi|yeterlik)\w*\b|\bform(?:u|lar|lari)?\b|\bprogram adi\b", folded)):
        return []
    mode = ("uzaktan" if re.search(r"\buzaktan\b|\bonline\b|\bdistance\b", folded) else
            "ikinci_ogretim" if re.search(r"\bikinci ogretim\b|\bio\b", folded) else
            "orgun" if re.search(r"\borgun\b", folded) else "bilinmiyor")
    lang = "en" if re.search(r"\bingilizce\b|\benglish\b", folded) else "tr" if re.search(r"\bturkce\b|\bturkish\b", folded) else "bilinmiyor"
    return [{"id": hashlib.sha1(f"{fold(alan)}|{level}|{mode}|{lang}".encode()).hexdigest()[:12], "ad": name, "alan": alan, "duzey": level,
             "ogretim": mode, "dil": lang, "enstitu": clean(institute)[:120], "grup": group_of(alan), "kaynak_url": url,
             "alinma_tarihi": stamp, "kaynak_turu": kind} for level in levels]


# ------------------------------------------------------------------ sayfa okuma
_HTML: dict[str, tuple[str, str]] = {}  # son okunan sayfaların (tarayıcıyla açılmış olabilir) HTML'i: raw_rows için


async def read_page(client, url: str, domain: str, render: bool = True, fresh: bool = False) -> tuple[str, list[dict], list[dict]]:
    """Sayfanın başlığı, başlık altı blokları ve bağlantıları. Önce düz okuma (disk önbelleğiyle; fresh=True önbelleği
    atlar); düz isteği reddeden (403) site ya da metni boş gelen sayfa (render=True) tarayıcıyla okunur. PDF, Excel ve
    görsel (OCR) belgelerin metni satır satır tek blok olur."""
    from . import doc_text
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
    doc = doc_text.kind(raw, mime)
    if doc != "html":
        text = await asyncio.wait_for(asyncio.to_thread(doc_text.text, raw, doc), 90)
        return "", ([{"heading": "", "text": text[:30000]}] if text.strip() else []), []
    from .catalogs import base
    html = base.decode(raw)
    blocks = await asyncio.to_thread(sv._body_blocks, html)
    if sum(len(b["text"]) for b in blocks) < 200:  # bilgi görsel olarak yayımlanmış (ücret tablosu resmi): OCR, tarayıcıdan önce
        blocks += await _image_blocks(client, html, final)
    if render and sum(len(b["text"]) for b in blocks) < 400:
        try:
            rendered = await asyncio.wait_for(sv._render_shared(final, domain), 30)
        except Exception:  # noqa: BLE001 — tarayıcı yoksa düz okuma sonucu kalır
            rendered = None
        if rendered:
            html = rendered[0]
            blocks = await asyncio.to_thread(sv._body_blocks, html) + [b for b in blocks if b.get("heading") == OCR_HEADING]
    if len(_HTML) > 64:
        _HTML.pop(next(iter(_HTML)))
    _HTML[url] = (html, final)
    page = await asyncio.to_thread(sv._page, html, final, domain) or {}
    return clean(page.get("title") or ""), blocks, page.get("links") or []


OCR_HEADING = "Görselden okunan metin (OCR)"
_NOT_CONTENT_IMG = re.compile(r"logo|icon|favicon|sprite|flag|avatar|banner|\.svg|\.gif", re.I)


async def _image_blocks(client, html: str, base_url: str) -> list[dict]:
    """Sayfadaki içerik görsellerinin (logo, simge dışı; en çok 4) OCR metni. Her blok "görselden okundu" başlığı taşır."""
    from urllib.parse import urljoin
    from . import doc_text
    from .org_assets import read_public
    srcs = [urljoin(base_url, s) for s in re.findall(r"<img[^>]+?src=[\"']([^\"']+)", html, re.I) if not _NOT_CONTENT_IMG.search(s)]
    out = []
    for src in list(dict.fromkeys(srcs))[:4]:
        try:
            try:
                raw, mime, _ = await read_public(client, src, 8_000_000)
            except Exception:  # noqa: BLE001 — bazı siteler art arda isteği kısa süre reddeder: bir kez daha
                await asyncio.sleep(6)
                raw, mime, _ = await read_public(client, src, 8_000_000)
            text = await asyncio.wait_for(asyncio.to_thread(doc_text.image, raw), 60)
        except Exception:  # noqa: BLE001 — okunamayan görsel atlanır
            continue
        if len(text) > 40:
            out.append({"heading": OCR_HEADING, "text": text})
    return out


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


_TEZLI = re.compile(r"\btezli\b|\bwith thesis\b|\bthesis (?:based|option|track)\b")
_TEZSIZ = re.compile(r"\btezsiz\b|\bnon thesis\b|\bwithout thesis\b")


async def _resolve_levels(client, found: dict, domain: str, list_urls: set, refresh: bool) -> None:
    """Tez türü adında yazmayan yüksek lisans kayıtları. Aynı alanın türü bilinen kaydı varsa belirsiz kayıt düşer;
    yoksa programın kendi sayfası (adres, başlık, ara başlıklar, ilk paragraflar) okunur ve orada yazan tür alınır.
    Sayfa türü söylemiyorsa kayıt "belirtilmemiş" kalır (tahmin yok)."""
    typed = {fold(r["alan"]) for r in found.values() if r["duzey"] in ("tezli_yl", "tezsiz_yl")}
    for rid in [k for k, r in found.items() if r["duzey"] == "bilinmiyor" and fold(r["alan"]) in typed]:
        found.pop(rid)
    todo = [r for r in found.values() if r["duzey"] == "bilinmiyor" and r["kaynak_url"] not in list_urls][:250]
    gate = asyncio.Semaphore(6)

    async def one(rec):
        async with gate:
            try:
                title, blocks, _ = await asyncio.wait_for(read_page(client, rec["kaynak_url"], domain, render=False, fresh=refresh), 25)
            except Exception:  # noqa: BLE001 — okunamayan sayfa: kayıt olduğu gibi kalır
                return rec, []
        text = fold(" ".join([rec["kaynak_url"], title, *(b.get("heading") or "" for b in blocks), *(b["text"][:1500] for b in blocks[:6])]))
        return rec, [label for label, pattern in (("Tezli", _TEZLI), ("Tezsiz", _TEZSIZ)) if pattern.search(text)]
    for rec, labels in await asyncio.gather(*(one(r) for r in todo)):
        if labels:
            found.pop(rec["id"], None)
            for label in labels:
                for new in _records(f"{rec['ad']} {label}", rec["kaynak_url"], rec["enstitu"], rec["kaynak_turu"], rec["alinma_tarihi"]):
                    found.setdefault(new["id"], new)


QUERIES = ("lisansüstü programlar yüksek lisans doktora", "enstitü programlar tezli tezsiz yüksek lisans", "doktora programları")


async def _discover(home: str) -> list[dict]:
    """Son çare: program LİSTESİ sayfalarını kurumun alan adında en çok 3 sorguyla arar."""
    from urllib.parse import urlsplit
    from .discover import registrable
    from .student_view import _url_key
    from .websearch import site_results_race
    domain = registrable(urlsplit(home).hostname or "")
    found = await asyncio.gather(*(site_results_race(home, q, None, k=5) for q in QUERIES), return_exceptions=True)
    rows, seen = [], set()
    for part in found:
        for row in part if isinstance(part, list) else []:
            url = row.get("url") or ""
            key = _url_key(url) if url else ""
            if key and key not in seen and registrable(urlsplit(url).hostname or "") == domain:
                seen.add(key)
                rows.append({"url": url, "title": clean(row.get("title") or "")[:200]})
    return rows[:6]


_LIST = re.compile(r"enstitu|lisansustu|yuksek lisans|doktora|graduate|institute")
_GENERAL = {"basvuru": r"basvuru|kabul|kosul|admission|application", "ucret": r"ucret|harc|katki payi|tuition|fee",
            "takvim": r"takvim|calendar"}
_OUTSIDE = {"surekli_egitim": r"surekli egitim|\bsem\b|sertifika|yasam boyu", "ozel_ogrenci": r"ozel ogrenci"}


def _known_links(uid: str) -> list[dict]:
    """Daha önceki taramalarda görülen bağlantılar (yeni tarama başlatmaz): bağlantı dizini + "graduate" başlığının kayıtları."""
    from . import student_view as sv
    rows = [{"title": t, "url": r["u"]} for r in sv._index(uid).get("links", {}).values() for t in r.get("t", [])]
    saved = sv._load(uid, "graduate") or {}
    group = (saved.get("groups") or {}).get("graduate") or {}
    rows += [{"title": x.get("title", ""), "url": x.get("url", "")} for x in group.get("links") or []]
    rows += [{"title": x.get("title", ""), "url": x.get("source_url", "")} for x in saved.get("web") or [] if x.get("official")]
    seen, out = set(), []
    for row in rows:
        if row["url"] and row["url"] not in seen:
            seen.add(row["url"])
            out.append(row)
    return out


async def _build(uid: str, refresh: bool) -> dict:
    from urllib.parse import urlsplit
    from . import catalogs, yokdir
    from .catalogs import pages
    from .config import USER_AGENT
    from .discover import registrable
    from .org_assets import public_client, university_home
    stamp, notes = time.strftime("%Y-%m-%d"), []
    home = await university_home(uid) or ""
    data = {"uid": uid, "home": home, "built": stamp, "kaynak": "", "notes": notes, "programs": [], "genel": [], "ek": [],
            "groups": [{"key": k, "label": label} for k, (label, _) in GROUPS.items()]}
    if not home:
        notes.append("Kurumun resmî site adresi bulunamadı; program listesi okunamadı.")
        return data
    domain = registrable(urlsplit(home).hostname or "")
    institutes = [f for f in (yokdir._stale(f"fac2-{uid}") or []) if "enstitu" in fold(f)]
    if not institutes:
        notes.append("YÖK birim listesi kayıtlı değil; enstitü adları olmadan arandı.")
    known = _known_links(uid)
    for row in known:  # enstitü genel sayfaları ve derece dışı seçenekler: yalnız kayıtlı bağlantılardan, yeni tarama yok
        text = fold(row["title"] + " " + row["url"])
        for kind, pattern in _GENERAL.items():
            if re.search(pattern, text) and _LIST.search(text):
                data["genel"].append({"tur": kind, "ad": clean(row["title"])[:160], "url": row["url"], "alinma_tarihi": stamp})
        for kind, pattern in _OUTSIDE.items():
            if re.search(pattern, text):
                data["ek"].append({"tur": kind, "ad": clean(row["title"])[:160], "url": row["url"], "alinma_tarihi": stamp})
    kp = pages.known(home)  # bu kurum için elle bulunup doğrulanmış sayfalar: aramadan önce bunlar okunur
    data["genel"] = [{"tur": kind, "ad": label, "url": url, "alinma_tarihi": stamp, "bilinen": True}
                     for kind, label in (("basvuru", "Lisansüstü başvuru koşulları"), ("ucret", "Lisansüstü öğrenim ücretleri"))
                     for url in kp.get("apply" if kind == "basvuru" else "grad_fees", [])] + data["genel"]
    data["genel"], data["ek"] = data["genel"][:12], data["ek"][:12]
    found: dict[str, dict] = {}

    def add(rows: list[dict]) -> None:
        for rec in rows:
            found.setdefault(rec["id"], rec)

    # 1) kurumun katalog modülü
    try:
        rows = await asyncio.wait_for(catalogs.graduate(home, refresh), 40)
    except Exception:  # noqa: BLE001 — modül okuyamazsa genel yola geçilir
        rows = None
    for row in rows or []:
        add(_records(row["name"], row.get("url") or home, row.get("institute") or "", "modul", stamp))
    if len(found) >= ENOUGH:
        data["kaynak"] = "modul"
    else:
        async with public_client(timeout=15, headers={"User-Agent": USER_AGENT, "Accept-Language": "tr"}) as client:
            async def scan(pages: list[dict], kind: str) -> None:
                gate = asyncio.Semaphore(3)

                async def one(row):
                    async with gate:
                        try:
                            return row, await asyncio.wait_for(read_page(client, row["url"], domain, render=kind == "bilinen_sayfa", fresh=refresh), 40)
                        except Exception:  # noqa: BLE001 — okunamayan sayfa atlanır
                            return row, ("", [], [])
                def fix(line: str, row: dict) -> str:
                    """Sayfaya özgü okuma kuralları (catalogs/pages.py): derece kodları ve "yalın yüksek lisans = tezli"."""
                    if row.get("codes"):
                        line = re.sub(r"\(([\d,\s]+)\)", lambda m: " " + " ".join(row["codes"].get(d.strip(), "") for d in m[1].split(",")) + " ", line)
                    if row.get("plain") and "yuksek lisans" in fold(line) and not re.search(r"tezli|tezsiz", fold(line)):
                        line += " " + row["plain"]
                    return line

                for row, (title, blocks, links) in await asyncio.gather(*(one(r) for r in pages)):
                    head = clean((title or row["title"]).split("|")[0])
                    institute = row.get("institute") or head if row.get("institute") or "enstitu" in fold(head) else next((i for i in institutes if fold(i) in fold(title + " " + row["title"])), "")
                    if row.get("page"):  # sayfanın kendisi tek bir alanın programlarıdır: ad sayfa başlığından, düzeyler sayfada geçenlerden
                        field = clean(re.sub(r"(?i)\s*(b[öo]l[üu]m[üu]\s+)?lisans\s*[üu]st[üu].*$", "", head.split(" - ")[0]))
                        text = fold(" ".join((b.get("heading") or "") + " " + (b.get("text") or "") for b in blocks))
                        for word in [w for w in ("Tezli Yüksek Lisans", "Tezsiz Yüksek Lisans", "Doktora") if f" {fold(w)} " in f" {text} "] or ["Yüksek Lisans"]:
                            add(_records(f"{field} {word}", row["url"], institute, kind, stamp) if field and blocks else [])
                        continue
                    for link in links:  # bağlantı satırları
                        name, target = link.get("title") or "", link.get("url") or row["url"]
                        # düzeyi yalnız sayfa başlığında yazan listeler: ad, ders kataloğuna giden bağlantıysa sayfanın düzeyiyle okunur
                        name = fix(name, row)
                        add(_records(name, target, institute, kind, stamp) or (_records(f"{name} {row['hint']}", target, institute, kind, stamp)
                            if row.get("hint") and re.search(r"bologna|ects|katalog|bilgipaketi", target) else []))
                    for block in blocks:  # tablo satırları ve liste maddeleri (bağlantısız programlar)
                        for line in [block.get("heading") or "", *re.split(r"\n| · | \| ", block.get("text") or "")]:
                            if len(line) <= 160:
                                add(_records(fix(line, row), row["url"], institute, kind, stamp))
                    if kind == "bilinen_sayfa":  # genel blok okuyucunun kaçırdığı kart / tablo / menü satırları: ham sayfanın her öğesi
                        for line, target in await asyncio.to_thread(raw_rows, row["url"]):
                            add(_records(fix(line, row), target or row["url"], institute, kind, stamp))

            # 2) enstitü / lisansüstü liste sayfaları (kayıtlı bağlantılardan)
            await scan([{"url": u, "title": inst, "institute": inst, **(opt[0] if opt and isinstance(opt[0], dict) else {"hint": "".join(opt)})}
                        for u, inst, *opt in kp.get("graduate", [])], "bilinen_sayfa")
            lists = [] if len(found) >= ENOUGH else [r for r in known if _LIST.search(fold(r["title"] + " " + r["url"])) and registrable(urlsplit(r["url"]).hostname or "") == domain]
            lists.sort(key=lambda r: not re.search(r"program", fold(r["title"] + " " + r["url"])))
            await scan(lists[:8], "enstitu_sayfasi")
            if len(found) >= ENOUGH:
                data["kaynak"] = next(iter(found.values()))["kaynak_turu"]
            else:
                # 3) son çare: arama (en çok 3 sorgu), yalnız liste sayfası bulmak için
                try:
                    await scan(await _discover(home), "arama")
                except Exception:  # noqa: BLE001
                    notes.append("Arama servisine ulaşılamadı.")
                data["kaynak"] = "arama" if found else ""
            await _resolve_levels(client, found, domain, {row[0] for row in kp.get("graduate", [])}, refresh)
    data["programs"] = sorted(found.values(), key=lambda r: (r["grup"], fold(r["alan"]), r["duzey"]))
    if not found:
        notes.append("Kurumun sitesinde program adı taşıyan bir liste bulunamadı.")
    return data


async def catalog(uid: str, refresh: bool = False) -> dict:
    """Katalog: yerel kayıt → veri seti → canlı tarama. Kullanıcı yenileyene kadar saklanır (boşsa 1 saat sonra yeniden
    denenir). Eşzamanlı istekler aynı taramaya bağlanır."""
    from . import uni_dataset
    saved = None if refresh else _load(f"catalog3-{uid}")
    if saved and (saved["data"].get("programs") or time.time() - saved.get("ts", 0) < EMPTY_TTL):
        return saved["data"]
    if not refresh and (ready := await uni_dataset.load(uid, "catalog")) and ready.get("programs"):
        _save(f"catalog3-{uid}", {"ts": time.time(), "data": ready})
        return ready
    key = f"catalog:{uid}"
    task = TASKS.get(key)
    if task is None:
        async def run():
            data = await _build(uid, refresh)
            _save(f"catalog3-{uid}", {"ts": time.time(), "data": data})
            return data
        task = TASKS[key] = asyncio.create_task(run())
        task.add_done_callback(lambda done: TASKS.pop(key, None) if TASKS.get(key) is done else None)
    return await asyncio.shield(task)


# ------------------------------------------------------------------ program ayrıntısı
_MONEY = r"\d[\d.,]*\s*(?:tl|try|usd|eur|euro|dolar|₺|\$|€)"
_DATE = r"\d{1,2}[./]\d{1,2}[./]\d{2,4}|\d{1,2}\s+(?:ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)"
# alan → cümlede aranan kalıp (küçük harfli, Türkçe harfleri sadeleştirilmiş, NOKTALAMASI KORUNMUŞ metin üzerinde)
_RULES = {
    "ogretim_sekli": r"\buzaktan (?:ogretim|egitim)\b|\bikinci ogretim\b|\borgun (?:ogretim|egitim)\b|\bhafta sonu\b|\bhafta ici aksam\b",
    "tezli_mi": r"\btezli\b|\btezsiz\b",
    "ales_sarti": r"\bales\b",
    "dil_sarti": r"\byds\b|\byokdil\b|\btoefl\b|yabanci dil|ingilizce yeterlik",
    "ucret": rf"(?:ucret|harc|katki payi)[^.]*?{_MONEY}|{_MONEY}[^.]*?(?:ucret|harc|katki payi)",
    "kontenjan": r"kontenjan[^.]*?\d|\d[^.]*?kontenjan",
    "son_basvuru": rf"(?:son basvuru|basvuru tarih|basvurular|deadline)[^.]*?(?:{_DATE})",
    "hazirlik": r"bilimsel hazirlik",
}
_TR = str.maketrans("çğıöşü", "cgiosu")


def _soft(text: str) -> str:
    return text.replace("İ", "i").replace("I", "ı").lower().translate(_TR)


def _sentences(text: str) -> list[str]:
    return [s for s in (clean(x) for x in re.split(r"(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ])|\n+| · ", text)) if 8 <= len(s) <= 600]


def _usable(value: str) -> bool:
    """Tablo başlığı, sayı yığını ya da "tıklayınız" bağlantı metni bilgi sayılmaz."""
    words = value.split()
    soft = _soft(value)
    return bool(words) and not (len(words) > 6 and sum(any(c.isdigit() for c in w) for w in words) / len(words) > 0.4) \
        and not value.rstrip().endswith("?") and "tiklay" not in soft and not re.search(r"\b(?:birim adi|program turu|alt birim)\b", soft)


def _rules(text: str) -> dict:
    """Her alan, kalıbı taşıyan ilk kullanılabilir cümlenin kendisidir (birebir alıntı). Ücret, başvuru ücreti değildir."""
    out = dict.fromkeys(FIELDS + EXTRA, "")
    for sentence in _sentences(text):
        soft = _soft(sentence)
        if not _usable(sentence):
            continue
        for field, pattern in _RULES.items():
            if not out[field] and re.search(pattern, soft) and not (field == "ucret" and "basvuru ucret" in soft):
                out[field] = sentence
    return out


_LEVEL_AFTER = re.compile(r"\b(?:tezli|tezsiz|yuksek|doktora|program\w*|ms|ma|msc|phd|ph|ikinci|uzaktan|ingilizce|turkce)\b")


def _program_rows(text: str, alan: str, others: set[str]) -> list[str]:
    """Birden çok programı alt alta anlatan belgede (koşul, kontenjan, ücret tablosu) bu programın satırları: programın adıyla
    başlayıp bir sonraki programın adına kadar süren parçalar. Ad, ardından düzey sözcüğü geliyorsa program başlığı sayılır."""
    toks = [(sub, m.start(), m.end()) for m in re.finditer(r"\S+", text) for sub in fold(m.group()).split()]
    words, own = [t[0] for t in toks], fold(alan).split()
    if not own or not toks:
        return []
    heads: dict[str, list[list[str]]] = {}
    for name in others:
        seq = fold(name).split()
        if seq and seq != own:
            heads.setdefault(seq[0], []).append(seq)

    def head_at(i: int, seq: list[str]) -> bool:
        return words[i:i + len(seq)] == seq and bool(_LEVEL_AFTER.search(" ".join(words[i + len(seq):i + len(seq) + 5])))
    out, i = [], 0
    while i < len(words):
        if not head_at(i, own):
            i += 1
            continue
        j = i + len(own)
        while j < len(words) and j < i + 220 and not head_at(j, own) and not any(head_at(j, s) for s in heads.get(words[j], [])):
            j += 1
        out.append(text[toks[i][1]:toks[j - 1][2]])
        i = j
    return out


async def _model_fill(llm, text: str, found: dict, program: str = "") -> dict:
    """Boş kalan alanlar için tek çağrı. Yanıt yalnız metinde birebir geçiyorsa kabul edilir."""
    missing = [f for f in FIELDS if not found[f]]
    if not missing or not llm or not getattr(llm, "available", False):
        return {}
    schema = {"type": "object", "properties": {f: {"type": "string"} for f in missing}}
    answer = await llm.json(
        "Aşağıdaki lisansüstü program metninden yalnız istenen alanları çıkar. Her alanın değeri metinden BİREBİR "
        "kopyalanmış tek bir cümle ya da ifade olsun. Metinde yazmıyorsa alanı boş bırak; tahmin etme.\n"
        "Alanlar: ogretim_sekli (örgün/uzaktan/ikinci öğretim), tezli_mi, ales_sarti, dil_sarti, ucret (ÖĞRENİM ücreti; başvuru "
        "ücreti değil), kontenjan, son_basvuru.\n"
        + (f"Metin birden çok programı içerebilir: yalnız '{program}' programına ait değeri al, başka programın değerini alma.\n" if program else "")
        + "\n"
        f"İstenen alanlar: {', '.join(missing)}\n\nMETİN:\n{text[:30000]}", schema=schema, fast=True, timeout=40) or {}
    low = fold(text)
    return {f: clean(str(v))[:400] for f, v in answer.items()
            if f in missing and v and fold(str(v)) and fold(str(v)) in low and _usable(clean(str(v)))}


def _own_text(title: str, blocks: list[dict], alan: str) -> str:
    """Programa ait olduğu kesin metin: sayfanın başlığı programın adını taşıyorsa bütün sayfa; değilse yalnız başlığında
    programın adı geçen bloklar. İkisi de yoksa boş (hangi programa ait olduğu belli olmayan metin alınmaz)."""
    want = f" {fold(alan)} "
    usable = [b for b in blocks if len(b.get("text") or "") >= 25]
    if want in f" {fold(title)} ":
        return "\n".join(dict.fromkeys(f"{b.get('heading', '').split(' · ')[-1]}: {b['text']}" if b.get("heading") else b["text"] for b in usable))
    return "\n".join(dict.fromkeys(b["text"] for b in usable if want in f" {fold(b.get('heading') or '')} "))


def _rows(found: dict, url: str, stamp: str) -> dict:
    return {f: ({"deger": found[f], "kaynak_url": url, "alinma_tarihi": stamp} if found.get(f) else None) for f in FIELDS + EXTRA}


async def program_detail(uid: str, pid: str, llm, refresh: bool = False) -> dict:
    from urllib.parse import urlsplit
    from .catalogs import pages as known_pages
    from .config import USER_AGENT
    from .discover import registrable
    from .org_assets import public_client
    cat = await catalog(uid)
    rec = next((r for r in cat.get("programs") or [] if r["id"] == pid), None)
    if rec is None:
        raise LookupError(pid)
    saved = None if refresh else _load(f"detail10-{uid}-{pid}")
    if saved:
        return saved["data"]
    stamp = time.strftime("%Y-%m-%d")
    url, host = rec["kaynak_url"], urlsplit(rec["kaynak_url"]).hostname or ""
    domain = registrable(host)
    out = {"id": pid, "ad": rec["ad"], "alan": rec["alan"], "enstitu": rec["enstitu"],
           "program": {"kaynak_url": url, "alinma_tarihi": stamp, "not": "", "alanlar": _rows({}, url, stamp)},
           "enstitu_geneli": {"kaynaklar": [], "alanlar": _rows({}, "", stamp)}}
    graduate = known_pages.known(cat.get("home") or "").get("graduate", [])
    lists = {row[0] for row in graduate}
    mine = {urlsplit(row[0]).hostname for row in graduate if row[1] and row[1] == rec["enstitu"]} | {host}
    others = {urlsplit(row[0]).hostname for row in graduate if row[1] and row[1] != rec["enstitu"]} - mine
    async with public_client(timeout=15, headers={"User-Agent": USER_AGENT, "Accept-Language": "tr"}) as client:
        try:
            title, blocks, _ = await asyncio.wait_for(read_page(client, url, domain, fresh=refresh), 60)
            # bilinen liste sayfasından adıyla bağlanan başka bir sayfa = programın kendi sayfası: tamamı bu programa aittir
            own = rec.get("kaynak_turu") == "bilinen_sayfa" and url not in lists
            text = _own_text(rec["alan"] if own else title, blocks, rec["alan"])
        except Exception:  # noqa: BLE001
            text, out["program"]["not"] = "", "Programın sayfası okunamadı."
        if text:
            key = "seg-" + hashlib.sha256(text.encode()).hexdigest()[:24]  # metin değişmediyse model yeniden çağrılmaz
            found = None if refresh else _load(key)
            if found is None:
                found = _rules(text)
                if any(not found[f] for f in FIELDS) and len(text) >= 200:
                    try:
                        model = await llm() if callable(llm) else llm
                        found.update(await _model_fill(model, text, found))
                    except Exception:  # noqa: BLE001 — model yoksa kural sonucu yeter
                        pass
                _save(key, found)
            out["program"]["alanlar"] = _rows(found, url, stamp)
        # düzey ve öğretim şekli program adında yazıyorsa oradan (kaynak: programın listelendiği sayfa)
        named = {"tezli_mi": {"tezli_yl": "Tezli", "tezsiz_yl": "Tezsiz"}.get(rec["duzey"]),
                 "ogretim_sekli": {"orgun": "Örgün", "uzaktan": "Uzaktan öğretim", "ikinci_ogretim": "İkinci öğretim"}.get(rec["ogretim"])}
        for field, value in named.items():
            if value and not out["program"]["alanlar"].get(field):
                out["program"]["alanlar"][field] = {"deger": f"{value} (program adından: {rec['ad']})", "kaynak_url": url, "alinma_tarihi": stamp}
        if text:
            pass
        elif not out["program"]["not"]:
            out["program"]["not"] = "Kaynak sayfa yalnız bu programı anlatmıyor; sayfadaki bilgiler aşağıda enstitü geneli olarak gösterilir."
        # enstitü geneli: programın kaynak sayfası (çoğu kez enstitünün başvuru/program sayfasıdır) + aynı sitedeki kayıtlı
        # başvuru / ücret / takvim sayfaları. Kural boş bırakırsa tek model çağrısı; yanıt sayfada birebir geçmeli.
        inst_key = f"inst10-{uid}-{hashlib.sha1(url.encode()).hexdigest()[:12]}"
        inst = None if refresh else _load(inst_key)
        if not inst:
            pages = [{"ad": rec["enstitu"] or "Programın kaynak sayfası", "url": url, "tur": "kaynak"}]
            general_pages = [g for g in cat.get("genel") or [] if g["url"] != url]
            # önce programın kendi enstitüsünün sayfaları; yoksa hiçbir enstitüye ait olmayan (üniversite geneli) bilinen sayfalar.
            # Başka enstitünün başvuru/ücret sayfası bu programa yazılmaz.
            slug = fold(rec["enstitu"]).replace(" ", "-")
            unit = re.compile(r"^(?:fbe|sbe|sabe|ebe|gse|lee|fen|sos|sag|egit|enstitu)")  # başka bir enstitünün kendi alt alanı
            own_pages = sorted((g for g in general_pages if urlsplit(g["url"]).hostname in mine),
                               key=lambda g: not (slug and slug in fold(g["url"]).replace(" ", "-")))  # aynı sitede enstitü adı adreste geçen önce
            if slug and any(slug in fold(g["url"]).replace(" ", "-") for g in own_pages):
                own_pages = [g for g in own_pages if slug in fold(g["url"]).replace(" ", "-")]
            chosen = own_pages or [g for g in general_pages if g.get("bilinen") and urlsplit(g["url"]).hostname not in others
                                   and not unit.match(urlsplit(g["url"]).hostname or "")]
            fees = [g for g in general_pages if g["tur"] == "ucret" and (g in chosen or g.get("bilinen"))]  # ücret sayfası çoğu kez ayrı birimde
            pages += [g for g in chosen if g["tur"] == "basvuru"][:3] + fees[:2]
            texts, sources, names = [], [], []
            queue, seen, documents = list(pages), {p["url"] for p in pages}, 0
            while queue:
                page = queue.pop(0)
                try:
                    _, blocks, links = await asyncio.wait_for(read_page(client, page["url"], domain, render=page["url"] == url, fresh=refresh), 90)
                except Exception:  # noqa: BLE001
                    continue
                # kontenjan, ücret ve koşullar çoğu enstitüde sayfada değil, sayfadan bağlanan PDF'te: en çok 4 belge de okunur
                for link in links if page["tur"] != "belge" else []:
                    target, label = link.get("url") or "", clean(link.get("title") or "")
                    if (documents < 4 and target not in seen and re.search(r"\.(?:pdf|xlsx|png|jpe?g)(?:$|[?#])", target.lower())
                            and re.search(r"kontenjan|ucret|harc|katki payi|kosul|sart|basvuru|ilan|takvim", fold(label + " " + target))):
                        documents += 1
                        seen.add(target)
                        queue.append({"ad": label[:120] or "Belge (PDF)", "url": target, "tur": "belge"})
                body = "\n".join(dict.fromkeys(b["text"] for b in blocks if len(b.get("text") or "") >= 25))
                if body:
                    texts.append((page["url"], body))
                    names.append(page["ad"])
                    sources.append({"ad": page["ad"], "url": page["url"], "tur": page["tur"]})
            # programın kendi satırları (koşul/kontenjan/ücret tablolarında adıyla başlayan parçalar): programa özgü alanlara
            others = {p["alan"] for p in cat.get("programs") or []}
            rows = "\n".join(f"[{name}] {body[:160]}\n{row}" for (u, body), name in zip(texts, names)
                             for row in _program_rows(body, rec["alan"], others))[:15000]
            spec = _rules(rows) if rows else {}
            if rows and any(not spec[f] for f in FIELDS):
                try:
                    model = await llm() if callable(llm) else llm
                    spec.update(await _model_fill(model, rows, spec, program=rec["ad"]))
                except Exception:  # noqa: BLE001
                    pass
            whole = "\n".join(body[:8000] for _, body in texts)[:30000]
            general, used_model = _rules(whole), False
            if whole and any(not general[f] for f in FIELDS):
                try:
                    model = await llm() if callable(llm) else llm
                    extra = await _model_fill(model, whole, general)
                    used_model = bool(extra)
                    general.update(extra)
                except Exception:  # noqa: BLE001 — model yoksa kural sonucu yeter
                    pass
            where = lambda value: next((u for u, body in texts if fold(value) in fold(body)), url)  # noqa: E731
            general["tezli_mi"] = ""  # tez türü programa özgüdür, enstitü genelinde gösterilmez
            fields = {f: ({"deger": general[f], "kaynak_url": where(general[f]), "alinma_tarihi": stamp} if general.get(f) else None) for f in FIELDS + EXTRA}
            own_rows = {f: {"deger": v, "kaynak_url": where(v), "alinma_tarihi": stamp} for f, v in spec.items() if v}
            inst = {"ts": time.time(), "data": {"kaynaklar": sources, "alanlar": fields, "model": used_model, "program_satiri": own_rows}}
            if sources:
                _save(inst_key, inst)
        out["enstitu_geneli"] = inst["data"]
        for field, value in (inst["data"].get("program_satiri") or {}).items():  # belgedeki programın kendi satırı
            if not out["program"]["alanlar"].get(field):
                out["program"]["alanlar"][field] = value
    _save(f"detail10-{uid}-{pid}", {"ts": time.time(), "data": out})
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
