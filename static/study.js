// Literature review and thesis check. Uses the helpers of app.js (api, setView, esc, icon, openPaper…) and tools.js (finderDesk, finderStart).
const STUDY_LEVELS = { odev: "Ödev", yl: "Yüksek lisans", dr: "Doktora" };

// ------------------------------------------------------------------ shared: polling, section menu, Word file
async function studyPoll(url, active, onStage) {
  for (let misses = 0; active();) {
    let job;
    try { job = await api(url, { quiet: true }); misses = 0; }
    catch (e) { if (e.status === 404 || ++misses > 5) throw e; }
    if (!active()) return null;
    if (job?.state === "error") throw new Error(job.error || "İşlem tamamlanamadı.");
    if (job?.state === "done") return job.result;
    if (job) onStage(job.stage);
    await new Promise((done) => setTimeout(done, 1800));
  }
  return null;
}
const studySteps = (steps, stage) => {
  const at = steps.findIndex(([k]) => k === stage);
  return `<ol class="st-steps" role="status" aria-live="polite">${steps.map(([, label], i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}"><span aria-hidden="true">${i < at ? icon("check") : i === at ? `<i class="spinner"></i>` : i + 1}</span>${label}</li>`).join("")}</ol>`;
};
// One panel at a time, chosen in the left menu, or in a row of pills where the left side already holds the tools.
function studyPanels(host, rows, pills = false) {
  const nav = `<nav class="${pills ? "pill-nav" : "sn-nav"}" aria-label="Bölümler">${rows.map(([key, ic, label, n]) => `<button type="button" data-st-go="${key}" aria-pressed="false">${icon(ic)}<span>${label}</span>${n != null ? `<small>${fmtNum(n)}</small>` : ""}</button>`).join("")}</nav>`;
  host.innerHTML = pills ? `${nav}<div data-st-panel></div>` : `<div class="sn"><aside class="sn-side">${nav}</aside><div class="sn-main" data-st-panel></div></div>`;
  const panel = $("[data-st-panel]", host);
  let shown = "";
  const go = (key, scroll) => {
    const row = rows.find(([k]) => k === key) || rows[0];
    const at = rows.findIndex(([k]) => k === shown), dir = shown ? Math.sign(rows.indexOf(row) - at) : 0;
    shown = row[0];
    $$("nav > [data-st-go]", host).forEach((b) => b.setAttribute("aria-pressed", b.dataset.stGo === row[0]));
    if (pills) slideThumb($(".pill-nav", host));
    panel.innerHTML = "";
    row[4](panel);
    hydrateIcons(panel);
    slideIn(panel, dir);
    if (scroll) host.scrollIntoView({ block: "start", behavior: calmMotion() ? "auto" : "smooth" });
  };
  host.onclick = (e) => { const b = e.target.closest("[data-st-go]"); if (b) go(b.dataset.stGo, !b.closest("nav")); };
  go(rows[0][0]);
}
// blocks: { h: 1|2, text } for a heading, { text } for a paragraph, { text, hang: true } for a reference
function saveDocx(name, blocks) {
  const x = (v) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const para = ({ h, text, hang }) => `<w:p><w:pPr><w:spacing w:before="${h ? 280 : 0}" w:after="140" w:line="${h ? 240 : 360}" w:lineRule="auto"/>${hang ? `<w:ind w:left="567" w:hanging="567"/>` : ""}</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${h ? "<w:b/>" : ""}<w:sz w:val="${h === 1 ? 32 : h ? 26 : 24}"/></w:rPr><w:t xml:space="preserve">${x(text)}</w:t></w:r></w:p>`;
  const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
  const blob = zipStore([
    ["[Content_Types].xml", `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`],
    ["_rels/.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ["word/document.xml", `${head}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${blocks.map(para).join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ]);
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${name.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80)}.docx` });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ------------------------------------------------------------------ author-year citations (APA 7)
const nameParts = (full) => {
  const text = String(full || "").trim();
  if (text.includes(",")) { const [last, first = ""] = text.split(","); return [last.trim(), first.trim()]; }
  const words = text.split(/\s+/); let cut = words.length - 1;
  while (cut > 1 && /^(van|von|de|der|den|da|di|la|le|el|al|bin)$/i.test(words[cut - 1])) cut--;
  return [words.slice(cut).join(" "), words.slice(0, cut).join(" ")];
};
// Records written in capitals would shout in a sentence.
const calmName = (s) => s.length > 3 && s === s.toLocaleUpperCase("tr") ? s.toLocaleLowerCase("tr").replace(/(^|[\s-])(\S)/g, (_, a, b) => a + b.toLocaleUpperCase("tr")) : s;
const surname = (full) => calmName(nameParts(full)[0]);
const apaName = (full) => { const [last, first] = nameParts(full), initials = first.split(/[\s.-]+/).filter(Boolean).map((w) => `${w[0].toLocaleUpperCase("tr")}.`).join(" "); return [calmName(last), initials].filter(Boolean).join(", "); };
// Some records carry affiliation marks in the names ("Ladde*1") or the whole author list in one entry.
const authorsOf = (p) => (p.authors || []).flatMap((x) => /[*†‡§¶\d]/.test(x) ? String(x).split(/[,;]/) : [x]).map((x) => String(x || "").replace(/[*†‡§¶\d]+/g, " ").replace(/\s+/g, " ").trim()).filter((x) => /\p{L}{2}/u.test(x));
function citeLabels(papers) {
  const base = papers.map((p) => {
    const a = authorsOf(p);
    const who = !a.length ? `“${p.title.split(/\s+/).slice(0, 4).join(" ")}…”` : a.length === 1 ? surname(a[0]) : a.length === 2 ? `${surname(a[0])} ve ${surname(a[1])}` : `${surname(a[0])} vd.`;
    return [who, p.year || "t.y."];
  });
  const same = {};
  base.forEach((b) => { const k = b.join("|"); same[k] = (same[k] || 0) + 1; });
  const used = {};
  return base.map((b) => { const k = b.join("|"), n = used[k] = (used[k] || 0) + 1; return { who: b[0], year: b[1] + (same[k] > 1 ? String.fromCharCode(96 + n) : "") }; });
}
const apaRef = (p, label) => {
  const a = authorsOf(p).map(apaName), end = (s) => /[.?!]$/.test(s) ? s : `${s}.`;
  // Sources cut long author lists at 12, so the last name of a longer list is not known.
  const who = !a.length ? "" : a.length === 1 ? a[0] : a.length >= 12 ? `${a.join(", ")}, …` : `${a.slice(0, -1).join(", ")} ve ${a[a.length - 1]}`;
  return [who ? `${end(who)} (${label.year}). ${end(p.title)}` : `${end(p.title)} (${label.year}).`, p.venue ? end(p.venue) : "", p.doi ? `https://doi.org/${p.doi}` : p.url || ""].filter(Boolean).join(" ");
};

