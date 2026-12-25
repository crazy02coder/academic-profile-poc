// Karşılaştır sayfası: üniversite, akademisyen ya da firma; iki ve daha fazlası yan yana. app.js'in yardımcılarını kullanır.
// Seçim adreste durur (#/karsilastir?tur=uni&ids=a,b,c); rakamlar bölüm bölüm gelir (/api/compare/<tür>/<id>?part=…).
const CMP_MAX = 6;
const CMP_CACHE = new Map(); // "uni:id:part" → { values, notes } | { error }
let cmpUnis = null;

// Row: [key, label, options]. best: "max" | "min" marks the leader; rows without it are only information.
const CMP = {
  uni: {
    tab: "Üniversite", icon: "building", add: "Üniversite ekle", parts: ["genel", "atlas", "is", "patent", "proje", "teknofest", "yok"],
    groups: [
      ["Künye", "building", [["type", "Tür", { part: "genel" }], ["city", "Şehir", { part: "genel" }], ["founded", "Kuruluş", { part: "genel" }]]],
      ["Yayın ve atıf", "book", [["works", "Toplam yayın", { part: "genel", best: "max" }], ["works5", "Son 5 tam yılda yayın", { part: "genel", best: "max" }],
        ["works_per_staff", "Akademisyen başına yayın", { part: "genel", best: "max", hint: "Son 5 tam yılın yayını ÷ akademisyen sayısı. Büyük ve küçük üniversiteyi adil karşılaştırır." }],
        ["citations", "Toplam atıf", { part: "genel", best: "max" }], ["cites_per_work", "Yayın başına atıf", { part: "genel", best: "max" }],
        ["h_index", "h-index", { part: "genel", best: "max" }], ["trend", "Yıllara göre yayın", { part: "genel", kind: "trend" }]], "OpenAlex"],
      ["Patent", "file", [["patents", "Patent", { part: "patent", best: "max" }], ["patents5", "Son 5 tam yılda patent", { part: "patent", best: "max" }]], "EPO"],
      ["Proje", "briefcase", [["eu_projects", "AB projesi", { part: "proje", best: "max" }], ["eu_active", "Süren AB projesi", { part: "proje", best: "max" }],
        ["eu_coordinator", "Koordinatör olduğu", { part: "proje", best: "max" }], ["eu_grant", "Aldığı AB desteği", { part: "proje", best: "max", unit: "€" }],
        ["teknofest", "TEKNOFEST finalist takımı", { part: "teknofest", best: "max" }]], "CORDIS, TEKNOFEST"],
      ["İşe yerleşme", "trend", [["first_job", "İlk işi bulma süresi", { part: "is", best: "min", unit: "ay" }],
        ["job_6m", "İlk 6 ayda işe giren", { part: "is", best: "max", unit: "%", hint: "Mezun olmadan işe girenler dahil; bölüm gruplarının ortalaması." }],
        ["job_12m", "İlk 1 yılda işe giren", { part: "is", best: "max", unit: "%", hint: "Mezun olmadan işe girenler dahil; bölüm gruplarının ortalaması." }],
        ["field_employment", "Bölümlerinin Türkiye geneli istihdamı", { part: "atlas", best: "max", unit: "%", hint: "Üniversitedeki bölümlerin ülke geneli istihdam oranı. Üniversitenin kendi mezunlarını ölçmez." }]], "YÖK, İŞKUR, TÜİK"],
      ["YÖK İzleme Raporu 2026", "award", [["yok_count", "İlk 20'de olduğu gösterge", { part: "yok", best: "max", hint: "64 gösterge içinde. Rapor her göstergede yalnız ilk 20'yi yayımlar." }],
        ["yok_top3", "İlk 3'te olduğu gösterge", { part: "yok", best: "max" }]], "YÖK"],
      ["YÖK Atlas", "cap", [["programs", "Lisans programı", { part: "atlas", best: "max" }], ["associate_programs", "Ön lisans programı", { part: "atlas", best: "max" }],
        ["quota", "Toplam kontenjan", { part: "atlas" }], ["fill", "Kontenjan doluluğu", { part: "atlas", best: "max", unit: "%" }],
        ["rank_say", "En iyi başarı sırası (SAY)", { part: "atlas", best: "min" }], ["median_say", "Ortanca başarı sırası (SAY)", { part: "atlas", best: "min" }],
        ["rank_ea", "En iyi başarı sırası (EA)", { part: "atlas", best: "min" }], ["median_ea", "Ortanca başarı sırası (EA)", { part: "atlas", best: "min" }],
        ["rank_soz", "En iyi başarı sırası (SÖZ)", { part: "atlas", best: "min" }], ["median_soz", "Ortanca başarı sırası (SÖZ)", { part: "atlas", best: "min" }],
        ["english", "İngilizce lisans programı oranı", { part: "atlas", unit: "%" }]], "YÖK Atlas"],
      ["Öğrenci ve kadro", "users", [["students", "Öğrenci", { part: "genel" }], ["graduate_students", "Lisansüstü öğrenci", { part: "genel", best: "max" }],
        ["staff", "Akademisyen", { part: "genel", best: "max" }], ["students_per_staff", "Akademisyen başına öğrenci", { part: "genel", best: "min" }],
        ["faculties", "Fakülte", { part: "genel" }], ["departments", "Bölüm", { part: "genel" }]], "YÖK"],
    ],
  },
  kisi: {
    tab: "Akademisyen", icon: "users", add: "Akademisyen ekle", parts: ["genel", "puan"],
    groups: [
      ["Künye", "users", [["title", "Unvan", { part: "genel" }], ["institution", "Kurum", { part: "genel" }], ["department", "Bölüm", { part: "genel" }], ["first_year", "İlk yayın yılı", { part: "genel" }]]],
      ["Performans puanı", "award", [["score", "Toplam puan (100)", { part: "puan", best: "max" }], ["score_yayin", "Yayın kalitesi", { part: "puan", best: "max" }],
        ["score_atif", "Atıf etkisi", { part: "puan", best: "max" }], ["score_proje", "Proje ve patent", { part: "puan", best: "max" }], ["score_egitim", "Eğitim", { part: "puan", best: "max" }]], "son 5 yıl, önerilen puan tablosu"],
      ["Yayın", "book", [["pubs", "Toplam yayın", { part: "genel", best: "max" }], ["pubs5", "Son 5 tam yılda yayın", { part: "genel", best: "max" }],
        ["q1", "Q1 dergide", { part: "genel", best: "max" }], ["q2", "Q2 dergide", { part: "genel", best: "max" }], ["q3", "Q3 dergide", { part: "genel", best: "max" }], ["q4", "Q4 dergide", { part: "genel", best: "max" }],
        ["conf", "Bildiri", { part: "genel", best: "max" }], ["books", "Kitap ve bölüm", { part: "genel", best: "max" }], ["trend", "Yıllara göre yayın", { part: "genel", kind: "trend" }]], "çeyrekler SJR"],
      ["Atıf", "trend", [["cites", "Toplam atıf", { part: "genel", best: "max" }], ["cites_per_pub", "Yayın başına atıf", { part: "genel", best: "max" }],
        ["h_own", "h-index (profildeki yayınlardan)", { part: "genel", best: "max", hint: "Herkes için aynı yolla hesaplanır; karşılaştırmada buna bakın." }],
        ["h_openalex", "h-index (OpenAlex)", { part: "genel", best: "max" }], ["h_scholar", "h-index (Scholar)", { part: "genel", best: "max" }]]],
      ["Proje, patent, eğitim", "briefcase", [["projects", "Proje", { part: "genel", best: "max" }], ["patents", "Patent", { part: "genel", best: "max" }], ["theses", "Yönetilen tez", { part: "genel", best: "max" }],
        ["courses", "Farklı ders", { part: "genel", best: "max" }], ["awards", "Ödül", { part: "genel", best: "max" }], ["admin", "İdari görev", { part: "genel" }]], "YÖK Akademik, EPO"],
    ],
  },
  firma: {
    tab: "Firma", icon: "briefcase", add: "Firma ekle", parts: ["genel", "akademi", "patent", "proje", "teydeb"],
    groups: [
      ["Künye", "briefcase", [["sector", "Sektör", { part: "genel" }], ["city", "Merkez", { part: "genel" }], ["founded", "Kuruluş", { part: "genel" }], ["employees", "Çalışan", { part: "genel", best: "max" }]]],
      ["Üniversite iş birliği", "users", [["academics", "Birlikte çalıştığı akademisyen", { part: "akademi", best: "max" }], ["papers", "Ortak yayın", { part: "akademi", best: "max" }],
        ["institutions", "Farklı kurum", { part: "akademi", best: "max" }]], "OpenAlex, TR Dizin"],
      ["Patent", "file", [["patents", "Patent", { part: "patent", best: "max" }], ["patents5", "Son 5 tam yılda patent", { part: "patent", best: "max" }]], "EPO"],
      ["Proje", "trend", [["teydeb", "TÜBİTAK TEYDEB projesi", { part: "teydeb", best: "max" }], ["ardeb", "TÜBİTAK ARDEB projesi", { part: "akademi", best: "max" }],
        ["eu_projects", "AB projesi", { part: "proje", best: "max" }], ["eu_coordinator", "Koordinatör olduğu", { part: "proje", best: "max" }], ["eu_grant", "Aldığı AB desteği", { part: "proje", best: "max", unit: "€" }]], "TÜBİTAK, CORDIS"],
    ],
  },
};
// The YÖK report has 64 indicators: their titles come from the server once and become one section per chapter.
let cmpYokReady = null;
const cmpYok = () => cmpYokReady ||= api("/api/yok-report", { quiet: true }).then((r) => {
  const at = CMP.uni.groups.findIndex(([title]) => title.startsWith("YÖK İzleme Raporu")) + 1;
  CMP.uni.groups.splice(at, 0, ...r.groups.map((g) => [`YÖK Raporu: ${g.label}`, "award",
    g.items.map((x) => [x.code, x.title, { part: "yok", best: "min", unit: "sıra", hint: `Türkiye sırası, rapor s. ${x.page}` }]), `ilk ${r.top}`]));
}).catch(() => { cmpYokReady = null; });  // the rest of the page works without it
const cmpNum = (v, unit) => {
  const n = Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return unit === "%" ? `%${n}` : unit === "sıra" ? `${n}. sıra` : unit ? `${n} ${unit}` : n;
};
const cmpHash = (kind, ids) => `#/karsilastir?tur=${kind}${ids.length ? `&ids=${ids.map(encodeURIComponent).join(",")}` : ""}`;

