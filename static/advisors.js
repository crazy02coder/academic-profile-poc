/* Akademik İz — Öğrenci bakışı (wizard.js motoruyla karar ağacı) ve Meslek Danışmanı (bölüm seçimi + TÜİK verisi).
 * Durum adrestedir: #/universite/<id>?v=student&a=P1:…&a=K1:C … ve ?v=career&a=B:<bölüm> (app.js: uniHash / syncUniversityFromHash).
 */
"use strict";
const ADV = { student: null, career: null };
const advNavigate = (audience) => (answers) => { const next = uniHash(S.uni.id, audience, answers); if (next !== location.hash) location.hash = next; };
function advisorAnswersFor(d, audience) { return d?.advAnswers?.[audience] || []; }
function advisorSync(audience, answers) {
  const d = S.uni;
  if (!d) return;
  (d.advAnswers ||= {})[audience] = answers;
  if (!ADV[audience] || !ADV[audience].host.isConnected) (audience === "student" ? renderStudentAdvisor : renderCareerAdvisor)();
  else ADV[audience].wiz.sync(answers);
}
function advMount(audience, host, cfg) {
  const d = S.uni, answers = advisorAnswersFor(d, audience);
  host.innerHTML = `<div class="card card-pad wz" data-wz></div>`;
  const root = $("[data-wz]", host);
  ADV[audience] = { host: root, d, wiz: Wizard.create(root, { ...cfg, answers, navigate: advNavigate(audience) }) };
  return ADV[audience].wiz;
}
const advRefresh = (audience, d) => { if (S.uni === d && ADV[audience]?.d === d && ADV[audience].host.isConnected) ADV[audience].wiz.refresh(); };
const advScope = (label) => `<span class="chip wz-scope">${esc(label)}</span>`;

