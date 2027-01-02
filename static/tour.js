/* Rehber: uygulamayı baştan sona, adım adım anlatan turlar (driver.js üzerinde).
 *
 * Her adım ekrandaki bir bölümü öne çıkarır, gerisini karartır ve yanında kısa bir açıklama gösterir. Tur sayfalar
 * arasında kendisi dolaşır, sekmeleri kendisi açar; kullanıcı yalnız "İleri" ve "Geri" düğmelerine basar.
 *
 * Bir adımın biçimi:
 *   { sel, title, text, side?, pre?, wait?, must? }
 *     sel   : öne çıkarılacak öğe (CSS seçici, seçici listesi ya da öğe döndüren işlev). Yoksa açıklama ortada görünür.
 *     pre   : adımdan önce yapılacak iş (sayfaya git, sekmeyi aç). Tur bunu kendisi çalıştırır.
 *     wait  : öğenin ekrana gelmesi için en çok bekleme (ms). Öğe gelmezse adım sessizce atlanır;
 *     must  : true ise atlanmaz, açıklama ekranın ortasında gösterilir (sayfa değişen adımlar).
 * Arayüzde bir bölümün adı ya da yeri değişirse ilgili adımın `sel` değeri güncellenir.
 */
(function () {
  "use strict";
  const makeDriver = window.driver && window.driver.js && window.driver.js.driver;
  if (!makeDriver) return;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shown = (el) => Boolean(el && el.isConnected && el.getClientRects().length);
  const OSTIM = "ostim-teknik-universitesi";

  // ------------------------------------------------------------------ adım öncesi işler
  const go = (hash) => async () => {
    if (location.hash === hash) return;
    location.hash = hash;
    await sleep(650);  // sayfa geçiş animasyonu ve ilk çizim
  };
  const press = (sel, pause = 350) => async () => {
    const el = $$(sel).find(shown);
    if (el && !el.classList.contains("active") && el.getAttribute("aria-selected") !== "true") { el.click(); await sleep(pause); }
  };
  // Section buttons sit hidden behind the radial menu, so they are pressed even though they are not on screen.
  const section = (sel, pause) => async () => {
    const el = $$(sel).find((x) => !x.hidden);
    if (el && !el.classList.contains("active")) { el.click(); await sleep(pause); }
  };
  const tab = (key) => key === "theses" ? async () => { showPanel("theses"); await sleep(350); } : section(`.tabs .tab[data-tab="${key}"]`, 350);
  const audience = (key) => section(`.audience-tabs [data-audience="${key}"]`, 500);
  // Highlights the radial menu button for a section; a section that does not exist on this page is skipped.
  const menuFor = (sel) => () => { const el = $$(sel).find((x) => !x.hidden); return el ? $(".rm-corner") || el : null; };
  const kpi = (label) => () => $$(".profile-hero .kpis .kpi").find((x) => $("span", x)?.textContent.trim() === label) || null;
  // The circular main menu is optional: without it these steps leave the side menu as it is.
  const mainWheel = (open) => { if (typeof window.setWheelOpen === "function") window.setWheelOpen(open); };
  // Kapalı bir <details> bölümünü açar (öğrenci bakışındaki fakülte, bölüm, dönem ve ders satırları).
  const unfold = (sel, pause = 700) => async () => {
    const el = $$(sel).find(shown);
    if (el && !el.open) { el.open = true; await sleep(pause); }
  };
  const both = (...jobs) => async () => { for (const job of jobs) await job(); };
  // Akademisyen bakışında ilk fakülteyi ve ilk bölümü seçer (seçili olan yoksa).
  const pick = (column) => async () => {
    if ($(`${column} .unit.active`)) return;
    const first = $$(`${column} .unit`).find(shown);
    if (first) { first.click(); await sleep(900); }
  };

  // ------------------------------------------------------------------ turlar
  const home = () => [
    { pre: go("#/"), must: true, title: "Akademik İz'e hoş geldiniz",
      text: "Bu rehber uygulamayı baştan sona anlatır. Her adımda ekranın bir bölümü aydınlatılır, gerisi kararır. Siz yalnızca <b>İleri</b> düğmesine basın; sayfalar arasında rehber kendisi dolaşır. İstediğiniz an sağ üstteki çarpıyla çıkabilirsiniz." },
    { must: true, title: "Bu uygulama ne yapar?",
      text: "Akademik İz üç şeyi bir arada gösterir: <b>akademisyenleri</b> (yayınları, dersleri, projeleri), <b>üniversiteleri</b> (fakülte, bölüm, ders planı) ve <b>firmaları</b> (hangi akademisyenlerle çalıştıkları). Bilgiler YÖK, OpenAlex, TR Dizin gibi açık kaynaklardan ve kurumların kendi sitelerinden toplanır." },
    ...(shown($(".top .brand")) ? [{ sel: ".top .brand", side: "bottom", title: "Ana sayfaya dönüş", text: "Her sayfadan Akademik İz logosuna basarak ana sayfaya dönebilirsiniz." }] : []),
    ...(shown($("#menuBtn")) ? [{ sel: "#menuBtn", side: "bottom", title: "Menüyü açma", text: "Bu düğme sol menüyü açar." }] : []),
    { sel: "#nav", side: "right", title: "Sol menü", text: "Uygulamanın bölümleri burada, ayarlar ise en alttadır. Simgenin üstüne gelince bölümün adı yazar; açık olan bölüm renkli görünür." },
    { sel: '#nav [data-nav="home"]', side: "right", title: "Ana sayfa", text: "Uygulamanın neler yaptığını kısa bir film ve örnek kartlarla gösteren başlangıç ekranı." },
    { sel: '#nav [data-nav="akademisyenler"]', side: "right", title: "Akademisyenler", text: "Akademisyenleri adlarıyla arayabilir, yeni bir profil çıkarabilir veya önceden incelediğiniz bir profili açabilirsiniz." },
    { sel: '#nav [data-nav="universiteler"]', side: "right", title: "Üniversiteler", text: "Türkiye'deki üniversitelerin listesi. Bir üniversiteyi açınca fakültelerini, bölümlerini, kadrosunu ve ders planlarını görürsünüz." },
    { sel: '#nav [data-nav="firmalar"]', side: "right", title: "Firmalar", text: "Ar-Ge yapan firmalar. Bir firmayı açınca hangi akademisyenlerle çalıştığını, projelerini ve patentlerini görürsünüz." },
    { sel: '#nav [data-nav="ara"]', side: "right", title: "Araştırma", text: "Beş araç bir arada: konu bulma, danışman bulma, proje ortağı bulma, hakem bulma ve literatür tarama. Açılan sayfanın solundaki menüden araç değiştirilir." },
    { sel: '#nav [data-nav="tez-kontrol"]', side: "right", title: "Tez kontrol", text: "Yüksek lisans ya da doktora tezinizi yüklersiniz; eksik bölümler, bölüm dağılımı, kaynakça ve içerik kontrol edilir." },
    { sel: '#nav [data-nav="karsilastir"]', side: "right", title: "Karşılaştır", text: "Üniversite, akademisyen veya firma seçin. Yayın ve proje sayıları gibi ölçütleri grafik ve tabloda yan yana inceleyebilirsiniz." },
    { sel: '#nav [data-nav="kutuphane"]', side: "right", title: "Kütüphanem", text: "Yıldızladığınız yayınlar ile favorilere eklediğiniz akademisyen, üniversite ve firmalar burada toplanır." },
    { sel: '#side [data-nav="sistem"]', side: "right", title: "Ayarlar", text: "Yapay zekâ, arama servisleri ve tarama hızı ayarları buradadır." },
    { sel: "#crumbs", side: "bottom", title: "Neredeyim?", text: "Bulunduğunuz sayfanın yolu burada yazar. Yoldaki bir adıma basarak bir önceki sayfaya dönebilirsiniz." },
    { sel: "#themeBtn", side: "left", title: "Açık / koyu görünüm", text: "Ekranı açık renkten koyu renge, koyudan açığa çevirir. Seçiminiz hatırlanır." },
    { sel: "#copilotFab", side: "left", title: "Asistan", text: "Ne istediğinizi yazın ya da söyleyin, asistan yapsın: üniversite açar, bölümleri ve toplulukları sıralar, akademisyenin profilini çıkarır, konu ve danışman bulur. <b>Sesli konuş</b> düğmesine basarsanız sizi karşılar ve açık olan sayfaya göre soru sorar." },
    { sel: ".iz-film", side: "bottom", title: "Tanıtım filmi", text: "Kendi kendine oynar. Bir konunun yayınlara, akademisyene, üniversiteye, firmaya ve sonunda doğru danışman ya da ortağa nasıl bağlandığını yarım dakikada gösterir." },
    { sel: ".iz-controls button", side: "top", wait: 1500, title: "Filmi durdurma", text: "Hareket gözünüzü yorarsa filmi buradan duraklatabilirsiniz." },
    { sel: ".iz-features section:nth-of-type(1) h2", side: "bottom", title: "Tanıyın", text: "Akademisyen, üniversite, firma ve patent kartları. Her kart ne yaptığını kendisi canlandırır; örnekler kurgusaldır." },
    { sel: ".iz-profile-demo", side: "top", title: "Kartlar nasıl kullanılır?", text: "Başlığında ok olan kartlara basınca o özelliğin sayfası açılır. Bu kart sizi Akademisyenler sayfasına götürür." },
    { sel: ".iz-cv-demo", side: "top", title: "CV'mi ilanla karşılaştır", text: "Bu özellik firma sayfalarındaki <b>İlanlar</b> sekmesindedir. İlandaki her şartın CV'nizde olup olmadığını gösterir." },
    { sel: ".iz-features section:nth-of-type(2) h2", side: "bottom", title: "Araştırın", text: "Konu, danışman, proje ortağı, hakem ve literatür araçları ile tez kontrolü burada tanıtılır." },
    { sel: ".iz-features section:nth-of-type(3) h2", side: "bottom", title: "Takip edin ve karar verin", text: "Karşılaştırma, haberler, puanlama, öğrenci rehberliği, kütüphane ve asistan bu bölümdedir." },
  ];

  const people = () => [
    { pre: go("#/akademisyenler"), sel: ".section-head", must: true, side: "bottom", title: "Akademisyenler", text: "Yeni bir akademisyen aramak ve daha önce çıkardığınız profilleri görmek için bu sayfa kullanılır." },
    { sel: "#pSearch", side: "bottom", title: "Akademisyen ara", text: "Kişinin <b>adını ve soyadını</b> yazıp aramayı başlatın. Aynı adda birden çok kişi çıkarsa kurumuna göre doğru olanı seçersiniz." },
    { sel: "#pResults", side: "bottom", title: "Arama sonuçları", text: "Bulunan kişiler burada listelenir. Birini seçince kaynaklar taranır ve profil birkaç dakikada hazırlanır." },
    { sel: "[data-byurl]", side: "bottom", title: "Bağlantıyla ekle", text: "Kişinin YÖK Akademik ya da Google Scholar sayfasının adresi elinizdeyse, aramak yerine adresi yapıştırıp doğrudan o kişiyi ekleyebilirsiniz." },
    { sel: "#pInterest", side: "bottom", title: "İlgi alanına göre süz", text: "Kayıtlı profilleri araştırma alanına göre daraltır. Örneğin yalnızca yapay zekâ çalışanları görmek için kullanılır." },
    { sel: ".seg", side: "bottom", title: "Görünüm", text: "Profilleri klasör ya da liste olarak gösterir. İçerik aynıdır, yalnızca dizilişi değişir." },
    { sel: "#pList", side: "top", title: "İncelenen profiller", text: "Daha önce çıkardığınız bütün profiller. Bir profile basınca yeniden taramadan, kayıtlı haliyle açılır." },
  ];

  const profile = (ctx) => !ctx.chat ? [
    { pre: go("#/akademisyenler"), must: true, title: "Henüz kayıtlı profil yok",
      text: "Akademisyen profilini anlatabilmem için önce bir profil çıkarılmış olmalı. Bu sayfadaki arama kutusuna bir akademisyenin adını yazın, sonuçlardan kişiyi seçin ve taramanın bitmesini bekleyin. Ardından Rehber'den <b>Akademisyen profili</b> turunu yeniden başlatın." },
  ] : [
    { pre: go(`#/profil/${ctx.chat}`), sel: ".profile-hero", must: true, wait: 9000, side: "bottom", title: "Akademisyen profili",
      text: "Bir akademisyen hakkında toplanan her şey bu sayfadadır. Üstte kimlik bilgileri, altında sekmeler halinde yayınlar, dersler, tezler, projeler ve iş birlikleri bulunur." },
    { sel: ".ph-institution", side: "left", title: "Kurumu", text: "Akademisyenin çalıştığı üniversite ve logosu. Kapak rengi de kurumun renginden gelir." },
    { sel: "#phPhoto", side: "right", title: "Fotoğraf", text: "YÖK ya da üniversite sayfasındaki fotoğrafı. Fotoğraf yoksa adının baş harfleri gösterilir. Üzerine basınca büyük hali açılır." },
    { sel: ".profile-hero .identity-info, .profile-hero h1", side: "bottom", title: "Ad ve unvan", text: "Akademisyenin unvanı (Prof. Dr., Doç. Dr. …), adı ve kurumu." },
    { sel: ".profile-hero .kebab-btn", side: "left", title: "Profil ayarları", text: "<b>Favorilere ekle</b> profili Kütüphanem'e kaydeder. <b>Yenile</b> ile hangi bilgilerin yeniden alınacağını seçersiniz. <b>Yayınlarını takip et</b> yeni yayın çıkınca WhatsApp'tan haber verir." },
    { sel: ".profile-hero .kpis", side: "top", title: "Özet sayılar", text: "Profilin temel sayıları tek satırda. Şimdi her birinin ne anlama geldiğine bakalım." },
    { sel: ".profile-hero .kpis .kpi:nth-child(1)", side: "top", title: "Benzersiz yayın", text: "Akademisyenin yayın sayısı. Aynı yayın birden çok kaynakta bulunsa bile <b>bir kez</b> sayılır; bu yüzden \"benzersiz\" denir." },
    { sel: ".profile-hero .kpis .kpi:nth-child(2)", side: "top", title: "Toplam atıf", text: "Başka araştırmacıların bu kişinin yayınlarına yaptığı gönderme sayısı. Bir yayına ne kadar çok atıf yapılırsa, o çalışma o kadar çok kullanılmış demektir." },
    { sel: ".profile-hero .kpis .kpi:nth-child(3)", side: "top", title: "Ders", text: "YÖK kayıtlarına göre verdiği ders sayısı. Ayrıntısı \"Dersler\" sekmesindedir." },
    { sel: ".profile-hero .kpis .kpi-h", side: "top", title: "H-indeks",
      text: "Verimlilik ve etkiyi tek sayıda özetler. <b>H-indeks 5</b> demek, en az 5'er atıf almış 5 yayını var demektir. Sayı kaynağa göre değişir (her kaynak farklı yayınları sayar); bu yüzden hangi kaynaktan geldiği yanında yazar." },
    { sel: kpi("yönetilen tez"), side: "top", title: "Yönetilen tez", text: "Danışmanlığını yaptığı yüksek lisans ve doktora tezlerinin sayısı." },
    { sel: kpi("iş birliği"), side: "top", title: "İş birliği", text: "Birlikte çalıştığı kişi ve kurum sayısı: ortak yayınlar, projeler ve sanayi çalışmaları." },
    { sel: ".rm-corner", side: "bottom", title: "Bölüm menüsü", text: "Bütün bölümler bu düğmenin içindedir. Basınca dairesel bir menü açılır; bir bölümü seçince menü kapanır ve o bölüm görünür. Sırayla hepsini açacağız." },

    { pre: tab("pubs"), sel: menuFor('.tabs .tab[data-tab="pubs"]'), side: "bottom", title: "Yayınlar sekmesi", text: "Akademisyenin bütün makale, bildiri, kitap ve tezleri. Profil açıldığında bu sekme görünür." },
    { sel: "#profileWosState", side: "bottom", title: "Tarama durumu", text: "Kaynakların taranma durumunu bildirir. Bir kaynak yanıt vermediyse burada yazar; o ana kadar alınan kayıtlar korunur." },
    { sel: ".rm-corner", side: "bottom", title: "Tür, sıralama ve filtre", text: "Yayınlar açıkken menüde <b>Yayınlar</b>'a bir daha basın ya da yanındaki oka dokunun: yayın türü, sıralama, filtreler ve kaynaklar orada açılır." },
    { sel: ".set-aside", side: "top", title: "Kanıtlanamayan yayınlar", text: "Bu kişiye ait olduğu kesinleşmeyen yayınlar listeye karıştırılmaz, ayrı durur. Sizin ya da kişinin olduğunu biliyorsanız buradan ekleyebilirsiniz." },
    { sel: "#pubs tr:first-child .t-title", side: "bottom", title: "Yayını aç", text: "Yayının adına basınca sağdan bir pencere açılır: özet, yazarlar, dergi bilgisi ve tam metne giden bağlantılar orada yer alır." },
    { sel: "#pubs tr:first-child .publication-status", side: "bottom", title: "Tür ve süreç", text: "Bu yayının türü ve yayın aşaması." },
    { sel: "#pubs tr:first-child .chips", side: "bottom", title: "Kaynak etiketleri", text: "Bu yayının bulunduğu kaynaklar. Aynı yayın birden çok kaynakta varsa hepsi burada yan yana durur." },
    { sel: "#pubs tr:first-child .vb", side: "bottom", title: "Doğrulama rozeti", text: "Yeşil onay, yayının birden çok kaynakta doğrulandığını gösterir." },
    { sel: "#pubs tr:first-child .star", side: "left", title: "Yıldızla", text: "Yayını Kütüphanem'e kaydeder. Tekrar basınca kayıttan çıkarır." },
    { sel: "#pubCount", side: "top", title: "Kayıt sayısı", text: "Tabloda kaç yayın gösterildiği ve toplamı. Süzme yaptığınızda bu sayı azalır." },
    { sel: "#pubClear", side: "top", title: "Filtreleri temizle", text: "Yaptığınız bütün süzmeleri kaldırıp tabloyu ilk haline döndürür." },
    { sel: "#pubPageSize", side: "top", title: "Sayfa başına kayıt", text: "Bir sayfada kaç yayın gösterileceğini seçersiniz." },
    { sel: "#pubNext", side: "top", title: "Sayfalar", text: "Yayınlar bir sayfaya sığmıyorsa bu oklarla ileri ve geri gidilir." },
    { sel: '.dt-export[data-export="pubs"]', side: "top", title: "Dışa aktar", text: "Tablodaki yayınları dosya olarak indirir; Excel'de açıp rapor hazırlamak için kullanılır." },

    { pre: tab("career"), sel: menuFor('.tabs .tab[data-tab="career"]'), side: "bottom", title: "Akademik geçmiş", text: "Kişinin kariyeri: hangi kurumda, hangi unvanla, hangi yıllarda çalıştığı ve nerede okuduğu." },
    { sel: '[data-panel="career"] .card:nth-child(1)', side: "top", title: "Akademik görevler", text: "Araştırma görevliliğinden profesörlüğe, yıl yıl çalıştığı kurumlar ve unvanları." },
    { sel: '[data-panel="career"] .card:nth-child(2)', side: "top", title: "Öğrenim", text: "Lisans, yüksek lisans ve doktorasını nerede ve ne zaman yaptığı." },
    { sel: '[data-panel="career"] .card:nth-child(3)', side: "top", title: "İdari görevler", text: "Dekanlık, bölüm başkanlığı, rektör yardımcılığı gibi yöneticilik görevleri." },
    { sel: '[data-panel="career"] .card:nth-child(4)', side: "top", title: "Üniversite dışı deneyim", text: "Şirketlerde, kamu kurumlarında ya da kurullarda yaptığı işler." },

    { pre: tab("courses"), sel: menuFor('.tabs .tab[data-tab="courses"]'), side: "bottom", title: "Dersler", text: "YÖK kayıtlarına göre verdiği dersler." },
    { sel: '[data-panel="courses"] .list-row', side: "top", title: "Bir ders", text: "Dersin adı, düzeyi (ön lisans, lisans, yüksek lisans, doktora), haftalık saati ve verildiği dönem." },

    { pre: tab("theses"), sel: ".rm-corner", side: "bottom", title: "Tezler", text: "Danışmanlığını yaptığı tezler ve kendi tezleri (YÖK Tez Merkezi kayıtları)." },
    { sel: '[data-panel="theses"] [data-jury]', side: "bottom", title: "Jüri öner", text: "Bir tez seçersiniz; uygulama o tezin konusunda yayın yapmış akademisyenleri jüri adayı olarak önerir." },
    { sel: '[data-panel="theses"] .list-row', side: "top", title: "Bir tez", text: "Tezin türü, durumu, başlığı, yazarı ve yılı." },

    { pre: tab("more"), sel: menuFor('.tabs .tab[data-tab="more"]'), side: "bottom", title: "Projeler", text: "Yürüttüğü ya da görev aldığı araştırma projeleri: TÜBİTAK, BAP, AB projeleri." },
    { sel: '[data-panel="more"] .proj-row', side: "top", title: "Bir proje", text: "Projenin adı, türü, durumu ve bütçe/tarih bilgisi. Satıra basınca ayrıntısı açılır." },

    { pre: tab("collab"), sel: menuFor('.tabs .tab[data-tab="collab"]'), side: "bottom", title: "İş birlikleri", text: "Kimlerle ve hangi kurumlarla birlikte çalıştığı." },
    { sel: "#industryBox .card", side: "top", title: "Sanayi ve Ar-Ge iş birlikleri", text: "Yayınlarından, YÖK deneyim kayıtlarından ve projelerinden çıkarılan firma bağlantıları. Kartın köşesindeki düğme bu bilgiyi yeniden tarar." },
    { sel: '[data-panel="collab"] a[href^="#/ortak"]', side: "left", title: "Yeni proje ortağı", text: "Bu akademisyen için henüz birlikte çalışmadığı, aynı konularda yayın yapan kişileri arar." },

    { pre: tab("patents"), sel: menuFor('.tabs .tab[data-tab="patents"]'), side: "bottom", title: "Patentler", text: "Buluş sahibi olarak adının geçtiği patentler. Sıfır yazıyorsa kayıtlı patenti bulunamamıştır." },

    { pre: tab("score"), sel: menuFor('.tabs .tab[data-tab="score"]'), side: "bottom", title: "Puan sistemi", text: "Yayın, atıf, proje ve derslerden performans puanı; ayrıca doçentlik ve akademik teşvik için yaklaşık puan hesaplanır." },
    { sel: "#scoreBox", side: "top", wait: 7000, title: "Puan hesabı", text: "Her yayın türü için puan ve toplam gösterilir. Bu hesap <b>bilgi amaçlıdır</b>; resmî puan değildir, başvuruda kurumun hesabı geçerlidir." },

    { pre: tab("interests"), sel: menuFor('.tabs .tab[data-tab="interests"]'), side: "bottom", title: "Ekstra bilgi", text: "Yayınların dergi kalitesine, kaynağa ve türe göre dağılımı ile YÖK'teki ek bilgiler." },
    { sel: "#profileQuartiles", side: "top", title: "Dergi çeyreği (Q1–Q4)", text: "Dergiler alanlarındaki etkilerine göre dört dilime ayrılır. <b>Q1</b> en çok atıf alan ilk %25'lik dilimdir, <b>Q4</b> son dilimdir. Burada yayınların kaçının hangi dilimde olduğu yazar." },
    { sel: "#profileSources", side: "top", title: "Kaynak dağılımı", text: "Yayınların kaçının hangi kaynakta bulunduğu. Bir yayın birden çok kaynakta sayılabilir." },
    { sel: "#yokStatsBox", side: "top", title: "YÖK istatistikleri", text: "YÖK Akademik'in kendi verdiği sayılar: Web of Science yayın ve atıfları ile yayın türlerinin ulusal / uluslararası dağılımı." },
    { sel: "#yokAreaBox", side: "top", title: "Araştırma alanları", text: "YÖK'te kayıtlı temel alanı, bilim alanı ve anahtar kelimeleri." },
    { sel: "#yokMetricsBox", side: "top", title: "Metrikler", text: "Web of Science gibi kaynaklardaki yayın, atıf ve h-indeks değerleri yan yana." },
    { sel: "#yokSdgBox", side: "top", title: "Sürdürülebilir Kalkınma Amaçları", text: "Çalışmalarının Birleşmiş Milletler'in 17 kalkınma amacından hangileriyle ilgili olduğu." },

    { pre: tab("news"), sel: menuFor('.tabs .tab[data-tab="news"]'), side: "bottom", title: "Haberler", text: "Akademisyenin adının ve kurumunun birlikte geçtiği haberler. Habere basınca kısa özeti ve kaynağı açılır; aynı adlı başka kişilerin haberleri alınmaz." },
  ];

  const university = () => [
    { pre: go("#/universiteler"), sel: ".campus-head", must: true, side: "bottom", title: "Üniversiteler", text: "YÖK'te kayıtlı bütün üniversiteler. Örnek olarak <b>OSTİM Teknik Üniversitesi</b>'ni inceleyeceğiz." },
    { sel: "#uQ", side: "bottom", title: "Üniversite ara", text: "Üniversitenin adından birkaç harf yazınca liste daralır." },
    { sel: "#uGrid .uni-card", side: "bottom", wait: 9000, title: "Üniversite kartı", text: "Her kart bir üniversitedir. Karta basınca sayfası açılır; üzerinde beklerseniz kısa bilgisi görünür. En çok kullanılan üniversiteler listenin başındadır." },

    { pre: both(go(`#/universite/${OSTIM}`), audience("overview")), sel: ".identity-hero", must: true, wait: 9000, side: "bottom", title: "Üniversite sayfası", text: "Üstte üniversitenin logosu, adı ve temel bilgileri; altında farklı kullanıcılar için hazırlanmış görünümler bulunur." },
    { sel: "#uLogo", side: "right", title: "Logo", text: "Üniversitenin resmî logosu." },
    { sel: "#uMeta", side: "bottom", title: "Künye satırı", text: "Şehir, kuruluş yılı, türü (devlet / vakıf) ve resmî site bağlantısı." },
    { sel: ".identity-hero .kebab-btn", side: "left", title: "Ayarlar ve yenileme", text: "Üniversite bilgilerini yeniden taramak ya da bu üniversiteden yeni bir akademisyen eklemek için kullanılır." },
    { sel: ".rm-corner", side: "bottom", title: "Görünümler", text: "Aynı üniversite farklı gözlerle gösterilir: genel bakış, akademisyen, öğrenci, aday ve meslek danışmanı; bir de haberler. Bu düğme görünümleri dairesel bir menüde açar. Sırayla bakacağız." },

    { pre: audience("overview"), sel: menuFor('.audience-tabs [data-audience="overview"]'), side: "bottom", title: "Genel bakış", text: "Üniversitenin kimlik bilgileri tek sayfada." },
    { sel: "#universityOverview .overview-facts, #universityOverview .card", side: "top", wait: 9000, title: "Üniversite künyesi", text: "Rektör, kuruluş yılı, öğrenci ve akademisyen sayısı, sıralamalar ve iş birliği yapılan firmalar gibi bilgiler. Her bilginin kaynağı yanında gösterilir." },
    { sel: "#universityOverview [data-refresh-facts]", side: "left", title: "Bilgileri yenile", text: "Künye bilgilerini kaynaklardan yeniden okur." },

    { pre: both(audience("academic"), pick("#colFac")), sel: menuFor('.audience-tabs [data-audience="academic"]'), side: "bottom", title: "Akademisyen bakışı", text: "Üniversitenin yapısını soldan sağa üç sütunda gösterir: fakülte → bölüm → akademisyen." },
    { sel: "#colFac", side: "right", wait: 9000, title: "1. sütun: Fakülteler", text: "Üniversitenin fakülte, enstitü ve yüksekokulları. Birine basınca bölümleri sağdaki sütunda açılır. Rehber ilk fakülteyi sizin için seçti." },
    { sel: '#colFac [data-filter="colFac"]', side: "bottom", title: "Sütunda ara", text: "Her sütunun üstünde kendi arama kutusu vardır; uzun listede aradığınızı hızla bulursunuz." },
    { pre: pick("#colDep"), sel: "#colDep", side: "left", wait: 9000, title: "2. sütun: Bölümler", text: "Seçilen fakültenin bölümleri ve her birindeki akademisyen sayısı. Üstte dekan, bölümün yanında bölüm başkanı yazar." },
    { sel: "#colDep .fac-lead", side: "bottom", title: "Dekan", text: "Fakültenin dekanı ve göreve başladığı tarih." },
    { sel: "#colStaff", side: "left", wait: 9000, title: "3. sütun: Akademisyenler", text: "Seçilen bölümün kadrosu. Bir kişiye basınca kısa bilgisi açılır; oradan profilini çıkarabilirsiniz." },

    { pre: audience("student"), sel: menuFor('.audience-tabs [data-audience="student"]'), side: "bottom", title: "Öğrenci bakışı", text: "Bir öğrencinin merak ettikleri: programlar, dersler, ücretler, Erasmus ve kampüs." },
    { sel: "#studentView .wz-q", side: "bottom", wait: 6000, title: "Tek soru", text: "Danışman her ekranda tek soru sorar. Önce fakültenizi ve bölümünüzü, sonra hangi konuda bilgi istediğinizi seçersiniz; yazı yazmanız gerekmez." },
    { sel: "#studentView .wz-cards", side: "top", wait: 6000, title: "Seçim kartları", text: "Bir karta basınca sonraki soruya geçilir. Tarama yalnızca en sonda seçtiğiniz konu için başlar; bilgi kaynağı ve alınma tarihiyle gelir." },
    { sel: "#studentView .wz-trail", side: "bottom", title: "Verdiğiniz yanıtlar", text: "Yanıtlarınız burada etiket olarak durur. Bir etikete basınca o adıma dönersiniz; tarayıcının Geri tuşu da bir önceki soruya döner." },
    { pre: audience("career"), sel: menuFor('.audience-tabs [data-audience="career"]'), side: "bottom", title: "Meslek Danışmanı", text: "Lisansüstü düşünen meslek sahipleri için: eğitim durumunuza ve hedefinize göre bu üniversitenin yüksek lisans ve doktora programları. Koşullar yalnızca seçtiğiniz programın ayrıntısında, kaynağıyla gösterilir." },

    { pre: audience("candidate"), sel: menuFor('.audience-tabs [data-audience="candidate"]'), side: "bottom", title: "Aday danışmanı", text: "Üniversite sınavına hazırlanan bir adayın ihtiyacı: taban puanlar, başarı sıraları ve kontenjanlar (YÖK Atlas verisi)." },
    { sel: "#candidateView .aday-stats", side: "bottom", wait: 12000, title: "Özet", text: "Üniversitenin program sayısı, toplam kontenjanı ve doluluk oranı." },
    { sel: "#candidateView .aday-filters", side: "bottom", title: "Süzgeçler", text: "Programları adıyla arayabilir, puan türüne (SAY, EA, SÖZ, DİL) ve düzeye göre süzebilir, başarı sırasına ya da puana göre sıralayabilirsiniz." },
    { sel: "#candidateView [data-aday-list]", side: "top", title: "Program listesi", text: "Programlar fakültelere göre gruplanır. Her satırda taban puan, başarı sırası, kontenjan, öğretim dili ve burs durumu yer alır." },
    { sel: "#candidateView .aday-table tbody tr, #candidateView .aday-row", side: "top", title: "Bir program", text: "Satıra basınca önceki yılların puanları, kontenjanın nasıl dolduğu ve programın YÖK Atlas sayfası açılır." },
    { sel: "#candidateView .aday-netbtn", side: "left", title: "Kaç net yapmalıyım?", text: "Son yerleşen adayın netleri açılır. Bir dersin netini düşürünce hangi TYT ya da AYT dersinden kaç net çıkarmanız gerektiğini söyler." },

    { pre: audience("news"), sel: menuFor('.audience-tabs [data-audience="news"]'), side: "bottom", title: "Haberler", text: "Üniversitenin kendi sitesindeki ve basındaki güncel haberler." },
    { sel: "#uniNews .card, #uniNews", side: "top", wait: 9000, title: "Haber listesi", text: "Bir habere basınca kısa özeti, tarihi ve kaynağı açılır; tamamı haberin kendi sayfasında okunur." },
  ];

  const firm = (ctx) => [
    { pre: go("#/firmalar"), sel: ".section-head", must: true, side: "bottom", title: "Firmalar", text: "Ar-Ge ve tasarım merkezi olan firmalar. Örnek olarak <b>HAVELSAN</b>'ı inceleyeceğiz." },
    { sel: "#firmQ", side: "bottom", title: "Firma ara", text: "Firmanın adını yazınca liste daralır." },
    { sel: "#firmSector", side: "bottom", title: "Sektör", text: "Firmaları sektörüne göre süzer: savunma, yazılım, otomotiv gibi." },
    { sel: "#firmCity", side: "bottom", title: "Şehir", text: "Firmaları bulundukları şehre göre süzer." },
    { sel: "#fBody", side: "top", wait: 9000, title: "Firma haritası", text: "Süzgeçlere uyan firmalar. Sürükleyerek gezin, tekerlekle yakınlaştırın; bir firmayı seçince önizlemesi açılır." },
    ...(!ctx.firm ? [
      { must: true, title: "HAVELSAN listede bulunamadı", text: "Firma listesi bu bilgisayarda yüklü değil ya da HAVELSAN listede yok. Listeden herhangi bir firmayı açarak aynı bölümleri görebilirsiniz; firma sayfası her firmada aynı düzendedir." },
    ] : [
      { pre: both(go(`#/firma/${ctx.firm}`), tab("overview")), sel: "#firmHead", must: true, wait: 12000, side: "bottom", title: "Firma sayfası: HAVELSAN", text: "Üstte firmanın logosu, adı, sektörü ve şehri; altında akademiyle ilişkisini gösteren sayılar ve sekmeler bulunur." },
      { sel: "#firmHead .identity-avatar", side: "right", title: "Logo", text: "Firmanın logosu. Bulunamazsa adının baş harfleri gösterilir." },
      { sel: "#firmHead .chips", side: "bottom", title: "Etiketler", text: "Firmanın Ar-Ge merkezi mi tasarım merkezi mi olduğu, sektörü ve şehri." },
      { sel: "#firmHead .kebab-btn", side: "left", title: "İşlemler", text: "Firmayı favorilere eklemek ve bilgilerini yeniden taramak için kullanılır." },
      { sel: ".stat-row", side: "bottom", title: "Özet sayılar", text: "Firmanın akademiyle bağını özetler." },
      { sel: ".stat-row .stat:nth-child(1)", side: "bottom", title: "Akademisyen", text: "Bu firmayla ortak yayını, projesi ya da deneyimi bulunan akademisyen sayısı." },
      { sel: ".stat-row .stat:nth-child(2)", side: "bottom", title: "Ortak yayın ve proje", text: "Firmanın adının geçtiği yayın ve proje sayısı." },
      { sel: ".stat-row .stat:nth-child(3)", side: "bottom", title: "Kaynak", text: "Bilginin hangi kaynaktan kaç kayıtla geldiği ve ne zaman güncellendiği." },
      { sel: ".rm-corner", side: "bottom", title: "Bölüm menüsü", text: "Bütün bölümler bu düğmenin içindedir. Basınca dairesel bir menü açılır; bir bölümü seçince menü kapanır ve o bölüm görünür. Sırayla hepsini açacağız." },

      { pre: tab("overview"), sel: menuFor('.tabs .tab[data-tab="overview"]'), side: "bottom", title: "Genel bakış", text: "Firmanın künyesi ve kısa tanıtımı." },
      { sel: "#firmOverview", side: "top", wait: 9000, title: "Firma künyesi", text: "Kuruluş yılı, çalışan sayısı, faaliyet alanı ve resmî site gibi bilgiler; her birinin kaynağı gösterilir." },
      { sel: "[data-firm-refresh-facts]", side: "left", title: "Künyeyi yenile", text: "Firma bilgilerini kaynaklardan yeniden okur." },

      { pre: tab("people"), sel: menuFor('.tabs .tab[data-tab="people"]'), side: "bottom", title: "Akademisyenler", text: "Bu firmayla çalışmış akademisyenler." },
      { sel: "#firmPeopleQ", side: "bottom", title: "Kişi ara", text: "Listedeki akademisyenleri ada ya da üniversiteye göre arar." },
      { sel: "#firmPeople .firm-person-card", side: "top", wait: 9000, title: "Bir akademisyen", text: "Kişinin adı, üniversitesi ve firmayla bağının türü (ortak yayın, proje, deneyim). Karta basınca kanıt olan yayın ve projeler açılır." },

      { pre: tab("tubitak"), sel: menuFor('.tabs .tab[data-tab="tubitak"]'), side: "bottom", title: "Projeler", text: "Firmanın kamu destekli ve uluslararası projeleri." },
      { sel: "#firmWebBox", side: "top", wait: 9000, title: "İnternette öne çıkan projeler", text: "Firmanın kendi sitesinde ve haberlerde öne çıkan projeleri." },
      { sel: "#cordisBox", side: "top", title: "AB projeleri", text: "Avrupa Birliği'nin CORDIS veritabanındaki projeleri: Horizon 2020, Horizon Europe." },
      { sel: "#teydebBox", side: "top", title: "TÜBİTAK TEYDEB projeleri", text: "TÜBİTAK'ın sanayiye verdiği Ar-Ge destekleri kapsamındaki projeler." },

      { pre: tab("patents"), sel: menuFor('.tabs .tab[data-tab="patents"]'), side: "bottom", title: "Patentler", text: "Firmanın başvuru sahibi olduğu patentler (Avrupa Patent Ofisi verisi). Bu sekme için Ayarlar'da patent anahtarı tanımlı olmalıdır." },
      { sel: "#firmPatentsBox", side: "top", wait: 9000, title: "Patent listesi", text: "Patentin adı, başvuru yılı ve buluş sahipleri. Bir patente basınca özeti açılır." },

      { pre: tab("jobs"), sel: menuFor('.tabs .tab[data-tab="jobs"]'), side: "bottom", title: "İlanlar", text: "Firmanın LinkedIn'deki açık iş ilanları (en çok 25). Sekmeye basınca ilanlar yüklenir." },
      { sel: "#firmJobsBox", side: "top", wait: 9000, title: "Açık ilanlar", text: "İlanın adı, yeri ve tarihi. İlana basınca ayrıntısı açılır; altındaki bağlantıyla firmanın LinkedIn'deki bütün ilanlarına gidebilirsiniz." },
      { sel: "#firmJobsBox [data-job-cv]", side: "top", title: "CV'mi karşılaştır", text: "CV'nizi yüklersiniz; ilandaki her şart için CV'nizde var mı, yok mu, hangi cümlede geçiyor gösterilir. CV kaydedilmez." },

      { pre: tab("news"), sel: menuFor('.tabs .tab[data-tab="news"]'), side: "bottom", title: "Haberler", text: "Firmanın kendi sitesindeki ve basındaki güncel haberler." },
      { sel: "#firmNewsBox", side: "top", wait: 9000, title: "Haber listesi", text: "Bir habere basınca kısa özeti ve kaynağı açılır." },
    ]),
  ];

  const research = () => [
    { pre: go("#/ara"), sel: ".sn-tools", must: true, wait: 6000, side: "right", title: "Araştırma", text: "Beş araç bu menüdedir. Birine basınca sayfa kayarak değişir; yazdığınız konu da yeni araca taşınır." },
    { sel: "#searchForm", side: "bottom", title: "Konu bul", text: "Örneğin \"derin öğrenme\" ya da \"batarya yönetim sistemi\" yazıp arayın. O konudaki yayınlar ve en çok yayını olan akademisyenler listelenir." },
    { sel: "#topicSources", side: "bottom", title: "Kaynak seçimi", text: "Aramanın hangi yayın kaynaklarında yapılacağını seçersiniz." },
    { sel: ".ag-where", side: "bottom", wait: 7000, title: "Türkiye, dünya ya da ülke gündemi", text: "Hangi konularda yayın arttığını Türkiye, dünya ya da seçtiğiniz bir ülke için gösterir." },
    { sel: "#sResults, #shelves", side: "top", title: "Konular", text: "Bir kategoriye ya da konuya basınca o konunun yayınları açılır." },

    { pre: go("#/danisman?mode=tez"), sel: ".rs-tabs", must: true, wait: 6000, side: "bottom", title: "Danışman bul", text: "İki sekmesi vardır: <b>Tez danışmanı</b> ve <b>TÜBİTAK 2209-A</b>. 2209-A'da danışman öğrencinin kendi üniversitesinden aranır." },
    { sel: "#aQ", side: "bottom", title: "Konunuz", text: "Çalışmak istediğiniz konuyu birkaç kelimeyle yazın." },
    { sel: "#aUni", side: "bottom", title: "Üniversite", text: "Aramayı tek bir üniversiteyle sınırlamak için seçersiniz. Tez danışmanında boş bırakırsanız hepsinde aranır." },
    { sel: "#aResults", side: "top", title: "Adaylar", text: "Konunuzda yayını olan akademisyenler ilgili yayınlarıyla burada sıralanır. Arama yapmadıysanız örnek konular görünür." },

    { pre: go("#/ortak"), sel: "#oForm", must: true, wait: 6000, side: "bottom", title: "Proje ortağı bul", text: "Projenin konusunu yazın ve kimin için ortak aradığınızı seçin; konuya katkı verebilecek, daha önce birlikte çalışılmamış kişiler aranır." },
    { pre: go("#/hakem"), sel: "#rvForm", must: true, wait: 6000, side: "bottom", title: "Hakem bul", text: "Makalenin başlığını ya da özetini yazın. Yazarları ve kurumlarını da girerseniz çıkar ilişkisi olabilecek kişiler listeden çıkarılır." },
    { pre: go("#/literatur"), sel: "#litForm", must: true, wait: 6000, side: "bottom", title: "Literatür tara", text: "Araştırma sorunuzu yazın. Yayınlar ve tezler bulunur, özetleri okunur ve her cümlesi kaynağa dayanan bir tarama metni çıkar. Metni Word olarak indirebilirsiniz." },
    { sel: "#litLevel", side: "bottom", title: "Ne için?", text: "Ödev, yüksek lisans ya da doktora. Metnin uzunluğu ve kaynak sayısı buna göre değişir." },
  ];

  const tools = () => [
    { pre: go("#/tez-kontrol"), sel: ".section-head", must: true, side: "bottom", title: "Tez kontrol", text: "Yüksek lisans ya da doktora tezinizin eksiklerini gösterir. İntihal taraması değildir." },
    { sel: "[data-tz-drop]", side: "bottom", title: "Tezinizi yükleyin", text: "PDF ya da Word dosyasını buraya bırakın. Dosya diske kaydedilmez." },
    { sel: ".tz-guide", side: "left", title: "Okul kılavuzu", text: "Enstitünüzün yazım kılavuzunu da eklerseniz biçim kuralları onunla karşılaştırılır." },
    { sel: ".tz-ai", side: "left", title: "Yapay zekâ incelemesi", text: "Açıkken içerik de okunur. Kapatırsanız yalnızca sayılabilen kurallara bakılır ve metin yapay zekâya gitmez." },

    { sel: "#tzt-iz", side: "bottom", title: "Yapay zekâ izi", text: "Tezdeki paragrafların yapay zekâ metnine ne kadar benzediğini gösterir. Metin bu sunucudan dışarı çıkmaz; sonuç tek başına kanıt değildir." },

    { pre: go("#/karsilastir"), sel: "#cmpPick", must: true, wait: 6000, side: "bottom", title: "Karşılaştır", text: "Üniversite, akademisyen ya da firma ekleyin; en az iki, en çok altı seçim yapılır. Sonuç grafik ve tabloda yan yana gelir." },

    { pre: go("#/kutuphane"), sel: ".section-head", must: true, side: "bottom", title: "Kütüphanem", text: "Yıldızladığınız ve favorilere eklediğiniz her şey burada toplanır." },
    { sel: ".library-tabs, .tabs", side: "bottom", title: "Dört liste", text: "Yayınlar, akademisyenler, üniversiteler ve firmalar ayrı sekmelerdedir. Bir kaydı listeden çıkarmak için üzerindeki <b>Çıkar</b> düğmesine basılır." },
  ];

  const settings = () => [
    { pre: go("#/sistem"), sel: ".section-head", must: true, side: "bottom", title: "Ayarlar", text: "Uygulamanın çalışması için gereken anahtarlar ve hız ayarları. Çoğu bir kez yapılır." },
    { sel: "#aiCard", side: "bottom", wait: 7000, title: "Yapay zekâ", text: "Analiz, sohbet ve sayfa okuma için kullanılacak yapay zekâ servisi burada seçilir." },
    { sel: "#aiProvider", side: "bottom", title: "Sağlayıcı", text: "Gemini, ChatGPT, Claude ya da kendi sunucunuz. Hangisinin anahtarı elinizdeyse onu seçin." },
    { sel: "#aiKey", side: "bottom", title: "API anahtarı", text: "Seçtiğiniz servisten aldığınız anahtarı buraya yapıştırın. Anahtar yalnızca bu bilgisayarda saklanır ve ekranda bir daha gösterilmez." },
    { sel: "#aiModel", side: "bottom", title: "Model", text: "Kullanılacak modelin adı. Emin değilseniz önerilen değeri bırakın." },
    { sel: "#aiSave", side: "top", title: "Kaydet ve kullan", text: "Ayarı kaydeder ve bağlantıyı hemen dener. Başarılıysa altında \"Kullanımda\" yazar." },
    { sel: "#aiList", side: "top", title: "Bağlantıyı dene", text: "Kaydetmeden önce anahtarın çalışıp çalışmadığını kontrol eder." },
    { sel: "#speedCard", side: "top", wait: 7000, title: "YÖK hızı", text: "YÖK'ün sitesine ne kadar sık istek gönderileceği. <b>2</b> güvenli ayardır. Yükseltirseniz tarama hızlanır ama YÖK'ün sizi geçici olarak engelleme riski artar; engel yerseniz kademeyi düşürün." },
    { sel: "#assistantCard", side: "bottom", wait: 7000, title: "Sesli asistan", text: "Asistanın adı, sesi (kadın ya da erkek, farklı karakterler), konuşma tonu (samimi, resmî, neşeli, sakin) ve hitabı (sen / siz) buradan ayarlanır." },
    { sel: "#searchCard", side: "top", wait: 7000, title: "Arama servisleri", text: "Serper.dev ya da Google Custom Search anahtarı girerseniz, veri setinde olmayan üniversitelerin ders planı çok daha hızlı bulunur. Anahtarı girip <b>Dene</b> düğmesiyle çalıştığını kontrol edebilirsiniz." },
    { sel: "#notifyCard", side: "top", wait: 7000, title: "WhatsApp bildirimi", text: "Veri tarifi kontrollerinin ve site taramasının sonucu seçtiğiniz kişilere ya da gruplara WhatsApp'tan gelir. Bu bilgisayar, WhatsApp Web gibi bağlı cihaz olarak eklenir; ekrandaki kodu telefonla okutmanız yeterli." },
    { sel: "#mailCard", side: "top", wait: 7000, title: "E-posta (Gmail)", text: "Gmail adresinizi ve uygulama şifrenizi girerseniz uygulama sizin adınıza mail gönderebilir. Örneğin bir yayının ayrıntısındaki <b>Bu yayını teze dönüştür</b> ile hazırlanan mesaj, akademisyene buradan gider. Şifre yalnızca bu bilgisayarda saklanır." },
    { sel: "#scoreCard", side: "top", title: "Puan ayarları", text: "Performans, doçentlik ve teşvik puanı hesabında kullanılan ölçütler." },
    { sel: "#contractList", side: "top", wait: 7000, title: "Veri tarifleri", text: "Doğrudan okunan kaynakların yanıt biçimini denetler. <b>Kontrol et</b> kaynaktan bir örnek kayıt alır; biçim değiştiyse burada yazar." },
    { sel: "[data-recipes]", side: "top", title: "Öğrenilen tarifler", text: "Uygulama bir sitede bilgiyi nasıl bulduğunu \"tarif\" olarak kaydeder ve bir sonraki sefer aynı yoldan hızlıca gider. Bu düğme öğrenilen tarifleri listeler." },
    { sel: "[data-scan]", side: "top", title: "Değişiklikleri tara", text: "Sitelerde yapı değişikliği olup olmadığını kontrol eder; değişen sitelerin tarifi yeniden öğrenilir." },
    { must: true, title: "Rehber tamamlandı", text: "Uygulamanın bütün bölümlerini gördünüz. Rehberi istediğiniz zaman sağ alttaki <b>Rehber</b> düğmesinden yeniden açabilir, yalnızca merak ettiğiniz bölümü baştan izleyebilirsiniz." },
  ];

  const TOURS = [
    { id: "home", title: "Ana sayfa ve menü", sub: "Menüler, tanıtım filmi ve özellik kartları", build: home },
    { id: "people", title: "Akademisyen arama", sub: "Kişi bulma ve kayıtlı profiller", build: people },
    { id: "profile", title: "Akademisyen profili", sub: "Yayınlar, h-indeks, dersler, tezler, haberler", build: profile },
    { id: "university", title: "Üniversite: OSTİM", sub: "Görünümler, fakülteler, aday, haberler", build: university },
    { id: "firm", title: "Firma: HAVELSAN", sub: "Akademisyenler, projeler, ilanlar, haberler", build: firm },
    { id: "research", title: "Araştırma", sub: "Konu, danışman, proje ortağı, hakem, literatür", build: research },
    { id: "tools", title: "Araçlar", sub: "Tez kontrol, karşılaştırma, kütüphanem", build: tools },
    { id: "settings", title: "Ayarlar", sub: "Yapay zekâ, arama, WhatsApp, e-posta", build: settings },
  ];

  // ------------------------------------------------------------------ çalıştırıcı
  const store = {
    get() { try { return JSON.parse(localStorage.getItem("guide-done") || "[]"); } catch { return []; } },
    add(id) { try { localStorage.setItem("guide-done", JSON.stringify([...new Set([...this.get(), id])])); } catch { /* yalnız bu oturum */ } },
    clear() { try { localStorage.removeItem("guide-done"); } catch { /* yok */ } },
  };
  let running = null;

  // Menü hedeflerini açılış hareketi tamamlandıktan sonra ölç. Geri gidince de aynı kural geçerli.
  async function prepareWheel(spec) {
    const open = typeof spec.sel === "string" && (spec.sel === "#nav" || spec.sel.startsWith("#nav "));
    if ($("#menuBtn").getAttribute("aria-expanded") === String(open)) return;
    mainWheel(open);
    const motions = $("#side").getAnimations?.({ subtree: true }) || [];
    if (motions.length) await Promise.race([Promise.allSettled(motions.map(a => a.finished)), sleep(550)]);
  }

  function find(spec) {
    if (!spec.sel) return null;
    if (typeof spec.sel === "function") { const el = spec.sel(); return shown(el) ? el : null; }
    for (const part of spec.sel.split(/,\s*(?![^\[]*\])/)) {
      const el = $$(part).find(shown);
      if (el) return el;
    }
    return null;
  }

  // Turun örnek kayıtları: OSTİM'den bir akademisyen profili (yoksa kayıtlı ilk profil) ve HAVELSAN'ın firma kimliği.
  async function context() {
    const ctx = { chat: "", firm: "" };
    const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
    try {
      const chats = await json("/api/chats");
      const low = (v) => String(v || "").toLocaleLowerCase("tr");
      const pick = chats.find((c) => low(c.institution).includes("ostim")) || chats[0];
      ctx.chat = pick ? pick.id : "";
    } catch { /* profil turu "önce profil çıkarın" adımını gösterir */ }
    try {
      const firms = await json("/api/firms?q=havelsan");
      const rows = firms.items || firms.firms || [];
      const pick = rows.find((x) => /havelsan/i.test(x.name || "")) || rows[0];
      ctx.firm = pick ? pick.id : "";
    } catch { /* firma turu listeyi anlatıp biter */ }
    return ctx;
  }

  async function start(ids) {
    if (running) return;
    panel(false); window.AkademikIzAsistan?.close();
    const ctx = await context();
    const specs = ids.flatMap((id) => TOURS.find((t) => t.id === id).build(ctx).map((s) => ({ ...s, tour: id })));
    const state = running = { cancelled: false, busy: false };

    // from konumundan başlayarak dir yönünde gösterilebilecek ilk adımı bulur: önce adımın hazırlığını yapar,
    // sonra öğenin ekrana gelmesini bekler. Öğesi gelmeyen adım atlanır ("must" olanlar ortada gösterilir).
    async function reach(from, dir) {
      for (let i = from; i >= 0 && i < specs.length; i += dir) {
        const spec = specs[i];
        if (state.cancelled) return -1;
        await prepareWheel(spec);
        if (state.cancelled) return -1;
        try { if (spec.pre) await spec.pre(); } catch { /* hazırlık yapılamadıysa adım yine denenir */ }
        if (!spec.sel) return i;
        const until = Date.now() + (spec.wait || 3500);
        let el = find(spec);
        while (!el && Date.now() < until && !state.cancelled) { await sleep(150); el = find(spec); }
        spec.el = el;
        if (el || spec.must) return i;
      }
      return -1;
    }

    const busy = (on) => { state.busy = on; document.documentElement.classList.toggle("tour-busy", on); };
    const move = async (dir) => {
      if (state.busy) return;
      busy(true);
      const now = tour.getActiveIndex() ?? 0;
      const next = await reach(now + dir, dir);
      busy(false);
      if (state.cancelled) return;
      if (next < 0) { if (dir > 0) { state.finished = true; tour.destroy(); } return; }
      // Bir turun son adımından çıkılırken o tur tamamlanmış sayılır (baştan sona anlatımda bölüm bölüm işaretlenir).
      if (dir > 0 && specs[next].tour !== specs[now].tour) store.add(specs[now].tour);
      tour.moveTo(next);
    };

    const tour = makeDriver({
      animate: true, smoothScroll: true, allowClose: true, overlayClickBehavior: "none",
      overlayColor: "#05070c", overlayOpacity: 0.68, stagePadding: 8, stageRadius: 14, popoverOffset: 14,
      disableActiveInteraction: true, allowKeyboardControl: true, popoverClass: "guide-popover",
      showProgress: true, progressText: "{{current}} / {{total}}",
      nextBtnText: "İleri →", prevBtnText: "← Geri", doneBtnText: "Bitir", closeBtnLabel: "Rehberi kapat",
      steps: specs.map((spec) => ({
        element: () => (spec.el && spec.el.isConnected ? spec.el : find(spec)) || undefined,
        popover: { title: spec.title, description: spec.text, side: spec.side || "bottom", align: spec.align || "start" },
      })),
      onNextClick: () => { move(1); },
      onPrevClick: () => { move(-1); },
      onDestroyed: () => {
        state.cancelled = true;
        mainWheel(false);
        document.documentElement.classList.remove("tour-busy", "tour-on");
        if (state.finished) store.add(specs[specs.length - 1].tour);
        running = null;
        panel(true);
      },
    });
    document.documentElement.classList.add("tour-on");
    busy(true);
    const first = await reach(0, 1);
    busy(false);
    if (first < 0 || state.cancelled) { mainWheel(false); running = null; document.documentElement.classList.remove("tour-on"); panel(true); return; }
    tour.drive(first);
  }

  // ------------------------------------------------------------------ Rehber düğmesi ve bölüm listesi
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 20 12 7 20"/></svg>';
  const COMPASS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><polygon points="15.6 8.4 13.6 13.6 8.4 15.6 10.4 10.4"/></svg>';

  function panel(open) {
    const box = $("#guidePanel");
    if (!box) return;
    if (open) {
      window.AkademikIzAsistan?.aside();
      const done = store.get();
      $(".guide-progress b", box).style.width = `${Math.round(done.filter((id) => TOURS.some((t) => t.id === id)).length / TOURS.length * 100)}%`;
      $(".guide-progress-text", box).textContent = `${done.filter((id) => TOURS.some((t) => t.id === id)).length} / ${TOURS.length} bölüm tamamlandı`;
      $$("[data-guide]", box).forEach((row) => row.classList.toggle("done", done.includes(row.dataset.guide)));
    }
    box.hidden = !open;
    $("#guideFab").setAttribute("aria-expanded", String(open));
  }

  function mount() {
    if ($("#guideFab")) return;
    const fab = document.createElement("button");
    fab.id = "guideFab"; fab.type = "button"; fab.className = "guide-fab";
    fab.setAttribute("aria-controls", "guidePanel"); fab.setAttribute("aria-expanded", "false");
    fab.innerHTML = `${COMPASS}<span>Rehber</span>`;
    const box = document.createElement("section");
    box.id = "guidePanel"; box.className = "guide-panel"; box.hidden = true;
    box.setAttribute("aria-label", "Rehber");
    box.innerHTML = `<header><div><small>AKADEMİK İZ</small><h2>Rehber</h2></div><button type="button" class="guide-x" aria-label="Kapat">×</button></header>
      <p class="guide-lead">Uygulamayı adım adım anlatır. Siz yalnızca <b>İleri</b> düğmesine basarsınız; sayfaları rehber açar.</p>
      <button type="button" class="guide-all" data-guide-all>${PLAY}<span><b>Baştan sona anlat</b><small>Bütün bölümler sırayla · yaklaşık 20 dakika</small></span></button>
      <div class="guide-progress"><b></b></div><p class="guide-progress-text"></p>
      <ol class="guide-list">${TOURS.map((t, i) => `<li><button type="button" data-guide="${t.id}"><i>${i + 1}</i><span><b>${t.title}</b><small>${t.sub}</small></span><em>${CHECK}</em></button></li>`).join("")}</ol>
      <button type="button" class="guide-reset" data-guide-reset>İlerlemeyi sıfırla</button>`;
    document.body.append(fab, box);
    fab.addEventListener("click", () => panel(box.hidden));
    $(".guide-x", box).addEventListener("click", () => panel(false));
    $("[data-guide-all]", box).addEventListener("click", () => start(TOURS.map((t) => t.id)));
    $("[data-guide-reset]", box).addEventListener("click", () => { store.clear(); panel(true); });
    $$("[data-guide]", box).forEach((row) => row.addEventListener("click", () => start([row.dataset.guide])));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden && !running) panel(false); });
    // İlk açılışta rehber kendini bir kez tanıtır.
    let seen = true;
    try { seen = Boolean(localStorage.getItem("guide-seen")); localStorage.setItem("guide-seen", "1"); } catch { /* tanıtım atlanır */ }
    if (!seen) setTimeout(() => { if (!running) panel(true); }, 1400);
  }

  window.AkademikIzRehber = { start: (id) => start(id ? [id] : TOURS.map((t) => t.id)), open: () => panel(true) };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
