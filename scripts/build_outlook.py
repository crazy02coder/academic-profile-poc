"""Meslek Danışmanı veri seti: bölüm → istihdam göstergeleri (TÜİK) + meslekler (İŞKUR).

Kaynaklar (ikisi de resmî, kaynak gösterilerek yeniden kullanılabilir):
  TÜİK "Yükseköğretim İstihdam Göstergeleri, 2025" (bülten 58027): lisans bölümlerine göre kayıtlı istihdam oranı,
    ilk iş bulma süresi ve aylık ortalama kazanç grubu (2022–2025, Türkiye geneli); eğitim alanlarına göre alanıyla
    uyumlu meslekte çalışma oranı.
  İŞKUR Meslek Bilgi Dosyaları (fakülte meslekleri): mesleğin tanımı, çalışma alanları ve iş bulma olanakları; dosyada
    mesleğin eğitiminin verildiği bölüm adları geçer, bölüm–meslek eşlemesi buradan kurulur.

Çıktı: data/career_outlook.json → scripts/publish_data.py --outlook ile akademik-iz-data'ya.
Kullanım: python scripts/build_outlook.py [--tuik-only]
"""
from __future__ import annotations

import io
import json
import re
import sys
import time
from pathlib import Path

import httpx
import xlrd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.text import clean, fold  # noqa: E402

OUT = ROOT / "data" / "career_outlook.json"
PRESS = "https://veriportali.tuik.gov.tr/tr/press/58027"
# Bülten sayfasındaki tablo adları; indirme bağlantıları imzalı ve sürelidir, bu yüzden her çalışmada sayfadan tıklanarak indirilir.
TABLES = {"istihdam": "Lisans mezunlarının bölümlere göre kayıtlı istihdam oranı",
          "sure": "Lisans mezunlarının bölümlere göre ilk iş bulma süresi",
          "kazanc": "Lisans mezunlarının bölümlere göre aylık ortalama kazanç grupları",
          "uyum": "Lisans mezunlarının eğitim ve öğretim alanları ile uyumlu bir meslek grubunda çalışma oranı"}
YEARS = ("2022", "2023", "2024", "2025")


def _sheet(raw: bytes):
    book = xlrd.open_workbook(file_contents=raw)
    return max(book.sheets(), key=lambda s: s.nrows)  # dolu sayfa


def _split(cell: str) -> tuple[str, str]:
    """"Bilgisayar mühendisliği Computer engineering" → ("Bilgisayar mühendisliği", "Computer engineering"): İngilizce kısım
    ikinci büyük harfle başlar (Türkçe ad cümle düzeninde, yalnız ilk harf büyük)."""
    cell = clean(cell)
    m = re.match(r"^(.+?)\s+([A-Z][^ÇĞİÖŞÜçğıöşü]*)$", cell)
    return (clean(m.group(1)), clean(m.group(2))) if m else (cell, "")


def _value(v):
    if isinstance(v, float):
        return round(v, 1)
    v = clean(str(v))
    if not v or v == ".":
        return None
    try:
        return round(float(v.replace(",", ".")), 1)
    except ValueError:
        return v  # kazanç grubu: "Çok yüksek Very high" → Türkçe kısmı aşağıda


def _rows(raw: bytes, label: str) -> dict[str, dict]:
    """Bölüm tablosu: başlık satırını bulur, yıl sütunlarını okur. {türkçe ad: {"en", "2022": …}}."""
    sh = _sheet(raw)
    header = next(r for r in range(sh.nrows) if any(clean(str(sh.cell_value(r, c))).split(".")[0] == "2025" for c in range(sh.ncols)))
    cols = {clean(str(sh.cell_value(header, c))).split(".")[0]: c for c in range(sh.ncols) if clean(str(sh.cell_value(header, c))).split(".")[0] in YEARS}
    out = {}
    for r in range(header + 1, sh.nrows):
        name = clean(str(sh.cell_value(r, 0)))
        if not name or re.match(r"^(kaynak|source|not|note|\*)", fold(name)):
            continue
        tr, en = _split(name)
        rec = {"en": en}
        for year, c in cols.items():
            v = _value(sh.cell_value(r, c))
            if isinstance(v, str):  # kazanç grubu: Türkçe kısım
                v = _split(v)[0] or v
            rec[year] = v
        if any(rec[y] is not None for y in YEARS if y in rec):
            out[tr] = rec
    print(f"  {label}: {len(out)} satır")
    return out