async function cmpItem(kind, id) {
  if (kind === "kisi") {
    const c = S.chats.find((x) => x.id === id);
    return c && { id, name: c.name, sub: c.institution || "", api: c.job_id, href: `#/profil/${id}`, mark: avatar(c.name, profilePhoto(c)) };
  }
  if (kind === "uni") {
    cmpUnis = cmpUnis || (await api("/api/universities", { quiet: true })).items;
    const u = cmpUnis.find((x) => x.id === id);
    return u && { id, name: u.name, sub: "", api: id, href: `#/universite/${id}`, mark: organizationLogo("universities", id, u.name, "uni-mark") };
  }
  const f = (await api(`/api/firms/${encodeURIComponent(id)}?quick=1`, { quiet: true })).firm;
  return { id, name: f.name, sub: (f.sectors || [])[0] || "", api: id, href: `#/firma/${id}`, mark: organizationLogo("firms", id, f.name, "uni-mark") };
}
async function cmpSearch(kind, q) {
  const k = fold(q);
  if (kind === "kisi") return S.chats.filter((c) => c.job_id && (!k || fold(`${c.name} ${c.institution || ""}`).includes(k))).slice(0, 30).map((c) => ({ id: c.id, name: c.name, sub: [c.title, c.institution].filter(Boolean).join(" · ") }));
  if (kind === "uni") {
    cmpUnis = cmpUnis || (await api("/api/universities", { quiet: true })).items;
    return cmpUnis.filter((u) => !k || fold(u.name).includes(k)).slice(0, 30).map((u) => ({ id: u.id, name: u.name, sub: "" }));
  }
  return ((await api(`/api/firms?q=${encodeURIComponent(q)}`, { quiet: true })).items || []).slice(0, 30).map((f) => ({ id: f.id, name: f.name, sub: [(f.sectors || [])[0], (f.cities || [])[0]].filter(Boolean).join(" · ") }));
}

