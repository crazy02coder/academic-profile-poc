"""İlan konumlarını "İlçe, İl" biçimine getirir ve ilin haritadaki noktasını verir (ağ isteği yok, sabit tablo).

LinkedIn konumu farklı biçimlerde yazar: "Ankara, Türkiye", "Istanbul, Turkey", "Gebze, Kocaeli, Türkiye", yalnız
"Ataşehir". İl adı ya da tabloda bilinen bir ilçe geçiyorsa il bulunur; bulunamazsa yazılan konum olduğu gibi kalır.
Harita il düzeyindedir (ilçe noktaları yok): aynı ildeki ilanlar ilin merkezinde toplanır.
"""
from __future__ import annotations

import re

from .text import fold

# Plaka sırasıyla 81 il: (ad, enlem, boylam) — il merkezi.
PROVINCES = [
    ("Adana", 37.00, 35.32), ("Adıyaman", 37.76, 38.28), ("Afyonkarahisar", 38.76, 30.54), ("Ağrı", 39.72, 43.05),
    ("Amasya", 40.65, 35.83), ("Ankara", 39.93, 32.86), ("Antalya", 36.89, 30.71), ("Artvin", 41.18, 41.82),
    ("Aydın", 37.85, 27.84), ("Balıkesir", 39.65, 27.88), ("Bilecik", 40.14, 29.98), ("Bingöl", 38.88, 40.50),
    ("Bitlis", 38.40, 42.11), ("Bolu", 40.74, 31.61), ("Burdur", 37.72, 30.29), ("Bursa", 40.19, 29.06),
    ("Çanakkale", 40.15, 26.41), ("Çankırı", 40.60, 33.62), ("Çorum", 40.55, 34.95), ("Denizli", 37.78, 29.09),
    ("Diyarbakır", 37.91, 40.24), ("Edirne", 41.68, 26.56), ("Elazığ", 38.68, 39.22), ("Erzincan", 39.75, 39.49),
    ("Erzurum", 39.90, 41.27), ("Eskişehir", 39.78, 30.52), ("Gaziantep", 37.07, 37.38), ("Giresun", 40.91, 38.39),
    ("Gümüşhane", 40.46, 39.48), ("Hakkari", 37.58, 43.74), ("Hatay", 36.20, 36.16), ("Isparta", 37.76, 30.55),
    ("Mersin", 36.81, 34.64), ("İstanbul", 41.01, 28.98), ("İzmir", 38.42, 27.14), ("Kars", 40.60, 43.10),
    ("Kastamonu", 41.38, 33.78), ("Kayseri", 38.72, 35.49), ("Kırklareli", 41.73, 27.22), ("Kırşehir", 39.15, 34.17),
    ("Kocaeli", 40.77, 29.92), ("Konya", 37.87, 32.48), ("Kütahya", 39.42, 29.98), ("Malatya", 38.35, 38.31),
    ("Manisa", 38.61, 27.43), ("Kahramanmaraş", 37.58, 36.94), ("Mardin", 37.31, 40.74), ("Muğla", 37.22, 28.36),
    ("Muş", 38.75, 41.51), ("Nevşehir", 38.62, 34.71), ("Niğde", 37.97, 34.68), ("Ordu", 40.98, 37.88),
    ("Rize", 41.02, 40.52), ("Sakarya", 40.78, 30.40), ("Samsun", 41.29, 36.33), ("Siirt", 37.93, 41.94),
    ("Sinop", 42.03, 35.15), ("Sivas", 39.75, 37.02), ("Tekirdağ", 40.98, 27.51), ("Tokat", 40.31, 36.55),
    ("Trabzon", 41.00, 39.72), ("Tunceli", 39.11, 39.55), ("Şanlıurfa", 37.16, 38.79), ("Uşak", 38.68, 29.41),
    ("Van", 38.50, 43.38), ("Yozgat", 39.82, 34.81), ("Zonguldak", 41.45, 31.79), ("Aksaray", 38.37, 34.03),
    ("Bayburt", 40.26, 40.23), ("Karaman", 37.18, 33.22), ("Kırıkkale", 39.85, 33.51), ("Batman", 37.89, 41.13),
    ("Şırnak", 37.52, 42.46), ("Bartın", 41.63, 32.34), ("Ardahan", 41.11, 42.70), ("Iğdır", 39.92, 44.05),
    ("Yalova", 40.65, 29.27), ("Karabük", 41.20, 32.62), ("Kilis", 36.72, 37.12), ("Osmaniye", 37.07, 36.25),
    ("Düzce", 40.84, 31.16),
]

