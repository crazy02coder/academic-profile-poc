# Akademik İz

**Türkiye'deki akademisyenlerin kanıta dayalı araştırma profilini çıkaran asistan.**

Akademisyenin adını yazarsın, YÖK'te bulunanlardan doğru kişiyi seçersin; ya da üniversite → fakülte → bölüm ağacından gidersin. Sistem yayınlarını akademik kaynaklardan toplar, birleştirir ve doğrular; tezlerini, projelerini, patentlerini ve sanayi iş birliklerini ekler. Sonra o kişi hakkında soru sorabilirsin.

Ters yön de var: bir firma seçip onunla çalışan akademisyenleri, TÜBİTAK projelerini ve patentlerini görebilirsin.

Tarama ve veri toplama senin bilgisayarında çalışır. Dil modeli olarak Gemini API'nin ücretsiz katmanı kullanılır; ücretli servis gerekmez.

```
Scrapling · REA · Gemini
YÖK Akademik · YÖK Tez Merkezi · TR Dizin · OpenAIRE (DergiPark, üniversite arşivleri)
OpenAlex · Crossref · ORCID · Semantic Scholar · Google Scholar
TÜBİTAK (ARDEB, TEYDEB) · EPO (patent) · Bakanlık Ar-Ge / Tasarım Merkezi listesi
```

---

## Hızlı başlangıç

```bash
bash run.sh
```

Ardından **http://127.0.0.1:8000** adresini aç.

`run.sh` ilk çalıştırmada her şeyi kurar: Python ortamı, Scrapling tarayıcıları, REA (npm).