function cmpTrend(rows, name) {
  if (!rows?.length) return "—";
  const top = Math.max(1, ...rows.map((r) => r[1]));
  return `<span class="cmp-trend" role="img" aria-label="${esc(`${name}: ${rows.map((r) => `${r[0]}: ${r[1]}`).join(", ")}`)}">${rows.map(([y, n]) => `<span title="${y}: ${fmtNum(n)} yayın"><i style="height:${n ? Math.max(4, n / top * 100) : 0}%"></i></span>`).join("")}</span>
    <small>${rows[0][0]}–${rows[rows.length - 1][0]}, en çok ${fmtNum(top)}</small>`;
}
function cmpRow(kind, items, [key, label, o]) {
  const cells = items.map((it) => {
    const d = CMP_CACHE.get(`${kind}:${it.id}:${o.part}`);
    return { it, wait: !d, value: d?.values?.[key] ?? null, note: d?.error ? "Alınamadı" : d?.notes?.[key] || "" };
  });
  const nums = cells.map((c) => c.value).filter((v) => typeof v === "number"), top = Math.max(0, ...nums);
  // A leader is named only when every figure has arrived, at least two are known and they differ.
  // In the YÖK report a university outside the first 20 is behind every listed one, so a single listed one leads.
  const ranked = o.unit === "sıra", outside = ranked && nums.length > 0 && cells.some((c) => c.value == null) && !cells.some((c) => c.wait || c.note === "Alınamadı");
  const lead = o.best && !cells.some((c) => c.wait) && (outside || (nums.length > 1 && new Set(nums).size > 1)) ? (o.best === "min" ? Math.min(...nums) : top) : null;
  const different = outside || new Set(cells.filter(c => c.value != null).map(c => JSON.stringify(c.value))).size > 1;
  return `<tr data-measure="${key}" data-different="${different}"${ranked && !nums.length ? ' data-empty="1"' : ""}><th scope="row"><span>${esc(label)}</span>${o.hint ? `<small>${esc(o.hint)}</small>` : o.best === "min" ? "<small>Düşük olan daha iyi</small>" : ""}</th>${cells.map((c) => {
    if (c.wait) return `<td><span class="skel cmp-skel"></span></td>`;
    const note = c.note ? `<small>${esc(c.note)}</small>` : "";
    if (c.value == null) return `<td class="cmp-none"><b>—</b>${note}</td>`;
    if (o.kind === "trend") return `<td>${cmpTrend(c.value, c.it.name)}</td>`;
    if (typeof c.value !== "number") return `<td><span class="cmp-text">${esc(c.value)}</span>${note}</td>`;
    const win = lead != null && c.value === lead;
    const plain = key === "first_year";
    return `<td class="${win ? "cmp-win" : ""}"><b>${plain ? c.value : cmpNum(c.value, o.unit)}</b>${win ? `<em>${icon("check")}En iyi</em>` : ""}
      ${plain ? "" : `<span class="cmp-bar" aria-hidden="true"><i style="width:${ranked ? (21 - c.value) * 5 : top ? Math.max(c.value ? 2 : 0, c.value / top * 100) : 0}%"></i></span>`}${note}</td>`;
  }).join("")}</tr>`;
}

