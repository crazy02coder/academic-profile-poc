"""Modülü olan kurumların elle bulunmuş sayfa adresleri (Kasım 2026'da kurum sitelerinde tek tek arandı).

Burada yalnız ADRES vardır; program adı, koşul, ücret gibi hiçbir bilgi yazılmaz — hepsi her seferinde bu sayfalardan
okunur ve kaynağıyla gösterilir. Bir adres ölürse o başlık eski yola (kayıtlı bağlantılar, sonra arama) düşer.

  clubs : Öğrenci Danışmanı'nın topluluk sayfaları (known_sections adları sayfadan çıkarır)
"""
from urllib.parse import urlsplit

from ..discover import registrable

ALIAS = {"bogazici.edu.tr": "boun.edu.tr", "fenerbahce.edu.tr": "fbu.edu.tr"}

PAGES: dict[str, dict] = {
    "boun.edu.tr": {
        "clubs": ["https://bogazici.edu.tr/tr/pages/ogrenci-kulupleri/145"],
    },
    "itu.edu.tr": {
        "clubs": ["https://ogrencifaaliyetleri.itu.edu.tr/all-clubs.php"],
    },
    "metu.edu.tr": {  # dereceler "M.S. (1,3), Ph.D." biçiminde: (1) tezli, (2) tezsiz, (3) ikinci öğretim tezsiz
        "clubs": ["http://kim.metu.edu.tr/tr/ogrenci-topluluklari", "https://spormd.metu.edu.tr/tr/spor-topluluklarimiz"],
    },
    "bilkent.edu.tr": {  # program listeleri yalnız İngilizce; tezli/tezsiz yazmıyor
        "clubs": ["https://w3.bilkent.edu.tr/tr/ogrenci-dekanligi/ogrenci-kulupleri/"],
    },
    "hacettepe.edu.tr": {  # Fen ve Sosyal Bilimler'in program listesi yalnız dönemlik kontenjan dosyalarında
        "clubs": ["https://topluluklar.hacettepe.edu.tr/topluluk-listesi"],
    },
    "etu.edu.tr": {  # tek liste sayfası yok: her bölümün "lisans üstü programlar" sayfası ayrı (başlıklarda tezli/tezsiz/doktora yazıyor)
    },
    "sabanciuniv.edu": {
        "clubs": ["https://www.sabanciuniv.edu/tr/ogrenci-kulupleri"],
    },
    "gtu.edu.tr": {  # tezli programlar adda yalnız "Yüksek Lisans" diye geçiyor; lisansüstü ücret sayfası bulunamadı
        "clubs": ["https://www.gtu.edu.tr/tr/kategori/6510/8/display.aspx"],
    },
    "gsu.edu.tr": {
        "clubs": ["https://sks.gsu.edu.tr/tr/ogrenci/ogrenci-kulupleri/galatasaray-universitesi-2026-2027-egitim-ogretim-yili-ogrenci-topluluklari",
                  "https://sks.gsu.edu.tr/tr/ogrenci/ogrenci-kulupleri"],
    },
    "tedu.edu.tr": {  # ücret tutarları sayfada resim olarak duruyor
        "clubs": ["https://society.tedu.edu.tr/ogrenci-topluluklari-ve-uluslararasi-ogrenci-birlikleri"],
    },
    "ankara.edu.tr": {  # Sosyal ve Eğitim Bilimleri enstitülerinin okunabilir program listesi bulunamadı
        "clubs": ["https://sks.ankara.edu.tr/topluluklar/"],
    },
    "ege.edu.tr": {  # Sağlık Bilimleri tablosunda düzey simgeyle gösteriliyor (metin değil)
        "clubs": ["https://sksdb.ege.edu.tr/tr-3701/ogrenciliste.html"],
    },
    "deu.edu.tr": {  # Fen Bilimleri'nde yalnız anabilim dalı listesi var; lisansüstü ücret sayfası bulunamadı
        "clubs": ["https://ogrencitopluluklari2.deu.edu.tr/index.php?page=groups"],
    },
    "marmara.edu.tr": {  # Sosyal ve Eğitim Bilimleri'nin program listesi yalnız kontenjan dosyalarında
        "clubs": ["https://esks.marmara.edu.tr/kulup/kulupler.html"],
    },
    "ktu.edu.tr": {  # lisansüstü ücret sayfası bulunamadı
        "clubs": ["https://www.ktu.edu.tr/sks/ogrenci-kulupleri-sorumlu-idari-personel", "https://www.ktu.edu.tr/sks/ogrencikulupleri"],
    },
    "ku.edu.tr": {  # site otomatik istemcilere 403 dönebiliyor; adresler arama sonuçlarından, içerik İngilizce
        "clubs": ["https://adaylar.ku.edu.tr/koc-universitesinde-yasam/ogrenci-kulupleri/",
                  "https://www.ku.edu.tr/en/explore/about-us/administrative-offices/dean-of-students/student-clubs/"],
    },
    "fbu.edu.tr": {
        "clubs": ["https://sks.fbu.edu.tr/KulupListesi"],
    },
    "ostimteknik.edu.tr": {  # Fen Bilimleri'nin ayrı liste sayfası yok: 9 programın tamamı kontenjan tablosunda tam adıyla yazıyor
        "clubs": ["https://sks.ostimteknik.edu.tr/ogrenci-topluluklarimiz"],
    },
    "baskent.edu.tr": {
        "clubs": ["https://kultur.baskent.edu.tr/kw/menu_icerik.php?birim=9987&menu_id=21",
                  "https://kultur.baskent.edu.tr/kw/menu_icerik.php?birim=9987&menu_id=48"],
    },
    "ankarabilim.edu.tr": {  # program adlarında düzey yazmıyor; tezli/tezsiz ayrımı kontenjan-ücret tablosunda
        "clubs": ["https://ankarabilim.edu.tr/ogrenci/kampus-yasami/ogrenci-topluluklari"],
    },
}


def known(home_or_url: str) -> dict:
    """Kurumun bilinen sayfaları; yoksa boş sözlük."""
    domain = registrable(urlsplit(home_or_url if "://" in home_or_url else "https://" + home_or_url).hostname or "")
    return PAGES.get(ALIAS.get(domain, domain), {})