# İlan yoğun illerin ilçeleri (adı başka bir ille karışan ilçeler bilerek yok: Yenişehir, Ereğli, Edremit…).
DISTRICTS = {
    "İstanbul": "Adalar Arnavutköy Ataşehir Avcılar Bağcılar Bahçelievler Bakırköy Başakşehir Bayrampaşa Beşiktaş Beykoz "
                "Beylikdüzü Beyoğlu Büyükçekmece Çatalca Çekmeköy Esenler Esenyurt Eyüpsultan Eyüp Fatih Gaziosmanpaşa "
                "Güngören Kadıköy Kağıthane Kartal Küçükçekmece Maltepe Pendik Sancaktepe Sarıyer Silivri Sultanbeyli "
                "Sultangazi Şile Şişli Tuzla Ümraniye Üsküdar Zeytinburnu Levent Maslak Kavacık",
    "Ankara": "Akyurt Altındağ Ayaş Bala Beypazarı Çamlıdere Çankaya Çubuk Elmadağ Etimesgut Evren Gölbaşı Güdül Haymana "
              "Kahramankazan Kazan Kalecik Keçiören Kızılcahamam Mamak Nallıhan Polatlı Pursaklar Sincan Şereflikoçhisar Yenimahalle",
    "İzmir": "Aliağa Balçova Bayındır Bayraklı Bergama Beydağ Bornova Buca Çeşme Çiğli Dikili Foça Gaziemir Güzelbahçe "
             "Karabağlar Karaburun Karşıyaka Kemalpaşa Kınık Kiraz Konak Menderes Menemen Narlıdere Ödemiş Seferihisar "
             "Selçuk Tire Torbalı Urla",
    "Kocaeli": "Başiskele Çayırova Darıca Derince Dilovası Gebze Gölcük İzmit Kandıra Karamürsel Kartepe Körfez",
    "Bursa": "Büyükorhan Gemlik Gürsu Harmancık İnegöl İznik Karacabey Keles Kestel Mudanya Mustafakemalpaşa Nilüfer "
             "Orhaneli Orhangazi Osmangazi Yıldırım",
    "Antalya": "Akseki Aksu Alanya Demre Döşemealtı Elmalı Finike Gazipaşa Gündoğmuş İbradı Kaş Kemer Kepez Konyaaltı "
               "Korkuteli Kumluca Manavgat Muratpaşa Serik",
    "Sakarya": "Adapazarı Serdivan Erenler Hendek Akyazı Arifiye Sapanca Karasu Geyve",
    "Konya": "Selçuklu Meram Karatay Akşehir",
    "Kayseri": "Melikgazi Kocasinan Talas İncesu",
    "Gaziantep": "Şahinbey Şehitkamil Nizip",
    "Tekirdağ": "Çorlu Çerkezköy Süleymanpaşa Ergene Kapaklı",
    "Manisa": "Akhisar Turgutlu Yunusemre Şehzadeler Salihli Soma",
    "Eskişehir": "Odunpazarı Tepebaşı",
    "Adana": "Seyhan Çukurova Yüreğir Sarıçam Ceyhan",
    "Mersin": "Tarsus Mezitli Toroslar Akdeniz Erdemli Silifke",
    "Denizli": "Pamukkale Merkezefendi",
    "Hatay": "İskenderun Antakya Defne",
    "Samsun": "Atakum İlkadım Canik Tekkeköy Bafra",
    "Trabzon": "Ortahisar",
    "Balıkesir": "Altıeylül Karesi Bandırma",
    "Kırklareli": "Lüleburgaz",
    "Aydın": "Efeler Kuşadası Nazilli Didim",
    "Muğla": "Bodrum Fethiye Marmaris Menteşe Dalaman Milas",
    "Çanakkale": "Biga",
}
COUNTRY = {"turkiye", "turkey", "tr", "turkei"}
_BY_NAME = {fold(n): (n, lat, lon) for n, lat, lon in PROVINCES}
_BY_NAME.update({"istanbul": _BY_NAME[fold("İstanbul")], "izmir": _BY_NAME[fold("İzmir")], "icel": _BY_NAME[fold("Mersin")],
                 "afyon": _BY_NAME[fold("Afyonkarahisar")], "maras": _BY_NAME[fold("Kahramanmaraş")],
                 "urfa": _BY_NAME[fold("Şanlıurfa")], "antep": _BY_NAME[fold("Gaziantep")], "izmit": _BY_NAME[fold("Kocaeli")]})
_DISTRICT = {fold(d): (d, prov) for prov, names in DISTRICTS.items() for d in names.split()}


def _clean(part: str) -> str:
    part = re.sub(r"\b(province|ili|il|merkez|metropolitan area|area|bölgesi|region)\b", " ", fold(part))
    return re.sub(r"\s+", " ", part).strip(" .-")


def place(location: str) -> dict:
    """{"label", "district", "province", "lat", "lon"}; il bulunamazsa province boş, label yazıldığı gibi."""
    raw = re.sub(r"\s+", " ", (location or "")).strip()
    parts = [p for p in (_clean(x) for x in raw.split(",")) if p and p not in COUNTRY]
    province = district = ""
    for part in parts:
        if part in _BY_NAME and not province:
            province = _BY_NAME[part][0]
        elif part in _DISTRICT and not district:
            district = _DISTRICT[part][0]
            province = province or _DISTRICT[part][1]
    if not province:
        # "Istanbul Province, Türkiye" gibi birleşik yazımlar: parçadaki kelimelerden biri il adı mı.
        for part in parts:
            hit = next((w for w in part.split() if w in _BY_NAME), "")
            if hit:
                province = _BY_NAME[hit][0]
                break
    if not province:
        country_only = bool(raw) and not parts
        return {"label": "Türkiye" if country_only else raw, "district": "", "province": "", "lat": None, "lon": None}
    if district and _DISTRICT.get(fold(district), ("", province))[1] != province:
        district = ""  # ilçe başka ilin: il adına güvenilir
    _, lat, lon = _BY_NAME[fold(province)]
    return {"label": f"{district}, {province}" if district else province, "district": district,
            "province": province, "lat": lat, "lon": lon}