const cmpColors = ["#6554d9","#0b9182","#d17b25","#377bd4","#bd4c84","#628839"];
function cmpExplorer(host, kind, items) {
  const groups = CMP[kind].groups;
  const measures = groups.flatMap(([group,,rows,source]) => rows.filter(r => r[2].best)
    .map(([key,label,opts]) => ({key,label,group,source,...opts})));
  const initial = {uni:"works",kisi:"pubs",firma:"papers"}[kind];
  const metrics = new Map(measures.map(m => [m.key,m]));
  host.innerHTML = `<section class="card cmp-chart">
    <header><h2>${icon("trend")} Grafik</h2>
    <select aria-label="Grafik ölçütü" class="select" id="cmpMetric">${groups.map(([name]) => {
      const options = measures.filter(m=>m.group===name);
      return options.length ? `<optgroup label="${esc(name)}">${options.map(m=>`<option value="${m.key}" ${m.key===initial?"selected":""}>${esc(m.label)}</option>`).join("")}</optgroup>` : "";
    }).join("")}</select>
    <button type="button" class="btn sm" id="cmpSort" aria-pressed="false">${icon("trend")}Sırala</button></header>
    <div class="cmp-plot">${items.map((x,i)=>`<a href="${esc(x.href)}" class="cmp-line" style="--series:${cmpColors[i]}">
      <span class="cmp-who">${x.mark}<b>${esc(x.name)}</b></span><span class="cmp-track"><i></i></span><strong>…</strong></a>`).join("")}</div>
    <p class="cmp-caption" role="status"></p></section>
    <div class="cmp-toolbar"><select class="select" aria-label="Tablo bölümü" id="cmpGroup"><option value="">Tüm bölümler</option>
      ${groups.map(([title],i)=>`<option value="${i}">${esc(title)}</option>`).join("")}</select>
      <label><input type="checkbox" id="cmpDiff">Yalnızca farklar</label>
      <span id="cmpRows" role="status"></span></div>`;
  const select = $("#cmpMetric",host), sort = $("#cmpSort",host), diff = $("#cmpDiff",host), group = $("#cmpGroup",host);
  const lines = $$(".cmp-line",host);
  let sorted = false, last = "";
  const update = () => {
    const m = metrics.get(select.value);
    const values = items.map(x => {
      const data = CMP_CACHE.get(`${kind}:${x.id}:${m.part}`);
      return data ? data.values?.[m.key] ?? null : undefined;
    });
    const state = [m.key,sorted,...values.map(String)].join("|");
    if (last === state) return;
    last = state;
    const nums = values.filter(Number.isFinite), max = Math.max(0,...nums), ranked = m.unit === "sıra";
    const order = lines.map((_,i)=>i);
    if (sorted) order.sort((a,b) => {
      if (!Number.isFinite(values[a])) return Number.isFinite(values[b]) ? 1 : 0;
      if (!Number.isFinite(values[b])) return -1;
      return (values[a]-values[b])*(m.best==="min"?1:-1);
    });
    const before = lines.map(l=>l.offsetTop);
    lines.forEach((line,i) => {
      const n = values[i];
      line.style.order = order.indexOf(i);
      $("strong",line).textContent = Number.isFinite(n) ? cmpNum(n,m.unit) : n===undefined ? "…" : "—";
      $("i", $(".cmp-track",line)).style.transform = `scaleX(${!max || !Number.isFinite(n) ? 0 : m.unit === "sıra" ? (21-n)/20 : n/max})`;
    });
    const after = lines.map(l=>l.offsetTop);
    lines.forEach((line,i)=>{
      if (before[i]!==after[i]) uiMotion(line,[{transform:`translateY(${before[i]-after[i]}px)`},{transform:"none"}],340);
    });
    let text = ranked ? "Uzun çubuk daha iyi sıra" : m.best==="min" ? "Düşük değer daha iyi" : "Yüksek değer daha iyi";
    if (values.includes(undefined)) text = "Veriler yükleniyor…";
    else if (ranked && nums.length<values.length) text = nums.length ? "“—”: ilk 20'de yok" : "Seçilenlerin hiçbiri ilk 20'de yok.";
    else if (nums.length<2) text = "Karşılaştırma için en az iki değer gerekiyor.";
    else if (new Set(nums).size===1) text = "Bilinen değerler eşit.";
    else if (items.length===2) text += " · Fark " + (ranked ? `${max-Math.min(...nums)} sıra` : m.unit==="%" ? cmpNum(max-Math.min(...nums))+" puan" : cmpNum(max-Math.min(...nums),m.unit));
    $(".cmp-caption",host).textContent = [m.source,text,m.hint].filter(Boolean).join(" · ");
  };
  function filter() {
    let count = 0;
    $$(".cmp-table tbody",host).forEach((body,i)=>{
      let shown = 0;
      for (const row of $$("tr[data-measure]",body)) {
        row.hidden = "empty" in row.dataset || (diff.checked && row.dataset.different !== "true");
        if (!row.hidden) shown++;
      }
      body.hidden = !shown || (group.value !== "" && +group.value !== i);
      if (!body.hidden) count+=shown;
    });
    $("#cmpRows",host).textContent = count ? `${count} ölçüt` : "Gösterilecek ölçüt yok";
  }
  select.onchange = update;
  sort.onclick = () => {
    sorted = !sorted;
    sort.setAttribute("aria-pressed",String(sorted));
    sort.innerHTML = icon("trend") + (sorted ? "Seçim sırası" : "Sırala");
    update();
  };
  group.onchange = diff.onchange = () => {
    filter();
    const scroll = $(".cmp-scroll",host);
    scroll.scrollTop = 0;
    uiMotion(scroll,[{opacity:.5,transform:"translateY(6px)"},{opacity:1,transform:"none"}]);
  };
  // Report indicators in which none of the chosen universities is listed cannot be charted.
  const options = () => $$("option",select).forEach((o) => {
    const m = metrics.get(o.value);
    if (m.unit === "sıra") o.disabled = o.hidden = !items.some((x) => Number.isFinite(CMP_CACHE.get(`${kind}:${x.id}:${m.part}`)?.values?.[m.key]));
  });
  return () => { options(); update(); filter(); };
}

