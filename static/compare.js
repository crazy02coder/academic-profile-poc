// Karşılaştır sayfası: üniversite, akademisyen ya da firma; iki ve daha fazlası yan yana. app.js'in yardımcılarını kullanır.
// Seçim adreste durur (#/karsilastir?tur=uni&ids=a,b,c); rakamlar bölüm bölüm gelir (/api/compare/<tür>/<id>?part=…).
const CMP_MAX = 6;
const CMP_CACHE = new Map(); // "uni:id:part" → { values, notes } | { error }
let cmpUnis = null;

// Row: [key, label, options]. best: "max" | "min" marks the leader; rows without it are only information.
const CMP = {
  uni: {
    tab: "Üniversite", icon: "building", add: "Üniversite ekle", parts: ["genel", "atlas", "is", "patent", "proje", "teknofest"],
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
const cmpNum = (v, unit) => {
  const n = Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return unit === "%" ? `%${n}` : unit ? `${n} ${unit}` : n;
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
  const lead = o.best && !cells.some((c) => c.wait) && nums.length > 1 && new Set(nums).size > 1 ? (o.best === "min" ? Math.min(...nums) : top) : null;
  return `<tr><th scope="row"><span>${esc(label)}</span>${o.hint ? `<small>${esc(o.hint)}</small>` : o.best === "min" ? "<small>Düşük olan daha iyi</small>" : ""}</th>${cells.map((c) => {
    if (c.wait) return `<td><span class="skel cmp-skel"></span></td>`;
    const note = c.note ? `<small>${esc(c.note)}</small>` : "";
    if (c.value == null) return `<td class="cmp-none"><b>—</b>${note}</td>`;
    if (o.kind === "trend") return `<td>${cmpTrend(c.value, c.it.name)}</td>`;
    if (typeof c.value !== "number") return `<td><span class="cmp-text">${esc(c.value)}</span>${note}</td>`;
    const win = lead != null && c.value === lead;
    const plain = key === "first_year";
    return `<td class="${win ? "cmp-win" : ""}"><b>${plain ? c.value : cmpNum(c.value, o.unit)}</b>${win ? `<em>${icon("check")}En iyi</em>` : ""}
      ${plain ? "" : `<span class="cmp-bar" aria-hidden="true"><i style="width:${top ? Math.max(c.value ? 2 : 0, c.value / top * 100) : 0}%"></i></span>`}${note}</td>`;
  }).join("")}</tr>`;
}

async function viewCompare(params) {
  const kind = CMP[params.get("tur")] ? params.get("tur") : "uni", C = CMP[kind];
  const ids = [...new Set((params.get("ids") || "").split(",").filter(Boolean))].slice(0, CMP_MAX), hash = location.hash;
  const here = () => location.hash === hash && $("#cmp");
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Karşılaştır" }]);
  setView(`<div id="cmp"><div class="section-head"><div><h1>Karşılaştır</h1><p>Üniversiteleri, akademisyenleri ya da firmaları yan yana koyun. En az iki, en çok ${CMP_MAX} seçim.</p></div>
      <div class="t-seg" role="tablist">${Object.entries(CMP).map(([k, x]) => `<button type="button" role="tab" data-cmp-kind="${k}" aria-selected="${k === kind}">${x.tab}</button>`).join("")}</div></div>
    <div class="cmp-pick card" id="cmpPick"><div class="cmp-chips" id="cmpChips"></div>
      ${ids.length < CMP_MAX ? `<div class="cmp-find"><div class="input">${icon("search")}<input id="cmpQ" autocomplete="off" placeholder="${C.add}" aria-label="${C.add}" aria-controls="cmpList"></div><div class="cmp-list" id="cmpList" hidden></div></div>`
        : `<p class="muted">En çok ${CMP_MAX} seçim yapılabilir. Yenisini eklemek için birini çıkarın.</p>`}</div>
    <div id="cmpTable">${ids.length ? skeleton(4) : ""}</div></div>`);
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
      list.innerHTML = rows.map((x) => `<button type="button" data-cmp-add="${esc(x.id)}"><b>${esc(x.name)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</button>`).join("")
        || `<p class="muted">${kind === "kisi" ? `Yalnız profili çıkarılmış akademisyenler karşılaştırılır. <a href="#/akademisyenler?q=${encodeURIComponent(q.value.trim())}">Profilini çıkar</a>` : "Sonuç yok."}</p>`;
    };
    q.onfocus = find;
    q.oninput = () => { clearTimeout(timer); timer = setTimeout(find, 180); };
    q.onkeydown = (e) => {
      if (e.key === "Escape") { seq++; list.hidden = true; }
      if (e.key === "Enter") { e.preventDefault(); $("[data-cmp-add]", list)?.click(); }
      if (e.key === "ArrowDown") { e.preventDefault(); $("[data-cmp-add]", list)?.focus(); }
    };
    $("#cmp").addEventListener("click", (e) => {
      const add = e.target.closest("[data-cmp-add]");
      if (add) location.hash = cmpHash(kind, [...ids, add.dataset.cmpAdd]);
      else if (!e.target.closest(".cmp-find")) { seq++; list.hidden = true; }
    });
  }

  if (kind === "kisi" && !S.chats.length) await loadChats().catch(() => {});
  const items = (await Promise.all(ids.map((id) => cmpItem(kind, id).catch(() => null)))).filter(Boolean);
  if (!here()) return;
  $("#cmpChips").innerHTML = items.map((x) => `<span class="cmp-chip">${x.mark}<b>${esc(x.name)}</b><button type="button" class="icon-btn" data-cmp-del="${esc(x.id)}" aria-label="${esc(x.name)} seçimini çıkar">${icon("x")}</button></span>`).join("");
  $$("[data-cmp-del]").forEach((b) => b.onclick = () => { location.hash = cmpHash(kind, ids.filter((x) => x !== b.dataset.cmpDel)); });
  const host = $("#cmpTable");
  if (!items.length) { host.innerHTML = `<div class="card">${emptyState(C.icon, "Karşılaştırmak için seçin", "Yukarıdaki kutudan en az iki seçim yapın; rakamlar burada yan yana gelir.")}</div>`; return; }

  const draw = () => {
    if (!here()) return;
    const at = $(".cmp-scroll", host)?.scrollLeft || 0;
    host.innerHTML = `${items.length < 2 ? `<p class="muted cmp-more">Karşılaştırma için bir seçim daha ekleyin.</p>` : ""}
      <div class="card cmp-scroll" tabindex="0" aria-label="Karşılaştırma tablosu"><table class="cmp-table" style="--n:${items.length}"><thead><tr><th scope="col"><span class="sr-only">Ölçü</span></th>${items.map((x) => `<th scope="col"><a href="${esc(x.href)}">${x.mark}<span><b>${esc(x.name)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span></a></th>`).join("")}</tr></thead>
      ${C.groups.map(([title, ic, rows, source]) => `<tbody><tr class="cmp-group"><th colspan="${items.length + 1}" scope="colgroup"><span>${icon(ic)}${esc(title)}${source ? `<small>${esc(source)}</small>` : ""}</span></th></tr>${rows.map((r) => cmpRow(kind, items, r)).join("")}</tbody>`).join("")}</table></div>
      <p class="faint cmp-foot">"—" bilgi bulunamadı demektir, sıfır demek değildir; o satırda sıralamaya katılmaz.</p>`;
    $(".cmp-scroll", host).scrollLeft = at;
  };
  draw();
  let frame = 0;
  const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); };
  for (const x of items) for (const part of C.parts) {
    const key = `${kind}:${x.id}:${part}`, old = CMP_CACHE.get(key);
    if (old && !old.error && kind !== "kisi") continue; // a profile may have been refreshed since: always read again
    CMP_CACHE.delete(key);
    api(`/api/compare/${kind}/${encodeURIComponent(x.api)}?part=${part}`, { quiet: true })
      .then((d) => CMP_CACHE.set(key, d), (e) => CMP_CACHE.set(key, { error: e.message || "hata" })).then(later);
  }
  later();
}