// =================================================================== ÖĞRENCİ DANIŞMANI
const SINGLE_PROGRAM = /^(tip|dis hekimligi|eczacilik|veteriner(?: hekimligi)?|hukuk)$/;  // student_view._single_program ile aynı
const stuFaculties = (d) => (d.data?.items || []).filter((f) => /fakulte|yuksekokul|konservatuvar/.test(fold(f.name)) && !/enstitu/.test(fold(f.name)));
const stuFaculty = (d, raw) => (d.data?.items || []).find((f) => f.raw === raw);
const stuSingle = (name) => { const base = String(name || "").replace(/\s*Fakültesi\s*$/i, ""); return SINGLE_PROGRAM.test(fold(base)) ? base : ""; };
// Bölüm listesi (yalnız liste isteği; tarama ve arka plan ön yüklemesi başlatmaz).
async function stuDepartments(d, faculty) {
  studentState(d);
  if (d.studentFaculties.has(faculty.raw)) return d.studentFaculties.get(faculty.raw);
  let pending = d.studentFacultyPending.get(faculty.raw);
  if (!pending) {
    pending = api(`/api/universities/${encodeURIComponent(d.id)}/departments?faculty=${encodeURIComponent(faculty.raw)}`, { quiet: true }).catch(() => siteDepartments(d, faculty.raw));
    d.studentFacultyPending.set(faculty.raw, pending);
  }
  try { const data = await pending; d.studentFaculties.set(faculty.raw, data); rememberUnitUrls(d, faculty.raw, data); return data; }
  finally { if (d.studentFacultyPending.get(faculty.raw) === pending) d.studentFacultyPending.delete(faculty.raw); }
}
// Yaprak = başlık (section) + isteğe bağlı bulgu süzgeci (başlık/bağlam metninde tam kelime). scope: kapsam etiketi.
const UNI_WIDE = "Üniversite geneli", OWN_DEPT = "Bölümünüze özgü";
const STUDENT_LEAVES = {
  A1: { label: "Ders planı ve ders içerikleri", section: "courses", dept: true, scope: OWN_DEPT },
  C2: { label: "Öğrenci toplulukları", section: "clubs", scope: UNI_WIDE },
  C3: { label: "Yerleşke, ulaşım ve olanaklar", section: "campus", scope: UNI_WIDE },  // tek tarama, süzgeçsiz: harita, hatlar, adres, yurt hep birlikte
};
const STUDENT_CATS = [["A", "Dersler", "book", ["A1"]], ["C", "Kampüs yaşamı", "building", ["C3", "C2"]]];
const stuLeafLabel = (d, id) => STUDENT_LEAVES[id].label;
const stuCatNode = ([key, , , leaves]) => ({
  question: "Kampüs yaşamında ne arıyorsunuz?",
  options: ({ d, answers }) => leaves.map((id) => {
    const leaf = STUDENT_LEAVES[id], saved = d.advManifest?.groups?.[leaf.section];
    if (leaf.dept && (answers.P2 === "-" || answers.P1 === "-")) return { value: id, label: stuLeafLabel(d, id), disabled: true, reason: "Bölüm seçilmedi; bu konu bölüme özgüdür." };
    if (saved?.cached && saved.item_count === 0) return { value: id, label: stuLeafLabel(d, id), disabled: true, force: "Yine de aç",
      reason: `Son taramada kurumun sitesinde bu konuda bilgi bulunamadı${saved.checked_at ? ` (${new Date(saved.checked_at * 1000).toLocaleDateString("tr-TR")})` : ""}.` };
    return { value: id, label: stuLeafLabel(d, id), sub: leaf.scope };
  }),
  next: (ctx, value) => value, chip: () => "",
});
const STUDENT_TREE = { start: "K1", nodes: {
  K1: { question: "Konu", default: "A", chip: () => "",
    options: STUDENT_CATS.map(([key, label, ic]) => ({ value: key, label, icon: ic, sub: key === "A" ? "Bölümünüze özgü" : "Üniversite geneli" })),
    next: (ctx, value) => value === "A" ? "P1" : value },
  P1: { profile: true, question: "Fakülteniz ya da yüksekokulunuz?",
    options: ({ d }) => { const many = stuFaculties(d).length > 8; return stuFaculties(d).map((f) => ({ value: f.raw, label: f.name,
      group: !many ? "" : /meslek yuksekokul/.test(fold(f.name)) ? "Meslek yüksekokulları" : /yuksekokul/.test(fold(f.name)) ? "Yüksekokullar" : "Fakülteler" })); },
    empty: ({ d }) => d.data?.yok_error || "Fakülte listesi alınamadı. Başka bir konu seçebilirsiniz; üniversite geneli konular fakülte gerektirmez.",
    chip: ({ d }, value) => stuFaculty(d, value)?.name || value,
    next: "P2" },
  P2: { profile: true, question: "Bölümünüz?",
    skip: ({ d, answers }) => stuSingle(stuFaculty(d, answers.P1)?.name) || undefined,
    options: ({ d, answers }) => { const data = d.studentFaculties?.get(answers.P1); return data ? (data.departments || []).map((x) => ({ value: x.name, label: x.name })) : null; },
    empty: "Bu fakültenin bölüm listesi alınamadı.",
    next: "A1" },
  ...Object.fromEntries(STUDENT_CATS.map((c) => [c[0], stuCatNode(c)])),
  ...Object.fromEntries(Object.keys(STUDENT_LEAVES).map((id) => [id, { leaf: { id }, label: ({ d }) => stuLeafLabel(d, id),
    ...(id === "A1" ? {} : { restart: { label: "Kampüste başka bir konu", to: "C" } }) }])),
} };