function cmpMark(kind,x) {
  const mark = kind === "kisi"
    ? avatar(x.name,profilePhoto(S.chats.find(c=>c.id===x.id) || {}))
    : organizationLogo(kind==="uni"?"universities":"firms",x.id,x.name,"uni-mark");
  return `<span class="cmp-mark">${mark}</span>`;
}

async function viewCompare(params) {
  const kind = Object.hasOwn(CMP,params.get("tur")) ? params.get("tur") : "uni", C = CMP[kind];
  const ids = [...new Set((params.get("ids") || "").split(",").filter(Boolean))].slice(0, CMP_MAX), hash = location.hash;
  const here = () => location.hash === hash && root.isConnected;
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Karşılaştır" }]);
  const root = setView(`<div id="cmp"><div class="section-head"><div><h1>Karşılaştır</h1><p>Üniversiteleri, akademisyenleri ya da firmaları yan yana koyun. En az iki, en çok ${CMP_MAX} seçim.</p></div>
      <div class="t-seg" role="tablist">${Object.entries(CMP).map(([k, x]) => `<button type="button" role="tab" data-cmp-kind="${k}" aria-selected="${k === kind}">${icon(x.icon)}${x.tab}</button>`).join("")}</div></div>
    <div class="cmp-pick card" id="cmpPick"><div class="cmp-chips" id="cmpChips"></div>
      ${ids.length < CMP_MAX ? `<div class="cmp-find"><div class="input">${icon("search")}<input id="cmpQ" autocomplete="off" placeholder="${C.add}" aria-label="${C.add}" aria-controls="cmpList"></div><div class="cmp-list" id="cmpList" hidden></div></div>`
        : `<p class="muted">En çok ${CMP_MAX} seçim yapılabilir. Yenisini eklemek için birini çıkarın.</p>`}</div>
    <div id="cmpStart"></div><div id="cmpTable">${ids.length ? skeleton(4) : ""}</div></div>`);
  $$("[data-cmp-kind]").forEach((b) => b.onclick = () => { location.hash = cmpHash(b.dataset.cmpKind, []); });

  const q = $("#cmpQ"), list = $("#cmpList");
  if (q) {
    let timer, seq = 0;
    const find = async () => {
      const mine = ++seq;
      let rows = [];
      try { rows = await cmpSearch(kind, q.value.trim()); }
      catch (e) { if (mine === seq && here()) { list.hidden = false; list.innerHTML = `<p class="muted">Liste alınamadı: ${esc(e.message)}</p>`; } return; }
      if (mine !== seq || !here()) return;
      rows = rows.filter((x) => !ids.includes(x.id));
      list.hidden = false;
      list.innerHTML = rows.map((x) => `<button type="button" data-cmp-add="${esc(x.id)}">${cmpMark(kind,x)}<b>${esc(x.name)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</button>`).join("")
        || `<p class="muted">${kind === "kisi" ? `Yalnız profili çıkarılmış akademisyenler karşılaştırılır. <a href="#/akademisyenler?q=${encodeURIComponent(q.value.trim())}">Profilini çıkar</a>` : "Sonuç yok."}</p>`;
    };
    const closeList = () => { clearTimeout(timer); seq++; list.hidden = true; };
    list.onkeydown = e => {
      if (e.key === "Escape") { q.focus(); closeList(); return; }
      if (!["ArrowDown","ArrowUp"].includes(e.key)) return;
      e.preventDefault();
      const next = e.key === "ArrowDown" ? e.target.nextElementSibling : e.target.previousElementSibling;
      (next || q).focus();
    };
    q.onfocus = find;
    q.oninput = () => { closeList(); timer = setTimeout(find, 180); };
    q.onkeydown = (e) => {
      if (e.key === "Escape") closeList();
      if (!list.hidden && e.key === "Enter") { e.preventDefault(); $("[data-cmp-add]", list)?.click(); }
      if (!list.hidden && e.key === "ArrowDown") { e.preventDefault(); $("[data-cmp-add]", list)?.focus(); }
    };
    $("#cmp").addEventListener("click", (e) => {
      const add = e.target.closest("[data-cmp-add]");
      if (add) location.hash = cmpHash(kind, [...ids, add.dataset.cmpAdd]);
      else if (!e.target.closest(".cmp-find")) closeList();
    });
  }

  if (kind === "kisi" && !S.chats.length) await loadChats().catch(() => {});
  if (kind === "uni") await cmpYok();
  const items = (await Promise.all(ids.map((id) => cmpItem(kind, id).catch(() => null)))).filter(Boolean);
  if (!here()) return;
  $("#cmpChips").innerHTML = items.map((x,i) => `<span class="cmp-chip" style="--series:${cmpColors[i]}">${x.mark}<b>${esc(x.name)}</b><button type="button" class="icon-btn" data-cmp-del="${esc(x.id)}" aria-label="${esc(x.name)} seçimini çıkar">${icon("x")}</button></span>`).join("");
  $$("[data-cmp-del]").forEach((b) => b.onclick = () => { location.hash = cmpHash(kind, ids.filter((x) => x !== b.dataset.cmpDel)); });
  const host = $("#cmpTable");
  if (items.length !== ids.length) {
    $("#cmpChips").insertAdjacentHTML("beforeend", `<span>Bazı seçimler yüklenemedi. <a href="${esc(cmpHash(kind,items.map(x=>x.id)))}">Eksik seçimleri kaldır</a></span>`);
  }
  if (items.length < 2) {
    host.replaceChildren();
    const start = $("#cmpStart",root);
    start.innerHTML = `<section class="card cmp-start"><header><h2>${icon(C.icon)}${items.length ? "Bir seçim daha ekleyin" : "İlk seçiminizi yapın"}</h2><small>${items.length} / ${CMP_MAX}</small></header>
      <div class="cmp-suggestions" aria-live="polite">Öneriler yükleniyor…</div></section>`;
    const suggestions = $(".cmp-suggestions",start);
    cmpSearch(kind,"").then(rows=>{
      if (!here()) return;
      const choices = rows.filter(x=>!ids.includes(x.id)).slice(0,6);
      suggestions.innerHTML = choices.map(x=>`<button type="button" data-cmp-add="${esc(x.id)}">${cmpMark(kind,x)}<span>${esc(x.name)}</span>${icon("plus")}</button>`).join("")
        || (kind==="kisi" ? '<p>Karşılaştırmak için <a href="#/akademisyenler">yeni bir akademisyen profili çıkarın</a>.</p>' : "<p>Arama kutusundan seçim yapabilirsiniz.</p>");
    }).catch(()=>{ suggestions.textContent = "Öneriler alınamadı. Yukarıdan arama yapabilirsiniz."; });
    if (!items.length) return;
  }

  const refresh = items.length > 1 ? cmpExplorer(host,kind,items) : () => {};
  host.insertAdjacentHTML("beforeend", `<div id="cmpErrors" role="status" hidden></div>
      <div class="card cmp-scroll" tabindex="0" aria-label="Karşılaştırma tablosu"><table class="cmp-table" style="--n:${items.length}"><thead><tr><th scope="col"><span class="sr-only">Ölçü</span></th>${items.map((x,i) => `<th scope="col" style="--series:${cmpColors[i]}"><a href="${esc(x.href)}">${x.mark}<span><b>${esc(x.name)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span></a></th>`).join("")}</tr></thead>
      ${C.groups.map(([title, ic, rows, source]) => `<tbody><tr class="cmp-group"><th colspan="${items.length + 1}" scope="colgroup"><span>${icon(ic)}${esc(title)}${source ? `<small>${esc(source)}</small>` : ""}</span></th></tr></tbody>`).join("")}</table></div>
      <p class="faint cmp-foot">“—” veri bulunamadığını, “…” verinin yüklendiğini gösterir. Fark filtresi en az iki farklı bilinen değeri olan satırları gösterir.${kind === "uni" ? " YÖK raporu her göstergede yalnız ilk 20 üniversiteyi yayımlar; seçilenlerin hiçbirinin girmediği göstergeler gizlenir." : ""}</p>`);
  const bodies = $$(".cmp-table tbody",host);
  const draw = () => {
    if (!here()) return;
    C.groups.forEach(([,,rows],i) => {
      rows.forEach((row,j) => {
        const old = bodies[i].rows[j+1], html = cmpRow(kind,items,row);
        if (!old) bodies[i].insertAdjacentHTML("beforeend",html);
        else if (old.rendered !== html) old.outerHTML = html;
        bodies[i].rows[j+1].rendered = html;
      });
    });
    const errors = $("#cmpErrors",host);
    const failed = items.flatMap(x=>C.parts.filter(part=>CMP_CACHE.get(`${kind}:${x.id}:${part}`)?.error).map(part=>[x,part]));
    errors.hidden = !failed.length;
    if (failed.length) {
      errors.innerHTML = `<span>${failed.length} veri isteği tamamlanamadı.</span> <button class="btn sm" type="button">Yeniden dene</button>`;
      $("button",errors).onclick = () => { failed.forEach(([x,part])=>requestPart(x,part)); draw(); };
    }
    refresh();
  };
  let frame = 0;
  const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); };
  function requestPart(x,part) {
    const key = `${kind}:${x.id}:${part}`, old = CMP_CACHE.get(key);
    if (old && !old.error && kind !== "kisi") return; // a profile may have been refreshed since: always read again
    CMP_CACHE.delete(key);
    api(`/api/compare/${kind}/${encodeURIComponent(x.api)}?part=${part}`, { quiet: true })
      .then((d) => CMP_CACHE.set(key, d), (e) => CMP_CACHE.set(key, { error: e.message || "hata" })).then(later);
  }
  for (const x of items) for (const part of C.parts) requestPart(x,part);
  draw();
}
