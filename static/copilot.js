/* Akademik İz: the general assistant. The "Asistan" button above "Rehber" and its side panel.
 *
 * app/copilot.py streams steps, cards, actions and a closing text; this file draws them and carries the actions out
 * (opens a page, starts a profile, changes the theme). Every card keeps its own state (search, sort, open rows), so it
 * can be worked on without asking the server again. Buttons inside cards run a tool directly, without the model.
 * Uses the helpers of app.js and compare.js; the voice mode builds on assistant.js.
 */
(() => {
  "use strict";
  const STORE = "copilot-chat", OPENED = "copilot-open", KEEP = 40, KEEP_CARDS = 8;
  const docked = matchMedia("(min-width: 1360px)"), roomy = matchMedia("(min-width: 1600px)");
  const views = new WeakMap();  // message → its elements
  let messages = [], focus = {}, before = null, request = null, voice = null, drawn = false, ready = null;
  const started = new Set();  // people whose profile was started from a card in this session
  let fab, panel, log, input, strip, live, drawnFor = "";

  // ------------------------------------------------------------------ small helpers
  const call = (tool, args = {}) => ({ tool, ...args });
  const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const num = (x) => (x == null || x === "" ? "—" : Number.isFinite(Number(x)) ? fmtNum(x) : String(x));
  const score = (x) => (Number(x) ? Number(x).toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : "—");
  const uniq = (rows) => [...new Set(rows.filter(Boolean))];
  const line = (...parts) => parts.filter(Boolean).join(" · ");
  const full = (p) => [p.title, p.name].filter(Boolean).join(" ");
  const hit = (q, ...texts) => { const hay = fold(texts.join(" ")); return fold(q).split(" ").every((w) => hay.includes(w)); };
  const until = (test, ms) => new Promise((resolve) => {
    const end = Date.now() + ms;
    (function look() { if (test()) resolve(true); else if (Date.now() > end) resolve(false); else setTimeout(look, 120); })();
  });

  /** Answer text → HTML: paragraphs, lists, headings, bold, italic, code and links; everything else is escaped. */
  function rich(text) {
    const inline = (s) => esc(s)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, "$1<i>$2</i>").replace(/`([^`]+)`/g, "<code>$1</code>");
    const out = []; let list = "";
    const close = () => { if (list) out.push(`</${list}>`); list = ""; };
    for (const raw of String(text || "").split(/\r?\n/)) {
      const s = raw.trim();
      if (!s) continue;
      const dot = s.match(/^[-*•]\s+(.*)/), count = s.match(/^(\d+)[.)]\s+(.*)/), kind = dot ? "ul" : count ? "ol" : "";
      if (kind !== list) { close(); if (kind) out.push(`<${kind}>`); list = kind; }
      if (dot) out.push(`<li>${inline(dot[1])}</li>`);
      else if (count) out.push(`<li value="${count[1]}">${inline(count[2])}</li>`);
      else out.push(/^#{1,6}\s/.test(s) ? `<p class="cp-sub">${inline(s.replace(/^#+\s*/, ""))}</p>` : `<p>${inline(s)}</p>`);
    }
    close();
    return out.join("");
  }

  /** Writes the text out quickly. Goes by the clock, so a background tab does not slow it down. */
  function write(el, text) {
    clearInterval(el._typing);
    if (calmMotion() || document.hidden || text.length < 12) { el.innerHTML = rich(text); return; }
    const start = performance.now(), length = Math.min(1100, 240 + text.length * 4);
    const tick = () => {
      const n = Math.ceil(text.length * Math.min(1, (performance.now() - start) / length));
      let part = text;
      if (n < text.length) {
        part = text.slice(0, n).replace(/\*+$/, "");
        if ((part.match(/\*\*/g) || []).length % 2) part += "**";
      } else clearInterval(el._typing);
      el.innerHTML = rich(part);
    };
    el._typing = setInterval(tick, 32); tick();
  }

  // ------------------------------------------------------------------ the open page
  const crumb = () => ($("#crumbs")?.lastElementChild?.textContent || "").replace("…", "").trim();

  /** What "bu üniversite / bu hoca / bu firma" means now. Read from the address: S.uni and S.result outlive their page. */
  function place() {
    const [kind, raw = ""] = (location.hash || "#/").slice(1).split("?")[0].split("/").filter(Boolean), id = decode(raw), out = { title: crumb(), route: kind || "home" };
    if (kind === "universite" && id) {
      const d = S.uni?.id === id ? S.uni : null;
      out.university = { id, name: d?.data?.name || crumb() || id, view: d?.audience || "", faculty: d?.data?.items?.[d.fac ?? -1]?.name || "",
        department: d?.dep != null && d.dep >= 0 ? d.facData?.departments?.[d.dep]?.name || "" : "" };
    } else if (kind === "profil" && id) {
      const r = S.chatId === id ? S.result : null, c = S.chats.find((x) => x.id === id), name = r?.profile?.name || c?.name || crumb();
      if (name) out.profile = { chat_id: id, job_id: r?.job_id || c?.job_id || "", name, institution: r?.profile?.institution || c?.institution || "" };
    } else if (kind === "firma" && id) out.firm = { id, name: crumb() || id };
    return out;
  }

  /** Quick actions for the open page: [icon, label, call] or [icon, label, text to complete]. */
  function wishes() {
    const { university: u, profile: p, firm: f } = place();
    if (u) {
      const a = { university: u.name };
      return [["layers", "Bölümlerini sırala", call("university_programs", a)], ["users", "Topluluklarını getir", call("student_info", { ...a, section: "clubs" })],
        ["user", "Kadrosunu göster", call("university_staff", a)], ["info", "Künyesini getir", call("university_facts", a)],
        ["trend", "URAP sırasını göster", call("university_research", { ...a, kind: "urap" })],
        ["award", "YÖK raporundaki sıraları", call("university_research", { ...a, kind: "yok" })],
        ["cap", "Çift anadal koşulları neler?", call("web_answer", { ...a, query: "Çift anadal ve yandal başvuru koşulları neler?" })]];
    }
    if (p) {
      const a = { name: p.name };
      return [["user", "Özetini çıkar", call("profile_info", { ...a, section: "summary" })], ["star", "En çok atıf alan yayınları", call("profile_info", { ...a, section: "pubs", sort: "atif" })],
        ["cap", "Yönettiği tezler", call("profile_info", { ...a, section: "theses" })], ["briefcase", "Projeleri", call("profile_info", { ...a, section: "projects" })],
        ["users", "Kimlerle çalışmış?", call("profile_info", { ...a, section: "collab" })], ["sparkle", "Onun alanında konu bul", call("topic_ideas")]];
    }
    if (f) {
      const a = { name: f.name };
      return [["info", "Künyesini getir", call("firm_info", a)], ["globe", "Son haberleri neler?", call("web_answer", { ...a, query: "Firmayla ilgili son haberler neler?" })],
        ["layers", "Ne üretiyor?", call("web_answer", { ...a, query: "Firma ne üretiyor, hangi alanlarda çalışıyor?" })], ["bookmark", "Kütüphaneme kaydet", call("library", { ...a, mode: "add", kind: "firm" })]];
    }
    return [["sparkle", "Bana konu bul", call("topic_ideas")], ["building", "Üniversite aç", "[ODTÜ] sayfasını aç"], ["user", "Profil çıkar", "[Ad Soyad] profilini çıkar"],
      ["cap", "Danışman bul", "[görüntü işleme] için danışman bul"], ["map", "Ankara'daki üniversiteler", call("list_universities", { city: "Ankara" })],
      ["layers", "İki üniversiteyi karşılaştır", "[ODTÜ] ile Bilkent'i karşılaştır"]];
  }

  function wish([ic, label, what]) {
    const b = document.createElement("button");
    b.type = "button"; b.innerHTML = `${icon(ic)}<span>${esc(label)}</span>`;
    b.onclick = () => (typeof what === "string" ? fill(what) : ask(label, what));
    return b;
  }

  /** Puts a half-ready request into the box and selects the part in brackets. */
  function fill(text) {
    const a = text.indexOf("["), b = text.indexOf("]");
    input.value = text.replace("[", "").replace("]", ""); grow(); input.focus();
    if (a >= 0) input.setSelectionRange(a, b - 1);
  }

  function refresh() {
    if (!panel || panel.hidden) return;
    const p = place(), here = p.university || p.profile || p.firm;
    $(".cp-place", panel).textContent = !here ? "Sor, ben yapayım" : here.name === here.id ? "Sayfa açılıyor" : `${here.name} açık`;
    input.placeholder = p.university ? "Bu üniversite için bir şey iste" : p.profile ? "Bu akademisyen için bir şey iste" : p.firm ? "Bu firma için bir şey iste" : "Ör. bana konu bul";
    const now = `${Boolean(messages.length)}|${here?.name || ""}`;
    if (now !== drawnFor) {
      drawnFor = now;
      if (!messages.length) hello();
      strip.replaceChildren(...(messages.length ? wishes().map(wish) : []));
    }
    if (voice?.ws?.readyState === 1) voice.ws.send(JSON.stringify({ type: "page", page: p, focus }));
  }

  function hello() {
    const box = document.createElement("div"), p = place(), here = p.university || p.profile || p.firm, name = here && here.name !== here.id ? here.name : "";
    box.className = "cp-hello";
    box.innerHTML = `<h2>Ne yapalım?</h2><p>${name ? `<b>${esc(name)}</b> için ne istersen yaz.` : "Üniversite, hoca, konu ya da firma yaz."} Sayfayı ben açarım, bilgiyi ben getiririm.</p>
      <button type="button" class="cp-talk"><span class="cp-orb" aria-hidden="true"></span><span><b>Sesli konuş</b><small>Seni karşılarım, sonra ne istediğini söylersin.</small></span>${window.AkademikIzVoice?.svg("mic") || ""}</button><div class="cp-starters"></div>`;
    $(".cp-talk", box).onclick = talk;
    $(".cp-starters", box).append(...wishes().map(wish));
    if (before?.messages.length) {
      const back = document.createElement("button");
      back.type = "button"; back.className = "cp-link"; back.textContent = "Önceki sohbete dön";
      back.onclick = () => { ({ messages, focus } = before); before = null; redraw(); save(); };
      box.append(back);
    }
    log.replaceChildren(box);
  }

  // ------------------------------------------------------------------ what the assistant does in the page
  function go(hash) {
    if (location.hash !== hash) location.hash = hash;
    panel.classList.add("cp-away");  // narrow screens: offers to show the page behind the panel
  }

  /** Opens a faculty, and a department in it, in the columns of the university page. */
  async function openUnit({ uni, raw, department = "" }) {
    const open = () => location.hash.startsWith(`#/universite/${uni}`);
    if (!open() || S.uni?.audience !== "academic") go(`#/universite/${uni}?v=academic`);
    panel.classList.add("cp-away");
    if (!await until(() => !open() || (S.uni?.id === uni && S.uni.audience === "academic" && S.uni.data?.items && $("#colFac .unit")), 12000) || !open()) return;
    const i = S.uni.data.items.findIndex((x) => (x.raw || x.name) === raw);
    if (i < 0) return;
    await selectYokFaculty(i);
    const k = department && open() ? (S.uni.facData?.departments || []).findIndex((x) => fold(x.name) === fold(department)) : -1;
    if (k >= 0) selectYokDept(k);
  }

  const who = (p) => `${p.name}|${p.university || ""}`;
  /** Rows of people show "Profili çıkar", "Çıkarılıyor" or "Aç": drawn again when a job ends. */
  const ended = (key) => { started.delete(key); $$(".cp-k-people", log).forEach((el) => el.redraw?.()); };

  /** Starts a profile with the choices last used in the "Neyi çıkarmak istiyorsunuz?" window; its progress is a card in the chat. */
  async function extract(p, m) {
    if (!S.chats.length) await loadChats();
    const old = existingChat(p);
    if (old) { ended(who(p)); go(`#/profil/${old.id}`); return; }
    if (p.source === "openalex") { ended(who(p)); startFromYok(p); return; }  // the person's own page has to be found first
    let prefs = {};
    try { prefs = JSON.parse(localStorage.getItem("extractPrefs") || "{}") || {}; } catch { /* the defaults */ }
    const every = REFRESH_SECTIONS.map(([id]) => id), sections = prefs.sections ? uniq(["profile", ...prefs.sections]) : every;
    const some = every.every((id) => id === "news" || sections.includes(id)) ? null : sections, papers = sections.includes("publications"), wos = papers && prefs.wos !== false;
    const known = new Set(Object.keys(S.jobs));
    await startJob(p.university || "", p.name, () => post("/api/jobs", { name: p.name, yok_url: p.url, university: p.university || "", department: p.department || p.faculty || "",
      email: p.email || "", sections: !some && !prefs.news ? every : sections, wos, scopus: papers && Boolean(prefs.scopus) }), "hazırlanıyor", some, wos);
    const id = Object.keys(S.jobs).find((x) => !known.has(x));
    if (!id) { ended(who(p)); tell("Profil çıkarma başlatılamadı. Biraz sonra yeniden deneyelim."); return; }
    panel.classList.add("cp-away");
    const card = { kind: "job", id, who: who(p), name: p.name, sub: line(p.title, p.university), brief: `Profil çıkarılıyor: ${p.name}` };
    if (m) { m.cards.push(card); views.get(m).cards.append(cardView(card)); save(); } else tell(`**${p.name}** için profili çıkarmaya başladım.`, [card]);
  }

  const ACTIONS = {
    go: (a) => go(a.hash),
    unit: (a) => openUnit(a),
    fav: () => loadFav(),
    guide: () => window.AkademikIzRehber?.open(),
    theme: ({ mode }) => {
      if ((document.documentElement.dataset.theme === "dark" ? "dark" : "light") === mode) return;
      const r = panel.getBoundingClientRect();
      toggleTheme({ clientX: r.left + 32, clientY: r.top + 32 });
    },
    extract: ({ person, start }, m) => {
      if (start) { extract(person, m); return; }
      const card = { kind: "people", title: "Profili henüz yok", items: [person], brief: `1. ${person.name}` };
      m.cards.push(card); views.get(m).cards.append(cardView(card));
    },
  };

  // ------------------------------------------------------------------ messages
  const seen = (m) => m.seen || (m.cards || []).map((c) => c.brief).filter(Boolean).join(" | ").slice(0, 1200);

  function save() {
    const kept = messages.filter((m) => m.text || m.error || m.cards?.length), from = kept.length - KEEP_CARDS;
    const pack = (cards) => JSON.stringify({ focus, messages: kept.map((m, i) => ({ role: m.role, text: m.text || m.error || "", chips: m.chips, seen: seen(m),
      ...(cards && i >= from ? { cards: m.cards } : {}) })).slice(-KEEP) }, (key, value) => (key === "email" ? undefined : value));
    try { localStorage.setItem(STORE, pack(true)); } catch { try { localStorage.setItem(STORE, pack(false)); } catch { /* storage is full or closed */ } }
  }

  function show(m, fresh = true) {
    const el = document.createElement("div"), v = { el };
    if (m.role === "user") { el.className = "cp-msg cp-user"; el.textContent = m.text; } else {
      el.className = "cp-msg cp-bot";
      el.innerHTML = '<div class="cp-text"></div><div class="cp-cards"></div><div class="cp-steps"></div><div class="cp-chips"></div>';
      ["text", "cards", "steps", "chips"].forEach((k) => { v[k] = $(`.cp-${k}`, el); });
      m.cards ||= [];
      if (fresh && m.text) write(v.text, m.text); else v.text.innerHTML = rich(m.text);
      v.cards.append(...m.cards.map((c) => cardView(c, fresh)));
    }
    views.set(m, v); log.append(el);
    if (m.role !== "user") tips(m);
    return v;
  }

  function add(m) {
    if (!messages.length) log.replaceChildren();
    messages.push(m);
    const v = show(m);
    if (messages.length === 1) refresh();
    return v;
  }

  /** A line the assistant says by itself (a profile is ready), without the server. */
  function tell(text, cards = [], chips = []) {
    const m = { role: "assistant", text, cards, chips }, near = log.scrollHeight - log.scrollTop - log.clientHeight < 200;
    $$(".cp-msg", log).forEach((x) => { x.style.minHeight = ""; });
    add(m); save(); announce(text);
    if (near) follow();  // does not pull the reader down
  }
  function announce(text) {
    live.textContent = String(text || "").replace(/\*\*/g, "");
    if (panel.hidden) fab.classList.add("news");
  }
  const follow = (smooth = true) => log.scrollTo({ top: log.scrollHeight, behavior: smooth && !calmMotion() ? "smooth" : "auto" });

  function say(m, text) {
    text = String(text || "").trim();
    if (!text || m.text === text) return;
    m.text = text; write(views.get(m).text, text);
  }

  function tips(m) {
    views.get(m).chips.replaceChildren(...(m.chips || []).map((c) => {
      const b = document.createElement("button"), label = typeof c === "string" ? c : c.label;
      b.type = "button"; b.textContent = label; b.onclick = () => ask(label, c.call || null);
      return b;
    }));
  }

  function step(v, s) {
    let row = v.steps.querySelector(`[data-step="${CSS.escape(s.id)}"]`);
    if (s.state !== "run") { row?.remove(); return; }
    if (!row) {
      row = document.createElement("div"); row.className = "cp-step"; row.dataset.step = s.id;
      row.innerHTML = '<i class="cp-spin"></i><span></span>'; v.steps.append(row);
    }
    if (s.text) row.lastElementChild.textContent = s.text;
  }

  function fail(m, text, again) {
    const v = views.get(m), box = document.createElement("div");
    m.error = text;
    box.className = "cp-error"; box.innerHTML = `${icon("info")}<span>${esc(text)}</span>`;
    if (again) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "cp-btn"; b.textContent = "Yeniden dene"; b.onclick = () => ask(again.text, again.call);
      box.append(b);
    }
    v.el.insertBefore(box, v.steps);
  }

  /** One event from the server, for the chat and for the voice mode. */
  function receive(m, ev) {
    const v = views.get(m);
    if (ev.step) step(v, ev.step);
    else if (ev.say) say(m, ev.say);
    else if (ev.focus) focus = ev.focus;
    else if (ev.card) { m.cards.push(ev.card); v.cards.append(cardView(ev.card)); }
    else if (ev.action) Promise.resolve(ACTIONS[ev.action.type]?.(ev.action, m)).catch((e) => console.error("Assistant action failed", e));
    else if ("answer" in ev) { say(m, ev.answer); m.chips = ev.chips || []; tips(m); }
    else if (ev.error) fail(m, ev.error);
  }

  function busy() {
    panel.classList.toggle("busy", Boolean(request));
    const b = $(".cp-send", panel), on = Boolean(request) && !input.value.trim();
    b.innerHTML = on ? '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>' : icon("send");
    b.setAttribute("aria-label", on ? "Durdur" : "Gönder"); b.title = on ? "Durdur" : "Gönder";
  }

  async function ask(text, run = null) {
    text = String(text || "").trim();
    if (!text && !run) return;
    open(false);
    request?.abort();  // a new request replaces the running one
    const history = messages.slice(-12).map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: (m.text || "").slice(0, 900), seen: seen(m) }));
    const asked = add({ role: "user", text }), m = { role: "assistant", text: "", cards: [], chips: [] }, v = add(m);
    // The question goes to the top and the answer fills the space below it: nothing jumps while cards arrive.
    $$(".cp-msg", log).forEach((x) => { x.style.minHeight = ""; });
    v.el.style.minHeight = `${Math.max(0, log.clientHeight - asked.el.offsetHeight - 44)}px`;
    log.scrollTo({ top: asked.el.offsetTop - 14, behavior: calmMotion() ? "auto" : "smooth" });
    v.el.classList.add("busy");
    const controller = request = new AbortController();
    busy(); save();
    try {
      const res = await fetch("/api/copilot/chat", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ message: text, history, page: place(), focus, call: run }) });
      if (res.status === 404 || res.status === 405) throw new Error("Asistan sunucuda henüz yok. Uygulamayı bir kez yeniden başlat.");
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(typeof e.detail === "string" ? e.detail : `İstek başarısız (HTTP ${res.status}).`); }
      let done = false;
      await readSse(res, (ev) => { if (ev.done) { done = true; return false; } receive(m, ev); return true; }, controller.signal);
      if (!done && !controller.signal.aborted) throw new Error("Bağlantı yarıda kesildi.");
    } catch (e) {
      if (!controller.signal.aborted) fail(m, e instanceof TypeError ? "Sunucuya ulaşılamıyor." : e.message, { text, call: run });
    }
    v.el.classList.remove("busy"); v.steps.replaceChildren();
    if (controller.signal.aborted && !m.text && !m.cards.length) say(m, "Durdurdum.");
    if (request === controller) { request = null; busy(); announce(m.text || m.error); }
    save();
  }

  // ------------------------------------------------------------------ cards: shared parts
  // A card is drawn in two zones, head ("h") and list ("b"): typing in the search box redraws the list only.
  const on = (v, fn, key = "") => { v[v.zone].push(fn); return `data-cp="${v.zone}${v[v.zone].length - 1}"${key ? ` data-cpk="${esc(key)}"` : ""}`; };
  const btn = (v, label, fn, cls = "cp-btn", ic = "") => `<button type="button" class="${cls}" ${on(v, fn, label)}>${ic ? icon(ic) : ""}${esc(label)}</button>`;
  const out = (url, label) => (safeUrl(url) ? `<a class="cp-btn" href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${icon("external")}${esc(label)}</a>` : "");
  const acts = (...parts) => `<div class="cp-acts">${parts.join("")}</div>`;
  const none = '<p class="cp-none">Eşleşen kayıt yok.</p>';

  function keep(v, draw) {  // a redraw must not lose the keyboard focus
    const key = v.el.contains(document.activeElement) ? document.activeElement.dataset.cpk : "";
    draw();
    if (key) v.el.querySelector(`[data-cpk="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
  const flip = (v, key, set = v.open) => {
    const row = () => v.el.querySelector(`[data-cpk="${CSS.escape(String(key))}"]`)?.closest(".cp-row,.cp-group");
    const old = row(), from = old?.offsetHeight;
    const closing = old?.classList.contains("open");
    const draw = () => {
      if (!set.delete(key)) set.add(key);
      keep(v,v.list);
      const current = row();
      if (current && from && !closing) resizeFold(current,from,current.offsetHeight);
    };
    if (!closing) return draw();
    const head = old.querySelector(":scope > .cp-line,:scope > .cp-fold");
    if (!head) return draw();
    if (foldMotion.has(old) && old.dataset.closing) {
      old.removeAttribute("data-closing");
      foldMotion.get(old).cancel();
      resizeFold(old,from,old.offsetHeight);
      return;
    }
    old.dataset.closing = "1";
    resizeFold(old,from,head.offsetHeight+1,()=>{ if(old.isConnected) draw(); },false);
  };

  const finder = (v, label, total = v.card.items.length) => (total < 9 ? "" : `<label class="cp-find">${icon("search")}<input type="search" data-cpq value="${esc(v.q)}" placeholder="${label}" aria-label="${label}" autocomplete="off"></label>`);
  const seg = (v, name, options, label) => (options.length < 2 ? "" : `<div class="cp-seg" role="group" aria-label="${label}">${options.map(([id, text]) =>
    `<button type="button" ${on(v, () => { v[name] = id; v.more = 0; keep(v, () => { v.head(); v.list(); }); }, name + id)} aria-pressed="${(v[name] || "") === id}">${esc(text)}</button>`).join("")}</div>`);
  const pick = (v, name, options, all) => (options.length < 2 ? "" : `<select class="cp-select" data-cps="${name}" aria-label="${all}"><option value="">${all}</option>${options.map((x) =>
    `<option${v[name] === x ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>`);
  const dl = (rows) => `<dl class="cp-dl">${rows.filter(([, x]) => x && x !== "—").map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>`;

  /** The first rows, and a button for the rest. */
  function cut(v, rows, first = 8, draw) {
    const n = first + v.more * 24;
    return (rows.length ? rows.slice(0, n).map(draw).join("") : none)
      + (rows.length > n ? `<button type="button" class="cp-rest" ${on(v, () => { v.more += 1; keep(v, v.list); }, "rest")}>${fmtNum(rows.length - n)} tane daha göster</button>` : "");
  }

  /** One list row. go: what a click does; more: the part that opens under the row; act: a second button at the end. */
  function row(v, i, { key = `r${i}`, face = "", title, sub = "", side = "", go: run, more, act = "" }) {
    const opened = more && v.open.has(key), tag = run || more ? "button" : "div";
    return `<div class="cp-row${opened ? " open" : ""}" style="--i:${Math.min(i, 9)}"><div class="cp-line"><${tag} class="cp-main" ${tag === "button" ? `type="button" ${on(v, run || (() => flip(v, key)), key)}` : ""}${more ? ` aria-expanded="${Boolean(opened)}"` : ""}>
      ${face}<span class="cp-what"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>${side}</${tag}>${act}</div>${opened ? `<div class="cp-more">${more()}</div>` : ""}</div>`;
  }

  const count = (value, label) => `<span class="cp-num"><b>${esc(value)}</b><small>${label}</small></span>`;
  const logo = (kind, id, name, cls = "cp-logo") => organizationLogo(kind, id, name, cls);
  const face = (x) => (x.logo ? logo("universities", x.logo, x.title) : x.firm ? logo("firms", x.firm, x.title) : "photo" in x ? avatar(x.title, x.photo, "cp-av") : "");
  const opener = (v) => (v.card.unit ? btn(v, "Sayfada aç", () => openUnit(v.card.unit), "cp-link") : v.card.link ? btn(v, "Sayfada aç", () => go(v.card.link), "cp-link") : "");
  const heading = (v) => {
    const c = v.card, n = c.total || c.items?.length || 0;
    return `<div class="cp-title"><b>${esc(c.title)}${n > 1 ? `<em>${fmtNum(n)}</em>` : ""}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ""}</div>${opener(v)}`;
  };

  // Rows picked for a comparison.
  const picker = (v, id, name) => `<button type="button" class="cp-pick" aria-pressed="${v.picks.has(id)}" aria-label="${esc(name)}: karşılaştırmak için seç" title="Karşılaştırmak için seç" ${on(v, () => {
    if (!v.picks.delete(id)) { if (v.picks.size < CMP_MAX) v.picks.add(id); else toast(`En çok ${CMP_MAX} seçim yapılabilir.`); }
    keep(v, v.list);
  }, `pick-${id}`)}>${icon(v.picks.has(id) ? "check" : "plus")}</button>`;
  const picked = (v, kind) => (v.picks.size ? `<div class="cp-bar"><span>${v.picks.size} seçildi</span>${v.picks.size > 1 ? btn(v, "Karşılaştır", () => go(cmpHash(kind, [...v.picks])), "cp-btn strong") : "<small>Bir tane daha seç</small>"}</div>` : "");

  const profileAsk = (name, label, section, extra = {}) => () => ask(`${name}: ${label.toLocaleLowerCase("tr")}`, call("profile_info", { name, section, ...extra }));
  async function starPaper(v, p) {
    const old = favPaper(p);
    try {
      if (old) await api(`/api/favorites/papers/${encodeURIComponent(old.key)}`, { method: "DELETE" }); else await post("/api/favorites/papers", { item: { ...p } });
      await loadFav();
      toast(old ? "Favorilerden çıkarıldı." : `${icon("star")} Favori makalelere eklendi.`);
    } catch (e) { toast(esc(e.message)); }
    keep(v, v.list);
  }

  // ------------------------------------------------------------------ cards: one entry per kind of app/copilot.py
  const UNIT_NAMES = [["fakulte", "Fakülteler"], ["enstitu", "Enstitüler"], ["yuksekokul", "Yüksekokullar"], ["konservatuvar", "Konservatuvarlar"], ["myo", "Meslek yüksekokulları"], ["diger", "Merkez ve diğer"]];
  const SAVED_NAMES = [["university", "Üniversiteler"], ["person", "Akademisyenler"], ["firm", "Firmalar"], ["paper", "Makaleler"]];

  const CARDS = {
    choices: { body: (v) => cut(v, v.card.items, 12, (x, i) => row(v, i, { face: face(x), title: x.title, sub: x.sub, side: icon("chevron"), go: () => ask(x.title, x.call) })) },

    uni: {
      top: (v) => { const c = v.card; return `${logo("universities", c.id, c.name, "cp-logo big")}<div class="cp-title"><b>${esc(c.name)}</b><small>${esc(c.sub)}</small></div>`; },
      body: (v) => {
        const a = { university: v.card.name }, say_ = (label, tool, extra) => btn(v, label, () => ask(`${v.card.name}: ${label.toLocaleLowerCase("tr")}`, call(tool, { ...a, ...extra })));
        return acts(say_("Bölümleri", "university_programs"), say_("Toplulukları", "student_info", { section: "clubs" }), say_("Kadrosu", "university_units"), say_("Künyesi", "university_facts"),
          say_("URAP sırası", "university_research", { kind: "urap" }), say_("YÖK raporu", "university_research", { kind: "yok" }));
      },
    },

    unis: {
      tools: (v) => finder(v, "Üniversite ya da şehir ara") + seg(v, "type", uniq(v.card.items.map((x) => x.type)).length > 1 ? [["", "Hepsi"], ["devlet", "Devlet"], ["vakıf", "Vakıf"]] : [], "Tür")
        + seg(v, "sort", v.card.items.length > 3 ? [["", "Sıra"], ["ad", "Ad"], ["yil", "Kuruluş"]] : [], "Sırala"),
      body: (v) => {
        const rows = v.card.items.filter((x) => (!v.type || x.type === v.type) && hit(v.q, x.name, x.city));
        if (v.sort === "ad") rows.sort((a, b) => a.name.localeCompare(b.name, "tr"));
        if (v.sort === "yil") rows.sort((a, b) => (Number(a.year) || 9999) - (Number(b.year) || 9999));
        return cut(v, rows, 8, (x, i) => row(v, i, { key: x.id, face: logo("universities", x.id, x.name), title: x.name, sub: line(x.city, x.type, x.year),
          side: x.rank ? count(x.rank, "URAP") : "", go: () => { focus = { university: { id: x.id, name: x.name } }; go(`#/universite/${x.id}`); }, act: picker(v, x.id, x.name) })) + picked(v, "uni");
      },
    },

    units: {
      tools: (v) => finder(v, "Birim ara"),
      body: (v) => {
        const { uni, items } = v.card, rows = items.filter((x) => hit(v.q, x.name)); let i = 0;
        const staff = (label, unit, department) => () => ask(`${label} kadrosunu göster`, call("university_staff", { university: uni.name, unit, department }));
        const load = async (x) => {
          v.deps ||= {};
          if (v.open.has(x.raw) || v.deps[x.raw]?.rows) return flip(v, x.raw);
          v.deps[x.raw] = {}; flip(v, x.raw);
          try { v.deps[x.raw] = { rows: (await api(`/api/universities/${encodeURIComponent(uni.id)}/departments?faculty=${encodeURIComponent(x.raw)}`, { quiet: true })).departments || [] }; } catch (e) { v.deps[x.raw] = { error: e.message }; }
          return keep(v, v.list);
        };
        const inside = (x) => {
          const d = v.deps?.[x.raw] || {};
          return `${d.error ? `<p class="cp-none">${esc(d.error)}</p>` : !d.rows ? '<div class="cp-step"><i class="cp-spin"></i><span>Bölümler getiriliyor</span></div>'
            : d.rows.length ? `<div class="cp-tags">${d.rows.map((r) => `<button type="button" ${on(v, staff(r.name, x.name, r.name), `${x.raw}/${r.name}`)}>${esc(r.name)}${r.count ? ` <em>${esc(num(r.count))}</em>` : ""}</button>`).join("")}</div>` : '<p class="cp-none">Bölüm kaydı yok.</p>'}
            ${acts(btn(v, "Bütün kadrosu", staff(x.name, x.name, "")), btn(v, "Sayfada aç", () => openUnit({ uni: uni.id, raw: x.raw })))}`;
        };
        const groups = UNIT_NAMES.map(([kind, label]) => [label, rows.filter((x) => x.kind === kind)]).filter(([, list]) => list.length);
        return groups.map(([label, list]) => `${groups.length > 1 ? `<h5>${label} <em>${list.length}</em></h5>` : ""}${list.map((x) => row(v, i++, { key: x.raw, title: x.name, side: icon("chevron"), go: () => load(x), more: () => inside(x) })).join("")}`).join("") || none;
      },
    },

    programs: {
      tools: (v) => { const c = v.card, levels = uniq(c.items.map((x) => x.level)); return finder(v, "Bölüm ara") + seg(v, "sort", [["fakulte", "Fakülte"], ["puan", "Puan"], ["ad", "Ad"]], "Sırala")
        + seg(v, "level", levels.length > 1 ? [["", "Hepsi"], ...levels.map((x) => [x, x])] : [], "Düzey") + pick(v, "type", uniq(c.items.map((x) => x.type)), "Tüm puan türleri"); },
      body: (v) => {
        const c = v.card, a = { university: c.uni.name }, rank = (x) => Number(x.rank) || Infinity, byRank = (x, y) => rank(x) - rank(y) || (Number(y.score) || 0) - (Number(x.score) || 0);
        const rows = c.items.filter((x) => (!v.level || x.level === v.level) && (!v.type || x.type === v.type) && hit(v.q, x.name, x.faculty));
        const one = (x, i) => row(v, i, { key: `p${c.items.indexOf(x)}`, title: x.name, sub: line(v.sort === "fakulte" ? "" : x.faculty, x.type, x.scholarship, x.language),
          side: count(num(x.rank), "sıra"),
          more: () => dl([["Taban puan", score(x.score)], ["Başarı sırası", num(x.rank)], ["Yıl", x.year], ["Kontenjan", num(x.quota)], ["Fakülte", x.faculty], ["Düzey", x.level]])
            + acts(btn(v, "Kadrosu", () => ask(`${x.name} kadrosunu göster`, call("university_staff", { ...a, unit: x.faculty, department: x.name }))),
              btn(v, "Dersleri", () => ask(`${x.name} derslerini getir`, call("student_info", { ...a, section: "courses", unit: x.faculty, department: x.name })))) });
        if (v.sort !== "fakulte") return cut(v, rows.sort(v.sort === "puan" ? byRank : (x, y) => x.name.localeCompare(y.name, "tr")), 10, one);
        const groups = uniq(rows.map((x) => x.faculty || "Diğer")).sort((x, y) => x.localeCompare(y, "tr"));
        if (!v.started) { v.started = true; (c.items.length > 24 ? groups.slice(0, 1) : groups).forEach((name) => v.open.add(name)); }
        const found = Boolean(v.q || v.type);  // a search opens every faculty with a match
        let i = 0;
        return groups.map((name) => {
          const list = rows.filter((x) => (x.faculty || "Diğer") === name).sort(byRank), opened = found ? !v.shut.has(name) : v.open.has(name);
          return `<section class="cp-group${opened ? " open" : ""}"><button type="button" class="cp-fold" aria-expanded="${opened}" style="--i:${Math.min(i++, 9)}" ${on(v, () => (found ? flip(v, name, v.shut) : flip(v, name)), name)}><b>${esc(name)}</b><em>${list.length}</em>${icon("chevron")}</button>${opened ? list.map(one).join("") : ""}</section>`;
        }).join("") || none;
      },
    },

    facts: {
      top: (v) => { const { logo: l, title } = v.card; return `${logo(l.kind, l.id, l.name, "cp-logo big")}<div class="cp-title"><b>${esc(title)}</b></div>${opener(v)}`; },
      body: (v) => `${v.card.about ? `<p class="cp-about">${esc(v.card.about)}</p>` : ""}${dl(v.card.rows)}${safeUrl(v.card.url) ? acts(out(v.card.url, "Web sitesi")) : ""}`,
    },

    people: {
      tools: (v) => finder(v, "Adla ara") + (v.card.items.length > 12 ? pick(v, "title", uniq(v.card.items.map((x) => x.title)), "Tüm unvanlar") : ""),
      body: (v) => cut(v, v.card.items.filter((p) => (!v.title || p.title === v.title) && hit(v.q, full(p), p.department, p.university)), 8, (p, i) => {
        const id = p.chat_id || existingChat(p)?.id, opened = () => go(`#/profil/${id}`), wait = started.has(who(p));
        return row(v, i, { key: `p${v.card.items.indexOf(p)}`, face: avatar(p.name, p.photo, "cp-av"), title: full(p), sub: line(p.department || p.faculty, p.university === v.card.sub ? "" : p.university),
          ...(id ? { go: opened } : { more: () => dl([["Fakülte", p.faculty], ["Bölüm", p.department], ["ORCID", p.orcid]])
            + acts(out(p.url, p.source === "yok" ? "YÖK sayfası" : "Sayfası"), btn(v, "Web'de araştır", () => ask(`${p.name} kimdir?`, call("web_answer", { query: `${full(p)} kimdir, hangi alanda çalışıyor?`, university: p.university })))) }),
          act: id ? btn(v, "Aç", opened) : wait ? '<span class="cp-dim">Çıkarılıyor</span>' : btn(v, "Profili çıkar", () => { started.add(who(p)); keep(v, v.list); extract(p); }, "cp-btn strong") });
      }),
    },

    clubs: {
      tools: (v) => finder(v, "Topluluk ara"),
      body: (v) => {
        const { uni, items } = v.card, rows = items.filter((x) => hit(v.q, x.name)), n = 18 + v.more * 60;
        return `${rows.length ? `<div class="cp-tags">${rows.slice(0, n).map((x, i) => `<button type="button" style="--i:${Math.min(i, 9)}" title="Ne yaptığını araştır" ${on(v, () => ask(`${x.name} ne yapıyor?`,
          call("web_answer", { university: uni.name, query: `${uni.name} ${x.name} öğrenci topluluğu ne yapar, hangi etkinlikleri düzenler?` })), x.name)}>${esc(x.name)}</button>`).join("")}</div>` : none}
          ${rows.length > n ? `<button type="button" class="cp-rest" ${on(v, () => { v.more += 1; keep(v, v.list); }, "rest")}>${rows.length - n} tane daha göster</button>` : ""}
          ${v.card.links.length ? acts(...v.card.links.slice(0, 3).map((x) => out(x.url, x.title || "Kaynak"))) : ""}`;
      },
    },

    notes: {
      tools: (v) => finder(v, "İçinde ara"),
      body: (v) => (v.card.items.length ? cut(v, v.card.items.filter((x) => hit(v.q, x.title, x.detail)), 7, (x, i) => row(v, i, { key: `n${v.card.items.indexOf(x)}`, title: x.title, sub: x.source,
        side: icon("chevron"), more: () => `<p>${esc(x.detail)}</p>${acts(out(x.url, "Kaynağı aç"))}` })) : "") + (v.card.links.length ? acts(...v.card.links.map((x) => out(x.url, x.title || "Kaynak"))) : ""),
    },

    bars: {
      body: (v) => { const c = v.card; return `<div class="cp-hero"><b>${esc(c.value)}</b><span>${esc(c.label)}</span></div>${c.items.map((x, i) => {
        const w = Math.max(2, Math.min(100, ((Number(x.value) || 0) / (Number(x.max) || 1)) * 100));
        return `<div class="cp-meter" style="--i:${i}"><span>${esc(x.label)}</span><em>${esc(num(x.rank))}. sıra</em><i><b style="width:${w.toFixed(1)}%"></b></i></div>`;
      }).join("")}${acts(out(c.url, "Kaynak tablo"))}`; },
    },

    rows: {
      tools: (v) => finder(v, "İçinde ara"),
      body: (v) => cut(v, v.card.items.filter((x) => (x.head ? !v.q : hit(v.q, x.title, x.detail))), 9, (x, i) => (x.head ? `<h5>${esc(x.head)}</h5>` : row(v, i, { key: `x${v.card.items.indexOf(x)}`, title: x.title, sub: x.detail,
        ...(line(x.title, x.detail).length > 110 || x.url ? { more: () => `<p>${esc(line(x.title, x.detail))}</p>${x.url ? acts(out(x.url, "Kaynağı aç")) : ""}` } : {}) }))),
    },

    profile: {
      top: (v) => { const c = v.card; return `${avatar(c.name, c.photo, "cp-av big")}<div class="cp-title"><b>${esc(full(c))}</b><small>${esc(c.sub)}</small></div>${c.link ? btn(v, "Profili aç", () => go(c.link), "cp-link") : ""}`; },
      body: (v) => { const c = v.card; return `<dl class="cp-nums">${c.values.map(([k, x]) => `<div><dd>${esc(x)}</dd><dt>${esc(k)}</dt></div>`).join("")}</dl>
        ${c.interests.length ? `<div class="cp-tags">${c.interests.map((x) => `<button type="button" title="Bu konudaki yayınları bul" ${on(v, () => ask(`${x} konusunda yayın bul`, call("find_papers", { query: x })), x)}>${esc(x)}</button>`).join("")}</div>` : ""}
        ${acts(btn(v, "Yayınları", profileAsk(c.name, "Yayınları", "pubs")), btn(v, "Tezleri", profileAsk(c.name, "Tezleri", "theses")), btn(v, "Projeleri", profileAsk(c.name, "Projeleri", "projects")), btn(v, "İş birlikleri", profileAsk(c.name, "İş birlikleri", "collab")))}`; },
    },

    papers: {
      tools: (v) => finder(v, "Başlık, dergi ya da yazar ara") + seg(v, "sort", v.card.items.length > 2 ? [...(v.card.query && !v.card.sort ? [["", "İlgi"]] : []), ["yeni", "Yeni"], ["atif", "Atıf"]] : [], "Sırala"),
      body: (v) => {
        const rows = v.card.items.filter((p) => hit(v.q, p.title, p.venue, (p.authors || []).join(" "), p.year));
        if (v.sort === "yeni") rows.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
        if (v.sort === "atif") rows.sort((a, b) => (b.citations || 0) - (a.citations || 0));
        return cut(v, rows, 6, (p, i) => {
          const saved = Boolean(favPaper(p));
          return row(v, i, { key: `p${v.card.items.indexOf(p)}`, title: p.title, sub: line(p.year, p.venue, p.citations ? `${num(p.citations)} atıf` : ""),
            more: () => `${p.authors?.length ? `<p class="cp-dim">${esc(p.authors.join(", "))}</p>` : ""}${p.abstract ? `<p>${esc(p.abstract)}</p>` : ""}${acts(out(p.doi ? `https://doi.org/${normDoi(p.doi)}` : p.url, "Yayını aç"),
              btn(v, "Benzerlerini bul", () => ask(`“${p.title}” gibi yayınlar bul`, call("find_papers", { query: p.title.slice(0, 200) }))))}`,
            act: `<button type="button" class="cp-pick" aria-pressed="${saved}" aria-label="${saved ? "Favorilerden çıkar" : "Favorilere ekle"}" title="${saved ? "Favorilerden çıkar" : "Favorilere ekle"}" ${on(v, () => starPaper(v, p), `star${i}`)}>${icon("star")}</button>` });
        });
      },
    },

    ideas: {
      tools: (v) => (v.card.cats?.length ? `<div class="cp-pills" role="group" aria-label="Alan">${v.card.cats.map((c) => `<button type="button" aria-pressed="${c.name === v.card.cat}" ${on(v, () => ask(`${c.name} alanında konu bul`, c.call), c.name)}>${esc(c.name)}</button>`).join("")}</div>` : ""),
      body: (v) => v.card.items.map((x, i) => `<section class="cp-idea" style="--i:${Math.min(i, 9)}"><b>${esc(x.title)}</b><p>${esc(x.why)}</p>${x.method ? `<p class="cp-dim">${esc(x.method)}</p>` : ""}
        ${acts(btn(v, "Yayınları", () => ask(`${x.query} konusunda yayın bul`, call("find_papers", { query: x.query }))), btn(v, "Danışman bul", () => ask(`${x.query} için danışman bul`, call("find_advisors", { query: x.query }))),
          v.card.cat ? btn(v, "Bu alanda konu öner", () => ask(`${x.title} alanında konu öner`, call("topic_ideas", { query: x.title }))) : btn(v, "Konuyu aç", () => ask(`Şu konuyu biraz aç: “${x.title}”. Araştırma sorusu ne olur, hangi veri ve yöntemle yapılır?`)))}</section>`).join(""),
    },

    advisors: {
      body: (v) => cut(v, v.card.items, 6, (a, i) => {
        const run = a.chat_id ? () => go(`#/profil/${a.chat_id}`) : () => ask(`${a.name} profilini çıkar`, call("open_profile", { name: a.name, university: a.institution, mode: "cikar" }));
        return row(v, i, { face: avatar(a.name, "", "cp-av"), title: full(a), sub: line(a.institution, a.department), side: a.match ? count(`%${a.match}`, "uyum") : "",
          more: () => `${dl([["İlgili yayın", num(a.works)], ["Atıf", num(a.citations)], ["Son yayın", a.last_year], ["Yönettiği tez", a.theses ? num(a.theses) : ""]])}${a.topics.length ? `<p class="cp-dim">${esc(a.topics.join(", "))}</p>` : ""}
            ${a.samples.length ? `<ul>${a.samples.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${acts(btn(v, a.chat_id ? "Profili aç" : "Profili çıkar", run, "cp-btn strong"), out(a.yok_url, "YÖK sayfası"))}` });
      }),
    },

    firms: {
      tools: (v) => finder(v, "Firma ya da şehir ara"),
      body: (v) => cut(v, v.card.items.filter((x) => hit(v.q, x.name, x.sub)), 8, (x, i) => row(v, i, { key: x.id, face: logo("firms", x.id, x.name), title: x.name, sub: x.sub,
        side: x.academics ? count(num(x.academics), "akademisyen") : "", go: () => { focus = { firm: { id: x.id, name: x.name } }; go(`#/firma/${encodeURIComponent(x.id)}`); },
        act: v.card.items.length > 1 ? picker(v, x.id, x.name) : "" })) + (v.card.items.length === 1 ? acts(btn(v, "Künyesi", () => ask(`${v.card.items[0].name} künyesi`, call("firm_info", { name: v.card.items[0].name })))) : picked(v, "firma")),
    },

    saved: {
      tools: (v) => finder(v, "Kütüphanemde ara"),
      body: (v) => { let i = 0; return SAVED_NAMES.map(([kind, label]) => [label, v.card.items.filter((x) => x.kind === kind && hit(v.q, x.name, x.sub))]).filter(([, list]) => list.length)
        .map(([label, list]) => `<h5>${label} <em>${list.length}</em></h5>${list.map((x) => row(v, i++, { title: x.name, sub: x.sub, side: icon("chevron"), go: () => go(x.href) })).join("")}`).join("") || none; },
    },

    web: {
      body: (v) => v.card.items.map((x, i) => { const url = safeUrl(x.url); return url ? `<a class="cp-source" style="--i:${i}" href="${esc(url)}" target="_blank" rel="noopener"><b>${esc(x.title)}</b>${x.snippet ? `<small>${esc(x.snippet)}</small>` : ""}${icon("external")}</a>` : ""; }).join(""),
    },
  };

  /** Progress of a profile that is being made; mirrors the job page (startJob in app.js). */
  function jobCard(card) {
    const el = document.createElement("article"), born = Date.now();
    let watched = false;
    el.className = "cp-card cp-k-job";
    el.innerHTML = `<header class="cp-top">${avatar(card.name, "", "cp-av")}<div class="cp-title"><b>${esc(card.name)}</b><small>${esc(card.sub)}</small></div></header>
      <div class="cp-progress"><i></i></div><p class="cp-now"></p><div class="cp-acts"></div>`;
    const button = (label, run, cls = "cp-btn") => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = label; b.onclick = run; return b; };
    const paint = () => {
      const job = S.jobs[card.id], saved = S.chats.find((c) => c.job_id === card.id), old = el.dataset.state;
      const state = saved ? "done" : job?.failed ? "fail" : job ? "run" : Date.now() - born > 6000 ? "gone" : "run";
      if (job && !job.done) watched = true;
      const text = job ? line($(".now", job.node)?.textContent.trim(), $(".live-count", job.node)?.textContent.trim()) : "";
      $(".cp-progress i", el).style.width = state === "done" ? "100%" : (job && $(".progress div", job.node)?.style.width) || "6%";
      $(".cp-now", el).textContent = state === "done" ? "Profil hazır." : state === "gone" ? "Sayfa yenilendiği için ilerlemesi izlenemiyor. Biten profil Akademisyenler listesinde görünür."
        : state === "fail" ? text || "Profil çıkarılamadı." : job?.done ? "Kaydediliyor" : text || "Başlıyor";
      if (state === old) return state;
      el.dataset.state = state;
      if (state === "done" || state === "fail") ended(card.who);
      $(".cp-acts", el).replaceChildren(...(state === "done" ? [button("Profili aç", () => go(`#/profil/${saved.id}`), "cp-btn strong"), button("Özeti", profileAsk(saved.name, "Özeti", "summary")), button("Tezleri", profileAsk(saved.name, "Tezleri", "theses"))]
        : state === "run" && job ? [button("İlerlemeyi izle", () => go(`#/is/${card.id}`))] : state === "gone" ? [button("Akademisyenler", () => go("#/akademisyenler"))] : []));
      if (state === "done" && watched) tell(`**${saved.name}** profili hazır.`, [], [{ label: "Özetini göster", call: call("profile_info", { name: saved.name, section: "summary" }) },
        { label: "En çok atıf alan yayınları", call: call("profile_info", { name: saved.name, section: "pubs", sort: "atif" }) }, { label: "Projeleri", call: call("profile_info", { name: saved.name, section: "projects" }) }]);
      return state;
    };
    const tick = () => { if (el.isConnected && paint() === "run") setTimeout(tick, 900); };
    setTimeout(tick, 60);
    return el;
  }

  function cardView(card, fresh = true) {
    if (card.kind === "job") return jobCard(card);
    const kind = CARDS[card.kind], el = document.createElement("article");
    if (!kind) { el.hidden = true; return el; }
    el.className = `cp-card cp-k-${card.kind}${fresh ? " cp-new" : ""}`;
    el.innerHTML = '<header class="cp-top"></header><div class="cp-tools"></div><div class="cp-body"></div>';
    const [top, tools, body] = el.children;
    const v = { card, el, q: "", sort: card.sort || "", more: 0, open: new Set(), shut: new Set(), picks: new Set(), h: [], b: [], zone: "h" };
    v.head = () => { v.zone = "h"; v.h = []; top.innerHTML = (kind.top || heading)(v); tools.innerHTML = kind.tools?.(v) || ""; tools.hidden = !tools.innerHTML; };
    v.list = () => { v.zone = "b"; v.b = []; body.innerHTML = kind.body(v) + (card.note ? `<p class="cp-foot">${esc(card.note)}</p>` : ""); };
    el.addEventListener("click", (e) => { const t = e.target.closest("[data-cp]"); if (t) v[t.dataset.cp[0]][Number(t.dataset.cp.slice(1))]?.(t); });
    el.addEventListener("input", (e) => { if (e.target.matches("[data-cpq]")) { v.q = e.target.value; v.more = 0; v.list(); } });
    el.addEventListener("change", (e) => { const name = e.target.dataset.cps; if (name) { v[name] = e.target.value; v.more = 0; v.list(); } });
    try { v.head(); v.list(); } catch (e) { console.error("Assistant card failed", card.kind, e); el.hidden = true; }  // one broken card must not stop the chat
    el.redraw = () => keep(v, v.list);
    if (fresh) setTimeout(() => el.classList.remove("cp-new"), 1000);
    return el;
  }

  // ------------------------------------------------------------------ voice: the same tools through /ws/assistant
  function voiceMode() {
    const { Assistant, svg } = window.AkademikIzVoice;
    return class extends Assistant {
      render() {  // runs inside the constructor of Assistant
        this.saved = { results: [], messages: messages.filter((m) => m.text).slice(-24).map((m) => ({ speaker: m.role === "user" ? "user" : "assistant", text: m.text.slice(0, 600) })) };
        this.root.innerHTML = `<canvas class="va-orb" aria-hidden="true"></canvas><div class="va-id"><b class="va-name">Asistan</b><span class="va-status" role="status"></span></div>
          <button type="button" class="va-start" hidden></button><p class="va-note" hidden></p>
          <button type="button" class="cp-icon va-mic" aria-label="Mikrofonu kapat ya da aç" title="Mikrofonu kapat ya da aç" hidden>${svg("mic")}</button>
          <button type="button" class="cp-icon va-end" aria-label="Sesli konuşmayı bitir" title="Sesli konuşmayı bitir" hidden>${svg("stop")}</button>`;
        $(".va-mic", this.root).onclick = () => this.setMuted(!this.muted);
        $(".va-end", this.root).onclick = () => this.stop(true);
      }
      hello() { return { page: place(), focus }; }
      turn() { if (!this.reply) { this.reply = { role: "assistant", text: "", cards: [], chips: [] }; add(this.reply); } return this.reply; }
      onMessage(e) {
        if (!/^\{"type":\s*"copilot"/.test(e.data)) { super.onMessage(e); return; }
        receive(this.turn(), JSON.parse(e.data)); follow(false);
      }
      bubble(speaker, text, partial) {
        if (!text) return;
        const user = speaker === "user";
        if (user && !this.heard) { this.reply = null; this.heard = { role: "user", text }; add(this.heard); }
        const m = user ? this.heard : this.turn();
        m.text = text;
        if (user) views.get(m).el.textContent = text; else views.get(m).text.innerHTML = rich(text);
        follow(false);
        if (partial) return;
        this.saved.messages.push({ speaker: user ? "user" : "assistant", text });
        if (user) this.heard = null; else this.reply = null;
        save();
      }
      addNote(text, error, once) {
        if (once && log.lastElementChild?.textContent === text) return;
        const el = document.createElement("p");
        el.className = `cp-note${error ? " err" : ""}`; el.textContent = text; log.append(el); follow();
      }
      results() {} restore() {} reset() {}
      stop(byUser) {
        super.stop(byUser);
        if (voice !== this) return;
        voice = null; this.root.remove(); panel.classList.remove("talking");
      }
    };
  }

  let calling = false;  // a second click while the settings are read must not open a second session
  async function talk() {
    if (voice) { voice.stop(true); return; }
    if (calling) return;
    calling = true;
    try { await startTalk(); } finally { calling = false; }
  }
  async function startTalk() {
    if (!window.AkademikIzVoice) { toast("Sesli konuşma yüklenemedi. Sayfayı yenileyin."); return; }
    if (ready === null) try { ready = Boolean((await api("/api/settings/assistant", { quiet: true })).ready); } catch { /* asked again next time */ }
    if (ready === false) { ready = null; toast('Sesli konuşmak için <a href="#/sistem">Ayarlar</a>\'da Gemini anahtarı gerekli.', 7000); return; }
    if (panel.hidden) return;  // closed in the meantime
    const root = document.createElement("div");
    root.className = "cp-voice"; root.dataset.state = "idle";
    $(".cp-form", panel).prepend(root); panel.classList.add("talking");
    voice = new (voiceMode())(root, "copilot");
    voice.start(true);
  }

  // ------------------------------------------------------------------ panel
  const grow = () => { input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight, 150)}px`; };

  function submit() {
    const text = input.value.trim();
    if (!text) { if (request) request.abort(); return; }
    input.value = ""; grow(); busy();
    if (voice?.ws?.readyState === 1) voice.ws.send(JSON.stringify({ type: "text", text })); else ask(text);
  }

  function redraw() {
    drawn = true; drawnFor = "";
    log.replaceChildren(); messages.forEach((m) => show(m, false));
    refresh(); log.scrollTop = log.scrollHeight;
  }

  /** On a wide screen the page stays beside the panel. */
  function layout() {
    window.dispatchEvent(new Event("resize"));  // charts and maps measure themselves again
  }

  function open(type = true) {
    if (document.documentElement.classList.contains("tour-on")) return;  // the guide is running
    if (panel.hidden) {
      $("#guidePanel")?.setAttribute("hidden", ""); $("#guideFab")?.setAttribute("aria-expanded", "false");
      panel.hidden = false; document.documentElement.classList.add("cp-open");
      fab.setAttribute("aria-expanded", "true"); fab.classList.remove("news");
      try { sessionStorage.setItem(OPENED, "1"); } catch { /* not remembered */ }
      if (drawn) refresh(); else redraw();
      layout();
    }
    panel.classList.remove("cp-away");
    if (type && matchMedia("(pointer: fine)").matches) input.focus({ preventScroll: true });
  }

  function close() {
    if (panel.hidden) return;
    const inside = panel.contains(document.activeElement);
    voice?.stop(true);
    panel.hidden = true; document.documentElement.classList.remove("cp-open"); fab.setAttribute("aria-expanded", "false");
    try { sessionStorage.removeItem(OPENED); } catch { /* not remembered */ }
    layout();
    if (inside) fab.focus({ preventScroll: true });
  }

  function mount() {
    fab = document.createElement("button");
    fab.id = "copilotFab"; fab.type = "button"; fab.className = "copilot-fab";
    fab.setAttribute("aria-controls", "copilot"); fab.setAttribute("aria-expanded", "false");
    fab.innerHTML = '<span class="cp-orb" aria-hidden="true"></span><span>Asistan</span>';
    panel = document.createElement("aside");
    panel.id = "copilot"; panel.className = "copilot"; panel.hidden = true; panel.setAttribute("aria-label", "Asistan");
    panel.innerHTML = `<header class="cp-head"><span class="cp-orb" aria-hidden="true"></span><div><b>Asistan</b><small class="cp-place"></small></div>
        <button type="button" class="cp-icon" data-cp-new title="Yeni sohbet" aria-label="Yeni sohbet">${icon("plus")}</button>
        <button type="button" class="cp-icon" data-cp-close title="Kapat" aria-label="Asistanı kapat">${icon("x")}</button></header>
      <div class="cp-log" tabindex="-1"></div>
      <button type="button" class="cp-peek">${icon("external")}Açılan sayfayı göster</button>
      <div class="cp-strip" role="group" aria-label="Bu sayfa için öneriler"></div>
      <form class="cp-form"><div class="cp-box"><textarea rows="1" maxlength="2000" aria-label="Asistana yaz"></textarea>
        <button type="button" class="cp-icon cp-mic" title="Sesli konuş" aria-label="Sesli konuş">${window.AkademikIzVoice?.svg("mic") || ""}</button>
        <button type="submit" class="cp-send"></button></div></form>
      <p class="sr-only" role="status"></p>`;
    document.body.append(fab, panel);
    log = $(".cp-log", panel); strip = $(".cp-strip", panel); input = $("textarea", panel); live = $(".sr-only", panel);
    busy();
    fab.onclick = () => open();
    $("[data-cp-close]", panel).onclick = close;
    $(".cp-peek", panel).onclick = close;
    $("[data-cp-new]", panel).onclick = () => {
      request?.abort(); voice?.stop(true);
      if (messages.length) before = { messages, focus };
      messages = []; focus = {}; redraw(); save(); input.focus();
    };
    $(".cp-mic", panel).onclick = talk;
    $(".cp-form", panel).onsubmit = (e) => { e.preventDefault(); submit(); };
    input.addEventListener("input", () => { grow(); busy(); });
    input.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
      if (e.key === "ArrowUp" && !input.value) {  // the last request again, to change a word
        const last = messages.findLast?.((m) => m.role === "user");
        if (last) { e.preventDefault(); input.value = last.text; grow(); }
      }
    });
    panel.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (e.target.matches("[data-cpq]") && e.target.value) return;  // clears the search box only
      if (request) request.abort(); else close();
    });
    addEventListener("hashchange", refresh);
    if ($("#crumbs")) new MutationObserver(refresh).observe($("#crumbs"), { childList: true });  // the name of the page arrives after its address
    [docked, roomy].forEach((q) => q.addEventListener("change", layout));
    const modal = $("#modal");
    if (modal) new MutationObserver(() => { panel.inert = fab.inert = !modal.hidden; }).observe(modal, { attributes: true, attributeFilter: ["hidden"] });
    try { const d = JSON.parse(localStorage.getItem(STORE) || "{}"); messages = Array.isArray(d.messages) ? d.messages : []; focus = d.focus || {}; } catch { messages = []; }
    let again = false;
    try { again = sessionStorage.getItem(OPENED) === "1"; } catch { /* starts closed */ }
    if (again && docked.matches) open(false);
  }

  window.AkademikIzAsistan = {
    open: () => open(), close, ask,
    aside: () => { if (!docked.matches) close(); },  // the guide needs the place on narrow screens
  };
  mount();
})();