// ------------------------------------------------------------------ literature review
const LIT_STEPS = [["plan", "Arama sözleri hazırlanıyor"], ["search", "Kaynaklar taranıyor"], ["choose", "Konuya uyan yayınlar seçiliyor"], ["write", "Özetler okunup metin yazılıyor"]];
const litRecents = () => { try { return JSON.parse(localStorage.getItem("lit-recents")) || []; } catch { return []; } };
const litHash = (r) => `#/literatur?q=${encodeURIComponent(r.q)}&level=${r.level}${r.since ? `&since=${r.since}` : ""}`;

async function viewLiterature(params, refresh = false) {
  const q = (params.get("q") || "").trim(), level = STUDY_LEVELS[params.get("level")] ? params.get("level") : "yl", since = Number(params.get("since")) || 0, now = new Date().getFullYear();
  researchPage("literatur", "Literatür tara", "Sorunu yaz; yayınlar ve tezler bulunsun, özetleri okunup kaynaklı bir tarama metni çıkarılsın.", `<div class="st-page">${finderDesk("litForm", { label: "Neyi araştırıyorsun?", area: `<textarea id="litQ" rows="3" maxlength="500" placeholder="ör. Uzaktan çalışma, çalışanların iş-yaşam dengesini nasıl etkiliyor?">${esc(q || takeDraft())}</textarea>`,
      fields: `<label class="fd-field"><span>Ne için?</span><select id="litLevel" class="select">${Object.entries(STUDY_LEVELS).map(([k, l]) => `<option value="${k}" ${k === level ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="fd-field"><span>Yıllar</span><select id="litSince" class="select">${[[0, "Bütün yıllar"], [now - 5, "Son 5 yıl"], [now - 10, "Son 10 yıl"]].map(([v, l]) => `<option value="${v}" ${v === since ? "selected" : ""}>${l}</option>`).join("")}</select></label>`,
      button: `${icon("search")}Literatürü tara` })}<div id="litOut"></div></div>`);
  $("#litForm").onsubmit = (e) => {
    e.preventDefault(); const v = $("#litQ").value.trim();
    if (v.length < 5) { toast("Araştırma sorunu biraz daha uzun yaz."); return; }
    const hash = litHash({ q: v, level: $("#litLevel").value, since: Number($("#litSince").value) });
    if (location.hash === hash) viewLiterature(new URLSearchParams(hash.split("?")[1])); else location.hash = hash;
  };
  const out = $("#litOut"), hash = location.hash, active = () => out.isConnected && location.hash === hash;
  if (q.length < 5) {
    finderStart(out, $("#litQ"), ["Uzaktan çalışma iş-yaşam dengesini nasıl etkiliyor?", "Deprem sonrası hasar tespitinde derin öğrenme yöntemleri", "Tip 2 diyabette bağırsak mikrobiyotasının rolü"],
      ["Soru Türkçe ve İngilizce arama sözlerine çevrilir.", "Beş yayın kaynağı ve Ulusal Tez Merkezi taranır.", "Özetler okunur; her cümle dayandığı yayınla birlikte yazılır."]);
    const old = litRecents();
    if (old.length) out.insertAdjacentHTML("beforeend", `<section class="st-old"><h2>Önceki taramaların</h2><div class="tg-list">${old.map((r) => `<a class="tg-row" href="${esc(litHash(r))}"><span class="tg-no">${icon("clock")}</span><span class="tg-name"><b>${esc(r.q)}</b><small>${STUDY_LEVELS[r.level] || ""}${r.since ? `, ${r.since} ve sonrası` : ""}</small></span>${icon("chevron")}</a>`).join("")}</div></section>`);
    return;
  }
  out.innerHTML = `<div data-lit-steps>${studySteps(LIT_STEPS, "plan")}</div>${scanAnim("literature", q, "Bir iki dakika sürebilir")}`;
  let r;
  try {
    const job = await post("/api/literature", { q, level, since, refresh });
    r = await studyPoll(`/api/literature/${job.id}`, active, (stage) => { const box = $("[data-lit-steps]", out); if (box && box.dataset.at !== stage) { box.dataset.at = stage; box.innerHTML = studySteps(LIT_STEPS, stage); } });
  } catch (e) { if (active()) out.innerHTML = `<div class="notice err"><div>${esc(e.message)}</div></div>`; return; }
  if (!r || !active()) return;
  try { localStorage.setItem("lit-recents", JSON.stringify([{ q, level, since }, ...litRecents().filter((x) => x.q !== q || x.level !== level || x.since !== since)].slice(0, 8))); } catch { /* preference */ }
  drawLiterature(out, r, () => viewLiterature(params, true));
}

function drawLiterature(out, r, again) {
  const t = r.text, papers = r.papers, labels = citeLabels(papers);
  if (!papers.length) { out.innerHTML = `<div class="card">${emptyState("search", "Bu soruya uyan yayın bulunamadı", "Soruyu daha genel yaz ya da yıl sınırını kaldır.")}</div>`; hydrateIcons(out); return; }
  const all = [...t.intro, ...t.themes.flatMap((x) => x.sentences), ...t.debates, ...t.gaps];
  const cited = [...new Set(all.flatMap((s) => s.refs))].map((n) => ({ n, p: papers[n - 1], text: apaRef(papers[n - 1], labels[n - 1]) })).sort((a, b) => a.text.localeCompare(b.text, "tr"));
  const cite = (n) => `${labels[n - 1].who}, ${labels[n - 1].year}`;
  const plain = (rows) => rows.map((s) => `${s.text.replace(/[.\s]+$/, "")} (${s.refs.map(cite).join("; ")}).`).join(" ");
  const prose = (rows) => `<p>${rows.map((s) => `${esc(s.text.replace(/[.\s]+$/, ""))} <span class="st-cite">(${s.refs.map((n) => `<button type="button" data-lit-paper="${n}">${esc(cite(n))}</button>`).join("; ")})</span>.`).join(" ")}</p>`;
  const blocks = () => [{ h: 1, text: r.q }, ...(t.intro.length ? [{ text: plain(t.intro) }] : []), ...t.themes.flatMap((x) => [{ h: 2, text: x.title }, { text: plain(x.sentences) }]),
    ...(t.debates.length ? [{ h: 2, text: "Ayrışan bulgular" }, { text: plain(t.debates) }] : []), ...(t.gaps.length ? [{ h: 2, text: "Literatürdeki boşluklar" }, { text: plain(t.gaps) }] : []),
    { h: 1, text: "Kaynakça" }, ...cited.map((c) => ({ text: c.text, hang: true }))];
  const bar = `<div class="st-bar"><button class="btn sm primary" type="button" data-lit-word>${icon("download")}Word olarak indir</button><button class="btn sm" type="button" data-lit-copy>${icon("file")}Kopyala</button><button class="btn sm ghost" type="button" data-lit-again>${icon("refresh")}Yeniden tara</button></div>`;
  const review = (el) => {
    el.innerHTML = `<article class="card st-paper"><header><h2>${esc(r.q)}</h2><p>${fmtNum(r.found)} kayıt bulundu, ${fmtNum(papers.length)} tanesi konuya uydu, ${fmtNum(r.read)} yayının özeti okundu.</p>${bar}</header>
      ${prose(t.intro)}${t.themes.map((x) => `<h3>${esc(x.title)}</h3>${prose(x.sentences)}`).join("")}${t.debates.length ? `<h3>Ayrışan bulgular</h3>${prose(t.debates)}` : ""}
      <footer>${icon("info")}<p>Metin yayınların tamamından değil, özetlerinden yazıldı. Kullanmadan önce atıf yapılan yayını aç ve oku.${t.dropped ? ` Kaynağa dayanmayan ${fmtNum(t.dropped)} cümle çıkarıldı.` : ""}</p></footer></article>`;
  };
  const gaps = (el) => {
    el.innerHTML = `<article class="card st-paper"><header><h2>Literatürdeki boşluklar</h2><p>Okunan özetlere göre az çalışılmış ya da açık kalmış noktalar.</p></header>
      ${t.gaps.map((s) => prose([s])).join("")}${t.questions.length ? `<h3>Buradan çıkabilecek sorular</h3><ul class="st-asks">${t.questions.map((x) => `<li><span>${esc(x)}</span><a class="btn sm ghost" href="${esc(litHash({ q: x, level: r.level, since: r.since }))}">${icon("search")}Bunu tara</a></li>`).join("")}</ul>` : ""}
      <footer>${icon("info")}<p>Boşluk yalnız bulunan yayınlara göredir. Konu seçmeden önce danışmanınla konuş ve tez listesine bak.</p></footer></article>`;
  };
  const theses = (el) => {
    el.innerHTML = `<section class="card tg"><header class="tg-head"><div><h2>Yapılmış tezler</h2><p>${r.thesis_state === "ok" ? `Ulusal Tez Merkezi'nde adında “${esc(r.thesis_query)}” geçenler` : "Ulusal Tez Merkezi'ne şu an ulaşılamadı; biraz sonra yeniden tara."}</p></div><a class="btn sm" href="https://tez.yok.gov.tr/UlusalTezMerkezi/" target="_blank" rel="noopener">${icon("external")}Tez Merkezi</a></header>
      ${r.theses.length ? `<div class="tg-list">${r.theses.map((x) => `<${x.pdf ? `a href="${esc(safeUrl(x.pdf))}" target="_blank" rel="noopener"` : "div"} class="tg-row st-thesis"><span class="tg-no">${icon("cap")}</span><span class="tg-name"><b>${esc(x.title)}</b><small>${esc([x.author, x.year, x.type, x.university].filter(Boolean).join(", "))}</small></span>${x.pdf ? icon("external") : "<i></i>"}</${x.pdf ? "a" : "div"}>`).join("")}</div>`
        : r.thesis_state === "ok" ? `<p class="faint tg-empty">Bu adla kayıtlı tez görünmüyor.</p>` : ""}</section>`;
  };
  const refs = (el) => {
    el.innerHTML = `<article class="card st-paper"><header><h2>Kaynakça</h2><p>Metinde atıf yapılan ${fmtNum(cited.length)} yayın, APA 7 düzeninde. Cilt ve sayfa numaralarını yayının kendisinden ekle.</p>
      <div class="st-bar"><button class="btn sm" type="button" data-lit-copyrefs>${icon("file")}Kaynakçayı kopyala</button></div></header>
      <ol class="st-refs">${cited.map((c) => `<li><button type="button" data-lit-paper="${c.n}">${esc(c.text)}</button></li>`).join("")}</ol></article>`;
  };
  const list = (el) => {
    S.listMeta.literature = { file: `literatur ${r.q.slice(0, 60)}` };
    el.innerHTML = `<div class="src-status">${Object.entries(r.sources).map(([k, n]) => `<span class="chip ${n ? "teal" : "gold"}">${esc(k)}: ${n ? fmtNum(n) : "sonuç yok"}</span>`).join("")}</div><p class="faint st-words">Aranan sözler: ${r.queries.map(esc).join(", ")}</p><div data-lit-table></div>`;
    mountPublicationTable($("[data-lit-table]", el), "lit", "literature", papers, "rel");
  };
  const empty = !all.length;
  studyPanels(out, [...(empty ? [] : [["text", "book", "Tarama metni", null, review]]), ...(t.gaps.length ? [["gaps", "search", "Boşluklar", t.gaps.length, gaps]] : []), ["theses", "cap", "Yapılmış tezler", r.theses.length, theses],
    ...(cited.length ? [["refs", "layers", "Kaynakça", cited.length, refs]] : []), ["all", "grid", "Bütün yayınlar", papers.length, list]], true);
  if (empty) out.insertAdjacentHTML("afterbegin", `<div class="notice warn">${icon("info")}<div>${r.ai ? "Tarama metni yazılamadı: özeti olan yeterli yayın bulunamadı ya da yapay zekâ yanıt vermedi." : "Yapay zekâ kapalı olduğu için tarama metni yazılamadı."} Yayın ve tez listeleri aşağıda.</div></div>`);
  hydrateIcons(out);
  const nav = out.onclick;
  out.onclick = async (e) => {
    nav(e);
    const paper = e.target.closest("[data-lit-paper]");
    if (paper) { openPaper(reg(papers[+paper.dataset.litPaper - 1], {})); return; }
    if (e.target.closest("[data-lit-word]")) { saveDocx(`Literatür ${r.q}`, blocks()); return; }
    if (e.target.closest("[data-lit-again]")) { again(); return; }
    const copy = e.target.closest("[data-lit-copy],[data-lit-copyrefs]");
    if (!copy) return;
    const text = copy.hasAttribute("data-lit-copyrefs") ? cited.map((c) => c.text).join("\n") : blocks().map((b) => b.text).join("\n\n");
    try { await navigator.clipboard.writeText(text); toast("Kopyalandı."); } catch { toast("Tarayıcı kopyalamaya izin vermedi; Word olarak indirebilirsin."); }
  };
}

// ------------------------------------------------------------------ thesis check
const TZ_STEPS = [["read", "Belge okunuyor"], ["sources", "Kaynaklar aranıyor"], ["content", "İçerik inceleniyor"], ["finish", "Sonuç hazırlanıyor"]];
const TZ_GROUPS = [["bolumler", "layers", "Bölümler ve sayfalar"], ["dagilim", "scale", "Bölüm dağılımı"], ["kaynakca", "book", "Atıf ve kaynakça"], ["tablolar", "grid", "Tablo ve şekiller"], ["icerik", "file", "İçerik"], ["kilavuz", "check", "Okul kılavuzu"]];
const TZ_STATE = { miss: ["Düzelt", "x"], check: ["Bak", "info"], ok: ["Tamam", "check"] };
const tzSize = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;

async function viewThesis(params) {
  const id = params.get("id") || "";
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, id ? { label: "Tez kontrol", href: "#/tez-kontrol" } : { label: "Tez kontrol" }]);
  setView(`<div class="section-head"><div><h1>Tez kontrol</h1><p>Yüksek lisans ya da doktora tezini yükle; eksik bölümler, bölüm dağılımı, kaynakça ve içerik kontrol edilsin.</p></div></div><div class="st-page" id="tzOut"></div>`);
  const out = $("#tzOut"), hash = location.hash, active = () => out.isConnected && location.hash === hash;
  if (!id) { drawThesisForm(out); return; }
  const steps = (stage) => { out.innerHTML = `<div class="card st-wait">${studySteps(TZ_STEPS, stage)}<p>Uzun tezlerde birkaç dakika sürebilir. Bu sayfa açık kalsın.</p></div>`; hydrateIcons(out); };
  steps("read");
  let shown = "read", r;
  try { r = await studyPoll(`/api/thesis-check/${encodeURIComponent(id)}`, active, (stage) => { if (stage !== shown) { shown = stage; steps(stage); } }); }
  catch (e) { if (active()) { out.innerHTML = `<div class="card">${emptyState("file", "Kontrol sonucu yok", esc(e.message), `<a class="btn sm primary" href="#/tez-kontrol">Tezi yükle</a>`)}</div>`; hydrateIcons(out); } return; }
  if (r && active()) drawThesis(out, r, id);
}

function drawThesisForm(out) {
  out.innerHTML = `<form class="tz-form" id="tzForm">
      <label class="tz-drop" data-tz-drop><input type="file" accept=".pdf,.docx" data-tz-file><span class="tz-sheet" aria-hidden="true">${icon("file")}</span><b data-tz-name>Tezini buraya bırak ya da seç</b><small data-tz-info>PDF ya da Word (.docx), en çok 40 MB</small></label>
      <div class="tz-side"><fieldset><legend>Hangi tez?</legend><div class="tz-levels">${[["yl", "Yüksek lisans", "Yönteme hâkimiyet, soru ile bulgunun uyumu"], ["dr", "Doktora", "Bunlara ek olarak özgün katkı ve kuramsal derinlik"]].map(([k, l, s], i) => `<label><input type="radio" name="tzLevel" value="${k}" ${i ? "" : "checked"}><span><b>${l}</b><small>${s}</small></span></label>`).join("")}</div></fieldset>
        <label class="tz-guide"><input type="file" accept=".pdf,.docx" data-tz-guide><span>${icon("book")}</span><span><b data-tz-guide-name>Okulunun tez yazım kılavuzu</b><small>İsteğe bağlı. Eklersen biçim kuralları da karşılaştırılır.</small></span></label>
        <label class="tz-ai"><input type="checkbox" data-tz-ai checked><span><b>İçeriği yapay zekâ da okusun</b><small data-tz-provider>Açıkken tezin metni yapay zekâ hizmetine gönderilir. Kapatırsan yalnız sayılabilen kurallara bakılır.</small></span></label>
        <button class="btn primary" type="submit">${icon("search")}Tezi kontrol et</button></div></form>
    <section class="tz-what"><div><h2>Neye bakılır?</h2><ul><li>Olması gereken bölümler ve sayfalar</li><li>Bölümlerin uzunluğu ve birbirine oranı</li><li>Metindeki atıfların kaynakçayla eşleşmesi, geri çekilmiş yayınlar</li><li>Metinde anılmayan tablo ve şekiller</li><li>Amaç, yöntem, bulgu ve sonucun tutarlılığı</li></ul></div>
      <div><h2>Dosyana ne olur?</h2><p>Dosya diske kaydedilmez, kontrol bitince metni bellekten silinir. Sonuç iki saat açık kalır; istersen hemen silebilirsin. Kaynakça kayıtları doğrulama için Crossref'te aranır.</p><p>Bu bir intihal taraması değildir ve jüri ya da enstitü onayının yerine geçmez.</p></div></section>`;
  hydrateIcons(out);
  const form = $("#tzForm"), drop = $("[data-tz-drop]", form), file = $("[data-tz-file]", form), guide = $("[data-tz-guide]", form);
  let thesis = null;
  api("/api/thesis-check/info", { quiet: true }).then((d) => {
    if (!form.isConnected) return;
    if (d.provider) { $("[data-tz-provider]", form).textContent = `Açıkken tezin metni ${d.provider} hizmetine gönderilir. Kapatırsan yalnız sayılabilen kurallara bakılır.`; return; }
    const box = $("[data-tz-ai]", form); box.checked = false; box.disabled = true; $("[data-tz-provider]", form).textContent = "Ayarlar'da yapay zekâ anahtarı yok; yalnız sayılabilen kurallara bakılır.";
  }).catch(() => {});
  const fits = (f) => {
    if (!/\.(pdf|docx)$/i.test(f.name)) { toast("Yalnız PDF ya da .docx dosyası yüklenebilir."); return false; }
    if (f.size > 40e6) { toast("Dosya 40 MB'tan büyük; resimleri küçültüp yeniden kaydet."); return false; }
    return true;
  };
  const take = (f) => {
    if (!f || !fits(f)) return;
    thesis = f; drop.classList.add("has");
    $("[data-tz-name]", form).textContent = f.name; $("[data-tz-info]", form).textContent = `${tzSize(f.size)}. Değiştirmek için yeniden seç.`;
  };
  file.onchange = () => take(file.files[0]);
  guide.onchange = () => { const f = guide.files[0]; if (f && !fits(f)) guide.value = ""; $("[data-tz-guide-name]", form).textContent = guide.files[0]?.name || "Okulunun tez yazım kılavuzu"; };
  ["dragenter", "dragover"].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => take(e.dataTransfer.files[0]));
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!thesis) { toast("Önce tezini seç."); return; }
    const btn = $("[type=submit]", form), label = btn.innerHTML, send = (url, f) => api(url, { method: "POST", body: f, headers: { "Content-Type": "application/octet-stream" } });
    btn.disabled = true; btn.textContent = "Yükleniyor…";
    try {
      const g = guide.files[0] ? (await send(`/api/thesis-check/guide?name=${encodeURIComponent(guide.files[0].name)}`, guide.files[0])).id : "";
      const job = await send(`/api/thesis-check?name=${encodeURIComponent(thesis.name)}&level=${form.elements.tzLevel.value}&guide=${g}&ai=${$("[data-tz-ai]", form).checked}`, thesis);
      if (form.isConnected) location.hash = `#/tez-kontrol?id=${job.id}`;
    } catch (err) { toast(esc(err.message)); btn.disabled = false; btn.innerHTML = label; hydrateIcons(btn); }
  };
}