function renderStudentAdvisor() {
  const d = S.uni, host = $("#studentView");
  if (!d || !host) return;
  studentState(d);
  if (!advisorAnswersFor(d, "student").length) {  // adreste yanıt yoksa hatırlanan fakülte/bölüm: "Dersler" seçilince sorulmaz
    try { const p = JSON.parse(localStorage.getItem(`advisor-profile:${d.id}`) || "null"); if (p?.P1 && p.P1 !== "-") (d.advAnswers ||= {}).student = [["P1", p.P1], ...(p.P2 && p.P2 !== "-" ? [["P2", p.P2]] : [])]; } catch { /* depolama yok */ }
  }
  const wiz = advMount("student", host, { tree: STUDENT_TREE, ctx: () => ({ d }), leaf: stuLeaf, tabs: "K1",
    // "Dersler" sekmesine geçince hatırlanan fakülte/bölüm yeniden sorulmaz
    onTab: (value) => { let p = null; try { p = JSON.parse(localStorage.getItem(`advisor-profile:${d.id}`) || "null"); } catch { /* depolama yok */ }
      advNavigate("student")([["K1", value], ...(value === "A" && p?.P1 ? [["P1", p.P1], ...(p.P2 ? [["P2", p.P2]] : [])] : [])]); },
    notice: () => d.failed ? `Üniversite bilgisi alınamadı (${d.failed}). Fakülte gerektirmeyen konular yine çalışır.` : (!d.data?.items?.length && d.data?.yok_error) || "",
    onStep: (state) => {
      const a = state.ctx.answers;
      if (a.P1) { try { localStorage.setItem(`advisor-profile:${d.id}`, JSON.stringify({ P1: a.P1, P2: state.path.find((p) => p.id === "P2" && !p.auto)?.value || "" })); } catch { /* depolama yok */ } }
      const fac = a.P1 && a.P1 !== "-" && stuFaculty(d, a.P1);
      if (fac && !stuSingle(fac.name) && !d.studentFaculties.has(fac.raw)) stuDepartments(d, fac).catch(() => d.studentFaculties.set(fac.raw, { departments: [] })).then(() => advRefresh("student", d));
      // Kategori seçilince yalnız KAYITLI başlıklar belleğe alınır (background=true: tarama da arama da başlatmaz).
      const cat = STUDENT_CATS.find((c) => c[0] === a.K1);
      (cat ? cat[3] : []).forEach((id) => {
        const section = STUDENT_LEAVES[id].section, key = JSON.stringify([section, "", ""]);
        if (!section || section === "courses" || !d.advManifest?.groups?.[section]?.cached || d.studentResults.has(key) || d.studentPending.has(key)) return;
        api(`/api/universities/${encodeURIComponent(d.id)}/student?section=${section}&background=true`, { quiet: true }).then((data) => { if (!data.skipped && !d.studentResults.has(key)) d.studentResults.set(key, data); }).catch(() => {});
      });
    } });
  // Hafif veri: hangi başlık kayıtlı (disk okuması; tarama başlatmaz).
  if (!d.advManifest) api(`/api/universities/${encodeURIComponent(d.id)}/student`, { quiet: true }).then((m) => { d.advManifest = m; advRefresh("student", d); }).catch(() => {});
  return wiz;
}
function stuLeaf({ el, leaf, ctx, alive }) {
  const d = ctx.d, def = STUDENT_LEAVES[leaf.id], a = ctx.answers, faculty = a.P1 && a.P1 !== "-" ? a.P1 : "", department = a.P2 && a.P2 !== "-" ? a.P2 : "";
  el.innerHTML = `<p class="wz-meta">${advScope(def.scope)}</p><div data-wz-body></div>`;
  const body = $("[data-wz-body]", el);
  // Başka bir başlığın süren isteği iptal edilir; aynı başlıktan beslenen yapraklar (ör. Ulaşım ↔ Yerleşke) tek isteği paylaşır.
  const scoped = def.section === "courses", key = JSON.stringify([def.section, scoped ? faculty : "", scoped ? department : ""]);
  if (d.advFetch && d.advFetch.key !== key) d.advFetch.ctl.abort();
  if (!d.advFetch || d.advFetch.key !== key || d.advFetch.ctl.signal.aborted) d.advFetch = { key, ctl: new AbortController() };
  const node = document.createElement("section");  // her adımda yeni öğe: geç gelen eski yanıt buraya yazamaz
  node.dataset.studentSection = def.section; node.dataset.faculty = scoped ? faculty : ""; node.dataset.department = scoped ? department : "";
  node._svOpts = { instant: true, signal: d.advFetch.ctl.signal };
  node.innerHTML = '<div class="student-content"></div>';
  body.replaceChildren(node);
  if (alive()) loadStudentSection(node, d);
}