def _fields(raw: bytes) -> list[dict]:
    """Alan tablosu (uyumlu meslekte çalışma): her alan için son yılın toplam değeri."""
    sh = _sheet(raw)
    header = next(r for r in range(sh.nrows) if any(clean(str(sh.cell_value(r, c))).split(".")[0] == "2025" for c in range(sh.ncols)))
    col = next(c for c in range(sh.ncols) if clean(str(sh.cell_value(header, c))).split(".")[0] == "2025")  # 2025 Toplam sütunu
    out = []
    for r in range(header + 2, sh.nrows):
        name = clean(str(sh.cell_value(r, 0)))
        v = _value(sh.cell_value(r, col))
        if name and isinstance(v, float) and not re.match(r"^(kaynak|source)", fold(name)):
            tr, en = _split(name)
            out.append({"alan": tr, "en": en, "uyum_2025": v})
    print(f"  uyum: {len(out)} alan")
    return out


def tuik() -> dict:
    from playwright.sync_api import sync_playwright
    data = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(locale="tr-TR", user_agent=(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36"))
        page = context.new_page()

        def links() -> dict:
            """Sayfa her açılışta kısa ömürlü yeni imzalı bağlantılar üretir: tablo adı → bağlantı."""
            page.goto(PRESS, wait_until="domcontentloaded", timeout=60000)
            page.wait_for_timeout(4000)
            more = page.get_by_text("Daha Fazla", exact=True)
            if more.count():
                more.first.click()
                page.wait_for_timeout(1000)
            return dict(page.eval_on_selector_all('a[href*="downloads"]', "els => els.map(e => [e.innerText.trim(), e.href])"))
        for key, title in TABLES.items():
            for _ in range(3):
                href = next((h for t, h in links().items() if title in t), None)
                if not href:
                    raise RuntimeError(f"TÜİK sayfasında tablo bulunamadı: {title}")
                data[key] = context.request.get(href, headers={"Referer": PRESS}).body()
                if data[key].startswith(b"\xd0\xcf"):  # eski Excel (OLE) imzası
                    break
                page.wait_for_timeout(3000)
            else:
                raise RuntimeError(f"TÜİK {key} tablosu indirilemedi.")
        browser.close()
    rows = {k: _rows(data[k], k) for k in ("istihdam", "sure", "kazanc")}
    total, total_sure = rows["istihdam"].pop("Toplam", None), rows["sure"].pop("Toplam", None)
    departments = []
    for name in sorted(set(rows["istihdam"]) | set(rows["sure"]) | set(rows["kazanc"]), key=lambda n: fold(n)):
        rec = {"bolum": name, "en": next((rows[k][name]["en"] for k in rows if name in rows[k] and rows[k][name]["en"]), "")}
        for key in rows:
            src = rows[key].get(name) or {}
            rec[key] = {y: src.get(y) for y in YEARS}
        departments.append(rec)
    return {"departments": departments, "fields": _fields(data["uyum"]),
            "turkiye": {"istihdam": {y: (total or {}).get(y) for y in YEARS}, "sure": {y: (total_sure or {}).get(y) for y in YEARS}}}


ISKUR = "https://esube.iskur.gov.tr/Meslek/MeslekleriTaniyalim.aspx"
_SECTIONS = re.compile(r"\b(TANIM|A-\s*G[ÖO]REVLER|B-\s*MESLE|C-\s*[ÇC]ALI[ŞS]MA ORTAMI|D-\s*MESLEK E[ĞG][İI]T[İI]M[İI]|E-\s*[ÇC]ALI[ŞS]MA ALANLARI|F-\s*E[ĞG][İI]T[İI]M|G-\s*MESLEKTE|H-\s*EK B[İI]LG[İI]|I-\s*KAYNAK)")


def _iskur_list() -> list[dict]:
    """Fakülte meslekleri listesi (sayfalı ASP.NET tablosu): kod, ad, kategori, dosya bağlantısı."""
    from playwright.sync_api import sync_playwright
    rows: dict[str, dict] = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(locale="tr-TR")
        page.goto(ISKUR, wait_until="domcontentloaded", timeout=60000)
        page.select_option("#ctl04_ctlcmbEgitim", "1")
        page.click("#ctl04_btnRaporOlustur")
        page.wait_for_load_state("networkidle")
        for _ in range(80):  # sayfa başına 15 satır; "Sonraki Sayfa" düğmesi devre dışı kalana kadar
            for r in page.eval_on_selector_all("tr:has(a[href*='MeslekDosya'])", """els => els.map(tr => {
                const td = [...tr.querySelectorAll('td')].map(c => c.innerText.trim()), a = tr.querySelector("a[href*='MeslekDosya']");
                return {cells: td, url: a.href}; })"""):
                cells = [c for c in r["cells"] if c]
                code = next((c for c in cells if re.fullmatch(r"\d{4}\.\d{2}", c)), "")
                if code:
                    name = next((c for c in cells if c != code and not re.search(r"meslekleri|tanıyalım|^dosya", c, re.I)), "")
                    kategori = next((c for c in cells if re.search(r"tanıyalım", c, re.I)), "")
                    rows[code] = {"kod": code, "ad": name, "kategori": re.sub(r"\s*Meslek\w*\s+Tanıyalım$", "", kategori), "url": r["url"]}
            nxt = page.locator("#ctl04_ctlDataPagerMeslekleriTaniyalim_btnNext")
            if not nxt.count() or "disabled" in (nxt.get_attribute("class") or ""):
                break
            # bazen açılan uyarı penceresi düğmeyi örter: sayfanın kendi geri gönderim komutu çağrılır
            with page.expect_navigation(wait_until="networkidle", timeout=60000):
                page.evaluate("__doPostBack('ctl04$ctlDataPagerMeslekleriTaniyalim$btnNext', '')")
        browser.close()
    print(f"  İŞKUR listesi: {len(rows)} fakülte mesleği")
    return list(rows.values())


def _sections(text: str) -> dict[str, str]:
    parts, out = _SECTIONS.split(text), {}
    for i in range(1, len(parts) - 1, 2):
        out[fold(parts[i])[:12]] = clean(parts[i + 1])
    return out


def _dossier(client: httpx.Client, job: dict) -> dict | None:
    from pypdf import PdfReader
    try:
        raw = client.get(job["url"]).content
        text = "\n".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(raw)).pages)
    except Exception:  # noqa: BLE001 — okunamayan dosya atlanır
        return None
    sec = _sections(text)
    pick = lambda prefix: next((v for k, v in sec.items() if k.startswith(prefix)), "")  # noqa: E731
    egitim = pick("d meslek")
    where = egitim.split("MESLEK EĞİTİMİNE GİRİŞ")[0] if egitim else ""
    return {**job, "tanim": pick("tanim")[:420], "alanlar": pick("e calisma")[:700], "egitim_yeri": clean(where)[:600]}


