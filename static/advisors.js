/* Akademik İz — Öğrenci Danışmanı ve Meslek Danışmanı. İkisi de wizard.js motorunu kullanır; karar ağaçları aşağıda VERİ
 * olarak durur. Adımlar ağ beklemez (veri arkadan gelir, gelince motor yenilenir); tarama yalnız seçilen yaprak için başlar.
 * Durum adrestedir: #/universite/<id>?v=student&a=P1:…&a=K1:C … (app.js: uniHash / syncUniversityFromHash).
 */
"use strict";
const ADV = { student: null, career: null };
const advWord = (text, terms) => { const t = ` ${fold(text)} `; return terms.some((w) => t.includes(` ${w} `)); };  // katlanmış metinde tam kelime / tam öbek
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
  A3: { label: "Çift anadal (ÇAP)", section: "double_major", scope: UNI_WIDE, terms: ["cift anadal", "cift ana dal", "cap", "double major"] },
  A4: { label: "Yandal", section: "double_major", scope: UNI_WIDE, terms: ["yandal", "yan dal", "minor"] },
  B1: { label: "Erasmus ve değişim programları", section: "erasmus", scope: UNI_WIDE },
  B2: { label: "Work and Travel", section: "work_travel", scope: UNI_WIDE },
  C2: { label: "Öğrenci toplulukları", section: "clubs", scope: UNI_WIDE },
  C3: { label: "Yerleşke, ulaşım ve olanaklar", section: "campus", scope: UNI_WIDE },  // tek tarama, süzgeçsiz: harita, hatlar, adres, yurt hep birlikte
  D1: { label: "Öğrenim ücreti", section: "fees", scope: UNI_WIDE, terms: ["ucret", "ucreti", "ucretleri", "ucretler", "harc", "harci", "katki payi", "tuition", "fee", "fees", "odeme", "taksit"] },
  D2: { label: "Burslar ve indirimler", section: "fees", scope: UNI_WIDE, terms: ["burs", "bursu", "burslar", "burslari", "burslu", "indirim", "indirimi", "indirimler", "indirimli", "scholarship", "scholarships", "discount"] },
};
const STUDENT_CATS = [["A", "Derslerim ve akademik işler", "book", ["A1", "A3", "A4"]], ["B", "Uluslararası fırsatlar", "globe", ["B1", "B2"]],
  ["C", "Kampüs yaşamı", "building", ["C3", "C2"]], ["D", "Ücretler ve burslar", "briefcase", ["D1", "D2"]]];
const stuLeafLabel = (d, id) => id === "D1" ? ({ "vakıf": "Öğrenim ücreti", devlet: "Katkı payı ve harç" }[d.data?.type] || "Öğrenim ücreti ve katkı payı") : STUDENT_LEAVES[id].label;
const stuCatNode = ([key, , , leaves]) => ({
  question: "Hangi konu?",
  options: ({ d, answers }) => leaves.map((id) => {
    const leaf = STUDENT_LEAVES[id], saved = d.advManifest?.groups?.[leaf.section];
    if (leaf.dept && (answers.P2 === "-" || answers.P1 === "-")) return { value: id, label: stuLeafLabel(d, id), disabled: true, reason: "Bölüm seçilmedi; bu konu bölüme özgüdür." };
    if (!leaf.terms && saved?.cached && saved.item_count === 0) return { value: id, label: stuLeafLabel(d, id), disabled: true, force: "Yine de aç",
      reason: `Son taramada kurumun sitesinde bu konuda bilgi bulunamadı${saved.checked_at ? ` (${new Date(saved.checked_at * 1000).toLocaleDateString("tr-TR")})` : ""}.` };
    return { value: id, label: stuLeafLabel(d, id), sub: leaf.scope };
  }),
  next: (ctx, value) => value, chip: () => "",
});
const STUDENT_TREE = { start: "P1", nodes: {
  P1: { profile: true, question: "Fakülteniz ya da yüksekokulunuz?",
    options: ({ d }) => { const many = stuFaculties(d).length > 8; return stuFaculties(d).map((f) => ({ value: f.raw, label: f.name,
      group: !many ? "" : /meslek yuksekokul/.test(fold(f.name)) ? "Meslek yüksekokulları" : /yuksekokul/.test(fold(f.name)) ? "Yüksekokullar" : "Fakülteler" })); },
    empty: ({ d }) => d.data?.yok_error || "Fakülte listesi alınamadı. Fakülte seçmeden devam edebilirsiniz; üniversite geneli konular çalışır.",
    links: [{ label: "Fakülte seçmeden devam et", value: "-" }, { label: "Lisansüstü öğrencisi misiniz? Meslek Danışmanı'na geçin.", run: () => setUniversityAudience("career") }],
    chip: ({ d }, value) => value === "-" ? "Fakülte seçilmedi" : stuFaculty(d, value)?.name || value,
    next: "P2" },
  P2: { profile: true, question: "Bölümünüz?",
    skip: ({ d, answers }) => answers.P1 === "-" ? "-" : stuSingle(stuFaculty(d, answers.P1)?.name) || undefined,
    options: ({ d, answers }) => { const data = d.studentFaculties?.get(answers.P1); return data ? (data.departments || []).map((x) => ({ value: x.name, label: x.name })) : null; },
    empty: "Bu fakültenin bölüm listesi alınamadı.",
    links: [{ label: "Bölümüm listede yok", value: "-" }],
    chip: (ctx, value) => value === "-" ? "" : value,
    next: "K1" },
  K1: { question: "Ne hakkında bilgi almak istiyorsunuz?",
    options: ({ d }) => (d.data?.type === "vakıf" ? [3, 0, 1, 2] : [0, 1, 2, 3]).map((i) => STUDENT_CATS[i]).map(([key, label, ic]) => ({ value: key, label, icon: ic })),
    next: (ctx, value) => value },
  ...Object.fromEntries(STUDENT_CATS.map((c) => [c[0], stuCatNode(c)])),
  ...Object.fromEntries(Object.keys(STUDENT_LEAVES).map((id) => [id, { leaf: { id }, label: ({ d }) => stuLeafLabel(d, id), restart: { label: "Başka bir konu", to: "K1" } }])),
} };

