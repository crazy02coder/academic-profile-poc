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
  host.innerHTML = pills ? `${nav}<div class="rs-slide"><div data-st-panel></div></div>` : `<div class="sn"><aside class="sn-side">${nav}</aside><div class="rs-slide"><div class="sn-main" data-st-panel></div></div></div>`;
  let panel = $("[data-st-panel]", host);
  let shown = "";
  const go = (key, scroll) => {
    const row = rows.find(([k]) => k === key) || rows[0];
    const at = rows.findIndex(([k]) => k === shown), dir = shown ? Math.sign(rows.indexOf(row) - at) : 0;
    shown = row[0];
    $$("nav > [data-st-go]", host).forEach((b) => b.setAttribute("aria-pressed", b.dataset.stGo === row[0]));
    slideThumb($("nav", host));
    // The section on screen slides out while the chosen one slides in, as between the research tools.
    const old = panel, stage = old.parentElement, fresh = old.cloneNode(false);
    $$(":scope > [inert]", stage).forEach((el) => el.remove());
    old.before(fresh); panel = fresh;
    row[4](panel);
    hydrateIcons(panel);
    if (dir && !calmMotion()) {
      const time = { duration: 440, easing: SLIDE };
      old.inert = true; old.setAttribute("aria-hidden", "true"); old.removeAttribute("data-st-panel");
      $$("[id]", old).forEach((el) => el.removeAttribute("id"));
      Object.assign(old.style, { position: "absolute", left: 0, top: 0, width: "100%" });
      stage.classList.add("moving");
      old.animate([{ transform: "none", opacity: 1 }, { transform: `translateX(${-dir * 100}%)`, opacity: 0 }], { ...time, fill: "forwards" });
      fresh.animate([{ transform: `translateX(${dir * 100}%)`, opacity: .3 }, { transform: "none", opacity: 1 }], time);
      setTimeout(() => { old.remove(); if (!$(":scope > [inert]", stage)) stage.classList.remove("moving"); }, time.duration);
    } else old.remove();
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

// Two checks on one page. Both panes stay in the document, so a running check or a chosen file is not lost on a tab change.
async function viewThesis(params) {
  const tab = params.get("sekme") === "iz" ? "iz" : "yapi", ids = { yapi: params.get("id") || "", iz: params.get("iz") || "" };
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, ids[tab] ? { label: "Tez kontrol", href: "#/tez-kontrol" } : { label: "Tez kontrol" }]);
  setView(`<div class="section-head"><div><h1>Tez kontrol</h1><p>Yüksek lisans ya da doktora tezinin eksiklerini bul, yapay zekâ metnine benzeyen paragrafları gör.</p></div></div>
    <div class="tzt-bar" role="tablist" aria-label="Kontrol türü">${[["yapi", "filecheck", "Yapı kontrolü"], ["iz", "sparkle", "Yapay zekâ izi"]].map(([k, ic, l]) => `<button type="button" role="tab" id="tzt-${k}" aria-controls="tzp-${k}" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}" data-tzt="${k}">${icon(ic)}<span>${l}</span></button>`).join("")}</div>
    <div class="tzt-stage"><div class="st-page" id="tzp-yapi" role="tabpanel" aria-labelledby="tzt-yapi" ${tab === "yapi" ? "" : "hidden"}></div><div class="st-page" id="tzp-iz" role="tabpanel" aria-labelledby="tzt-iz" ${tab === "iz" ? "" : "hidden"}></div></div>`);
  const bar = $(".tzt-bar"), stage = $(".tzt-stage");
  hydrateIcons(bar);
  let now = tab;
  const open = (key) => {
    if (key === now) return;
    const old = $(`#tzp-${now}`), next = $(`#tzp-${key}`), forward = key === "iz";
    now = key;
    $$("[data-tzt]", bar).forEach((b) => { const on = b.dataset.tzt === key; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
    history.replaceState(history.state, "", thesisHash(ids, key));
    tzScan(stage, old, next, forward);
  };
  bar.onclick = (e) => { const b = e.target.closest("[data-tzt]"); if (b) open(b.dataset.tzt); };
  bar.onkeydown = (e) => { if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return; e.preventDefault(); open(now === "iz" ? "yapi" : "iz"); $(`[data-tzt="${now}"]`, bar).focus(); };
  thesisPane($("#tzp-yapi"), ids.yapi, { url: "/api/thesis-check/", steps: TZ_STEPS, first: "read", note: "Uzun tezlerde birkaç dakika sürebilir. Bu sayfa açık kalsın.", again: "#/tez-kontrol", form: (el) => drawThesisForm(el, ids), draw: drawThesis });
  thesisPane($("#tzp-iz"), ids.iz, { url: "/api/ai-trace/", steps: IZ_STEPS, first: "wait", art: izSheet("reading"), note: "Tezler sırayla incelenir. Bu sayfa açık kalsın.", again: "#/tez-kontrol?sekme=iz", form: (el) => drawTraceForm(el, ids), draw: drawTrace });
}
const thesisHash = (ids, tab) => {
  const q = new URLSearchParams(Object.entries({ id: ids.yapi, iz: ids.iz, sekme: tab === "iz" ? "iz" : "" }).filter(([, v]) => v)).toString();
  return `#/tez-kontrol${q ? `?${q}` : ""}`;
};