_STEM = re.compile(r"(li[gğ]i|l[ıi][gğ][ıi]|l[uü][gğ][uü]|bilimleri|bilimi|ögretmenligi|ogretmenligi)$")


def _match(departments: list[dict], jobs: list[dict]) -> None:
    """Bölüm → meslekler: dosyanın "eğitimin verildiği yerler" metninde bölümün adı geçiyorsa; yoksa ad kökü eşleşmesi
    (Bilgisayar mühendisliği → Bilgisayar Mühendisi). Eşleşme yoksa liste boş kalır (tahmin yok)."""
    for d in departments:
        name = fold(d["bolum"])
        stem = _STEM.sub("", name).strip()
        found = [j for j in jobs if f" {name} " in f" {fold(j['egitim_yeri'])} "]
        if not found and len(stem) >= 5:
            found = [j for j in jobs if fold(j["ad"]).startswith(stem) or (len(name.split()) > 1 and fold(j["ad"]).startswith(_STEM.sub("", name.split()[0]) + " ")
                                                                         and name.split()[-1][:5] in fold(j["ad"]))]
        d["meslekler"] = [j["kod"] for j in found[:6]]


def iskur(departments: list[dict]) -> dict:
    jobs = _iskur_list()
    with httpx.Client(timeout=60, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}) as client:
        dossiers = [x for x in (_dossier(client, j) for j in jobs) if x]
    print(f"  İŞKUR dosyaları: {len(dossiers)} okundu")
    _match(departments, dossiers)
    print(f"  eşleşen bölüm: {sum(1 for d in departments if d['meslekler'])} / {len(departments)}")
    return {"meslekler": {j["kod"]: {k: j[k] for k in ("ad", "kategori", "url", "tanim", "alanlar")} for j in dossiers},
            "kaynak_iskur": {"ad": "İŞKUR, Meslek Bilgi Dosyaları", "url": ISKUR}}


def main() -> None:
    print("TÜİK tabloları…")
    out = {"kaynak": {"tuik": {"ad": "TÜİK, Yükseköğretim İstihdam Göstergeleri, 2025", "url": "https://veriportali.tuik.gov.tr/tr/press/58027",
                               "kapsam": "Türkiye geneli; 2015–2024 lisans mezunları, 2025 kayıtları"}},
           "olusturma": time.strftime("%Y-%m-%d"), **tuik()}
    if "--tuik-only" not in sys.argv:
        print("İŞKUR meslek dosyaları…")
        out.update(iskur(out["departments"]))
        out["kaynak"]["iskur"] = out.pop("kaynak_iskur")
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"yazıldı: {OUT} · {len(out['departments'])} bölüm")


if __name__ == "__main__":
    main()