function drawThesis(out, r, id) {
  const count = (rows, s) => rows.filter((x) => x.status === s).length, all = Object.values(r.groups).flat();
  const page = (x) => x.page ? `${r.exact_pages ? "" : "yaklaşık "}${r.kind === "pdf" ? "PDF sayfası" : "sayfa"} ${x.page}` : "";
  const row = (x) => `<li class="tz-item ${x.status}"><span class="tz-state">${icon(TZ_STATE[x.status][1])}${TZ_STATE[x.status][0]}</span><div><b>${esc(x.title)}</b>${x.page ? `<small>${page(x)}</small>` : ""}${x.detail ? `<p>${esc(x.detail)}</p>` : ""}${x.quote ? `<blockquote>${esc(x.quote)}</blockquote>` : ""}${x.fix ? `<p class="tz-fix"><strong>Öneri:</strong> ${esc(x.fix)}</p>` : ""}</div></li>`;
  const rows = (items) => {
    const open = items.filter((x) => x.status !== "ok").sort((a, b) => (a.status !== "miss") - (b.status !== "miss")), fine = items.filter((x) => x.status === "ok");
    return `${open.length ? `<ul class="tz-list">${open.map(row).join("")}</ul>` : ""}${fine.length ? `<details class="tz-fine" ${open.length ? "" : "open"}><summary>Tamam olanlar <small>${fine.length}</small></summary><ul class="tz-list">${fine.map(row).join("")}</ul></details>` : ""}`;
  };
  const most = Math.max(1, ...r.chapters.map((c) => c.pages));
  const bars = r.chapters.length ? `<ol class="tz-bars">${r.chapters.map((c) => `<li><span>${esc(c.title)}</span><i aria-hidden="true"><b style="width:${Math.max(1.5, c.pages / most * 100)}%"></b></i><em>${fmtNum(c.pages)} sayfa <small>%${c.share}</small></em></li>`).join("")}</ol>` : "";
  const look = r.refs.lookup || {};
  const notes = {
    dagilim: () => `${bars}<p class="faint">Her bölümün eşit uzunlukta olması gibi genel bir kural yoktur. Okulunun kılavuzunda sayfa sınırı varsa o geçerlidir; buradaki notlar öneridir.</p>`,
    kaynakca: () => `<p class="tz-facts">${fmtNum(r.refs.count)} kaynak, metinde ${fmtNum(r.refs.cited)} farklı atıf bulundu.${look.asked ? ` Crossref'te aranan ${fmtNum(look.asked)} kaynaktan ${fmtNum(look.found)} tanesi bulundu.` : ""}${look.skipped ? ` ${fmtNum(look.skipped)} kaynak aranmadı.` : ""}${look.failed ? ` ${fmtNum(look.failed)} kaynak için yanıt alınamadı.` : ""}</p>`,
    icerik: () => r.ai ? `<p class="faint">Notları ${esc(r.ai_provider)} yazdı; alıntısı tezde bulunamayan notlar çıkarıldı.${r.ai_share < 100 ? ` Metnin %${r.ai_share} kadarı okunabildi.` : ""} Kabul edip etmemek sana ve danışmanına kalır.</p>` : `<p class="faint">${r.ai_wanted ? "Yapay zekâya ulaşılamadığı için içerik incelenmedi." : "Yapay zekâ incelemesi kapalıydı."}</p>`,
    kilavuz: () => r.guide ? `<p class="faint">${esc(r.guide_error || `Kurallar “${r.guide}” belgesinden alındı.`)}</p>` : `<p class="faint">Kılavuz yüklemedin. Biçim kurallarını da görmek için enstitünün kılavuzuyla yeniden kontrol et.</p>`,
  };
  const unknown = look.unknown?.length ? `<details class="tz-fine"><summary>Crossref'te bulunamayan kaynaklar <small>${look.unknown.length}</small></summary><p class="faint">Kitap, tez, rapor ve pek çok Türkçe dergi orada yer almaz; bu bir hata sayılmaz. Yine de var olduklarını kontrol et.</p><ul class="tz-plain">${look.unknown.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : "";
  const panel = (key, title) => (el) => { el.innerHTML = `<section class="card tz-panel"><h2>${title}</h2>${notes[key]?.() || ""}${rows(r.groups[key])}${key === "kaynakca" ? unknown : ""}</section>`; };
  const summary = (el) => {
    const miss = count(all, "miss"), check = count(all, "check"), first = all.filter((x) => x.status === "miss").slice(0, 6);
    el.innerHTML = `<section class="card tz-panel tz-sum"><header><div><h2>${miss ? `${fmtNum(miss)} yer düzeltilmeli` : "Düzeltilmesi gereken bir şey bulunmadı"}</h2><p>${esc(r.name)}. ${esc(r.level_label)}, ${r.exact_pages ? "" : "yaklaşık "}${fmtNum(r.pages)} sayfa, ${fmtNum(r.words)} kelime.${check ? ` ${fmtNum(check)} yere de kendin bak.` : ""}</p></div>
        <div class="st-bar"><button class="btn sm primary" type="button" data-tz-word>${icon("download")}Raporu indir</button><a class="btn sm" href="#/tez-kontrol">${icon("refresh")}Yeni kontrol</a><button class="btn sm ghost" type="button" data-tz-del>${icon("trash")}Sonucu sil</button></div></header>
      <div class="tz-tiles">${TZ_GROUPS.map(([k, ic, l]) => { const g = r.groups[k], m = count(g, "miss"), c = count(g, "check"); return `<button type="button" data-st-go="${k}" class="${m ? "miss" : c ? "check" : g.length ? "ok" : "none"}">${icon(ic)}<b>${l}</b><span>${m || c ? [m ? `${m} düzelt` : "", c ? `${c} bak` : ""].filter(Boolean).join(", ") : g.length ? "Tamam" : "Bakılmadı"}</span></button>`; }).join("")}</div>
      ${bars ? `<h3>Bölümlerin uzunluğu</h3>${bars}` : ""}${first.length ? `<h3>Önce bunlara bak</h3><ul class="tz-list">${first.map(row).join("")}</ul>` : ""}
      <p class="faint">Belge otomatik okunur ve yanılabilir; düzeltmeden önce işaretlenen yere kendin bak. İntihal taraması yapılmaz.</p></section>`;
  };
  studyPanels(out, [["ozet", "home", "Özet", null, summary], ...TZ_GROUPS.map(([k, ic, l]) => [k, ic, l, r.groups[k].filter((x) => x.status !== "ok").length || null, panel(k, l)])]);
  hydrateIcons(out);
  const nav = out.onclick;
  out.onclick = async (e) => {
    nav(e);
    if (e.target.closest("[data-tz-word]")) {
      saveDocx(`Tez kontrol raporu ${r.name.replace(/\.\w+$/, "")}`, [{ h: 1, text: `Tez kontrol raporu: ${r.name}` }, { text: `${r.level_label}, ${r.pages} sayfa, ${r.words} kelime. Otomatik kontrol; intihal taraması ya da resmî değerlendirme değildir.` },
        ...(r.chapters.length ? [{ h: 2, text: "Bölümlerin uzunluğu" }, ...r.chapters.map((c) => ({ text: `${c.title}: ${c.pages} sayfa (%${c.share})` }))] : []),
        ...TZ_GROUPS.flatMap(([k, , l]) => r.groups[k].length ? [{ h: 2, text: l }, ...r.groups[k].map((x) => ({ text: `[${TZ_STATE[x.status][0]}] ${x.title}${x.page ? ` (${page(x)})` : ""}${x.detail ? `. ${x.detail}` : ""}${x.quote ? ` Alıntı: “${x.quote}”` : ""}${x.fix ? ` Öneri: ${x.fix}` : ""}` }))] : [])]);
    } else if (e.target.closest("[data-tz-del]")) {
      try { await api(`/api/thesis-check/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Sonuç silindi."); location.hash = "#/tez-kontrol"; } catch (err) { toast(esc(err.message)); }
    }
  };
}

