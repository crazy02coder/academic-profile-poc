window.HomeCards = (() => {
  function html() {
    const step = (n, body, cls="") => `<div class="iz-step ${cls}" style="--n:${n}">${body}</div>`;
    const line = (n, ic, label, end="", cls="") => step(n, `${icon(ic)}<span>${label}</span>${end && `<b>${end}</b>`}`,"iz-line "+cls);
    const typed = text => step(0, icon("search")+`<span style="--chars:${text.length}">${Array.from(text,(c,j)=>`<i style="--j:${j}">${c}</i>`).join("")}</span>`,"iz-line iz-type");
    const pair = (a,b,ic="user",ic2="user") => step(0, `<span>${icon(ic)}${a}</span><i></i><span>${icon(ic2)}${b}</span>`,"iz-pair");
    const rows = (ic, labels) => labels.map((x,i)=>line(i+1,ic,...x)).join("");
    const chart = values => `<div class="iz-bars">${values.map((v,i)=>`<i style="height:${v}%;--n:${2+i*.26}"></i>`).join("")}</div>`;
    const book = (n, title) => step(n,icon("file")+title+"<i></i><i></i><i></i>","iz-leaf");
    const groups = [
      ["Tanıyın", [
        ["Akademisyen profili","Bir araştırmacının yayınlarını, derslerini, tezlerini ve projelerini bir arada inceleyin. Yıllara göre yayın dağılımını görün.","akademisyenler",8,"profile",
          typed("Dr. Ada Örnek")+`<div class="iz-split"><div>${["Yayın","Ders","Tez","Proje"].map((v,i)=>line(1+i*.6,["book","cap","file","layers"][i],v)).join("")}</div>${step(3,"Yıllara göre yayınlar"+chart([21,45,34,67,58,94])+"Önceki yıllar → Bugün","iz-plot")}</div>`],
        ["Üniversiteler","Fakülteden bölüme geçin, ders planını ve dersleri veren akademisyenleri inceleyin.","universiteler",4,"campus",
          line(0,"building","Mühendislik Fakültesi")+line(1,"layers","Bilgisayar Mühendisliği")+line(2,"book","Ders planı · Görüntü işleme")+line(3,"cap","Kadro · Dr. Ada Örnek")],
        ["Firmalar","Firmaların hangi araştırmacılarla yayın, proje ve patent ürettiğini görün.","firmalar",4,"links",
          pair("Örnek Ar-Ge","Ada Örnek","briefcase")+rows("partners",[["Ortak yayın","Görüntü analizi"],["Proje","Akıllı lens"],["Patent","Optik sensör"]])],
        ["CV’mi ilanla karşılaştır","İlan şartlarını özgeçmişinizle karşılaştırın. Hangi bilgileri netleştirmeniz gerektiğini görün.","firmalar",4,"cv",
          pair("CV","İlan","file","briefcase")+rows("filecheck",[["Python","Var"],["İngilizce","Belirsiz","iz-amber"],["Saha deneyimi","Yok","iz-red"]])],
        ["Patentler","Buluşun özetini okuyun ve özgün belgenin sayfalarını inceleyin.","",4,"patent",
          line(0,"award","Optik sensör · Patent özeti")+step(1,"Düşük ışıkta görüntü alan lens.","iz-abstract")+`<div class="iz-fan">${book(2,"Çizimler")+book(3,"İstemler")+book(4,"Tarifname")}</div>`]
      ]],
      ["Araştırın", [
        ["Literatür taraması","Araştırma sorunuzu yazın. İlgili çalışmaların özetinden her cümlenin dayandığı kaynağa ulaşın.","literatur",8,"review",
          typed("Gürültü nasıl azaltılır?")+line(1,"layers","Yayınlar","İlgili çalışmalar")+["Filtre, gürültüyü azaltır.","İnce çizgiler korunur."].map((t,i)=>step(2+i,`<span>${t}</span><i></i><b>${icon("file")} [${i+1}]</b>`,"iz-thread")).join("")],
        ["Konu araması","Birden fazla dizinde geçen aynı yayını tek kayıtta, tüm kaynaklarıyla görün.","ara",4,"merge",
          ["Dizin A","Dizin B","Dizin C"].map((d,i)=>line(i*.4,"file","Akıllı lens",d)).join("")+line(4,"check","Akıllı lens","Tek kayıt")],
        ["Araştırma boşlukları","Konunun az çalışılmış yönlerini haritada görün ve yeni araştırma soruları geliştirin.","",4,"gap",
          line(0,"map","Görüntü analizi")+step(1,`<svg viewBox="0 0 240 76" aria-hidden="true"><path d="M20 40L60 12L82 60L20 40L120 22L60 12L45 65L120 22L186 45"/>${[[20,40],[60,12],[82,60],[120,22],[45,65],[186,45]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i===5?14:6}"/>`).join("")}</svg>Az çalışılmış alan · Gece`,"iz-map")+line(4,"search","Gece görüntüsü nasıl iyileşir?")],
        ["Danışman bulma","Tez konunuzla eşleşen adayları ve eşleşmeye dayanak olan yayınlarını inceleyin.","danisman",4,"advisor",
          typed("Tez · Görüntü analizi")+line(1,"cap","Ada Örnek")+line(2,"book","Tıbbi görüntülerde tanı")+line(3,"cap","Ege Kurgu")+line(4,"book","Lenslerde gürültü analizi")],
        ["Proje ortağı","Daha önce birlikte çalışmadığınız araştırmacılarla ortak konularınızı bulun.","ortak",4,"partners",
          pair("Ada Örnek","Ege Kurgu")+line(1,"file","Önceki ortak yayın","Yok")+line(3,"partners","Ortak konu","Akıllı lens")],
        ["Hakem bulma","Makalenizin konusuna uygun hakem adaylarını görün. Yazarlar aday listesinden çıkarılır.","hakem",4,"ref",
          line(0,"book","Makale · Tıbbi tanı")+line(1,"user","Ada Örnek","Yazar","iz-remove")+line(2,"user","Ege Kurgu","Aday")+line(4,"check","Hakem önerisi","Ege Kurgu")],
        ["Tez kontrolü","Eksik bölümleri, kaynakçada bulunmayan atıfları ve yapay zekâ metnine benzeyen paragrafları belirleyin.","tez-kontrol",4,"scan",
          line(0,"file","Tez taslağı")+rows("search",[["Eksik bölüm","Yöntem"],["Atlanan numara","Tablo 2"],["Kaynakçada yok","[7]"]])],
        ["Dergi önerileri","Makalenizin konusuyla dergilerin yayın kapsamını yan yana inceleyin.","",4,"journal",
          typed("Makale · Optik tanı")+line(1,"book","Örnek Optik","Optik")+line(2,"book","Kurgu Tıp","Tanı")+line(4,"check","Örnek Tıbbi Optik","Optik ve tanı")]
      ]],
      ["Takip edin ve karar verin", [
        ["Karşılaştırma","Üniversiteleri, akademisyenleri veya firmaları aynı ölçütlerle yan yana karşılaştırın.","karsilastir",8,"compare",
          pair("Örnek Üniversitesi","Kurgu Üniversitesi","building","building")+`<div class="iz-split">${step(1,chart([84,50])+"Yayınlar","iz-plot")+step(2,chart([54,96])+"Atıflar","iz-plot")}</div>`],
        ["Haberler","Kurumların duyurularını ve basında çıkan haberleri tarih sırasıyla takip edin.","",4,"news",
          pair("Kurum sitesi","Basın","building","news")+rows("news",[["Proje çağrısı","Mart"],["Ekip kuruldu","Nisan"],["İlk prototip","Mayıs"]])],
        ["Akademik puanlama","Yayın, proje ve patentlerin toplam akademik puanınıza katkısını inceleyin.","",5,"score",
          ["Yayın","Proje","Patent"].map((x,i)=>line(i,"layers",x,"+ katkı")).join("")+line(4,"award","Toplam puan","Yayın + proje + patent")],
        ["Öğrenci rehberliği","Bölümde alacağınız dersleri ve bu derslerin hangi mesleklere hazırladığını keşfedin.","",7,"path",
          line(0,"building","Bölüm · Elektronik Mühendisliği")+line(2,"cap","Ders · Sayısal görüntü işleme")+line(4,"briefcase","Meslek · Görüntü işleme mühendisi")],
        ["Kütüphanem","Kaydettiğiniz yayınları ve araştırmacıları kendi kütüphanenizde bir araya getirin.","kutuphane",7,"shelf",
          line(0,"bookmark","Okuma listem")+`<div class="iz-books">${book(1,"Optik")+book(2,"Tıbbi tanı")+step(3,icon("user")+"Ada Örnek","iz-leaf")}</div>`],
        ["Akademik asistan","Sorunuzu yazın veya sesli sorun. Yanıttan ilgili sayfaya geçin.","",5,"voice",
          step(0,chart([22,50,30,70,94,41,80,70,30,60,20])+"Optik dersini kim veriyor?","iz-wave")+line(2,"sparkle","Dersi Ada Örnek veriyor.")+line(4,"user","Ada Örnek","Dersler")]
      ]]
    ];
    return `<div class="iz-features"><p class="iz-fiction">Örnekler kurgusaldır</p>${groups.map(([heading,cards])=>`<section><h2>${heading}</h2><div class="iz-mosaic">${cards.map(([title,desc,url,width,id,demo])=>{
      const tag=url?"a":"article";
      return `<${tag} ${url?`href="#/${url}"`:""} class="iz-feature iz-${id}-demo" style="--span:${width}">
        <h3>${title}${url?icon("arrow"):""}</h3><p>${desc}</p>
        <div class="iz-stage"><div class="iz-model">${demo}</div></div>
      </${tag}>`;
    }).join("")}</div></section>`).join("")}</div>`;
  }

  function mount(root,host) {
    const observer = new IntersectionObserver(entries=>{
      for (const entry of entries) entry.target.classList.toggle("iz-playing",entry.isIntersecting);
    },{root:host});
    $$(".iz-feature",root).forEach(card=>observer.observe(card));
    return ()=>observer.disconnect();
  }
  return {html,mount};
})();