function renderStudentAdvisor() {
  const d = S.uni, host = $("#studentView");
  if (!d || !host) return;
  studentState(d);
  if (!advisorAnswersFor(d, "student").length) {  // adreste yanıt yoksa hatırlanan profil: doğrudan konu sorusundan başlar
    try { const p = JSON.parse(localStorage.getItem(`advisor-profile:${d.id}`) || "null"); if (p?.P1) (d.advAnswers ||= {}).student = [["P1", p.P1], ...(p.P2 ? [["P2", p.P2]] : [])]; } catch { /* depolama yok */ }
  }
  const wiz = advMount("student", host, { tree: STUDENT_TREE, ctx: () => ({ d }), leaf: stuLeaf,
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
  el.innerHTML = `<p class="wz-meta">${advScope(def.scope)}${def.terms ? `<span class="faint">“${esc(STUDENT_SECTIONS_TITLE[def.section] || "")}” başlığındaki bulgulardan süzülür; tek tarama paylaşılır.</span>` : ""}</p><div data-wz-body></div>`;
  const body = $("[data-wz-body]", el);
  // Başka bir başlığın süren isteği iptal edilir; aynı başlıktan beslenen yapraklar (ör. Ulaşım ↔ Yerleşke) tek isteği paylaşır.
  const scoped = def.section === "courses", key = JSON.stringify([def.section, scoped ? faculty : "", scoped ? department : ""]);
  if (d.advFetch && d.advFetch.key !== key) d.advFetch.ctl.abort();
  if (!d.advFetch || d.advFetch.key !== key || d.advFetch.ctl.signal.aborted) d.advFetch = { key, ctl: new AbortController() };
  const node = document.createElement("section");  // her adımda yeni öğe: geç gelen eski yanıt buraya yazamaz
  node.dataset.studentSection = def.section; node.dataset.faculty = scoped ? faculty : ""; node.dataset.department = scoped ? department : "";
  node._svOpts = { instant: true, signal: d.advFetch.ctl.signal, otherLabel: "Bu başlıktaki diğer bilgiler",
    filter: def.terms ? (item) => advWord(`${item.title || ""} ${item.context_quote || ""} ${item.source_title || ""} ${item.period || ""} ${item.type === "fees" && item.evidence_kind === "table" ? "ucret" : ""}`, def.terms) : null };
  node.innerHTML = '<div class="student-content"></div>';
  body.replaceChildren(node);
  if (alive()) loadStudentSection(node, d);
}
const STUDENT_SECTIONS_TITLE = { campus: "Kampüs ve ulaşım", fees: "Ücretler ve burslar", double_major: "Çift anadal ve yandal" };

// =================================================================== MESLEK DANIŞMANI
const CAREER_LEVEL = { tezli_yl: "Tezli yüksek lisans", tezsiz_yl: "Tezsiz yüksek lisans", doktora: "Doktora", butunlesik_doktora: "Bütünleşik doktora",
  sanatta_yeterlik: "Sanatta yeterlik", sertifika: "Sertifika", bilinmiyor: "Düzey: belirtilmemiş" };
const CAREER_MODE = { orgun: "Örgün", uzaktan: "Uzaktan", ikinci_ogretim: "İkinci öğretim", bilinmiyor: "Öğretim şekli: belirtilmemiş" };
const CAREER_M1 = [["lisans", "Lisans mezunuyum"], ["tezli", "Tezli yüksek lisans mezunuyum"], ["tezsiz", "Tezsiz yüksek lisans mezunuyum"], ["doktora", "Doktora mezunuyum"]];
const CAREER_M2 = { akademi: "Akademisyen olmak", uzman: "Mesleğimde uzmanlaşmak", alan: "Alan değiştirmek", kisa: "Kısa bir eğitim ya da sertifika" };
// Hedef düzey tablosu (sabit): [eğitim durumu][hedef] → düzeyler + not. Tabloda satırı olmayan hedef o eğitim durumunda sorulmaz.
const SHORT = { levels: ["sertifika"], why: "kısa eğitim: sertifika, sürekli eğitim ve özel öğrenci seçenekleri" };
const CAREER_TARGET = {
  lisans: { akademi: { levels: ["tezli_yl"], why: "hedef akademisyenlik: tezli yüksek lisans programları", note: "Yol haritasında ikinci adım doktoradır." },
    uzman: { levels: ["tezsiz_yl", "tezli_yl"], why: "hedef uzmanlaşma: tezsiz ve tezli yüksek lisans programları" },
    alan: { levels: ["tezli_yl", "tezsiz_yl"], why: "hedef alan değiştirme: tezli ve tezsiz yüksek lisans programları", note: "Farklı alandan gelenlerden bilimsel hazırlık istenebilir; enstitüden doğrulayın." }, kisa: SHORT },
  tezli: { akademi: { levels: ["doktora"], why: "hedef akademisyenlik: doktora programları" },
    uzman: { levels: ["doktora", "tezsiz_yl", "sertifika"], why: "hedef uzmanlaşma: doktora, tezsiz yüksek lisans ve sertifika programları" },
    alan: { levels: ["tezli_yl", "tezsiz_yl"], why: "hedef alan değiştirme: yeni alanda tezli ve tezsiz yüksek lisans programları", note: "Farklı alandan gelenlerden bilimsel hazırlık istenebilir; enstitüden doğrulayın." }, kisa: SHORT },
  tezsiz: { akademi: { levels: ["tezli_yl"], why: "hedef akademisyenlik: tezli yüksek lisans programları", note: "Doktora başvurusunda çoğu programda tezli yüksek lisans aranır; enstitüden doğrulayın." },
    uzman: { levels: ["tezli_yl", "tezsiz_yl", "sertifika"], why: "hedef uzmanlaşma: tezli ve tezsiz yüksek lisans ile sertifika programları" },
    alan: { levels: ["tezli_yl", "tezsiz_yl"], why: "hedef alan değiştirme: tezli ve tezsiz yüksek lisans programları", note: "Farklı alandan gelenlerden bilimsel hazırlık istenebilir; enstitüden doğrulayın." }, kisa: SHORT },
  doktora: { kisa: { levels: ["sertifika"], why: "sertifika ve sürekli eğitim seçenekleri" } },
};
// Mezun olunan alandan geçişi çoğu programda kapalı olan alanlar (kart kapalı görünür, "Yine de göster" ile açılır).
const carClosed = (from, to) => to === "saglik" && from && from !== "saglik";
const carTarget = (a) => CAREER_TARGET[a.M1]?.[a.M2] || null;
const carIn = (c, group, sub) => (c?.programs || []).filter((p) => p.grup === group && (!sub || sub === "*" || p.alan === sub));
const CAREER_TREE = { start: "M1", nodes: {
  M1: { question: "Eğitim durumunuz?", options: CAREER_M1.map(([value, label]) => ({ value, label })), next: "M1b" },
  // Mezun olunan alan: program elemez; aranan alan farklıysa listede bilimsel hazırlık uyarısı çıkar, aynı alan üstte gösterilir.
  M1b: { question: ({ answers }) => `${({ lisans: "Lisansı", tezli: "Tezli yüksek lisansı", tezsiz: "Tezsiz yüksek lisansı", doktora: "Doktorayı" })[answers.M1] || "Son derecenizi"} hangi alanda tamamladınız?`,
    hint: "Bu yanıt programları elemez; farklı bir alana geçiyorsanız bilimsel hazırlık uyarısı gösterilir.",
    options: ({ d }) => !d.career ? null : (d.career.groups || []).map((g) => ({ value: g.key, label: g.label })),
    chip: ({ d }, value) => `Mezun: ${(d.career?.groups || []).find((g) => g.key === value)?.label || value}`, next: "M2" },
  M2: { question: "Hedefiniz?", skip: ({ answers }) => answers.M1 === "doktora" ? "kisa" : undefined,
    options: ({ answers }) => Object.keys(CAREER_TARGET[answers.M1] || {}).map((value) => ({ value, label: CAREER_M2[value] })), next: "M3" },
  M3: { question: "Hangi alanda program arıyorsunuz?", hint: "Yalnızca bu üniversitenin program listesinde karşılığı olan alanlar seçilebilir.",
    options: ({ d, answers }) => !d.career ? null : [...(d.career.groups || [])].sort((x, y) => (y.key === answers.M1b) - (x.key === answers.M1b)).map((g) => { const n = d.career.programs.filter((p) => p.grup === g.key).length;
      if (n && carClosed(answers.M1b, g.key)) return { value: g.key, label: g.label, disabled: true, force: "Yine de göster",
        reason: "Sağlık alanındaki lisansüstü programlar çoğunlukla yalnız sağlık alanı mezunlarını kabul eder." };
      return n ? { value: g.key, label: g.label, sub: `${g.key === answers.M1b ? "mezun olduğunuz alan · " : ""}${fmtNum(n)} program` } : { value: g.key, label: g.label, disabled: true, reason: "Program listesinde karşılığı yok." }; }),
    offTitle: "Şu an seçilemeyen alanlar",
    empty: ({ d }) => (d.career?.notes || []).join(" ") || "Program listesi bulunamadı.",
    next: "M3b" },
  M3b: { question: "Alt alan?", skip: ({ d, answers }) => d.career && new Set(carIn(d.career, answers.M3).map((p) => p.alan)).size > 6 ? undefined : "*",
    options: ({ d, answers }) => !d.career ? null : [{ value: "*", label: "Hepsi" }, ...[...new Set(carIn(d.career, answers.M3).map((p) => p.alan))].sort((x, y) => x.localeCompare(y, "tr")).map((x) => ({ value: x, label: x }))],
    chip: (ctx, value) => value === "*" ? "" : value, next: "M4" },
  M4: { question: "Çalışma durumunuz?", hint: "Bu yanıt programları elemez; yalnızca sıralamayı değiştirir.",
    options: [{ value: "tam", label: "Tam zamanlı çalışıyorum" }, { value: "yari", label: "Yarı zamanlı çalışıyorum" }, { value: "yok", label: "Çalışmıyorum" }], next: "LIST" },
  LIST: { leaf: { list: true }, label: "Programlar", siblings: false, next: "DETAIL", chip: () => "Program listesi" },
  DETAIL: { leaf: { detail: true }, label: ({ d, answers }) => d.career?.programs.find((p) => p.id === answers.LIST)?.ad || "Program", siblings: false, restart: { label: "Listeye dön", to: "LIST" } },
} };

function renderCareerAdvisor() {
  const d = S.uni, host = $("#careerView");
  if (!d || !host) return;
  const wiz = advMount("career", host, { tree: CAREER_TREE, ctx: () => ({ d }), leaf: carLeaf,
    notice: () => d.careerError || (d.career && !d.career.programs.length ? (d.career.notes || []).join(" ") : "") });
  // Hafif veri: katalog (model çağrısı yok). Kullanıcı ilk soruları okurken arkada yüklenir.
  if (!d.career && !d.careerPending) {
    d.careerPending = api(`/api/universities/${encodeURIComponent(d.id)}/career`, { quiet: true }).then((c) => { d.career = c; d.careerError = ""; })
      .catch((e) => { d.careerError = `Program listesi alınamadı: ${e.message || "bağlantı hatası"}`; d.career = { programs: [], groups: [], notes: [] }; })
      .finally(() => { d.careerPending = null; if (S.uni === d && ADV.career?.d === d && ADV.career.host.isConnected) ADV.career.wiz.sync(advisorAnswersFor(d, "career")); });  // açık yaprak (liste) da yeniden çizilir
  }
  return wiz;
}
const carBadges = (p) => `<span class="chip ${p.duzey === "bilinmiyor" ? "" : "blue"}">${esc(CAREER_LEVEL[p.duzey] || p.duzey)}</span><span class="chip ${p.ogretim === "bilinmiyor" ? "" : "teal"}">${esc(CAREER_MODE[p.ogretim] || p.ogretim)}</span>${p.dil === "en" ? `<span class="chip">İngilizce</span>` : p.dil === "tr" ? `<span class="chip">Türkçe</span>` : ""}`;
const carCard = (p) => `<button type="button" class="wz-prog" data-car-open="${esc(p.id)}"><b>${esc(p.ad)}</b><span class="chips">${carBadges(p)}</span>${p.enstitu ? `<small>${esc(p.enstitu)}</small>` : ""}</button>`;
function carLeaf(io) {
  const { el, leaf, ctx, choose } = io, d = ctx.d, a = ctx.answers;
  if (!d.career) { el.innerHTML = `<div class="loading-line" role="status"><span class="spinner"></span>Program listesi alınıyor…</div>${skeleton(4)}`; return; }
  if (leaf.detail) { carDetail(io, d.career.programs.find((p) => p.id === a.LIST)); return; }
  const target = carTarget(a), all = carIn(d.career, a.M3, a.M3b), M1 = Object.fromEntries(CAREER_M1)[a.M1] || "";
  const busy = a.M4 === "tam", rank = (p) => (busy ? (p.ogretim === "uzaktan" ? 0 : p.ogretim === "ikinci_ogretim" ? 1 : p.duzey === "tezsiz_yl" ? 2 : 3) : 0);
  const order = (list) => [...list].sort((x, y) => rank(x) - rank(y) || x.alan.localeCompare(y.alan, "tr"));
  const hit = order(all.filter((p) => target?.levels.includes(p.duzey))), unknown = order(all.filter((p) => p.duzey === "bilinmiyor"));
  const group = (title, list) => list.length ? `<h3 class="wz-group">${esc(title)} <span class="count">${fmtNum(list.length)}</span></h3><div class="wz-progs">${list.map(carCard).join("")}</div>` : "";
  let html = `<p class="wz-why">${esc(M1.replace(/yum$|yim$/, ""))}, ${esc(target?.why || "")}.</p>`
    + (target?.note ? `<p class="notice"><span>${esc(target.note)}</span></p>` : "")
    + (a.M1b && a.M1b !== a.M3 ? `<p class="notice"><span>Mezun olduğunuz alan (${esc((d.career.groups || []).find((g) => g.key === a.M1b)?.label || "")}) aradığınız alandan farklı: programlar farklı alandan gelenlerden bilimsel hazırlık isteyebilir ya da yalnız belirli bölüm mezunlarını kabul edebilir. Programın ayrıntısındaki koşullara bakın.</span></p>` : "")
    + (busy ? `<p class="faint">Tam zamanlı çalıştığınız için uzaktan, ikinci öğretim ve tezsiz programlar üstte. Öğretim şekli yazmayan programlar elenmedi.</p>` : "");
  if (hit.length) html += group("Hedef düzeydeki programlar", hit) + (unknown.length ? `<details class="student-links"><summary>Düzeyi adında yazmayan programlar (${fmtNum(unknown.length)})</summary><div class="wz-progs">${unknown.map(carCard).join("")}</div></details>` : "");
  else {
    const levels = target?.levels || [];
    html += `<p class="cv-none">Bu alanda hedef düzeyde program listede bulunamadı.</p>` + group("Düzeyi adında yazmayan programlar", unknown)
      + group("Aynı alanda diğer düzeyler", order(all.filter((p) => !levels.includes(p.duzey) && p.duzey !== "bilinmiyor")))
      + group("Aynı düzeyde tüm alanlar", order(d.career.programs.filter((p) => levels.includes(p.duzey) && p.grup !== a.M3)));
  }
  if (a.M2 === "kisa") html += `<h3 class="wz-group">Sürekli eğitim ve özel öğrenci</h3>` + ((d.career.ek || []).length
    ? `<div class="cv-list">${d.career.ek.map((x) => `<div class="cv-item"><b>${esc(x.ad)}</b><footer><a class="source-link" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${icon("external")}Kaynak</a><span class="faint">alındı: ${esc(x.alinma_tarihi)}</span></footer></div>`).join("")}</div>`
    : `<p class="cv-none">Bu bilgi sitede bulunamadı.</p>`);
  html += `<p class="faint wz-src">Kaynak: kurumun program listesi (${esc({ modul: "ders bilgi paketi", bilinen_sayfa: "enstitünün program sayfası", enstitu_sayfasi: "enstitü sayfaları", arama: "site araması" }[d.career.kaynak] || "—")}) · alındı: ${esc(d.career.built || "")}. Koşul, ücret ve tarihler programın ayrıntısında, kaynağıyla gösterilir.</p>`;
  el.innerHTML = html; hydrateIcons(el);
  el.onclick = (e) => { const b = e.target.closest("[data-car-open]"); if (b) choose(b.dataset.carOpen); };
}
const CAREER_ROWS = [["ogretim_sekli", "Öğretim şekli"], ["tezli_mi", "Tez"], ["son_basvuru", "Başvuru tarihi", true], ["kontenjan", "Kontenjan", true], ["ucret", "Ücret", true],
  ["ales_sarti", "ALES"], ["dil_sarti", "Dil şartı"], ["hazirlik", "Bilimsel hazırlık"]];
const carBlock = (title, scope, rows, note) => `<section class="wz-block"><h3>${esc(title)} ${advScope(scope)}</h3>${note ? `<p class="faint">${esc(note)}</p>` : ""}
  <dl class="wz-rows">${CAREER_ROWS.map(([k, label, verify]) => { const r = rows?.[k]; return `<div><dt>${label}</dt><dd>${r ? `${esc(r.deger)}${verify ? ` <em class="cv-verify">kaynağı doğrulayın</em>` : ""}
    <span class="wz-ev"><a class="source-link" href="${esc(safeUrl(r.kaynak_url))}" target="_blank" rel="noopener">${icon("external")}Kaynak</a><span class="faint">alındı: ${esc(r.alinma_tarihi)}</span></span>` : `<i class="faint">sitede bulunamadı</i>`}</dd></div>`; }).join("")}</dl></section>`;
async function carDetail({ el, ctx, alive }, p) {
  const d = ctx.d;
  if (!p) { el.innerHTML = `<p class="cv-none">Bu program listede bulunamadı.</p>`; return; }
  d.carFetch?.abort(); d.carFetch = new AbortController();  // başka programa geçilirse süren istek iptal edilir
  el.innerHTML = `<p class="wz-meta"><span class="chips">${carBadges(p)}</span>${p.enstitu ? `<span class="faint">${esc(p.enstitu)}</span>` : ""}</p><div data-car-body><div class="loading-line" role="status"><span class="spinner"></span>Programın sayfası okunuyor…</div>${skeleton(4)}</div>`;
  hydrateIcons(el);
  const body = $("[data-car-body]", el);
  try {
    const r = (d.carDetails ||= new Map()).get(p.id) || await api(`/api/universities/${encodeURIComponent(d.id)}/career/program?id=${encodeURIComponent(p.id)}`, { quiet: true, signal: d.carFetch.signal });
    d.carDetails.set(p.id, r);
    if (!alive() || !body.isConnected) return;  // geç gelen eski yanıt yazılmaz
    body.innerHTML = carBlock("Bu programa özgü", "Programa özgü", r.program.alanlar, r.program.not)
      + carBlock("Enstitü genel koşulları", "Enstitü geneli", r.enstitu_geneli.alanlar, (r.enstitu_geneli.kaynaklar || []).length ? `Okunan sayfalar: ${r.enstitu_geneli.kaynaklar.map((k) => k.ad).join(", ")}${r.enstitu_geneli.model ? " · boş kalan alanlar yapay zekâ ile sayfadan birebir alıntılanarak dolduruldu" : ""}` : "Enstitünün genel başvuru, ücret ya da takvim sayfası okunamadı.")
      + `<p class="faint wz-src"><a class="source-link" href="${esc(safeUrl(p.kaynak_url))}" target="_blank" rel="noopener">${icon("external")}Programın kaynak sayfası</a> alındı: ${esc(r.program.alinma_tarihi)}</p>`;
    hydrateIcons(body);
  } catch (e) { if (e.name !== "AbortError" && alive() && body.isConnected) body.innerHTML = `<p class="cv-none">Program ayrıntısı alınamadı: ${esc(e.message || "bağlantı hatası")}</p>`; }
}
