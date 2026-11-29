"""Meslek Danışmanı veri seti: bölüm → istihdam göstergeleri (TÜİK) ve üniversite → ilk iş bulma süresi (YÖK).

Kaynak: TÜİK "Yükseköğretim İstihdam Göstergeleri, 2025" (bülten 58027; kaynak gösterilerek yeniden kullanılabilir):
lisans bölümlerine göre kayıtlı istihdam oranı, ilk iş bulma süresi ve aylık ortalama kazanç grubu (2022–2025,
Türkiye geneli); eğitim alanlarına göre alanıyla uyumlu meslekte çalışma oranı. Tablolar bülten sayfasından tarayıcıyla
alınır (indirme bağlantıları imzalı ve kısa ömürlüdür).

Çıktı: data/career_outlook.json → scripts/publish_data.py --outlook data ..\\akademik-iz-data ile yayımlanır.
Kullanım: python scripts/build_outlook.py  (--yok: yalnız YÖK üniversite göstergesini yeniler)
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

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


YOK_LIST = "https://veriyonetim.yok.gov.tr/page/510"
YOK_YEARS = [str(y) for y in range(2018, 2025)]


def yok() -> dict:
    """Üniversite İzleme ve Değerlendirme Raporu (YÖK, üniversite başına PDF): A.3.3 lisans mezunlarının yurt içi ilk iş
    bulma süresi (ay). Değerler sağa yaslıdır; son değer 2024 (2023-2024 mezunları). {fold(ad): {ad, sure{yıl}, url}}."""
    import html
    import io
    import httpx
    from pypdf import PdfReader
    client = httpx.Client(follow_redirects=True, timeout=60, headers={"User-Agent": "Mozilla/5.0"})
    page = client.get(YOK_LIST).text
    docs = [(u, clean(html.unescape(re.sub(r"<[^>]+>", "", t)))) for u, t in re.findall(r'href="([^"]*/document/\d+)"[^>]*>(.*?)</a>', page, re.S)]
    out = {}
    for url, title in docs:
        if "niversite" not in title:  # genel rapor bağlantıları
            continue
        try:
            text = "\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(client.get(url).content)).pages)
        except Exception as e:  # noqa: BLE001
            print(f"  atlandı: {title} ({e})")
            continue
        line = next((l for l in text.splitlines() if l.startswith("A.3.3 ")), "")
        nums = [float(v.replace(",", ".")) for v in re.findall(r"\d+,\d+", line.split("(ay)")[-1])]
        if nums:
            out[fold(title)] = {"ad": title, "sure": dict(zip(YOK_YEARS[-len(nums):], nums)), "url": url}
    print(f"  YÖK: {len(out)} üniversite")
    return out


def main() -> None:
    if "--yok" in sys.argv:  # yalnız YÖK üniversite göstergesini yenile, TÜİK kısmı aynı kalır
        out = json.loads(OUT.read_text(encoding="utf-8"))
    else:
        print("TÜİK tabloları…")
        out = {"kaynak": {"tuik": {"ad": "TÜİK, Yükseköğretim İstihdam Göstergeleri, 2025", "url": "https://veriportali.tuik.gov.tr/tr/press/58027",
                                   "kapsam": "Türkiye geneli; 2015–2024 lisans mezunları, 2025 kayıtları"}}, **tuik()}
    print("YÖK üniversite raporları…")
    out["kaynak"]["yok"] = {"ad": "YÖK, Üniversite İzleme ve Değerlendirme Raporu 2025", "url": YOK_LIST,
                            "kapsam": "Üniversite geneli lisans mezunları; mezuniyetten ilk sigortalı işe kadar geçen süre (yurt içi)",
                            "turkiye": 4.57}  # genel raporda Şekil A.3.3-3, 2023-2024 lisans mezunları genel ortalaması
    out["universiteler"] = yok()
    out["olusturma"] = time.strftime("%Y-%m-%d")
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"yazıldı: {OUT} · {len(out['departments'])} bölüm")


if __name__ == "__main__":
    main()