// =================================================================== MESLEK DANIŞMANI
// Bölüm seçilir; Türkiye geneli mezun istihdamı (TÜİK, 2022–2025) ve üniversitenin ilk iş bulma süresi (YÖK) tek ekranda. Veri hazır veri
// dosyasından gelir (/api/career-outlook). Seçim adreste durur (#/universite/<id>?v=career&a=B:<bölüm>).
const OUTLOOK = { data: null, pending: null, error: "" };
const KAZANC = ["Çok düşük", "Düşük", "Orta", "Yüksek", "Çok yüksek"];
const outNum = (v, digits = 1) => v == null ? "—" : Number(v).toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const outLast = (o) => ["2025", "2024", "2023", "2022"].map((y) => [y, o?.[y]]).find(([, v]) => v != null) || ["", null];
function outlookLoad() {
  if (OUTLOOK.data || OUTLOOK.pending) return;
  OUTLOOK.pending = api("/api/career-outlook", { quiet: true }).then((x) => { OUTLOOK.data = x; })
    .catch((e) => { OUTLOOK.error = e.message || "bağlantı hatası"; }).finally(() => { OUTLOOK.pending = null; if (S.uni) renderCareerAdvisor(); });
}
// Bu üniversitedeki lisans programları (YÖK Atlas) → veri setindeki bölüm adları ("(İngilizce)" gibi ekler atılır).
function outlookLocal(d, deps) {
  const names = new Set((d.atlas?.programs || []).filter((p) => p.level === "Lisans").map((p) => fold(String(p.name).replace(/\(.*?\)/g, "")).trim()));
  return deps.filter((x) => names.has(fold(x.bolum)));
}
function renderCareerAdvisor() {
  const d = S.uni, host = $("#careerView");
  if (!d || !host) return;
  ADV.career = { host, d, wiz: { sync: () => renderCareerAdvisor(), refresh: () => renderCareerAdvisor() } };  // adres değişince yeniden çizilir
  if (!OUTLOOK.data) {
    host.innerHTML = `<div class="card card-pad out">${OUTLOOK.error ? `<p class="cv-none">Meslek verisi alınamadı: ${esc(OUTLOOK.error)}</p>` : skeleton(4)}</div>`;
    outlookLoad();
    return;
  }
  if (!d.atlas && !d.outAtlas) {  // "bu üniversitede" önerileri için program listesi (Aday danışmanı ile aynı kayıt)
    d.outAtlas = api(`/api/universities/${encodeURIComponent(d.id)}/atlas`, { quiet: true }).then((a) => { d.atlas = a; }).catch(() => { d.atlas = { programs: [] }; })
      .finally(() => { if (S.uni === d && !host.hidden) renderCareerAdvisor(); });
  }
  const deps = OUTLOOK.data.departments || [], chosen = Object.fromEntries(advisorAnswersFor(d, "career")).B;
  const cur = deps.find((x) => x.bolum === chosen), local = outlookLocal(d, deps);
  host.innerHTML = `<div class="card card-pad out">
    <header class="out-head"><h2>Meslek Danışmanı</h2><p>Bir bölüm seçin: mezunlar hangi oranda ve ne kadar sürede iş buluyor, kazanç düzeyleri ne.</p></header>
    <div class="out-pick"><label class="sr-only" for="outQ">Bölüm ara</label>
      <div class="chat-bar out-search"><span class="chat-bar-ic" aria-hidden="true">${icon("search")}</span><input id="outQ" type="search" placeholder="Bölüm ara: ör. Bilgisayar mühendisliği" autocomplete="off"></div>
      <div class="out-sugg" data-out-sugg></div></div>
    <div data-out-body>${cur ? outlookCard(cur, deps, d) : `<p class="faint out-hint">${local.length ? "Bu üniversitedeki bölümlerden birini seçin ya da arayın." : "Bir bölüm arayın."}</p>`}</div></div>`;
  hydrateIcons(host);
  const sugg = $("[data-out-sugg]", host), input = $("#outQ", host);
  const chips = (list, title) => list.length ? `<span class="out-sugg-t">${esc(title)}</span>${list.map((x) => `<button type="button" class="chip${x.bolum === chosen ? " on" : ""}" data-out-pick="${esc(x.bolum)}">${esc(x.bolum)}</button>`).join("")}` : "";
  const draw = () => {
    const q = fold(input.value).trim();
    sugg.innerHTML = q ? (chips(deps.filter((x) => fold(`${x.bolum} ${x.en}`).includes(q)).slice(0, 12), "Sonuçlar") || `<span class="out-sugg-t">Eşleşen bölüm yok.</span>`)
      : chips(local.slice(0, 24), "Bu üniversitede");
  };
  draw();
  input.oninput = draw;
  sugg.onclick = (e) => { const b = e.target.closest("[data-out-pick]"); if (b) advNavigate("career")([["B", b.dataset.outPick]]); };
}
function outlookCard(x, deps, d) {
  const T = OUTLOOK.data.turkiye || {}, Y = OUTLOOK.data.kaynak?.yok || {};
  const uni = OUTLOOK.data.universiteler?.[fold(d?.data?.name)], [uYear, uSure] = outLast(uni?.sure);
  const [year, emp] = outLast(x.istihdam), [, sure] = outLast(x.sure), [, kaz] = outLast(x.kazanc);
  const tEmp = T.istihdam?.[year], tSure = T.sure?.[year];
  const ranked = deps.filter((y) => y.istihdam?.[year] != null).sort((a, b) => b.istihdam[year] - a.istihdam[year]), place = ranked.findIndex((y) => y.bolum === x.bolum) + 1;
  const dEmp = emp != null && tEmp != null ? emp - tEmp : null, dSure = sure != null && tSure != null ? sure - tSure : null, level = KAZANC.indexOf(kaz);
  const ys = ["2022", "2023", "2024", "2025"];
  const trendNote = (o, unit, better) => { const f = ys.find((y) => o?.[y] != null), l = outLast(o)[0]; if (!f || f === l) return "";
    const ch = o[l] - o[f]; return !ch ? `${f}'den bu yana değişmedi` : `${f}'den bu yana ${ch > 0 ? "+" : "−"}${outNum(Math.abs(ch))} ${unit} · ${(better(ch)) ? "iyileşti" : "kötüleşti"}`; };
  const summary = `${x.bolum} mezunlarının ${emp != null ? `%${outNum(emp)}'i kayıtlı bir işte çalışıyor` : "istihdam oranı yayımlanmamış"}${tEmp != null ? ` (lisans ortalaması %${outNum(tEmp)})` : ""}.`
    + `${sure != null ? ` İlk işe ortalama ${outNum(sure)} ayda giriyorlar.` : ""}${kaz ? ` Kazanç düzeyleri bölümler arasında “${kaz.toLocaleLowerCase("tr")}” grubunda.` : ""}`;
  return `<section class="out-card" aria-label="${esc(x.bolum)}">
    <div class="out-title"><h3>${esc(x.bolum)}</h3>${x.en ? `<span class="faint">${esc(x.en)}</span>` : ""}</div>
    <p class="out-summary">${esc(summary)}</p>
    <div class="out-kpis">
      <div class="out-kpi"><small>Kayıtlı istihdam</small><b>${emp == null ? "—" : `%${outNum(emp)}`}</b>
        ${dEmp == null ? "" : `<span class="${dEmp >= 0 ? "up" : "down"}">${dEmp >= 0 ? "▲" : "▼"} ortalamanın ${outNum(Math.abs(dEmp))} puan ${dEmp >= 0 ? "üstünde" : "altında"}</span>`}
        ${place ? `<em>${fmtNum(ranked.length)} bölüm içinde ${fmtNum(place)}. sırada</em>` : ""}</div>
      <div class="out-kpi"><small>İlk iş bulma süresi</small><b>${sure == null ? "—" : `${outNum(sure)} ay`}</b>
        ${dSure == null ? "" : `<span class="${dSure <= 0 ? "up" : "down"}">${dSure <= 0 ? "▲" : "▼"} ortalamadan ${outNum(Math.abs(dSure))} ay ${dSure <= 0 ? "kısa" : "uzun"}</span>`}</div>
      <div class="out-kpi"><small>Aylık kazanç grubu</small><b>${esc(kaz || "—")}</b>
        <span class="out-meter" role="img" aria-label="Beş kademeden ${level + 1}. kademe">${KAZANC.map((_, i) => `<i class="${i <= level ? "on" : ""}"></i>`).join("")}</span><em>5 kademeli TÜİK sınıflaması</em></div>
    </div>
    <div class="out-pair" aria-label="İlk iş bulma süresi: bölüm ve üniversite">
      <div><small>Bu bölüm · Türkiye geneli</small><b>${sure == null ? "—" : `${outNum(sure)} ay`}</b><em>TÜİK · 2015–2024 mezunları</em></div>
      <div><small>Bu üniversite · tüm lisans mezunları</small><b>${uSure == null ? "—" : `${outNum(uSure, 2)} ay`}</b>
        <em>${uni ? `<a href="${esc(uni.url)}" target="_blank" rel="noopener">YÖK</a> · ${uYear - 1}-${uYear} mezunları${Y.turkiye ? ` · Türkiye ${outNum(Y.turkiye, 2)} ay` : ""}` : "YÖK raporunda bu üniversite yok"}</em></div>
      <p class="faint">Yöntemler farklı: YÖK yalnız mezuniyet yılında işe girenleri sayar, TÜİK on yıllık mezunları. Rakamlar birbirinin yerine geçmez.</p>
    </div>
    <div class="aday-charts">${adayLine(ys.map((y) => ({ year: y, v: x.istihdam?.[y] })), { title: "Kayıtlı istihdam oranı (%)", digits: 1, num: outNum, note: trendNote(x.istihdam, "puan", (c) => c > 0) })}
      ${adayLine(ys.map((y) => ({ year: y, v: x.sure?.[y] })), { title: "İlk iş bulma süresi (ay)", digits: 1, invert: true, num: outNum, note: trendNote(x.sure, "ay", (c) => c < 0) })}</div>
    <p class="faint out-src">Kaynak: <a href="${esc(OUTLOOK.data.kaynak?.tuik?.url || "")}" target="_blank" rel="noopener">${esc(OUTLOOK.data.kaynak?.tuik?.ad || "TÜİK")}</a> (Türkiye geneli, üniversiteye özgü değil) · veri: ${esc(OUTLOOK.data.olusturma || "")}</p>
  </section>`;
}