// ------------------------------------------------------------------ CV against a job posting
const CV_STATE = { var: ["Var", "check", "ok"], belirsiz: ["Belirsiz", "info", "check"], yok: ["Yok", "x", "miss"] };
let cvJob = null;  // the posting carried over from a firm page
const cvPosting = (x) => { cvJob = { title: [x.title, x.company].filter(Boolean).join(", "), text: x.description || "" }; };

function viewCv() {
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "CV karşılaştır" }]);
  setView(`<div class="section-head"><div><h1>CV karşılaştır</h1><p>CV'ni yükle, ilanı seç; hangi şartlar CV'nde var, hangileri eksik tek tek gör.</p></div></div><div class="st-page" id="cvOut">
    <form class="tz-form" id="cvForm">
      <label class="tz-drop" data-cv-drop><input type="file" accept=".pdf,.docx" data-cv-file aria-label="CV dosyası"><span class="tz-sheet" aria-hidden="true">${icon("cv")}</span><b data-cv-name>CV'ni buraya bırak ya da seç</b><small data-cv-info>PDF ya da Word (.docx), en çok 10 MB</small></label>
      <div class="tz-side"><label class="cv-field"><span>Adın soyadın</span><div class="input">${icon("user")}<input data-cv-person maxlength="120" autocomplete="name" required minlength="3"></div><small>Yalnız CV'nin içinden silmek için; yapay zekâya gönderilmez.</small></label>
        <div class="cv-job"><nav class="slide-tabs" aria-label="İlan nereden alınsın?"><button type="button" data-cv-from="text" aria-pressed="true">İlanı yapıştır</button><button type="button" data-cv-from="firm" aria-pressed="false">Firmadan seç</button></nav>
          <div data-cv-text><textarea data-cv-job rows="9" maxlength="14000" aria-label="İlan metni" placeholder="İlanın tamamını, özellikle aranan nitelikler bölümünü yapıştır"></textarea></div>
          <div data-cv-firm hidden><div class="cv-find"><div class="input">${icon("search")}<input type="search" data-cv-q maxlength="80" aria-label="Firma ara" placeholder="Firma adı, ör. HAVELSAN"></div><button class="btn" type="button" data-cv-search>Ara</button></div><div class="cv-list" data-cv-list role="status"></div></div></div>
        <button class="btn primary" type="submit">${icon("search")}Karşılaştır</button></div></form>
    <div data-cv-result aria-live="polite"></div>
    <section class="tz-what" data-cv-what><div><h2>Sonuçta ne görürsün?</h2><ul><li>Her şart için var, yok ya da belirsiz</li><li>CV'nde bunun geçtiği cümle</li><li>Eksik olan için ne öğrenebileceğin</li><li>CV'nde üstü kapalı kalmış, daha açık yazabileceğin işler</li></ul></div>
      <div><h2>CV'ne ne olur?</h2><p data-cv-provider>CV'n kaydedilmez. Adın, telefonun, e-postan ve adresin silindikten sonra kalan metin karşılaştırma için yapay zekâ hizmetine gider.</p><p>Uygunluk yüzdesi verilmez; işe alınıp alınmayacağını da söylemez.</p></div></section></div>`);
  const root = $("#cvOut"), form = $("#cvForm"), drop = $("[data-cv-drop]", form), file = $("[data-cv-file]", form), job = $("[data-cv-job]", form), list = $("[data-cv-list]", form), out = $("[data-cv-result]", root);
  let cv = null, picked = "", pickedText = "", find = 0;
  hydrateIcons(root);
  api("/api/thesis-check/info", { quiet: true }).then((d) => { const p = $("[data-cv-provider]", root); if (p && d.provider) p.textContent = p.textContent.replace("yapay zekâ hizmetine", `${d.provider} hizmetine`) + (/gemini/i.test(d.provider) ? " Google, ücretsiz anahtarla gönderilen metinleri ürünlerini geliştirmek için kullanabilir." : ""); }).catch(() => {});
  const from = (key) => {
    $$("[data-cv-from]", form).forEach((b) => b.setAttribute("aria-pressed", b.dataset.cvFrom === key));
    $("[data-cv-text]", form).hidden = key !== "text"; $("[data-cv-firm]", form).hidden = key !== "firm";
    slideThumb($(".cv-job .slide-tabs", form));
  };
  const use = (title, text) => { picked = title; pickedText = job.value = text.slice(0, 14000); from("text"); };
  from("text");
  if (cvJob) { use(cvJob.title, cvJob.text); cvJob = null; }
  $$("[data-cv-from]", form).forEach((b) => b.onclick = () => { from(b.dataset.cvFrom); if (b.dataset.cvFrom === "firm") $("[data-cv-q]", form).focus(); });
  const take = (f) => {
    if (!f) return;
    if (!/\.(pdf|docx)$/i.test(f.name)) { toast("Yalnız PDF ya da .docx dosyası yüklenebilir."); return; }
    if (f.size > 10e6) { toast("Dosya 10 MB'tan büyük; resimleri küçültüp yeniden kaydet."); return; }
    cv = f; drop.classList.add("has");
    $("[data-cv-name]", form).textContent = f.name; $("[data-cv-info]", form).textContent = `${tzSize(f.size)}. Değiştirmek için yeniden seç.`;
  };
  file.onchange = () => take(file.files[0]);
  ["dragenter", "dragover"].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => take(e.dataTransfer.files[0]));

  const row = (title, note, act) => { const b = document.createElement("button"); b.type = "button"; b.innerHTML = `<b>${esc(title)}</b>${note ? `<small>${esc(note)}</small>` : ""}`; b.onclick = act; return b; };
  const wait = (text) => { list.innerHTML = `<p class="loading-line"><span class="spinner"></span>${text}</p>`; };
  const say = (text) => { list.innerHTML = `<p class="faint">${esc(text)}</p>`; };
  const jobs = async (firm) => {
    const turn = ++find; wait(`${esc(firm.name)} ilanları alınıyor. Bir dakika sürebilir.`);
    try {
      const d = await api(`/api/firms/${encodeURIComponent(firm.id)}/jobs`, { quiet: true });
      if (turn !== find || !list.isConnected) return;
      const rows = (d.items || []).filter((x) => x.description);
      if (!rows.length) { say(d.error ? `${d.error}. İlan metnini yapıştırabilirsin.` : `${firm.name} için açıklaması okunabilen açık ilan yok. İlan metnini yapıştırabilirsin.`); return; }
      list.replaceChildren(...rows.map((x) => row(x.title, [x.location, x.posted ? new Date(x.posted).toLocaleDateString("tr-TR") : ""].filter(Boolean).join(", "), () => use([x.title, x.company || firm.name].join(", "), x.description))));
    } catch (e) { if (turn === find && list.isConnected) say(`${e.message} İlan metnini yapıştırabilirsin.`); }
  };
  const search = async () => {
    const q = $("[data-cv-q]", form).value.trim(), turn = ++find; if (q.length < 2) { say("Firma adından en az iki harf yaz."); return; }
    wait("Firmalar aranıyor.");
    try {
      const d = await api(`/api/firms?q=${encodeURIComponent(q)}`, { quiet: true });
      if (turn !== find || !list.isConnected) return;
      if (d.items?.length) list.replaceChildren(...d.items.slice(0, 12).map((f) => row(f.name, (f.cities || []).join(", "), () => jobs(f)))); else say("Bu adla firma bulunamadı. İlan metnini yapıştırabilirsin.");
    } catch (e) { if (turn === find && list.isConnected) say(e.message); }
  };
  $("[data-cv-search]", form).onclick = search;
  $("[data-cv-q]", form).onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); search(); } };

  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!cv) { toast("Önce CV'ni seç."); return; }
    if (job.value.trim().length < 60) { toast("İlan metnini yapıştır ya da bir firmanın ilanını seç."); return; }
    const btn = $("[type=submit]", form), label = btn.innerHTML;
    btn.disabled = true; btn.textContent = "Karşılaştırılıyor…";
    out.innerHTML = `<div class="card st-wait"><p class="loading-line"><span class="spinner"></span>CV okunuyor ve ilandaki şartlarla karşılaştırılıyor. Bir iki dakika sürebilir.</p></div>`;
    out.scrollIntoView({ block: "nearest", behavior: calmMotion() ? "auto" : "smooth" });
    try {
      const data = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(",")[1] || ""); r.onerror = () => reject(new Error("Dosya okunamadı; yeniden seç.")); r.readAsDataURL(cv); });
      const r = await api("/api/cv-match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: cv.name, data, person: $("[data-cv-person]", form).value.trim(), job: job.value, title: job.value === pickedText ? picked.slice(0, 200) : "" }) });
      if (!out.isConnected) return;
      $("[data-cv-what]", root).hidden = true;
      drawCv(out, r); out.scrollIntoView({ block: "start", behavior: calmMotion() ? "auto" : "smooth" });
    } catch (err) { if (out.isConnected) { out.innerHTML = `<div class="notice warn">${icon("info")}<div>${esc(err.message)}</div></div>`; hydrateIcons(out); } }
    btn.disabled = false; btn.innerHTML = label; hydrateIcons(btn);
  };
}

