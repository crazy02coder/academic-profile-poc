// Ortak sayfa çizimleri. İçerik ve arama denetimleri mevcut görünümlere ait.
(() => {
  const motifs = {
    akademisyenler: ["users", "Akademik dizin", "#305478", "#6898c9", "people"],
    profil: ["user", "Araştırmacı profili", "#274a6d", "#6499cf", "people"],
    universite: ["building", "Üniversite", "#153652", "#237885", "columns"],
    kurum: ["building", "Kurum dizini", "#153652", "#237885", "columns"],
    firma: ["briefcase", "Kurum profili", "#0f3440", "#168574", "city"],
    firmalar: ["briefcase", "Sanayi ve araştırma", "#10343d", "#178575", "city"],
    ara: ["compass", "Araştırma", "#213768", "#4679b8", "network"],
    danisman: ["compass", "Araştırma", "#213768", "#4679b8", "cap"],
    hakem: ["compass", "Araştırma", "#213768", "#4679b8", "people"],
    ortak: ["compass", "Araştırma", "#213768", "#4679b8", "network"],
    literatur: ["compass", "Araştırma", "#213768", "#4679b8", "books"],
    "tez-kontrol": ["filecheck", "Tez öncesi kontrol", "#274461", "#658db5", "cap"],
    cv: ["cv", "İş ve staj", "#1d4350", "#3f8f8a", "people"],
    karsilastir: ["scale", "Karşılaştırmalı analiz", "#173453", "#4a6bba", "columns"],
    kutuphane: ["bookmark", "Kişisel arşiv", "#4a253e", "#a55662", "books"],
    sistem: ["settings", "Çalışma alanı", "#242b4a", "#566687", "sliders"]
  };
  function plate(kind) {
    const repeat = (n, fn) => Array.from({length:n}, (_,i)=>fn(i)).join("");
    const dot = (x,y,r=4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffdb9f" stroke="none"/>`;
    const arch = (x,y,s) => `<g transform="translate(${x} ${y}) scale(${s})">
      <path fill="var(--night)" d="M-49 49V0a49 49 0 0 1 98 0v49Z"/>
      <circle cy="-7" r="17"/><path d="M-32 49Q-32 16 0 16T32 49M-24 49Q-24 23 0 23T24 49"/></g>`;
    let lines = "";
    switch(kind) {
      case "people":
        lines = arch(90,91,.83)+arch(260,91,.83)+arch(175,82,1.23)+dot(107,28)+dot(247,37);
        break;
      case "city":
        lines = repeat(7,i=>{
          const h=[44,79,61,118,89,54,71][i];
          return `<g transform="translate(${48+i*36} ${146-h})"><path fill="var(--night)" d="M0 0l26 -9 10 7v${h+2}H0ZM26 -9V${h}"/>${repeat(Math.floor(h/10),j=>`<path d="M5 ${6+j*10}l16 -4"/>`)}</g>`;
        })+'<path d="M47 58 115 23 234 61 301 18"/>'+dot(115,23)+dot(234,61)+dot(301,18);
        break;
      case "network":
        lines=repeat(6,i=>`<ellipse rx="129" ry="43" cx="175" cy="86" transform="rotate(${-29+i*11} 175 86)"/>`)+dot(175,86,13)+dot(100,41)+dot(263,120,7)+dot(225,31);
        break;
      case "cap":
        lines='<path d="M101 82v35q70 54 148 0V82M101 107q70 54 148 0M42 66l133-49 133 49-133 47ZM42 66v10l133 47 133-47V66M175 66l-98 9v50m-7 14 7-14 7 14"/>'+dot(175,66,6)+dot(77,124);
        break;
      case "books":
        lines=repeat(7,i=>{
          const h=[95,120,83,98,114,76,105][i];
          return `<g transform="translate(${48+i*33} 146) rotate(${i===6?19:0})"><rect width="30" height="${h}" y="-${h}" rx="4"/><path d="M0 -12h30M0 -17h30M0 -${h-13}h30M0 -${h-19}h30"/>${dot(15,24-h/1.25,3)}</g>`;
        });break;
      case "sliders":
        lines=repeat(4,i=>`<path d="M55 ${36+i*32}h240"/><circle cx="${[115,233,169,83][i]}" cy="${36+i*32}" r="14" fill="var(--night)"/>${dot([115,233,169,83][i],36+i*32)}`);break;
      default:
        lines=repeat(6,i=>{
          const h=[42,82,55,110,78,119][i];
          return `<path d="M${60+i*40} 146v-${h}h26v${h}m-20 0v-${h-6}m6 0v${h-6}"/>${dot(73+i*40,136-h)}`;
        });
    }
    return `<svg class="iz-plate" aria-hidden="true" viewBox="0 0 350 170" fill="none" stroke="#e7f5ff" stroke-width="1.3" stroke-linejoin="round">
      <circle cx="215" cy="81" r="78" fill="#ffffff0a" stroke-opacity=".25" stroke-dasharray="2 5"/>
      <path d="M17 146H333M38 152H292M68 158H236" opacity=".45"/>${lines}</svg>`;
  }
  window.decorateWorkspace = root => {
    const route = location.hash.split(/[/?]/)[1];
    const spec = Object.hasOwn(motifs,route) && motifs[route];
    if (!spec) return;
    const [ic,label,night,light,kind] = spec;
    root.dataset.workspace=route;
    root.style.setProperty("--night",night);
    root.style.setProperty("--day",light);
    const head = root.querySelector(":scope > .section-head, :scope > #cmp > .section-head");
    if (head && head.querySelector("h1")) {
      head.classList.add("iz-head");
      head.firstElementChild.querySelector(".eyebrow")?.remove();
      head.firstElementChild.insertAdjacentHTML("afterbegin",`<div class="iz-label">${icon(ic)}${label}</div>`);
      head.insertAdjacentHTML("beforeend",plate(kind));
    }
    const org = root.querySelector(":scope > .org-head");
    if (org) org.querySelector("h1")?.insertAdjacentHTML("beforebegin",`<div class="iz-label">${icon(ic)}${label}</div>`);
    const hero = root.querySelector(":scope > .identity-hero");
    const tabs = root.querySelector(":scope > .tabs");
    if (hero && tabs && (route === "profil" || route === "firma")) {
      const info = hero.querySelector(".identity-info");
      const institution = hero.querySelector(".ph-institution");
      if (institution) info.append(institution);
      const settings = hero.querySelector(".ph-gear");
      if (settings) info.append(settings);
      hero.querySelector(".identity-cover")?.remove();
      const stats = root.querySelector(":scope > .stat-row");
      if (stats) hero.append(stats);
      const layout = document.createElement("div");
      layout.className = "detail-layout";
      tabs.before(layout);
      layout.append(tabs, ...root.querySelectorAll(":scope > .panel"));
      const icons = {pubs:"book",career:"cap",courses:"layers",more:"briefcase",collab:"users",
        patents:"file",score:"award",interests:"info",chat:"sparkle",overview:"building",
        people:"users",tubitak:"layers",jobs:"briefcase",news:"news"};
      for (const tab of tabs.querySelectorAll("[data-tab]")) {
        const glyph = icons[tab.dataset.tab];
        if (glyph) tab.insertAdjacentHTML("afterbegin",icon(glyph));
      }
      const details = hero.querySelector(".identity-details");
      if (details) {
        const facts = root.querySelector("#firmOverview");
        if (facts) {
          const extra = document.createElement("section");
          extra.className = "card card-pad firm-fields";
          extra.append(details);
          facts.prepend(extra);
        }
      }
      return;
    }
    const cover = root.querySelector(".identity-cover");
    if (cover) cover.insertAdjacentHTML("afterbegin",`<div class="iz-label">${icon(ic)}${label}</div>${plate(kind)}`);
  };
  const panels=[
    [".m-title","book","Yayın ayrıntıları"],[".pat-modal","file","Patent belgesi"],
    [".project-modal","layers","Proje ve araştırma"],[".firm-publications, [data-firm-loading]","users","Akademisyen yayınları"],
    ['.reading-head [data-icon="award"]',"award","Puan ayrıntıları"],
    ["#juryForm","users","Jüri önerisi"],["#exForm","file","Dışa aktarım"],
    [".reading-modal","book","Okuma alanı"],[".job-modal","briefcase","İş ilanı"],
    [".campus-modal","building","Kampüs"],["#refreshForm, #uniRefreshForm","refresh","Veri güncelleme"],
    ["#extractForm","user","Akademik profil"],["#mailSendForm","mail","İletişim"],
    ["#npName","search","Akademisyen ara"],[".list-card","users","Arama sonuçları"]
  ];
  window.decorateDialog = body => {
    const [,ic,label] = panels.find(([selector])=>body.querySelector(selector)) || ["","layers","Akademik İz"];
    const context = document.getElementById("modalContext");
    context.innerHTML = icon(ic) + label;
    body.closest(".modal-box").scrollTop = 0;
  };
})();