**Anahtarlar:** Yapay zekâ anahtarı (ör. Gemini: https://aistudio.google.com/apikey) uygulamada **Ayarlar** sayfasına yapıştırılır. İsteğe bağlı diğer anahtarlar proje kökündeki `.env` dosyasına yazılır:

```
OPENALEX_API_KEY=...   # isteğe bağlı, ücretsiz: https://openalex.org (hesap → API key)
EPO_KEY=...            # isteğe bağlı, ücretsiz: https://developers.epo.org (My Apps → Consumer Key)
EPO_SECRET=...         # patent sekmeleri yalnızca bu ikisi tanımlıysa görünür
```

OpenAlex anahtarsız da çalışır ama IP başına günlük ortak bütçe (~1000 istek) çabuk dolar; kendi anahtarınla kişisel bütçe kullanılır.

`.env` git'e girmez. Gemini anahtarı yoksa analiz ve sohbet basit kural tabanlı yedeğe (mock) düşer.

**Firma listesi:** `data/` klasörü git'te yok, bu yüzden yeni kurulumda Firmalar sayfası boş gelir. Bakanlığın Excel dosyaları CAPTCHA arkasında olduğu için elle indirilir (bağlantılar `scripts/import_arge.py` başında), sonra:

```bash
.venv/bin/python -m pip install openpyxl
.venv/bin/python scripts/import_arge.py Ar-Gemerkezleri.xlsx Tasarimmerkeziistatistik.xlsx
```

**Uzaktan bakmak için:** `cloudflared tunnel --url http://127.0.0.1:8000`. Uygulamada kimlik doğrulama olmadığından linki bilen herkes her şeyi yapabilir, kayıt silmek dahil. İşin bitince kapat. Tünel dışarıya 7844 portunu ister; yalnız 443'e izin veren ağlarda bağlanmaz.

**Gerekenler**

| Araç | Sürüm | Not |
|---|---|---|
| Python | 3.11+ | Linux, macOS ve Windows (Git Bash ile `bash run.sh`) |
| Node.js | 22.19+ / 24.11+ | REA için. Yoksa sistem REA'sız çalışır (aşağıya bak). |

**Modeller**

| Görev | Varsayılan |
|---|---|
| Analiz, sohbet, sayfa okuma | `gemini-3.5-flash` |
| Kısa işler (link seçimi) | `gemini-3.5-flash-lite` |

Sağlayıcı, API adresi ve anahtar yalnızca **Ayarlar** sayfasından girilir (Gemini, ChatGPT, Claude ya da OpenAI uyumlu kendi sunucunuz); yapay zekâ için `.env` okunmaz. Ayarlar git'e girmeyen `.ai-settings.json` dosyasında durur; anahtarlar arayüze geri gönderilmez.

Ücretsiz katmanda kota (429) ve yoğunluk (503) hataları olağandır. Hata alan istek sıradaki modelle (`GEMINI_FALLBACKS`) yeniden denenir; kotası dolan model 60 sn atlanır.

---

## Arayüz

| Menü | Ne yapar |
|---|---|
| **Ana sayfa** | Tek arama kutusu: incelenen akademisyen, üniversite ve firma önerir; ayrıca adı YÖK'te ya da konuyu yayınlarda aratır. |
| **Akademisyenler** | YÖK'te ad araması ve aday seçimi, incelenen profillerin listesi. YÖK'te olmayan kişi için "Site bağlantısıyla başlat". |
| **Üniversiteler** | Akademisyen bakışı: fakülte → bölüm → akademisyen ve birim yayınları. Öğrenci bakışı: lisans ve lisansüstü programlar, ders içerikleri, ücretler, Erasmus ve kampüs bilgileri; başlıklar açıldıkça yüklenir. "Site dizini" kurumun kendi sitesini okur. |
| **Firmalar** | Resmi Ar-Ge ve Tasarım Merkezi olan firmalar. Firma sayfasında Akademisyenler, TÜBİTAK ve Patentler sekmeleri. |
| **Konular** | Kaynaklar menüsünde seçilen OpenAlex, Crossref, Semantic Scholar, OpenAIRE, TR Dizin ve WoS taranır. Türkçe sorgu İngilizceye de çevrilir. |
| **Kütüphanem** | Kaydedilen makaleler, akademisyenler, üniversiteler ve firmalar. Yayın listeleri dışa aktarılabilir. |
| **Sistem** | Servis durumu (yapay zekâ, REA, tarayıcı, EPO), öğrenilen site tarifleri, değişiklik taraması. |

Üç boyutlu okuma salonu ve açık erişim kitap arşivi ayrı bir projeye taşındı: [ostimlibrary](https://github.com/crazy02coder/ostimlibrary).

**Hazır veri internette:** ders veri seti, Ar-Ge merkezleri, üniversite logoları ve dergi çeyrekleri uygulamayla birlikte gelmez; ayrı bir veri deposundan GitHub Pages üzerinde statik JSON servisi olarak yayımlanır (`https://crazy02coder.github.io/akademik-iz-data/`). Uygulama `manifest.json` dosyasındaki SHA-256 özetlerine bakarak yalnız değişen dosyayı indirir, indirdiğini doğrular ve `data/remote/` altında saklar; yayına ulaşamazsa son indirilen kopyayla çalışır. Yeni veri `scripts/publish_data.py` ile yayın klasörüne hazırlanıp veri deposuna gönderilir. Adres `AKADEMIK_IZ_DATA_URL` ile değiştirilebilir.

**Profil sekmeleri:** Genel bakış, Yayınlar, Akademik geçmiş, Dersler, Tezler, Projeler ve diğer, İş birlikleri, Patentler. **Yenile** penceresinde YÖK profili, kurum sayfası, yayınlar, akademik geçmiş, dersler, tezler, projeler, iş birlikleri ve patentler ayrı seçilir. Yayınlar seçilirse taranacak kaynaklar da belirlenir. Yayın sekmesindeki **Kaynaklar** menüsü aynı seçimi doğrudan başlatır; tablo başlığındaki kaynak filtresi ise yalnız görünümü süzer. Seçilmeyen bilgiler, eski yayın kimlikleri, sohbet ve favoriler korunur; kaynak hatası eski kayıtları silmez. Bağımsız seçili yayın kaynakları paralel çalışır. Kayıtlı profili açmak WoS veya EPO taramasını yeniden başlatmaz.

**Öğrenci bakışı:** İlk açılış yalnız kapalı accordion başlıklarını gösterir; toplu site taraması veya model isteği başlatmaz. **Lisans programları → fakülte → bölüm** yolunda program/ders içeriği ile akademik kadro ayrı açılır. Bölüm listesi seçilen fakültenin YÖK kadrosundan türetilir; öğrenci görünümü için yayın/atıf metrikleri veya akademisyen profilleri toplanmaz. Kadro alt başlığı bu listeyi gösterir. Program ve ders içeriği ise ilgili alt başlık açılınca, fakülte ve bölüm bağlamıyla üniversitenin resmî sitesinden okunur.

Yüksek lisans/doktora (varsa tezli/tezsiz ve başvuru koşulları), genel ders kataloğu, ücret/burslar, Erasmus, Work and Travel ve kampüs başlıkları da birbirinden bağımsız yüklenir. Birden fazla başlık açık kalabilir; açılma/kapanma ve sonradan gelen içerik yüksekliği animasyonla değişir. Her kategori ve bölüm ayrı saklanır; aynı başlık için eşzamanlı istekler ortak işi bekler. Seçilen kategori en fazla 10 sayfa ve 90 saniye bütçeyle taranır; bölüme ait ders içeriğinde 6 sayfa sınırı korunur. Öğrenci sayfası istekleri ortak eşzamanlılık sınırını kullanır. Kayıt varsa yeniden taranmaz; **Bu bilgiyi yenile** yalnız açık başlığı yeniler. Her özet kaynak bağlantısına ve metinde bulunan alıntıya dayanır; bölüm ve dönem kanıtı olmayan bilgi tahmin edilmez. Başlık, liste, tablo ve ofis istatistikleri doğrudan ayrıştırılabilir; model kullanılamadığında da bu kanıtlar ve resmî bağlantılar korunur. Erişim sorunu önceki bilgiyi silmez. PDF metinleri `pypdf` ile okunur, görüntü PDF'lerine OCR uygulanmaz.

**YÖK İzleme Raporu:** Üniversitenin genel bakışında, karşılaştırmada ve asistanda, 2026 raporundaki 64 göstergenin ilk 20 sıralaması gösterilir. Rapor ilk 20 dışındaki değerleri yayımlamaz; bunlar "listede yok" sayılır, 0 yazılmaz. Veri `app/criteria/yok_izleme.json` dosyasındadır, YÖK'e istek gitmez.

**Asistan:** Sağ altta, Rehber düğmesinin üstündedir ve her sayfada açılır. Yazıyla ya da sesle istenen işi yapar: üniversite, firma ve profil sayfasını açar; bölümleri, toplulukları, kadroyu ve künyeyi listeler; profil çıkarmayı başlatır; konu, yayın, danışman ve firma bulur; karşılaştırır. Açık sayfayı bilir. Sonuçlar üzerinde arama ve sıralama yapılabilen kartlardır; kartlardaki düğmeler model çağırmadan çalışır. Sık kullanılan komutlar da modele gitmez. Aynı adlı kişilerde seçim ister. E-posta ve telefon modele gönderilmez, yanıtta gösterilmez. Kod: `app/copilot.py`, `static/copilot.js`.

**Kurum kimliği ve yerleşim:** Üniversite ve firma logoları kurum sitesi veya eşleşen kurum kaydından bulunur, yerelde önbelleğe alınır. Logo bulunamazsa baş harfler kalır. Boş HTML öznitelikleri, lazy görseller ve inline logo SVG’leri desteklenir; başarısız logo kaydı 10 dakika sonra yeniden denenebilir, eski başarısız kayıtlar sürüm değişikliğinde atlanır. Başarılı logolar geçici erişim hatasında korunur. Üniversite, firma ve akademisyen sayfalarında geniş kapak, kapak kenarına taşan büyük logo/fotoğraf, altta ad ve işlem düğmeleri kullanılır. Kurum logosu kapakta filigran olarak görünür; kapak rengi logodaki baskın renkli alandan alınır. Üniversite kartları ve akademisyen listesi de aynı rengi kullanır. Monokrom veya okunamayan logo için kurum rengi tahmin edilmez. Geniş içerik alanı ve daraltılabilir yan menü kullanılır; menü tercihi hatırlanır. Kitap ve bağlantı izinden oluşan uygulama simgesiyle her tarayıcı oturumunda bir kez kapanabilir karşılama bildirimi gösterilir.

Firma logosu keşfi kayıtlı site/kurum metadatasını, OpenAlex eşleşmesini ve gerektiğinde sınırlı resmî site aramasını kullanır. Arama sonucu doğrudan logo kabul edilmez; erişilen sayfada firma kimliği doğrulanır. HTML logo işaretleri ve Organization JSON-LD kayıtları okunur. Görünen kartların logo istekleri tembel yüklenir; firma dizininin tamamı taranmaz.

**Tema ve hareket:** Sağ üstteki düğmeyle beyaz ya da kara; seçim hatırlanır, ilk açılışta bilgisayarın teması kullanılır. Yan menü genişliği, yazıları ve seçili menü işareti yumuşak geçişle değişir. Akademisyen kartları arasında boşluk bulunur; fare ve klavye odağında kart öne çıkar. Hareketler sistemin "hareketi azalt" ayarına uyar.

Logo ve öğrenci rehberi istekleri eksik TLS ara sertifikalarını ortak bağlantı katmanında tamamlar; sertifika ve alan adı doğrulaması açık kalır. AIA'nın PKCS#7 sertifika paketleri de okunur. Kayıtlı HTTPS ana sayfası açılmazsa aynı kurum alan adının `www` olan/olmayan adresi denenir; başka kurum adresi tahmin edilmez.

Seçili bölümün ders tablosu veya ders kodu/adı/açıklaması içeren katalog sayfası bulunduğunda içerik doğrudan ayrıştırılır; model çağrısı gerekmez. Fakülte → bölüm → ders sayfası bağlantısı doğrulanır, farklı dildeki programlar karıştırılmaz. Dersler dönem ve ders başlıkları açılarak görüntülenir. Önceki okuyucunun bıraktığı boş/başarısız kayıtlar yeni okuyucuyla bir kez yeniden alınır; erişim hatası “bilgi bulunamadı” olarak gösterilmez.

**Ders içeriğinde kısa yollar:** Liste sayfalarında (katalog girişi, fakülte sayfası, lisans program listesi) görülen fakülte ve bölüm bağlantıları üniversite başına kalıcı bir program dizininde saklanır (`data/student-view/_index-<üniversite>.json`, 45 gün). Bir bölümün ders tablosu bulunduğunda ona götüren adresin biçimi de öğrenilir; sayılar atıldığı için `program.php?fac_prog=571` ile `…=572` aynı biçimdir, yani adında bölüm geçmeyen adresler de öğrenilir. Sonraki bölümlerde — başka fakültedekilerde de — program sayfası ana sayfa, arama ve gezinti olmadan doğrudan dizindeki adresten okunur; bölüm dizinde yoksa önce fakültesinin liste sayfası okunur. Kısa yol yalnız katalog sistemlerindeki (ects., bologna., bilgipaketi. …) ya da o üniversitede daha önce tutmuş biçimdeki adresleri dener ve bağlantı adının bölümün kendi adı olmasını ister ("Matematik" için "Matematik Öğretmenliği" sayılmaz). Tutmazsa tarama eskisi gibi sürer; art arda dört kez tutmazsa o üniversitede altı saat denenmez. Bölümün adresi dizindeyse arka plan ön yüklemesi keşif sırasını beklemez. Aynı anda okunan sayfalardan biri seçilen bölümün dolu ders tablosunu (en az 8 ders) getirdiğinde diğerleri beklenmez. Okunan sayfalar `data/student-view/pages/` altında bir gün saklanır; sunucu yeniden başlasa da kardeş bölümler ortak sayfaları yeniden indirmez. **Bu bilgiyi yenile** sayfa önbelleğini okumaz.

**Hazır veri seti:** `data/poc/student/<alan adı>.json.gz` dosyaları (bahadir-yok dışa aktarımı; `python scripts/import_poc_dataset.py <dışa aktarım klasörü>` ile alınır) varsa, bölümün dersleri oradaysa tarama yapılmadan anında gösterilir: dönemlere göre dersler, dersin amacı, içeriği, haftalık konuları ve öğrenme çıktıları; üstte fakültenin dekanı, bölüm başkanı ve mezunların iş alanları. Eşleştirme kurumun alan adı, fakülte ve bölüm adıyla yapılır; bölüm adı birebir tutmalıdır ("Türkçe Öğretmenliği" ile "İngilizce Öğretmenliği" ayrı programlardır) ve programın dil varyantı ("(İngilizce)", "(%30 İngilizce)") ayrı tutulur. En az 5 dersi olmayan kayıt ders planı sayılmaz. **Yeniden tara** veri setini atlayıp üniversitenin sitesini canlı tarar; canlı taramanın getirdiği ders planı veri setinden yeniyse o gösterilir, ders planına ulaşamazsa veri seti gösterilmeye devam eder. Bölümün dersi veri setinde yoksa oradaki bölüm sitesi ve ders bilgi paketi adresi canlı taramaya başlangıç olarak verilir.

**Ders planı keşfi (arama motoru sonuç vermediğinde de çalışır):** Kurumun kendi sayfasında bağlantının adı bölümün adıysa açılan sayfa o bölüme ait sayılır (başlığı "Bilgi Paketi" ya da İngilizce olan program sayfaları); seçim formunun bölüm için ürettiği bağlantı da böyledir ve kardeş bölümlerin giriş sayfası form sayfası olur. Haftalık ders programı (gün/saat çizelgesi) içeriğinden tanınır, ders planı sayılmaz ve modele verilmez. Bölüm için 5'ten az ders satırı ders planı sayılmaz, tarif yalnız en az 8 dersli tablodan öğrenilir. Yalnız rakamdan oluşan ders kodları ("501001012022") başlığında "Ders Kodu" yazan tablolarda kabul edilir. Listesini sonradan veri isteğiyle dolduran sayfalar (program ağacı) ve birimlere bağlantısı olmayan ana sayfa tarayıcıda çizilir. Arama üç kez art arda boş dönerse 10 dakika atlanır; bilinen liste sayfası yoksa kurumun alan adında yaygın ders bilgi paketi adresleri (obs., bologna., ects., ebs., ebp., bbs. …) üniversite başına 30 günde bir yoklanır. Aynı alan adına aynı anda en çok üç istek gider; site bağlantıyı kesmeye başlarsa arka plan o siteyi bir süre bırakır. Bölüm ders planında genel özet modeli kullanılmaz (tanıtım cümlesi "ders" diye gösterilmez).

**Veri geldikçe yerleşme:** Gelen dönemler ve kartlar pencerenin dışından, üç boyutlu olarak (önden, derinleşerek) gelip yerlerine konur; uçuşu öğenin bütün pencerenin üstündeki kopyası yapar, gerçek öğe iniş anında görünür. "Hareketi azalt" ayarında yalnız belirir.

**Yapısı bilinen kurumlar (`app/catalogs/`):** Ders bilgi paketi düzeni bilinen üniversitelerde ders planı keşif yapılmadan, bilinen adreslerden doğrudan okunur (arama motoru, tahmin ve model çağrısı yok). Sıra: hazır veri seti → kurumun modülü → genel keşif; "Yeniden tara" modülü olan kurumda modülü çalıştırır. Her kurum bir dosyadır (`programs`, `courses`, `detail`); Proliz OBS kullanan kurumlar ortak `proliz.py` okuyucusunu paylaşır. Program listesi ve ders içerikleri 30 gün diskte tutulur; ders planı gelince derslerin içerikleri arka planda önceden indirilir.

Öğrenci rehberi keşfinde kategoriye uygun ofis, dil merkezi ve ayrıntı sayfaları önceliklendirilir; alt alan adında “erasmus” yazması tüm sayfaları aynı derecede ilgili yapmaz. Eski sürümün yalnız takvimden oluşan veya içeriksiz kaydı, ilgili başlık tekrar açıldığında yeni okuyucuyla bir kez yükseltilir. Başarılı ders katalogları korunur. Ücretin kaynakta yazan dönemi alıntıda saklanır; başka döneme ait tanıtım duyurusu bu ücreti güncel yapmaz.

---

## Nasıl çalışır

```
 ad → YÖK'te aday seçimi            (YÖK'te yoksa: kadro linki + ad)
        │
        ▼
 ┌──────────────┐   kurum sitesi kurumsal e-postanın alan adından bulunur
 │ Kişiyi bul   │   kayıtlı tarif / hafıza · arama motoru (site:) · LLM ajanı ∥ Spider
 │              │   YÖK'ten seçildiyse en çok 60 sn; site okunamazsa YÖK ile devam
 └──────┬───────┘
        ▼
 ┌──────────────┐   önce YÖK (ORCID burada netleşebilir), sonra paralel:
 │ Yayın topla  │   OpenAlex · Crossref · ORCID · TR Dizin · OpenAIRE · Tez Merkezi · Scholar
 └──────┬───────┘
        ▼
 ┌──────────────┐
 │ Birleştir    │   DOI · başlık · bulanık eşleşme · TR↔EN çeviri eşleşmesi
 │ & doğrula    │   doğrulandı / tek kaynak / çelişki / değişti
 └──────┬───────┘
        ▼
 ┌──────────────┐
 │ İş birlikleri│   firmalar, resmi Ar-Ge / Tasarım Merkezi listesiyle eşleştirilir
 └──────┬───────┘
        ▼
   Profil açılır ──► Patentler      Yenile'de seçilince EPO'dan; anahtar tanımlıysa
        │
        ├──────────► Analiz         "Yapay zekâ ile analiz et" denince; her cümle bir yayın kimliğine bağlı
        │
        └──────────► Sohbet         kişinin bilgi tabanı doğrudan modele verilir
```

Her aşama arayüzde canlı akar. Ham teknik loglar **"Teknik ayrıntılar"** altında kapalı durur.

**Tek kişi, tek kayıt.** Aynı kişiye yeniden profil çıkarılırsa yeni kayıt açılmaz, mevcut kayıt güncellenir. Eşleştirme önce YÖK kimliğine, sonra ORCID'e bakar; ikisi de yoksa ad ve kurum birlikte aranır. Aynı adlı farklı kişiler ayrı kalır.

---

## Bileşenlerin rolleri

Sistem üç parçanın iş bölümüne dayanır:

| Bileşen | Görevi | Benzetme |
|---|---|---|
| **Scrapling** | Siteye **erişim**. Statik okuma (Chrome TLS taklidi), bot duvarında gizli tarayıcı ve Cloudflare çözücü, Spider ile tarama, kart ve liste tespiti. | Her gün mutfakta yemeği yapan |
| **REA** | Sayfanın **arkasındaki gizli isteği bulmak**. Bulduğu isteği bir **tarif** olarak kaydeder. | Aşçıyı bir kez izleyip tarifi deftere yazan |
| **Gemini** | **Anlamak**. Sayfa türü, doğru link, profil alanları, analiz, sohbet. | |

### REA ne işe yarıyor? Somut örnek: Ankara Bilim

Kadro sayfasında her hocanın bir kartı ve bir **"Detaylı Bilgi"** butonu var. Ama bu buton bir link değil:

```html
<button data-id="1234">Detaylı Bilgi</button>
```

Tıklayınca JavaScript arka planda sunucuya gizli bir istek atıyor ve detayı (bölüm, ilgi alanları, ORCID…) bir pencerede gösteriyor. Scrapling HTML'i okuyunca sadece butonu görür. Detay HTML'de yok, gidilecek bir adres de yok.

**İlk sefer (REA, bir kez):**

1. REA sayfayı gerçek bir tarayıcıda açar ve butona **tıklar**.
2. Tıklama anında giden trafiği izler ve isteği yakalar:
   ```
   POST https://ankarabilim.edu.tr/department-personnel-info
   personnelId=1234
   ```
3. `1234` değerinin butondaki `data-id` ile aynı olduğunu fark eder.
4. Bunu tarif olarak kaydeder: *"Detay için butonun `data-id`'sini `personnelId` olarak bu adrese gönder."*

**Sonraki seferler (REA yok, sadece Scrapling):**

Başka bir hoca arandığında Scrapling kartı bulur, `data-id`'yi alır (ör. `5678`) ve isteği doğrudan atar. Tarayıcı açılmaz, butona tıklanmaz. Yaklaşık 1 saniye sürer.

**Site değişirse:** tarif artık çalışmaz. Sistem bunu fark eder (`replay_failed`), REA'yı yeniden gönderir, tarif güncellenir. Kimse kod yazmaz.

> **REA öğrenir, Scrapling tekrarlar; bozulunca REA yeniden öğrenir.**

### YÖK Akademik: iki yol

**Liste ve arama (tarayıcısız).** Üniversite listesi, fakülte kadroları ve ad araması herkese açık sayfalardan gelir. Yapı tüm üniversitelerde aynı olduğundan her kurum için ayrı kod gerekmez. Ad araması REA'nın öğrendiği form isteğini kullanır. İstekler sıralıdır ve önbelleğe alınır (kadro 7 gün, ad araması 1 gün).

**Kişinin profili ve yayınları (tarayıcıyla).** YÖK bazı düz istemcilere `418` döndürür, arama da bir formun arkasındaki `POST` isteğidir.

- **Scrapling** gizli tarayıcıyla duvarı geçer.
- **REA** aynı tarayıcıya CDP üzerinden bağlanır, formu doldurur, Enter'a basar ve arkadaki `POST /AkademikArama/AkademisyenArama` isteğini gözler.
- Sonraki aramalarda tarif açık oturumun içinden doğrudan oynatılır.

### Öğrenilmiş tarifler

| Site | Tarif | Öğrenildi | Kullanım (3 Kasım 2026) |
|---|---|---|---|
| `yok.gov.tr` | `yok_search` | 16.10.2026 | 35 tekrar, 0 hata |
| `tez.yok.gov.tr` | `tez_search` | 30.10.2026 | 26 tekrar, 0 hata |
| `ankarabilim.edu.tr` | `profile_detail` | 16.10.2026 | 6 tekrar, 0 hata |

Tarifler `data/recipes/<alan-adı>.json` altında, REA kanıt kimliğiyle (`evidence_id`) birlikte tutulur. `data/` git'te olmadığından yeni kurulumda tarifler baştan öğrenilir. Güncel liste **Sistem → Öğrenilen tarifler** sayfasındadır.

### REA olmasa ne olur?

| Durum | Sonuç |
|---|---|
| Tarif zaten kayıtlı | Fark yok; tekrarı zaten Scrapling yapıyor. |
| **Ankara Bilim**, tarif yok | Kişi bulunur ama yalnızca kartta yazanlar gelir (ad, unvan). Bölüm, ilgi alanları ve ORCID gelmez. |
| **YÖK**, tarif yok | Ad araması ve kadro listeleri çalışır, ama kişinin YÖK yayınları ve görev geçmişi atlanır. Örnek: Mesut Ünlü'nün 22 yayınından 17 kayıt YÖK'ten geliyor. YÖK'ten gelen ORCID de kaybolur, OpenAlex'te yanlış kişiyle eşleşme riski artar. |
| **Tez Merkezi**, tarif yok | Tez kayıtları gelmez. Arama, oturuma bağlı bir form isteğidir. |
| Site güncellendi | Bozulan tarif kendiliğinden onarılamaz. |

**Dürüst sınır:** REA imkânsızı yapmıyor. Bir geliştirici tarayıcının ağ sekmesinden bu istekleri elle bulabilirdi. REA'nın katkısı bunu **otomatik** yapması: keşfetmek, kaydetmek ve bozulunca yeniden öğrenmek. Klasik HTML sitelerde katkısı sınırlıdır.

---

## İlkeler

- **Genel çözüm.** Belirli bir üniversiteye, siteye ya da firmaya özel kod yok.
- **Uydurma yok.** Analizdeki her cümle bir yayın kimliğine bağlı ve doğrulanıyor. Bulunamayan bilgi için "bulunamadı" deniyor; sahte yayın üretilmiyor.
- **Anlamayı model yapar, doğrulamayı kurallar.** Gemini karar verir, çıktısı sayfa metninde kontrol edilir.
- **Kibar tarama.** `robots.txt`'ye uyulur, sayfa ve derinlik sınırları vardır, sonuçlar önbelleğe alınır.
- **Kapalı kaynaklar otomatikleştirilmez.** Anahtarlı servisler anahtarsız kullanılmaz. Otomatik aramayı kapatan kaynaklara (DergiPark arama sayfası, TÜRKPATENT, Espacenet web araması) doğrudan gidilmez; varsa açık API kullanılır.
- **Kişisel veriye dikkat.** E-posta kişi kişi gösterilir; toplu e-posta listesi ya da dışa aktarımı yoktur.

---

## Yayınlar: toplama, birleştirme, doğrulama

**Kaynaklar:**

| Kaynak | Not |
|---|---|
| YÖK Akademik | REA tarifiyle. Türkçe yayınlarda en zengin kaynak. |
| OpenAlex | ORCID varsa onunla; yoksa ad + kurum (eğitim kurumu tercih edilir). |
| Crossref | ORCID filtresiyle. |
| ORCID | Kişi sayfasında ya da YÖK'te ORCID bulunursa. |
| TR Dizin | Ulusal dizin: makale ve TÜBİTAK projeleri. Yazar adıyla aranır, ad ve ORCID ile süzülür. |
| OpenAIRE | DergiPark, üniversite açık arşivleri, AVESİS, Aperta ve YÖK Açık Bilim kayıtları. DergiPark'a bu yoldan ulaşılır. |
| YÖK Tez Merkezi | REA tarifiyle, tarayıcısız. |
| Google Scholar | Best-effort; engellenirse akış bozulmaz, CAPTCHA çözülmez. |
| Web of Science | İlk profil toplamasında veya seçilen WoS yenilemesinde Scrapling ile arka planda toplanır. Yazar kimliği doğrulanan makale ve bildiriler eklenir; mevcut yayınlarda WoS kaynak bağlantısı görünür. |

**Tekilleştirme** (`app/dedup.py`):

- aynı DOI ya da aynı normalize başlık
- bulanık başlık eşleşmesi (`rapidfuzz`, ≥92, yıl farkı ≤1)
- **TR↔EN çeviri eşleşmesi:** farklı dilde, aynı yıl, ortak yazar ya da aynı dergi olan çiftlerde Gemini'ye "aynı çalışma mı?" diye sorulur
- farklı DOI'ler asla birleştirilmez; tüm dil varyantları korunur

**Doğrulama** (`app/consensus.py`): her alan kaynak ağırlıklarıyla karşılaştırılır ve **doğrulandı / tek kaynak / çelişki / değişti** olarak etiketlenir.

**Yayın durumu:** Profilin yayın tablosundaki **Durum** sütunu kayıt türünü (makale, bildiri, yazılım, veri seti vb.) ve açıklamada açıkça belirtilen süreç bilgisini gösterir. Yazılım/veri arşivindeki “submitted” veya “under review” beyanı **ilgili makaleye** aittir; arşivin kendi durumu olarak sunulmaz. Gönderildi, değerlendirmede ve gönderime hazırlanıyor ayrı tutulur. Kanıt cümlesi ve kaynak durum metninin açıklamasındadır; kaynak bağlantısı varsa tıklanabilir. Açık beyan yoksa **Süreç bilgisi yok** görünür. DOI, WoS eşleşmesi veya birden fazla kaynak bulunması hakem değerlendirmesi/kabul kanıtı sayılmaz. Durum kayıtlı açıklamadan okunur; derginin güncel başvuru sistemini sorgulamaz. Eski profiller de açıldığında bu gösterimi alır.

**Birim yayınları:** YÖK dizininde veya kurum sitesinde seçilen fakülte/bölümün kayıtlı sonuçları açılışta gösterilir; kayıt varsa yeniden tarama başlamaz. Birim sonuçları sunucu yeniden başlatıldığında da korunur. Önceden birim kaydı oluşmamışsa mevcut akademisyen profilleri birleştirilerek gösterilir; eksik kişiler kendiliğinden taranmaz. **Tekrar tara**, aynı normal akademisyen profili akışıyla kaynakları yeniden toplar; önceki yayınlar bu sırada görünür kalır. Hiç kayıt olmayan birimde ilk tarama otomatik başlar. Aynı anda en fazla iki kişi hazırlanır ve WoS yayınları da eklenir. İlk 150 kişi / ilk 30 bölüm sınırı uygulanmaz. Ortak yayınlar DOI ve güvenli başlık eşleşmesiyle bir satırda birleşir; birimdeki yazarlar ve kaynak bağlantıları korunur. İlerleme, erişilemeyen kişiler ve eksik kalan kaynaklar görünür; taranan kaynakların her yayını kapsadığı garanti edilmez.

**Filtreler ve sıralama:** Profil, konu ve birim yayın tabloları kaynak, yıl aralığı ve aşama ile süzülebilir; başlık/yazar araması ve yıl/atıf sıralaması birlikte çalışır. Dışa aktarma süzülmüş listeyi kullanır. Akademik kadro varsayılan olarak makale sayısına göre sıralanır; atıf sayısı ve isim sırası seçilebilir. Kadroda isim ve yayın kaynağı filtresi vardır. Henüz profili toplanmamış kişinin yayın/atıf sayısı bilinmiyor olarak gösterilir.

**Konu aramasında WoS:** Açık kaynaklardan gelen sonuçlar bekletilmeden gösterilir; WoS, Scrapling ile kendi konu arama ekranında arka planda sorgulanır. Aynı yayın mevcut satıra WoS kaynağı ekler, yeni yayın ayrı satır olur. İlk 20 kayıt ve süre bütçesiyle sınırlı taramanın kapsamı arayüzde belirtilir. WoS erişilemezse diğer kaynakların sonuçları korunur.

---

## WoS yayınları ve JCR dergi çeyrekleri

İlk profil toplamasında veya yayın yenilemesinde WoS seçildiğinde kendi arama ekranında yazar kimliğiyle yayın aranır. ORCID/ResearcherID,
mevcut yayın eşleşmeleri ve destekleyici yazar/kurum bilgileri kullanılır; yalnız benzer ad yeni bir yayını
profile eklemek için yeterli değildir. DOI aynıysa kaynaklar aynı satırda birleşir. DOI yoksa başlık,
yıl ve yazar birlikte kontrol edilir; çelişkili DOI'ler birleştirilmez. Eksik yayınlar yeni satır olarak
eklenirken eski yayın kimlikleri, diğer kaynaklar, sohbet atıfları ve SJR bilgileri korunur.
Başlıkta küçük yazım hatası veya bir yıllık fark varsa eşleşme için ayrıca aynı tür, en az iki ortak yazar
ve neredeyse birebir uzun özet gerekir. Kaynaklar arasındaki yıl farkı WoS etiketinin açıklamasında korunur.

WoS kaynak etiketi kayıt sayfasına bağlanır, indeks bilgisi açıklamasında gösterilir. Konferans bildirileri
de kaynak olarak alınır; WoS'ta bulunması JCR çeyreği bulunduğu anlamına gelmez. Yeni buton gerekmez.
Yayın taraması sınırlı ve önbelleklidir; erişim hatası önceki doğrulanmış yayınları silmez. Tamamlanan
taramalar 1 gün, kısmi/hatalı taramalar 15 dakika sonra tekrar denenebilir. Giriş gerektiğinde tarama durur.
Profil ve birim taramalarında kişiye ait olduğu doğrulanan her WoS yayını toplama sürerken kaydedilir
ve tabloya aktarılır; bütün taramanın bitmesi beklenmez. İş yarıda kesilirse kaydedilmiş yayınlar
korunur ve yarım kayıt, sonraki taramayı önbellekten engellemez. Birim taraması ilk yayın geldiğinde
tamamlandı sayılmaz; diğer kayıtları toplamaya devam eder.

**Etkileşimli WoS doğrulaması:** WoS insan doğrulaması istediğinde uygulamada **WoS doğrulaması**
paneli açılır. Panel, taramanın kullandığı aynı tarayıcı oturumunun canlı görüntüsüdür; fare ve klavye
işlemleri o sayfaya iletilir. Doğrulamayı kullanıcı tamamlar. WoS içeriğinin geri geldiği doğrulanınca
panel kapanır ve profil, konu veya birim taraması kaldığı yerden devam eder. Doğrulama için en fazla
5 dakika beklenir; bu süre WoS tarama bütçesinden düşülmez. **Şimdilik gizle** beklemeyi sürdürür ve
panel yeniden açılabilir; **Taramayı atla** o doğrulama bekleyişini sonlandırır. Diğer kaynaklardan
toplanan sonuçlar korunur. Ayrı bir WoS oturumu açılmaz; ücretli çözücü, API anahtarı veya tarayıcı
eklentisi gerekmez. Bu işlem kurum aboneliği veya WoS giriş gereksiniminin yerini almaz.
Panel eklenmeden önce kaydedilmiş insan doğrulaması hataları yeni bir tarama istendiğinde panelin
açılmasını engellemez. Kayıtlı profili açmak veya durumunu okumak yeni tarama başlatmaz.
Profil açıkken bağlantı kesilirse WoS sonuç takibi en fazla beş hatalı durum isteğinden sonra durur.
Sunucu yeniden başladığı için iş kaybolmuşsa kullanıcı **Yenile → Yayınlar → Web of Science** ile
başlatır. Doğrulama tamamlandığında sonuç takibi de uyanır.
Sunucu yeniden başlatılırsa açık WoS tarayıcı oturumu korunmaz ve doğrulama tekrar istenebilir.

İstenen WoS taramasında yayın toplamadan sonra DOI'si olan makaleler için WoS/JCR kontrolü yapılır.
Bir profil taraması 600 saniyelik bütçeyle, tarayıcı sırası bekleyişi 120 saniyeyle sınırlıdır;
insan doğrulamasında bütçe duraklatılır. Art arda üç JCR erişim hatasında kalan kontroller durur.
Hata içeren tarama tamamlandı diye gösterilmez; kısmi sonuç ve mevcut kayıtlar korunur.
Doğrulama durumu yalnız WoS içeren bir toplama hazırlanırken, WoS çalışırken veya bekleyen
doğrulama varken sorgulanır; iş bittiğinde ve görünmeyen sekmede durur. Boşta sayfa açılışı
ve sekmeye dönüş doğrulama isteği oluşturmaz. Uygulamanın mevcut sağlık yanıtındaki yerel
iş özeti, sayfa yenilenmeden önce başlatılmış gerçek bir WoS işinin takibini sürdürebilir.
WoS seçilmeyen yenilemeler bu kontrolü başlatmaz. Ardışık durum bağlantısı hatalarında tekrarlar sınırlıdır.
Bu GET durum istekleri yeni bir tarama başlatmaz.
Mevcut SJR etiketi korunur, WoS/JCR sonucu ayrı ve kaynak sayfasına bağlı bir etiketle gösterilir.
WoS kaydındaki DOI yayınla birebir eşleşmelidir. JCR yılı sayfada açıklanmıyorsa yıl etikete eklenmez;
yayın yılı veya JCI yılı yerine geçirilmez. Yılın açıklanmadığı bilgisi ve kategoriler etiketin açıklamasında görünür.

Bilinen DOI–WoS bağlantıları `app/wos_records.json` dosyasında tutulur (başlangıç kaydı kullanıcı tarafından
verilen WoS bağlantısıdır; Q değeri kodda sabit değildir). Toplanan WoS yayınlarının kendi bağlantıları kullanılır;
bağlantısı bilinmeyen kayıtlar aynı doğrulanmış Scrapling oturumunda doğrudan WoS'un DOI alanında,
gerekirse başlık alanında aranır. Bu adımda Brave veya başka bir arama motoru kullanılmaz.
Her adayın tam kayıt sayfasındaki DOI yeniden kontrol edilir; arama listesinden çeyrek bilgisi alınmaz.
Doğru kayıt bulunmuş ancak JCR bilgisi yoksa başka aramalarla çeyrek tahmin edilmez.
Her yayının kaydının bulunması garanti edilmez.
Scrapling kayıt sayfasını okur; giriş/erişim engelinde tarama durur. Arayüzde yalnızca bulunan çeyrekler gösterilir.
Başarılı sonuçlar `data/wos/` altında 7 gün, sonuçsuz/hatalı kontroller 15 dakika saklanır.
Süresi dolmuş kontroller kullanıcı yeni WoS taraması istediğinde yenilenir.
SJR filtreleri ve sayımları yalnızca SJR verisini kullanmaya devam eder.

---

## Firmalar ve sanayi iş birlikleri

Firma listesi, Sanayi ve Teknoloji Bakanlığı'nın Ar-Ge ve Tasarım Merkezi listelerinden gelir (`data/arge_merkezleri.json`). Aynı firmanın merkezleri tek satırda toplanır.

| Yön | Kanıtlar |
|---|---|
| **Akademisyen → firma** | Ortak yayın (OpenAlex'te kurum türü "company", TR Dizin'de firma adlı yazar kurumu), YÖK "Üniversite Dışı Deneyim", YÖK proje ve patent satırları, TR Dizin projeleri |
| **Firma → akademisyen** | OpenAlex ve TR Dizin ortak yayınları, özetinde firma geçen TÜBİTAK ARDEB projelerinin ekipleri, çıkarılmış profillerdeki iş birlikleri |
| **Firma → proje** | TÜBİTAK ARDEB ve tamamlanmış TEYDEB projeleri (PRODİS, Açık Bilim) |

Firma sonuçları Yenile'ye kadar saklanır (yerel → git → kaynak); OpenAlex kotası dolduğunda eksik sonuç saklanmaz.

**Sınır:** Sonuç eksik olabilir ama her satır kanıta dayanır. Gizli sözleşmeler ve yayına dönüşmeyen işler görünmez.

---

## Dergi çeyreği (Q1–Q4)

Yayınların dergi çeyreği, içe aktarılan SCImago (SJR) listelerinden gösterilir:

1. [scimagojr.com/journalrank.php](https://www.scimagojr.com/journalrank.php) adresinden her yıl için "Download data" ile dosyayı indirip `data/sjr/` klasörüne koyun.
2. `python scripts/import_sjr.py` komutunu çalıştırın. Yeni yıl çıkınca dosyayı ekleyip aynı komutu tekrarlamak yeterlidir.

Yayın, çıktığı yılın listesiyle eşleşir; o yılın listesi yoksa en son liste kullanılır ve etikette o yıl yazar. Dergi önce ISSN, yoksa adının birebir eşleşmesiyle bulunur. Alanlara göre çeyrek farklıysa aralık gösterilir (`SJR 2024 Q1–Q2`). SJR Scopus tabanlıdır ve WoS/JCR çeyreğiyle aynı değildir.

## Patentler

Kaynak EPO Open Patent Services'tir (Espacenet'in verisi; EP, WO ve TR yayınları). Anahtar tanımlı değilse patent sekmeleri görünmez.

- **Akademisyen:** Buluş sahibi adıyla aranır. Patentlerde ORCID olmadığı için aynı adlı başka kişiler karışabilir; patentin sahibi kişinin kendi kurumu ya da kendisiyse "kesin", değilse "olası" sayılır.
- **Firma:** Patent sahibi adıyla aranır.
- **Patent penceresi:** Özet, açıklama metni ve orijinal belgenin sayfaları. Tam metin yalnız EP ve WO için var; TR yayınlarında EPO metni vermiyor, sayfalar görüntü olarak gösterilir.
- **Kota:** Haftada 4 GB ve dakikada yaklaşık 10 arama. Açıklama metinleri `data/patents/` altında saklanır.

---

## Sohbet

Profil çıktıktan sonra kişi hakkında soru sorulabilir. Kişinin bilgi tabanı (profil, istatistik, analiz, bütün yayınlar ve
özetler) her soruda modele doğrudan verilir; ayrı bir arama ya da gömme (embedding) adımı yoktur. Önek her soruda aynı
olduğu için sağlayıcının örtük önbelleği tekrarlarda kullanılır. Bilgi tabanı `CHAT_BUDGET_TOKENS` sınırını aşarsa yayın
listesinin tamamı korunur, özetler sığdığı kadar eklenir.

Sohbetler `data/chats/` altında saklanır; profille birlikte açılır ve silinebilir. Cevaplardaki `[P#]` atıfları yayın listesindeki sıradır; profil yenilenip liste değişince numaralar güncellenir, listeden düşen yayının numarası yerine adı yazılır.

---

## Ayarlar

Hepsi isteğe bağlı ortam değişkenleri:

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `8000` | Sunucu portu |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Ana model |
| `GEMINI_FAST_MODEL` | `gemini-3.5-flash-lite` | Kısa işler |
| `GEMINI_FALLBACKS` | `gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-2.5-flash` | Hata/kota durumunda sırayla denenir |
| `LLM_MODE` | `auto` | `mock` modeli devre dışı bırakır |
| `CHAT_BUDGET_TOKENS` | `30000` | Sohbette modele verilen bilgi tabanının üst sınırı; aşılırsa özetler sığdığı kadar eklenir |
| `OPENALEX_API_KEY` | — | OpenAlex kişisel bütçesi |
| `OPENALEX_MAILTO` | `akademik-iz@example.org` | OpenAlex isteklerindeki iletişim adresi |
| `EPO_KEY` / `EPO_SECRET` | — | Patentler (EPO OPS) |
| `CRAWL_MAX_PAGES` / `_DEPTH` / `_CONCURRENCY` | `90` / `3` / `8` | Tarama sınırları |
| `SERPER_API_KEY` | — | Serper.dev anahtarı; asıl yeri Ayarlar → Arama servisleri, bu değişken yalnız yedektir |
| `GOOGLE_CSE_KEY`, `GOOGLE_CSE_CX` | — | Google Custom Search anahtarı ve arama motoru kimliği; asıl yeri Ayarlar → Arama servisleri |
| `BRAVE_API_KEY` | — | Varsa resmi Brave Search API kullanılır |
| `DDGS_BACKEND` | `brave,duckduckgo,google` | `ddgs` motor sırası |
| `GOOGLE_SEARCH_ENABLED` | `1` | Google sonuç sayfası araması |
| `GOOGLE_REA_ENABLED` | `1` | Google sayfasını REA ile yakalama |
| `REA_BIN` | `node_modules/.bin/rea` | REA CLI yolu |
| `REA_CHROME` | — | REA'nın kullanacağı Chromium yolu |
| `PLAYWRIGHT_BROWSERS_PATH` | — | Playwright tarayıcılarının klasörü |
| `WATCH_INTERVAL_MIN` | `0` (kapalı) | Periyodik değişiklik taraması |

---

## Proje yapısı

```
app/
  main.py          FastAPI uç noktaları, iş hattı, SSE akışı
  config.py        ayarlar, araç keşfi (REA, Chromium, Gemini)

  yokdir.py        YÖK dizini: üniversite → fakülte → akademisyen, ad araması
  directory.py     kurum sitesi dizini (Scrapling + Gemini)
  discover.py      sitede kişiyi bulma ve profil çıkarma
  navigator.py     LLM ajanı, sayfalama, site içi arama formu (REA)
  spider.py        Scrapling Spider; JS sayfalarda REA
  rea.py           REA CLI entegrasyonu, StealthBridge (Scrapling ↔ REA)
  recipes.py       tarifler: öğrenme, tekrar oynatma, değişiklik algılama

  sources.py       YÖK, OpenAlex, Crossref, ORCID, Scholar
  trsources.py     TR Dizin, OpenAIRE, YÖK Tez Merkezi, TÜBİTAK projeleri
  dedup.py         tekilleştirme (TR↔EN dahil)
  consensus.py     kaynaklar arası doğrulama
  analysis.py      kanıtlı araştırma analizi
  chat.py          Profil sohbeti (bilgi tabanı doğrudan modele)
  paper.py         yayın detayı ve özet

  industry.py      akademisyen → firma: sanayi iş birlikleri
  firms.py         firma → akademisyen, ARDEB ve TEYDEB projeleri
  patents.py       EPO patentleri, açıklama metni, belge sayfaları
  library.py       favoriler ve konu araması
  history.py       profil kayıtları, sohbetler, aynı kişiyi eşleştirme

  websearch.py     site: araması (ddgs → Brave API → Google → Brave sayfası)
  search_worker.py süre aşımında sonlandırılabilen ddgs işçisi
  google_search.py Google sonuç sayfası (Playwright + REA)
  net.py           erişim katmanı: TLS zincir onarımı, duvar ve yumuşak 404 tespiti
  llm.py           Gemini istemcisi (JSON şeması, akış, model zinciri)
  text.py          Türkçe metin işleme: kök, unvan, ad eşleşmesi, dil tespiti
scripts/
  import_arge.py   Bakanlık Excel dosyalarını data/arge_merkezleri.json'a çevirir
static/            web arayüzü (index.html, app.js, style.css)

git'e girmeyenler:
data/
  recipes/         REA tarifleri ve değişiklik olayları (site başına)
  chats/           sohbet geçmişi
  facts/           doğrulanmış bilgiler
  yok/             YÖK dizini önbelleği
  directory/       kurum sitesi dizini önbelleği
  firms/           firma sonuçları önbelleği
  patents/         patent açıklama metinleri
  arge_merkezleri.json   resmi Ar-Ge / Tasarım Merkezi listesi
runs/              profil sonuçları
```

---

## Bilinen sınırlar

- **Test seti yok.** Başarı oranı ve süre sistematik olarak ölçülmedi; denemeler tek tek sitelerde yapıldı (OSTİM, Bilkent, Boğaziçi, Koç, Ankara Bilim, KTÜ, TED, İTÜ).
- **Arama motorları:** Ücretsiz motorlar yoğun kullanımda engelliyor. Arama motorlarını ve Google'ı otomatik sorgulamak kullanım koşulları açısından gri alan; kalıcı çözüm resmi bir API (`BRAVE_API_KEY`).
- **Gemini ücretsiz katmanı:** Dakika ve gün sınırları var; yoğun kullanımda istekler yedek modellere kayar. Sayfa metinleri ve sorular Google'a gönderilir (kamuya açık kurum verisi).
- **Scholar eşleşmesi:** Ad benzerliğine dayanır, aynı adlı başka birinin yayını listeye girebilir.
- **Patentler:** Ada göre eşleştiği için "olası" etiketli kayıtlar başka kişiye ait olabilir. TÜRKPATENT'te olup EPO'ya yansımamış kayıtlar görünmez.
- **Firma listesi:** Yalnız resmi Ar-Ge ve Tasarım Merkezi olan firmaları kapsar; elle içe aktarıldığı için güncelliği son içe aktarma tarihine bağlıdır.
- **Tek kullanıcılı, yerel PoC.** Çalışan işler bellekte tutulur, kimlik doğrulama yoktur.

---

## Kaynaklar

- [Scrapling](https://github.com/D4Vinci/Scrapling) (BSD-3-Clause)
- [REA](https://github.com/morluto/rea) (MIT)
- [Gemini API](https://ai.google.dev/gemini-api/docs) · [OpenAlex API](https://docs.openalex.org) · [Crossref REST API](https://github.com/CrossRef/rest-api-doc)
- [YÖK Akademik](https://akademik.yok.gov.tr) · [YÖK Tez Merkezi](https://tez.yok.gov.tr) · [TR Dizin](https://search.trdizin.gov.tr) · [OpenAIRE Graph](https://graph.openaire.eu)
- [EPO Open Patent Services](https://developers.epo.org) · [Ar-Ge ve Tasarım Merkezleri](https://agtm.sanayi.gov.tr)

Proje kodu MIT lisanslıdır. Dış veri ve araçlarda kendi lisansları geçerlidir.