function drawCv(out, r) {
  const must = r.rows.filter((x) => x.must), plus = r.rows.filter((x) => !x.must), has = (rows) => rows.filter((x) => x.state === "var").length;
  const item = (x) => { const [label, ic, tone] = CV_STATE[x.state]; return `<li class="tz-item ${tone}"><span class="tz-state">${icon(ic)}${label}</span><div><b>${esc(x.need)}</b>${x.why ? `<p>${esc(x.why)}</p>` : ""}${x.cv ? `<small>CV'nde geçen yer</small><blockquote>${esc(x.cv)}</blockquote>` : ""}${x.advice ? `<p class="tz-fix"><strong>${x.advice_kind === "yaz" ? "Doğruysa CV'ne açık yaz:" : "Bunu öğren ya da tamamla:"}</strong> ${esc(x.advice)}</p>` : ""}<details class="cv-src"><summary>İlandaki ifade</summary><p>${esc(x.posting)}</p></details></div></li>`; };
  const group = (title, rows) => rows.length ? `<h3>${title}</h3><ul class="tz-list">${rows.map(item).join("")}</ul>` : "";
  const lead = must.length ? must : plus;
  out.innerHTML = `<section class="card tz-panel tz-sum cv-out"><header><div><h2>${fmtNum(lead.length)} ${must.length ? "şarttan" : "tercihten"} ${fmtNum(has(lead))} tanesi CV'nde var</h2><p>${r.title ? `${esc(r.title)}. ` : ""}${must.length && plus.length ? `Tercih sebebi sayılan ${fmtNum(plus.length)} maddeden ${fmtNum(has(plus))} tanesi de var. ` : ""}${r.count.belirsiz ? `${fmtNum(r.count.belirsiz)} madde belirsiz; onlara kendin bak.` : ""}</p></div>
      <div class="st-bar"><button class="btn sm primary" type="button" data-cv-word>${icon("download")}Sonucu indir</button></div></header>
    ${group("Aranan şartlar", must)}${group("Tercih sebebi olanlar", plus)}
    <p class="faint">Karşılaştırmayı ${esc(r.provider)} yaptı ve yanılabilir. CV'nde gösterilemeyen hiçbir şart "var" sayılmaz. Yapmadığın bir şeyi CV'ne yazma.</p></section>`;
  hydrateIcons(out);
  $("[data-cv-word]", out).onclick = () => saveDocx("CV karşılaştırma", [{ h: 1, text: "CV karşılaştırma" }, ...(r.title ? [{ text: r.title }] : []),
    ...[["Aranan şartlar", must], ["Tercih sebebi olanlar", plus]].flatMap(([t, rows]) => rows.length ? [{ h: 2, text: t }, ...rows.map((x) => ({ text: `[${CV_STATE[x.state][0]}] ${x.need}. ${x.why}${x.cv ? ` CV: “${x.cv}”` : ""}${x.advice ? ` Öneri: ${x.advice}` : ""}` }))] : [])]);
}