// A scanner line crosses the page; behind it the other pane appears.
function tzScan(stage, old, next, forward) {
  stage._end?.();
  next.hidden = false;
  if (calmMotion()) { old.hidden = true; return; }
  const line = document.createElement("i"), from = old.offsetHeight;
  line.className = "tzt-line"; line.setAttribute("aria-hidden", "true");
  old.classList.add("leaving"); old.inert = true;
  stage.append(line);
  const time = { duration: 720, easing: "cubic-bezier(.65,0,.25,1)", fill: "both" }, wide = stage.clientWidth, to = next.offsetHeight;
  const runs = [
    next.animate([{ clipPath: forward ? "inset(0 100% 0 0)" : "inset(0 0 0 100%)" }, { clipPath: "inset(0 0 0 0)" }], time),
    old.animate([{ clipPath: "inset(0 0 0 0)", opacity: 1 }, { clipPath: forward ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)", opacity: .35 }], time),
    line.animate([{ transform: `translateX(${forward ? 0 : wide}px)`, opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .9 }, { transform: `translateX(${forward ? wide : 0}px)`, opacity: 0 }], time),
    stage.animate([{ height: `${from}px` }, { height: `${to}px` }], time),
  ];
  const end = () => { if (stage._end !== end) return; stage._end = null; runs.forEach((a) => a.cancel()); line.remove(); old.classList.remove("leaving"); old.inert = false; old.hidden = true; };
  stage._end = end;
  runs[0].finished.then(end, () => {});
}

async function thesisPane(out, id, o) {
  if (!id) { o.form(out); return; }
  const steps = (stage) => { out.innerHTML = `<div class="card st-wait ${o.art ? "has-art" : ""}">${o.art || ""}<div>${studySteps(o.steps, stage)}<p>${o.note}</p></div></div>`; hydrateIcons(out); };
  steps(o.first);
  let shown = o.first, r;
  try { r = await studyPoll(`${o.url}${encodeURIComponent(id)}`, () => out.isConnected, (stage) => { if (stage !== shown) { shown = stage; steps(stage); } }); }
  catch (e) { if (out.isConnected) { out.innerHTML = `<div class="card">${emptyState("file", "Kontrol sonucu yok", esc(e.message), `<a class="btn sm primary" href="${o.again}">Tezi yükle</a>`)}</div>`; hydrateIcons(out); } return; }
  if (r && out.isConnected) o.draw(out, r, id);
}

// The drop area shared by both forms. Returns a function that gives the chosen file.
const tzFits = (f) => {
  if (!/\.(pdf|docx)$/i.test(f.name)) { toast("Yalnız PDF ya da .docx dosyası yüklenebilir."); return false; }
  if (f.size > 40e6) { toast("Dosya 40 MB'tan büyük; resimleri küçültüp yeniden kaydet."); return false; }
  return true;
};
function tzPicker(drop) {
  const file = $("input[type=file]", drop);
  let chosen = null;
  const take = (f) => {
    if (!f || !tzFits(f)) return;
    chosen = f; drop.classList.add("has");
    $("b", drop).textContent = f.name; $("small", drop).textContent = `${tzSize(f.size)}. Değiştirmek için yeniden seç.`;
  };
  file.onchange = () => take(file.files[0]);
  ["dragenter", "dragover"].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => take(e.dataTransfer.files[0]));
  return () => chosen;
}
const tzSend = (url, f) => api(url, { method: "POST", body: f, headers: { "Content-Type": "application/octet-stream" } });

function drawThesisForm(out, ids) {
  out.innerHTML = `<form class="tz-form" id="tzForm">
      <label class="tz-drop" data-tz-drop><input type="file" accept=".pdf,.docx" data-tz-file><span class="tz-sheet" aria-hidden="true">${icon("file")}</span><b data-tz-name>Tezini buraya bırak ya da seç</b><small data-tz-info>PDF ya da Word (.docx), en çok 40 MB</small></label>
      <div class="tz-side"><fieldset><legend>Hangi tez?</legend><div class="tz-levels">${[["yl", "Yüksek lisans", "Yönteme hâkimiyet, soru ile bulgunun uyumu"], ["dr", "Doktora", "Bunlara ek olarak özgün katkı ve kuramsal derinlik"]].map(([k, l, s], i) => `<label><input type="radio" name="tzLevel" value="${k}" ${i ? "" : "checked"}><span><b>${l}</b><small>${s}</small></span></label>`).join("")}</div></fieldset>
        <label class="tz-guide"><input type="file" accept=".pdf,.docx" data-tz-guide><span>${icon("book")}</span><span><b data-tz-guide-name>Okulunun tez yazım kılavuzu</b><small>İsteğe bağlı. Eklersen biçim kuralları da karşılaştırılır.</small></span></label>
        <label class="tz-ai"><input type="checkbox" data-tz-ai checked><span><b>İçeriği yapay zekâ da okusun</b><small data-tz-provider>Açıkken tezin metni yapay zekâ hizmetine gönderilir. Kapatırsan yalnız sayılabilen kurallara bakılır.</small></span></label>
        <button class="btn primary" type="submit">${icon("search")}Tezi kontrol et</button></div></form>
    <section class="tz-what"><div><h2>Neye bakılır?</h2><ul><li>Olması gereken bölümler ve sayfalar</li><li>Bölümlerin uzunluğu ve birbirine oranı</li><li>Metindeki atıfların kaynakçayla eşleşmesi, geri çekilmiş yayınlar</li><li>Metinde anılmayan tablo ve şekiller</li><li>Amaç, yöntem, bulgu ve sonucun tutarlılığı</li></ul></div>
      <div><h2>Dosyana ne olur?</h2><p>Dosya diske kaydedilmez, kontrol bitince metni bellekten silinir. Sonuç iki saat açık kalır; istersen hemen silebilirsin. Kaynakça kayıtları doğrulama için Crossref'te aranır.</p><p>Bu bir intihal taraması değildir ve jüri ya da enstitü onayının yerine geçmez.</p></div></section>`;
  hydrateIcons(out);
  const form = $("#tzForm"), drop = $("[data-tz-drop]", form), guide = $("[data-tz-guide]", form);
  const thesisFile = tzPicker(drop);
  api("/api/thesis-check/info", { quiet: true }).then((d) => {
    if (!form.isConnected) return;
    if (d.provider) { $("[data-tz-provider]", form).textContent = `Açıkken tezin metni ${d.provider} hizmetine gönderilir. Kapatırsan yalnız sayılabilen kurallara bakılır.`; return; }
    const box = $("[data-tz-ai]", form); box.checked = false; box.disabled = true; $("[data-tz-provider]", form).textContent = "Ayarlar'da yapay zekâ anahtarı yok; yalnız sayılabilen kurallara bakılır.";
  }).catch(() => {});
  guide.onchange = () => { const f = guide.files[0]; if (f && !tzFits(f)) guide.value = ""; $("[data-tz-guide-name]", form).textContent = guide.files[0]?.name || "Okulunun tez yazım kılavuzu"; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const thesis = thesisFile();
    if (!thesis) { toast("Önce tezini seç."); return; }
    const btn = $("[type=submit]", form), label = btn.innerHTML, send = tzSend;
    btn.disabled = true; btn.textContent = "Yükleniyor…";
    try {
      const g = guide.files[0] ? (await send(`/api/thesis-check/guide?name=${encodeURIComponent(guide.files[0].name)}`, guide.files[0])).id : "";
      const job = await send(`/api/thesis-check?name=${encodeURIComponent(thesis.name)}&level=${form.elements.tzLevel.value}&guide=${g}&ai=${$("[data-tz-ai]", form).checked}`, thesis);
      if (form.isConnected) location.hash = thesisHash({ ...ids, yapi: job.id }, "yapi");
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

// ------------------------------------------------------------------ wording that resembles a language model
const IZ_STEPS = [["wait", "Sıra bekleniyor"], ["read", "Paragraflar inceleniyor"]];
// A small page with two marked lines; a light runs down it while a thesis is being read.
const izSheet = (cls = "") => `<span class="tz-sheet tzi-scan ${cls}" aria-hidden="true"><i></i><i></i><i class="high"></i><i></i><i class="mid"></i><i></i><i></i><u></u></span>`;
const IZ_LEVEL = { high: "Belirgin iz", mid: "Belirsiz", low: "Düşük" };

function drawTraceForm(out, ids) {
  out.innerHTML = `<form class="tz-form" id="izForm">
      <label class="tz-drop" data-iz-drop><input type="file" accept=".pdf,.docx">${izSheet()}<b>Tezini buraya bırak ya da seç</b><small>PDF ya da Word (.docx), en çok 40 MB</small></label>
      <div class="tz-side tzi-side"><div><h2>Paragraf paragraf bakılır</h2><p>Tez 120-250 kelimelik parçalara ayrılır. Her parçanın dili, yapay zekâ metinlerine ne kadar benzediğine göre işaretlenir.</p>
          <ul class="tzi-key">${Object.entries({ high: "Yapay zekâ metnine açıkça benziyor", mid: "İki yöne de yorulabilir", low: "Belirgin bir benzerlik görülmedi" }).map(([k, t]) => `<li class="${k}"><i aria-hidden="true"></i><b>${IZ_LEVEL[k]}</b><span>${t}</span></li>`).join("")}</ul></div>
        <button class="btn primary" type="submit">${icon("search")}Tezi incele</button></div></form>
    <section class="tz-what"><div><h2>Ne kadar güvenilir?</h2><p>Tek başına kanıt değildir. İnsan yazısı da işaretlenebilir, yapay zekâ metni de gözden kaçabilir. Sonucu taslaklar, notlar ve yazarla konuşarak değerlendir.</p><p>Yalnız Türkçe metinde çalışır. İntihal taraması yapmaz.</p></div>
      <div><h2>Dosyana ne olur?</h2><p>İnceleme bu sunucuda yapılır; metin hiçbir yapay zekâ hizmetine gönderilmez ve diske yazılmaz. Sonucu metnin üstünde gösterebilmek için okunan metin iki saat bellekte durur, istersen hemen silebilirsin.</p></div></section>`;
  hydrateIcons(out);
  const form = $("#izForm"), chosen = tzPicker($("[data-iz-drop]", form));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const file = chosen();
    if (!file) { toast("Önce tezini seç."); return; }
    const btn = $("[type=submit]", form), label = btn.innerHTML;
    btn.disabled = true; btn.textContent = "Yükleniyor…";
    try {
      const job = await tzSend(`/api/ai-trace?name=${encodeURIComponent(file.name)}`, file);
      if (form.isConnected) location.hash = thesisHash({ ...ids, iz: job.id }, "iz");
    } catch (err) { toast(esc(err.message)); btn.disabled = false; btn.innerHTML = label; hydrateIcons(btn); }
  };
}

// The ring fills, the map lights up in reading order, markings are drawn when they come into view and the side strip follows the reader.
function izMotion(out, r) {
  if (!("IntersectionObserver" in window)) return;
  const bars = $$(".tzi-bars i", out), now = $(".tzi-now", out), rows = $$(".tzi-pass", out), at = (el) => Number(el.id.slice(3));
  const show = (i) => {
    const x = r.parts[i];
    bars.forEach((b, n) => b.classList.toggle("on", n === i));
    now.className = `tzi-now ${x.level}`;
    $("b", now).textContent = `%${x.percent}`; $("span", now).textContent = IZ_LEVEL[x.level]; $("small", now).textContent = x.chapter;
  };
  show(0);
  const spy = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) show(at(e.target)); }), { rootMargin: "-42% 0px -57% 0px" });
  rows.forEach((el) => spy.observe(el));
  out.classList.toggle("ink", !calmMotion());
  if (calmMotion()) return;
  const ring = $(".tzi-ring", out), label = $("b", ring), high = r.share.high, both = high + r.share.mid;
  const paint = (k) => { ring.style.setProperty("--a", `${high * k}%`); ring.style.setProperty("--b", `${both * k}%`); label.textContent = `%${Math.round(high * k)}`; };
  const fill = () => {
    const from = performance.now();
    const step = (t) => { const p = Math.min(1, Math.max(0, (t - from) / 1100)); paint(1 - (1 - p) ** 3); if (p < 1 && ring.isConnected) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const gap = Math.min(45, 1100 / r.parts.length);
  $$(".tzi-row button", out).forEach((b) => b.style.setProperty("--d", `${Math.round(300 + Number(b.dataset.izGo) * gap)}ms`));
  paint(0);
  const seen = new IntersectionObserver((list) => list.forEach((e) => {
    if (!e.isIntersecting) return;
    seen.unobserve(e.target);
    if (e.target === ring) { fill(); out.classList.add("lit"); } else e.target.classList.add("seen");
  }), { rootMargin: "0px 0px -18% 0px" });
  seen.observe(ring);
  rows.filter((el) => !el.classList.contains("low")).forEach((el) => seen.observe(el));
}

function drawTrace(out, r, id) {
  const place = (x, i) => r.paged ? `${r.exact_pages ? "" : "yaklaşık "}${r.kind === "pdf" ? "PDF sayfası" : "sayfa"} ${x.page}` : `${i + 1}. paragraf`;
  const count = (k) => r.parts.filter((x) => x.level === k).length, marked = r.parts.map((x, i) => [x, i]).filter(([x]) => x.level !== "low");
  const body = (x) => x.sentences.map((t, i) => x.marks.includes(i) ? `<mark>${esc(t)}</mark>` : esc(t)).join(" ");
  const pass = (x, i) => `<article class="tzi-pass ${x.level}" id="iz-${i}" tabindex="-1"><div><b>%${x.percent}</b><span>${IZ_LEVEL[x.level]}</span><small>${place(x, i)}</small></div><p>${body(x)}</p></article>`;
  out.innerHTML = `<section class="card tz-panel tz-sum"><header><div class="tzi-head"><div class="tzi-ring" role="img" aria-label="Belirgin iz yüzde ${r.share.high}, belirsiz yüzde ${r.share.mid}, düşük yüzde ${r.share.low}" style="--a:${r.share.high}%;--b:${r.share.high + r.share.mid}%"><b>%${r.share.high}</b></div>
        <div><h2>${r.share.high ? "Belirgin yapay zekâ izi" : "Belirgin yapay zekâ izi yok"}</h2><p>${esc(r.name)}. ${fmtNum(r.passages)} paragraf, ${fmtNum(r.words)} kelime incelendi.${r.foreign ? ` Türkçe olmayan ${fmtNum(r.foreign)} parça atlandı.` : ""}</p></div></div>
      <div class="st-bar"><button class="btn sm primary" type="button" data-iz-word>${icon("download")}Raporu indir</button><a class="btn sm" href="#/tez-kontrol?sekme=iz">${icon("refresh")}Yeni inceleme</a><button class="btn sm ghost" type="button" data-iz-del>${icon("trash")}Sonucu sil</button></div></header>
    <ul class="tzi-sums">${["high", "mid", "low"].map((k) => `<li class="${k}"><i aria-hidden="true"></i><b>%${r.share[k]}</b><span>${IZ_LEVEL[k]}</span><small>${fmtNum(count(k))} paragraf</small></li>`).join("")}</ul>
    <h3>Nerede?</h3><p class="faint">Her kutu bir paragraftır, içindeki sayı yapay zekâ metnine benzerlik yüzdesidir. Basınca metindeki yerine gider.</p>
    ${r.chapters.map((c) => `<div class="tzi-row"><span>${esc(c.title)}<small>${c.high ? `%${c.high} belirgin` : c.mid ? `%${c.mid} belirsiz` : "düşük"}</small></span><div>${r.parts.map((x, i) => x.chapter !== c.title ? "" : `<button type="button" class="${x.level}" data-iz-go="${i}" aria-label="Yüzde ${x.percent}, ${IZ_LEVEL[x.level]}, ${place(x, i)}">${x.percent}</button>`).join("")}</div></div>`).join("")}
    <p class="tzi-note">${icon("info")}<span><b>Bu sonuç tek başına kanıt değildir.</b> Denememizde insan yazısı her 100 paragraftan yaklaşık ${r.measured.false_high} tanesi yanlışlıkla “belirgin iz”, ${r.measured.false_any} tanesi en az “belirsiz” çıktı. Ayar eski makale metinleri ve Gemini yazılarıyla yapıldı; teknik rapor gibi başka türlerde yanılma payı daha yüksek olabilir, elle düzeltilmiş metin de gözden kaçabilir.</span></p></section>
  <section class="card tz-panel tzi-text" data-iz-text><header><div><h2>Metin</h2><p>Altı çizili cümleler, paragrafın yüzdesini en çok yükselten cümlelerdir.</p></div>${marked.length ? `<label class="tzi-only"><input type="checkbox" data-iz-only><span>Yalnız işaretlenenler</span></label>` : ""}</header>
    <div class="tzi-cols"><div>${r.chapters.map((c) => `<div class="tzi-chap ${c.high || c.mid ? "" : "low"}"><h3>${esc(c.title)}</h3>${r.parts.map((x, i) => x.chapter === c.title ? pass(x, i) : "").join("")}</div>`).join("")}</div>
      <aside class="tzi-rail" aria-hidden="true"><div class="tzi-now"><b></b><span></span><small></small></div><div class="tzi-bars">${r.parts.map((x, i) => `<i class="${x.level}" data-iz-go="${i}" style="flex-grow:${x.words}"></i>`).join("")}</div></aside></div></section>`;
  hydrateIcons(out);
  izMotion(out, r);
  const only = $("[data-iz-only]", out);
  if (only) only.onchange = () => $("[data-iz-text]", out).classList.toggle("only", only.checked);
  out.onclick = async (e) => {
    const cell = e.target.closest("[data-iz-go]");
    if (cell) {
      const row = $(`#iz-${cell.dataset.izGo}`), only = $("[data-iz-only]", out);
      if (only?.checked && row.classList.contains("low")) { only.checked = false; only.onchange(); }
      row.scrollIntoView({ behavior: calmMotion() ? "auto" : "smooth", block: "center" }); row.focus({ preventScroll: true });
      if (out.classList.contains("ink")) { row.classList.remove("seen"); void row.offsetWidth; row.classList.add("seen"); } // draw the marking again where the reader lands
    } else if (e.target.closest("[data-iz-word]")) {
      saveDocx(`Yapay zekâ izi raporu ${r.name.replace(/\.\w+$/, "")}`, [{ h: 1, text: `Yapay zekâ izi raporu: ${r.name}` }, { text: `${r.passages} paragraf, ${r.words} kelime. Belirgin iz %${r.share.high}, belirsiz %${r.share.mid}, düşük %${r.share.low}.` },
        { text: `Bu sonuç tek başına kanıt değildir. Denemede insan yazısı her 100 paragraftan yaklaşık ${r.measured.false_high} tanesi yanlışlıkla belirgin iz olarak işaretlendi.` }, { h: 2, text: "Bölümler" }, ...r.chapters.map((c) => ({ text: `${c.title}: belirgin %${c.high}, belirsiz %${c.mid}` })),
        ...(marked.length ? [{ h: 2, text: "İşaretlenen paragraflar" }, ...marked.map(([x, i]) => ({ text: `[%${x.percent}, ${IZ_LEVEL[x.level]}] ${x.chapter}, ${place(x, i)}: ${x.sentences.join(" ")}` }))] : [])]);
    } else if (e.target.closest("[data-iz-del]")) {
      try { await api(`/api/ai-trace/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Sonuç silindi."); location.hash = "#/tez-kontrol?sekme=iz"; } catch (err) { toast(esc(err.message)); }
    }
  };
}

// ------------------------------------------------------------------ CV against a job posting
const CV_STATE = { var: ["Var", "check", "ok"], belirsiz: ["Belirsiz", "info", "check"], yok: ["Yok", "x", "miss"] };

// Opened from a posting on a firm page: the posting is already known, only the CV is asked for.
function openCvMatch(x) {
  const title = [x.title, x.company].filter(Boolean).join(", ");
  openModal(`<div class="cv-modal"><div class="modal-heading"><span class="modal-emblem">${icon("cv")}</span><div><h2 id="cvTitle">CV'mi bu ilanla karşılaştır</h2><p class="muted">${esc(title)}</p></div></div>
    <form class="cv-form" id="cvForm">
      <label class="tz-drop" data-cv-drop><input type="file" accept=".pdf,.docx" data-cv-file aria-label="CV dosyası"><b data-cv-name>CV'ni buraya bırak ya da seç</b><small data-cv-info>PDF ya da Word (.docx), en çok 10 MB</small></label>
      <label class="cv-field"><span>Adın soyadın</span><div class="input">${icon("user")}<input data-cv-person maxlength="120" autocomplete="name" required minlength="3"></div><small>Yalnız CV'nin içinden silmek için; yapay zekâya gönderilmez.</small></label>
      <button class="btn primary" type="submit">${icon("search")}Karşılaştır</button>
      <p class="faint" data-cv-provider>CV'n kaydedilmez. Adın, telefonun, e-postan ve adresin silindikten sonra kalan metin yapay zekâ hizmetine gider.</p></form>
    <div data-cv-result aria-live="polite"></div></div>`);
  $(".modal-box").classList.add("modal-wide"); $(".modal-box").setAttribute("aria-labelledby", "cvTitle");
  const form = $("#cvForm"), drop = $("[data-cv-drop]", form), file = $("[data-cv-file]", form), out = $(".cv-modal [data-cv-result]");
  let cv = null;
  api("/api/thesis-check/info", { quiet: true }).then((d) => { const p = $("[data-cv-provider]", form); if (d.provider) p.textContent = p.textContent.replace("yapay zekâ hizmetine", `${d.provider} hizmetine`) + (/gemini/i.test(d.provider) ? " Google, ücretsiz anahtarla gönderilen metinleri ürünlerini geliştirmek için kullanabilir." : ""); }).catch(() => {});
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
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!cv) { toast("Önce CV'ni seç."); return; }
    const btn = $("[type=submit]", form);
    btn.disabled = true; form.hidden = true;
    const sheet = (label, rows) => `<div class="cm-sheet"><b>${label}</b>${rows.map((w) => `<i style="width:${w}%"></i>`).join("")}</div>`;
    out.innerHTML = `<div class="cm-wait" role="status"><div class="cm-desk" aria-hidden="true">${sheet("İlan", [88, 64, 78, 52, 70])}<span class="cm-link"><u></u><u></u><u></u></span>${sheet("CV", [58, 84, 66, 80, 46])}</div>
      <b>CV'n ilanla karşılaştırılıyor</b><p>İlandaki her şart CV'nde tek tek aranıyor. Bir iki dakika sürebilir, bu pencere açık kalsın.</p></div>`;
    try {
      const data = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(",")[1] || ""); r.onerror = () => reject(new Error("Dosya okunamadı; yeniden seç.")); r.readAsDataURL(cv); });
      const r = await api("/api/cv-match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: cv.name.slice(-200), data, person: $("[data-cv-person]", form).value.trim(), job: x.description.slice(0, 14000), title: title.slice(0, 200) }) });
      if (!out.isConnected) return;
      drawCv(out, r, () => { out.innerHTML = ""; form.hidden = false; });
    } catch (err) { if (out.isConnected) { form.hidden = false; out.innerHTML = `<div class="notice warn">${icon("info")}<div>${esc(err.message)}</div></div>`; hydrateIcons(out); } }
    btn.disabled = false;
  };
}

function drawCv(out, r, again) {
  const must = r.rows.filter((x) => x.must), plus = r.rows.filter((x) => !x.must), has = (rows) => rows.filter((x) => x.state === "var").length;
  const lead = must.length ? must : plus, n = lead.length, met = has(lead), word = must.length ? "şart" : "tercih", related = r.related || [];
  const head = n === 1 ? { var: `Aranan tek ${word} CV'nde var`, belirsiz: `Aranan tek ${word} için durum belirsiz`, yok: `Aranan tek ${word} CV'nde görünmüyor` }[lead[0].state]
    : met === n ? `Aranan ${fmtNum(n)} ${word}ın hepsi CV'nde var`.replace("tercihın", "tercihin") : `${fmtNum(n)} ${must.length ? "şarttan" : "tercihten"} ${fmtNum(met)} tanesi CV'nde var`;
  // One arc for each requirement, coloured by its state; the counts beside it say the same in words.
  const step = 100 / n, gap = n > 1 ? Math.min(2.2, step * .3) : 0;
  const ring = `<div class="cm-ring" aria-hidden="true"><svg viewBox="0 0 120 120">${lead.map((x, i) => `<circle class="${CV_STATE[x.state][2]}" cx="60" cy="60" r="51" pathLength="100" stroke-dasharray="${step - gap} ${100 - step + gap}" stroke-dashoffset="${-i * step}"/>`).join("")}</svg><b>${fmtNum(met)}<small>/${fmtNum(n)}</small></b></div>`;
  const chips = ["var", "belirsiz", "yok"].map((s) => [s, lead.filter((x) => x.state === s).length]).filter(([, c]) => c).map(([s, c]) => `<li class="${CV_STATE[s][2]}">${icon(CV_STATE[s][1])}${fmtNum(c)} ${CV_STATE[s][0].toLocaleLowerCase("tr")}</li>`).join("");
  const pair = (x) => `<div class="cm-pair"><div><small>İlanda</small><q>${esc(x.posting)}</q></div><div class="${x.cv ? "" : "none"}"><small>CV'nde</small>${x.cv ? `<q>${esc(x.cv)}</q>` : `<span>Bunu gösteren bir yer bulunamadı</span>`}</div></div>`;
  const item = (x) => { const [label, ic, tone] = CV_STATE[x.state]; return `<li class="cm-item ${tone}"><header><i class="cm-mark" aria-hidden="true">${icon(ic)}</i><h4>${esc(x.need)}</h4><span>${label}</span></header>
      ${x.why ? `<p>${esc(x.why)}</p>` : ""}${pair(x)}${x.advice ? `<div class="cm-tip">${icon("info")}<p><strong>${x.advice_kind === "yaz" ? "Doğruysa CV'ne açık yaz" : "Ne yapabilirsin?"}</strong>${esc(x.advice)}</p></div>` : ""}</li>`; };
  const near = (x) => `<li class="cm-item near"><header><i class="cm-mark" aria-hidden="true">${icon("briefcase")}</i><h4>${esc(x.what)}</h4></header>${x.why ? `<p>${esc(x.why)}</p>` : ""}${pair(x)}</li>`;
  const group = (title, note, rows, draw) => rows.length ? `<section class="cm-group"><h3>${title}</h3>${note ? `<p>${note}</p>` : ""}<ul>${rows.map(draw).join("")}</ul></section>` : "";
  out.innerHTML = `<div class="cm-out"><section class="cm-sum">${ring}<div><h3 tabindex="-1">${head}</h3>
        ${must.length && plus.length ? `<p>Tercih sebebi sayılan ${fmtNum(plus.length)} maddeden ${fmtNum(has(plus))} tanesi de var.</p>` : ""}${r.rows.length < 3 ? `<p>İlan kısa yazılmış, adaydan ${r.rows.length === 1 ? "yalnız bir şey" : "yalnız iki şey"} istiyor.</p>` : ""}<ul class="cm-chips">${chips}</ul></div></section>
    ${group("Aranan şartlar", "", must, item)}${group("Tercih sebebi olanlar", "", plus, item)}${group("CV'nde bu işe yakın olanlar", "İlanda şart değil, ama başvururken öne çıkarabilirsin.", related, near)}
    <footer class="cm-foot"><p>Karşılaştırmayı ${esc(r.provider)} yaptı ve yanılabilir. Yapmadığın bir şeyi CV'ne yazma.</p><div><button class="btn sm" type="button" data-cv-again>${icon("refresh")}Başka CV dene</button><button class="btn sm primary" type="button" data-cv-word>${icon("download")}Sonucu indir</button></div></footer></div>`;
  hydrateIcons(out);
  $("#modalBody").scrollTop = 0; $(".modal-box").scrollTop = 0; $(".cm-sum h3", out).focus({ preventScroll: true });
  if (!calmMotion()) {
    const rise = (el, delay) => el.animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay, easing: SLIDE, fill: "backwards" });
    const each = Math.min(140, 900 / n);
    rise($(".cm-sum", out), 0);
    $$(".cm-ring circle", out).forEach((el, i) => el.animate([{ strokeDasharray: "0 100", opacity: 0 }, { opacity: 1, offset: .15 }, { strokeDasharray: `${step - gap} ${100 - step + gap}`, opacity: 1 }], { duration: n === 1 ? 900 : 420, delay: 200 + i * each, easing: SLIDE, fill: "backwards" }));
    $$(".cm-group > h3, .cm-item", out).forEach((el, i) => { const delay = 260 + Math.min(i, 8) * 80; rise(el, delay);
      $(".cm-mark", el)?.animate([{ transform: "scale(0)" }, { transform: "scale(1.18)", offset: .7 }, { transform: "scale(1)" }], { duration: 380, delay: delay + 160, easing: "ease-out", fill: "backwards" }); });
  }
  $("[data-cv-again]", out).onclick = again;
  $("[data-cv-word]", out).onclick = () => saveDocx("CV karşılaştırma", [{ h: 1, text: "CV karşılaştırma" }, ...(r.title ? [{ text: r.title }] : []), { text: `${head}.` },
    ...[["Aranan şartlar", must], ["Tercih sebebi olanlar", plus]].flatMap(([t, rows]) => rows.length ? [{ h: 2, text: t }, ...rows.map((x) => ({ text: `[${CV_STATE[x.state][0]}] ${x.need}. ${x.why}${x.cv ? ` CV: “${x.cv}”` : ""}${x.advice ? ` Öneri: ${x.advice}` : ""}` }))] : []),
    ...(related.length ? [{ h: 2, text: "CV'nde bu işe yakın olanlar" }, ...related.map((x) => ({ text: `${x.what}. ${x.why} CV: “${x.cv}”` }))] : [])]);
}
