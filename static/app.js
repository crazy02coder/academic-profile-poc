// Akademik İz — arayüz (bağımlılıksız). Görünümler hash yönlendirmesiyle açılır:
//   #/                      Ana sayfa (tek arama kutusu)
//   #/akademisyenler?q=     YÖK'te ad araması + incelenen profiller
//   #/universiteler         YÖK'teki tüm üniversiteler
//   #/universite/<id>       Fakülte → bölüm → akademisyen (YÖK kurum dizini)
//   #/kurum?u=<url>         Kurum sitesinden okunan dizin (Scrapling + Gemini)
//   #/firmalar, #/firma/<id>
//   #/ara?q=<konu>          Konular
//   #/kutuphane             Favori makaleler ve akademisyenler
//   #/sistem                Servis durumu, REA site tarifleri
//   #/profil/<sohbet-id>    Akademisyen profili; #/is/<iş-id> profil hazırlanırken canlı ilerleme
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => { if (!u || typeof u !== "string") return ""; try { const x = new URL(u, location.href); return ["http:", "https:"].includes(x.protocol) ? x.href : ""; } catch { return ""; } };
const safeImg = (u) => (/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(u || "") ? u : safeUrl(u));
const fold = (s) => String(s || "").toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, " ").trim();
const normDoi = (d) => String(d || "").toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").trim();
const initials = (n) => (n || "?").replace(/(prof|doç|doc|dr|öğr|ogr|üyesi|gör|arş)\.?/gi, "").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toLocaleUpperCase("tr");
const fmtNum = (n) => (n == null ? "—" : Number(n).toLocaleString("tr-TR"));

// ------------------------------------------------------------------- simgeler
const ICONS = {
  partners: '<circle cx="8.5" cy="12" r="5.5"/><circle cx="15.5" cy="12" r="5.5"/>',
  cv: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M6.8 14.4c.4-1.3 1.2-2 2.2-2s1.8.7 2.2 2M14 8h3M14 11h3"/><polyline points="8 17.6 10 19 14 15.8"/>',
  filecheck: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><polyline points="14 3 14 8 19 8"/><polyline points="8.8 14.5 11 16.7 15.2 12.3"/>',
  trend: '<polyline points="3 17 9 11 13 15 21 7"/><polyline points="15 7 21 7 21 13"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  dots: '<circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-6h4v6"/>',
  arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/>',
  compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  search: '<circle cx="11" cy="11" r="7.5"/><line x1="21" y1="21" x2="16.6" y2="16.6"/>',
  filter: '<path d="M4 5h16l-6 7v6l-4 2v-8z"/>',
  map: '<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  building: '<path d="M3 21h18"/><path d="M5 21V10l7-5 7 5v11"/><path d="M9 21v-6h6v6"/><path d="M9 11h.01M15 11h.01"/>',
  bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  chevron: '<polyline points="9 18 15 12 9 6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22 6 12 13 2 6"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  panelToggle: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16m7-11-3 3 3 3"/>',
  menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/><line x1="14" y1="4" x2="10" y2="20"/>',
  atom: '<circle cx="12" cy="12" r="1.6"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 4 13c0-6 6-10 16-10 0 10-4 16-10 16z"/><path d="M4 21c4-5 7-8 12-11"/>',
  scale: '<path d="M12 3v18"/><path d="M5 21h14"/><path d="M3 7h18"/><path d="M6 7l-3 7a3 3 0 0 0 6 0z"/><path d="M18 7l-3 7a3 3 0 0 0 6 0z"/>',
  flame: '<path d="M12 22c4 0 7-3 7-7 0-5-4-7-5-11-2 2-3 4-3 6-1-1-2-2-2-4-2 2-4 5-4 9 0 4 3 7 7 7z"/>',
  play: '<polygon points="7 4 20 12 7 20"/>',
  sparkle: '<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  award: '<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>',
  news: '<path d="M4 4h13v16H5a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1z"/><path d="M17 9h4v9a2 2 0 0 1-2 2h-2"/><path d="M7 8h6M7 12h6M7 16h4"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  cap: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
};
const icon = (name) => `<i data-icon="${name}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ""}</svg></i>`;
function hydrateIcons(root = document) {
  $$("i[data-icon]:empty", root).forEach((el) => { el.outerHTML = icon(el.dataset.icon); });
}

// ------------------------------------------------------------------- durum
const S = {
  fav: { papers: [], people: [], universities: [], firms: [] }, chats: [],
  result: null, jobId: null, chatId: null, paperRequest: null,
  jobs: {},            // iş id → { node, es, name, done }
  dir: null,           // kurum sitesi dizini durumu
  uni: null,           // YÖK üniversite dizini durumu
  candidates: [],      // YÖK ad aramasında bulunan kişiler
  registry: new Map(), // ekrandaki yayınlar: id → { paper, source }
  staffRegistry: new Map(), // sıralamadan bağımsız kadro eylemleri
  lists: {},           // dışa aktarılabilir listeler
  listMeta: {},        // liste → { file: dosya adı kökü, person, title } (dışa aktarmada akademisyen adı)
};
let regSeq = 0;
function reg(paper, source) { const id = `r${++regSeq}`; S.registry.set(id, { paper, source }); return id; }

const view = () => $("#view");
function setView(html, cls = "") {
  // Yeni sayfanın kartları, bu fonksiyon çağrılmadan önce (şablon kurulurken) kayda alınır: kayıt körlemesine
  // silinirse o kartlara tıklamak işe yaramaz (Kütüphanem'deki makaleler açılmıyordu). Yalnız yeni sayfada geçmeyen
  // eski kayıtlar atılır.
  const used = new Set([...String(html).matchAll(/="(r\d+)"/g)].map((m) => m[1]));
  for (const key of [...S.registry.keys()]) if (!used.has(key)) S.registry.delete(key);
  S.staffRegistry.clear();
  const v = view();
  v.innerHTML = `<div class="enter ${cls}">${html}</div>`;
  window.decorateWorkspace?.(v.firstElementChild);
  hydrateIcons(v);
  animateCounts(v);
  v.scrollTop = 0;
  return v.firstElementChild;
}

// ------------------------------------------------------------------- hareket
const calmMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(.2,.7,.2,1)";
const TX = {
  cubeFrame(angle, r) { return `translateZ(${-r}px) rotateY(${angle}deg) translateZ(${r}px)`; },
  cube(el, dir, phase) {
    const r = Math.max(160, el.offsetWidth || 600) / 2, [a, b] = phase === "in" ? [dir * 90, 0] : [0, -dir * 90];
    return el.animate([
      { transform: TX.cubeFrame(a, r), filter: `brightness(${phase === "in" ? .72 : 1})` },
      { transform: TX.cubeFrame(b, r), filter: `brightness(${phase === "in" ? 1 : .72})` },
    ], { duration: 620, easing: "cubic-bezier(.65,0,.35,1)" });
  },
  // Okuma köşesi için: kapak sol kenarından menteşe gibi açılır
  flip(el, { delay = 0 } = {}) {
    return el.animate([{ transformOrigin: "0% 50%", transform: "perspective(1400px) rotateY(0deg)" }, { transformOrigin: "0% 50%", transform: "perspective(1400px) rotateY(-165deg)" }],
      { duration: 900, delay, easing: "cubic-bezier(.6,.05,.3,1)", fill: "forwards" });
  },
};
// Sayılar sıfırdan yukarı sayar: count(n) ile yazılan her öğe için.
const count = (n) => `<span data-count="${Number(n) || 0}">${fmtNum(n)}</span>`;
function animateCounts(root = document) {
  if (calmMotion()) return;
  $$("[data-count]", root).forEach((el) => {
    const end = +el.dataset.count;
    delete el.dataset.count;
    if (end < 2) return;
    const start = performance.now(), ms = Math.min(1900, 1000 + end * 3);
    const tick = (now) => {
      if (!el.isConnected) return;
      const t = Math.min(1, (now - start) / ms);
      el.textContent = fmtNum(Math.round(end * (1 - (1 - t) ** 3)));
      if (t < 1) requestAnimationFrame(tick);
    };
    el.textContent = "0";
    requestAnimationFrame(tick);
  });
}
const uiMotions = new WeakMap();
function uiMotion(el, frames, duration = 220) {
  if (!el) return;
  uiMotions.get(el)?.cancel();
  if (!calmMotion()) uiMotions.set(el, el.animate(frames, {duration, easing:"cubic-bezier(.2,.76,.26,1)"}));
}
// Start after the first paint so building the dialog cannot consume the entrance.
const cardMotions = new WeakMap();
function moveCard(card, closing, backdrop, done, side = false) {
  const previous = cardMotions.get(card);
  if (previous?.closing && closing) return;
  const reduced = calmMotion();
  const start = closing || previous ? getComputedStyle(card) : null;
  const opacity = start?.opacity || "0";
  const transform = start?.transform || (side ? "translateX(-34px) scale(.96)" : "translateY(42px) scale(.91)");
  const shade = backdrop && (closing || previous) ? getComputedStyle(backdrop).opacity : "0";
  previous?.cancel();
  if (!card.animate || document.hidden) { done?.(); return; }
  const duration = reduced ? 170 : closing ? 265 : 440;
  const frames = reduced ? [{opacity},{opacity:closing ? 0 : 1}] : closing ? [
    {opacity,transform},
    {opacity:0,transform:side ? "translateX(-26px) scale(.96)" : "translateY(32px) scale(.935)"}
  ] : [
    {opacity,transform,easing:"cubic-bezier(.15,.65,.25,1)"},
    {opacity:1,transform:side ? "translateX(4px) scale(1.006)" : "translateY(-5px) scale(1.012)",offset:.68,easing:"ease-in-out"},
    {opacity:1,transform:"none"}
  ];
  const animations = [card.animate(frames, {duration,fill:"both",easing:closing ? "cubic-bezier(.4,0,.75,.5)" : "linear"})];
  if (backdrop) animations.push(backdrop.animate([{opacity:shade},{opacity:closing ? 0 : 1}],
    {duration:closing ? duration : Math.min(230,duration),fill:"both",easing:closing ? "ease-in" : "ease-out"}));
  let frame;
  const motion = {closing,cancel() {
    cancelAnimationFrame(frame);
    cardMotions.delete(card);
    animations.forEach(a => a.cancel());
  }};
  cardMotions.set(card,motion);
  Promise.all(animations.map(a => a.finished)).then(() => {
    if (cardMotions.get(card) !== motion) return;
    motion.cancel();
    done?.();
  }, () => {}); // Reopening replaces a pending dismissal.
  if (!closing) {
    animations.forEach(a => { a.pause(); a.currentTime = 0; });
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => animations.forEach(a => a.play()));
    });
  }
}
function revealCard(card, backdrop, side) { moveCard(card, false, backdrop, null, side); }
function dismissCard(card, done, backdrop, side) { moveCard(card, true, backdrop, done, side); }
function revealSection(tab, previous, panel) {
  if (!tab || !panel || previous === tab) return;
  const dir = previous && (previous.compareDocumentPosition(tab) & Node.DOCUMENT_POSITION_PRECEDING) ? -1 : 1;
  const vertical = getComputedStyle(tab.parentElement).flexDirection === "column";
  const axis = vertical ? "Y" : "X";
  if (panel.id !== "academicUniversity") uiMotion(panel, [{opacity:.35,transform:`translate${axis}(${dir * 12}px)`},{opacity:1,transform:"none"}]);
  uiMotion(tab, [{transform:"scale(.97)"},{transform:"scale(1.018)",offset:.65},{transform:"none"}],240);
  const layout = tab.closest(".detail-layout");
  if (layout && layout.getBoundingClientRect().top < view().getBoundingClientRect().top)
    layout.scrollIntoView({block:"start",behavior:"instant"});
}
function switchTab(tab) {
  const tabs = $$(".tab", tab.parentElement), prev = tabs.find(x => x.classList.contains("active"));
  if (prev === tab) return;
  tabs.forEach(x => {
    x.classList.toggle("active", x === tab);
    x.setAttribute("aria-selected", String(x === tab));
  });
  const host = tab.closest(".detail-layout") || view();
  for (const panel of $$(".panel", host)) {
    const on = panel.dataset.panel === tab.dataset.tab;
    panel.classList.toggle("active", on);
    if (on) revealSection(tab, prev, panel);
  }
}
// Arama kutusunda yazılıp silinen örnekler; kutu odaklanınca ya da sayfa değişince durur.
function typePlaceholder(input, phrases) {
  input.placeholder = phrases[0];
  if (calmMotion()) return;
  let i = 0, n = phrases[0].length, back = true, wait = 26;
  const tick = () => {
    if (!input.isConnected || document.activeElement === input || input.value) { if (input.isConnected) setTimeout(tick, 600); return; }
    if (wait > 0) { wait -= 1; setTimeout(tick, 60); return; }
    n += back ? -1 : 1;
    input.placeholder = phrases[i].slice(0, Math.max(0, n)) || " ";
    if (back && n <= 0) { back = false; i = (i + 1) % phrases.length; n = 0; }
    else if (!back && n >= phrases[i].length) { back = true; wait = 26; }
    setTimeout(tick, back ? 26 : 52);
  };
  setTimeout(tick, 600);
}

// ------------------------------------------------------------------- tema (açık / koyu)
const storedTheme = () => { try { return localStorage.getItem("theme"); } catch { return null; } };
function applyTheme(next) {
  document.documentElement.dataset.theme = next;
  $('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#000000" : "#ffffff");
  const btn = $("#themeBtn");
  if (btn) { btn.title = next === "dark" ? "Açık temaya geç" : "Koyu temaya geç"; btn.setAttribute("aria-label", btn.title); }
}
// Yeni tema tıklanan noktadan dairesel açılır; desteklemeyen tarayıcıda renkler yumuşakça geçer.
function toggleTheme(ev) {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("theme", next); } catch { /* tercih bu oturumla sınırlı kalır */ }
  if (calmMotion()) { applyTheme(next); return; }
  if (!document.startViewTransition) {
    document.documentElement.classList.add("theme-fade");
    applyTheme(next);
    setTimeout(() => document.documentElement.classList.remove("theme-fade"), 360);
    return;
  }
  const x = ev.clientX, y = ev.clientY, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(() => applyTheme(next));
  vt.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
    { duration: 560, easing: EASE, pseudoElement: "::view-transition-new(root)" })).catch(() => {});
}
function setCrumbs(items) {
  $("#crumbs").innerHTML = items.map((c, i) => (i === items.length - 1 ? `<b>${esc(c.label)}</b>`
    : `<a href="${esc(c.href)}">${esc(c.label)}</a>${icon("chevron")}`)).join("");
}
function setNav(key) {
  const previous = $("#side .active");
  let active = null;
  $$("[data-nav]").forEach((a) => { const on = a.dataset.nav === key; a.classList.toggle("active", on); if (on) { a.setAttribute("aria-current","page"); active = a; } else a.removeAttribute("aria-current"); });
  if (active && active !== previous) {
    uiMotion($("i",active), [{transform:"scale(.78)"},{transform:"scale(1.13)",offset:.56},{transform:"none"}],260);
    // The highlight slides from the previous page's row to the new one.
    if (!calmMotion() && previous?.parentElement === active.parentElement) active.animate(
      [{transform:`translateY(${previous.offsetTop - active.offsetTop}px)`},{transform:"none"}],
      {duration:360,easing:"cubic-bezier(.3,1.2,.4,1)",pseudoElement:"::before"});
  }
  $("#app").classList.remove("menu-open");
  syncSidebar();
}

// Onay penceresi: ortada, yayla açılan kutu. Promise<boolean> döner (Esc ve dışına basmak "vazgeç").
function askBox({ title, text = "", ok = "Tamam", cancel = "Vazgeç", icon: ic = "sparkle", danger = false }) {
  return new Promise((resolve) => {
    const layer = document.createElement("div");
    layer.className = "ask-layer";
    layer.innerHTML = `<div class="ask-box" role="alertdialog" aria-modal="true" aria-label="${esc(title)}"><span class="ask-icon ${danger ? "danger" : ""}">${icon(ic)}</span><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ""}
      <div class="ask-actions"><button type="button" class="btn" data-no>${esc(cancel)}</button><button type="button" class="btn primary ${danger ? "danger" : ""}" data-yes>${esc(ok)}</button></div></div>`;
    document.body.appendChild(layer); hydrateIcons(layer);
    const card = $(".ask-box", layer);
    revealCard(card, layer);
    const done = value => {
      document.removeEventListener("keydown", key);
      layer.onclick = null;
      dismissCard(card, () => { layer.remove(); resolve(value); }, layer);
    };
    const key = (e) => { if (e.key === "Escape") done(false); if (e.key === "Enter") done(true); };
    document.addEventListener("keydown", key);
    layer.onclick = (e) => { if (e.target === layer || e.target.closest("[data-no]")) done(false); else if (e.target.closest("[data-yes]")) done(true); };
    $("[data-yes]", layer).focus();
  });
}
function toast(html, ms = 4200) {
  const el = document.createElement("div");
  // Tür, metnin başındaki işaretten anlaşılır; altta kalan süreyi gösteren çubuk vardır.
  const text = String(html), kind = /hata|başarısız|ulaşılamadı|alınamadı|silinemedi/i.test(text) ? "err" : /kaydedildi|eklendi|tamam|güncellendi|kopyalandı|hazır/i.test(text) ? "ok" : "info";
  el.className = `toast ${kind}`; el.style.setProperty("--ms", `${ms}ms`); el.innerHTML = `<span class="toast-dot"></span><div>${html}</div>`;
  $("#toasts").appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 320); }, ms);
}

let busyN = 0;
function busy(d) { busyN += d; document.body.classList.toggle("is-busy", busyN > 0); }
async function api(url, opts = {}) {
  const { quiet = false, ...requestOptions } = opts;
  if (!quiet) busy(1);
  try {
    const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...requestOptions });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const error = new Error(typeof err.detail === "string" ? err.detail : `İstek başarısız (HTTP ${res.status}).`);
      error.status = res.status;
      throw error;
    }
    return await res.json();
  } finally { if (!quiet) busy(-1); }
}
const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body) });

// Canlı WoS doğrulaması kendi katmanında kalır; profil, drawer ve yayın filtrelerini değiştirmez.
let wosVerification = null;
function createWosVerification() {
  const dialog = document.createElement("dialog"), launcher = document.createElement("button");
  dialog.className = "wos-verification";
  dialog.setAttribute("aria-labelledby", "wosVerificationTitle");
  dialog.setAttribute("aria-describedby", "wosVerificationDescription");
  dialog.innerHTML = `<header class="wos-verification-head"><div><h2 id="wosVerificationTitle">WoS doğrulaması</h2>
    <p id="wosVerificationDescription">Doğrulamayı tamamlayın; tarama otomatik devam edecek.</p></div>
    <button class="btn sm ghost" type="button" data-wos-hide autofocus>${icon("x")}Şimdilik gizle</button></header>
    <div class="wos-verification-meta"><span data-wos-host></span><span data-wos-title></span>
      <select class="select" data-wos-session aria-label="Bekleyen doğrulama" hidden></select></div>
    <div class="wos-verification-stage" data-wos-stage data-ready="false">
      <canvas tabindex="0" aria-label="Canlı WoS doğrulama ekranı" aria-describedby="wosVerificationHelp" hidden>Canlı WoS doğrulama ekranı</canvas>
      <textarea class="wos-verification-input" tabindex="-1" aria-label="Doğrulama ekranına yazın" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
      <div class="wos-verification-cover"><span data-wos-cover>Bağlanıyor…</span></div>
    </div>
    <footer class="wos-verification-footer"><div><span data-wos-status role="status" aria-live="polite">Bağlanıyor…</span>
      <small id="wosVerificationHelp">Ekrana tıklayın veya sürükleyin. Esc paneli gizler.</small></div>
      <div class="wos-verification-actions"><button class="btn sm ghost" type="button" data-wos-keyboard disabled>Klavye</button>
        <button class="btn sm" type="button" data-wos-reconnect hidden>${icon("refresh")}Yeniden bağlan</button>
        <button class="btn sm" type="button" data-wos-cancel disabled>Taramayı atla</button></div></footer>`;
  launcher.type = "button"; launcher.className = "btn wos-verification-launcher"; launcher.hidden = true;
  document.body.append(dialog, launcher);
  const canvas = $("canvas", dialog), keyboard = $("textarea", dialog), stage = $("[data-wos-stage]", dialog);
  const status = $("[data-wos-status]", dialog), cover = $("[data-wos-cover]", dialog);
  const sessions = $("[data-wos-session]", dialog), cancel = $("[data-wos-cancel]", dialog);
  const reconnect = $("[data-wos-reconnect]", dialog), keyboardButton = $("[data-wos-keyboard]", dialog);
  const seen = new Set(), finished = new Set();
  let items = new Map(), selectedId = null, previousFocus = null, socket = null, socketEpoch = 0;
  let ready = false, hasFrame = false, cancelPending = false, composing = false, touchFocus = false;
  let pointerId = null, pendingMove = null, moveTimer = null, lastMove = 0, pendingWheel = null, wheelTimer = null;
  let pollTimer = null, pollRequest = null, reconnectTimer = null, reconnectAttempt = 0, stopped = false;
  let missingTimer = null, missingId = null, listedIds = new Set(), sessionOptions = "";
  const setStatus = (message) => { if (status.textContent !== message) status.textContent = message; cover.textContent = message; };
  const inputReady = () => dialog.open && ready && hasFrame && !cancelPending && socket?.readyState === WebSocket.OPEN;
  const updateControls = () => {
    stage.dataset.ready = String(inputReady());
    canvas.setAttribute("aria-disabled", String(!inputReady()));
    keyboardButton.disabled = !inputReady(); cancel.disabled = !ready || cancelPending;
  };
  const send = (message) => {
    if (socket?.readyState !== WebSocket.OPEN) return false;
    try { socket.send(JSON.stringify(message)); return true; } catch { return false; }
  };
  const release = () => {
    clearTimeout(moveTimer); moveTimer = null; pendingMove = null;
    clearTimeout(wheelTimer); wheelTimer = null; pendingWheel = null;
    const captured = pointerId; pointerId = null;
    if (captured != null && canvas.hasPointerCapture(captured)) canvas.releasePointerCapture(captured);
    if (ready) send({ type: "release" });
  };
  const disconnect = () => {
    clearTimeout(reconnectTimer); reconnectTimer = null;
    release(); socketEpoch += 1; ready = false; hasFrame = false;
    const old = socket; socket = null;
    if (old) { old.onclose = null; old.close(); }
    keyboard.value = ""; composing = false; updateControls();
  };
  const syncList = () => {
    const list = [...items.values()];
    launcher.hidden = !list.length || dialog.open;
    launcher.innerHTML = `${icon("globe")}WoS doğrulaması${list.length > 1 ? ` <span class="count">${list.length}</span>` : ""}`;
    sessions.hidden = list.length < 2;
    const value = selectedId;
    const options = list.map((item, index) => `<option value="${esc(item.id)}">${esc(item.title || item.host || `Doğrulama ${index + 1}`)}</option>`).join("");
    if (sessionOptions !== options) { sessions.innerHTML = options; sessionOptions = options; }
    if (value) sessions.value = value;
  };
  const hide = () => {
    if (!dialog.open) return;
    disconnect(); dialog.close(); syncList();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    previousFocus = null;
  };
  const showNext = () => {
    if (dialog.open || document.hidden || stopped) return;
    const next = [...items.values()].find((item) => !seen.has(item.id));
    if (next) show(next.id);
  };
  const finish = (id, result, message) => {
    if (finished.has(id)) return;
    if (missingId === id) { clearTimeout(missingTimer); missingTimer = null; missingId = null; }
    finished.add(id); items.delete(id);
    if (selectedId === id) { hide(); selectedId = null; }
    syncList();
    const text = result === "solved" ? "WoS doğrulaması tamamlandı; tarama devam ediyor."
      : result === "cancelled" ? "WoS doğrulaması atlandı."
      : result === "expired" ? "WoS doğrulamasının süresi doldu." : message || "WoS doğrulama oturumu sona erdi.";
    toast(esc(text));
    if (result === "solved") document.dispatchEvent(new CustomEvent("wos-verification-solved", { detail: { id } }));
    showNext();
  };
  const connect = () => {
    if (!dialog.open || !items.has(selectedId) || document.hidden || stopped) return;
    disconnect();
    const id = selectedId, epoch = socketEpoch, current = () => epoch === socketEpoch && selectedId === id && dialog.open;
    setStatus("Canlı ekrana bağlanıyor…"); reconnect.hidden = true;
    const url = new URL(`/api/wos/verification/${encodeURIComponent(id)}/stream`, location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    let ws;
    try { ws = new WebSocket(url); } catch {
      setStatus("Canlı bağlantı kurulamadı. Yeniden bağlanabilirsiniz."); reconnect.hidden = false; return;
    }
    socket = ws; ws.binaryType = "blob";
    let pendingFrame = null, decoding = false;
    const drawFrame = async () => {
      decoding = true;
      while (pendingFrame && current()) {
        const frame = pendingFrame; pendingFrame = null;
        let bitmap = null, objectUrl = null;
        try {
          if (typeof createImageBitmap === "function") bitmap = await createImageBitmap(frame);
          else {
            objectUrl = URL.createObjectURL(frame);
            bitmap = await new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = objectUrl; });
          }
          if (!current()) break;
          const width = bitmap.width, height = bitmap.height;
          if (!(width > 0 && height > 0 && width <= 8192 && height <= 8192)) continue;
          if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
          canvas.getContext("2d").drawImage(bitmap, 0, 0);
          canvas.hidden = false;
          if (!hasFrame) { hasFrame = true; if (ready && !cancelPending) setStatus("Canlı bağlantı hazır."); }
          updateControls();
        } catch { if (current()) { hasFrame = false; setStatus("Görüntü yenileniyor…"); updateControls(); } }
        finally { bitmap?.close?.(); if (objectUrl) URL.revokeObjectURL(objectUrl); }
      }
      decoding = false;
    };
    ws.onmessage = (event) => {
      if (!current()) return;
      if (event.data instanceof Blob) { pendingFrame = event.data; if (!decoding) void drawFrame(); return; }
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.type === "ready") {
        ready = true; reconnectAttempt = 0;
        if (cancelPending) send({ type: "cancel" });
        setStatus(cancelPending ? "Tarama atlanıyor…" : hasFrame ? "Canlı bağlantı hazır." : "Canlı görüntü yükleniyor…");
        updateControls();
      } else if (message.type === "finished") finish(id, message.status, message.message);
      else if (message.type === "busy") { ready = false; setStatus("Bu doğrulama başka bir pencerede açık. Bağlantı yeniden denenecek."); updateControls(); }
      else if (message.type === "error") setStatus(message.message || "Canlı bağlantıda bir sorun oluştu.");
    };
    ws.onclose = (event) => {
      if (!current()) return;
      release(); socket = null; ready = false; updateControls();
      if (event.code === 4404) { finish(id, "ended"); return; }
      reconnect.hidden = false;
      if (event.code === 4403) { setStatus("Bu pencereden canlı bağlantıya izin verilmiyor."); return; }
      if (event.code === 4400) { setStatus("Girdi bağlantısı kapandı. Yeniden bağlanabilirsiniz."); return; }
      setStatus(event.code === 4409 ? "Bu doğrulama başka bir pencerede açık. Bağlantı yeniden denenecek." : "Bağlantı kesildi; yeniden bağlanıyor…");
      const delay = Math.min(10000, 2000 * 2 ** Math.min(reconnectAttempt++, 3));
      reconnectTimer = setTimeout(() => { if (current()) connect(); }, delay);
    };
    ws.onerror = () => { if (current()) setStatus("Canlı bağlantı bekleniyor…"); };
  };
  const show = (id) => {
    const item = items.get(id); if (!item) return;
    if (missingTimer && missingId !== id) { clearTimeout(missingTimer); missingTimer = null; missingId = null; }
    disconnect(); selectedId = id; seen.add(id); hasFrame = false; cancelPending = false; reconnectAttempt = 0;
    canvas.hidden = true;
    $("[data-wos-host]", dialog).textContent = item.host || "Web of Science";
    const title = $("[data-wos-title]", dialog); title.textContent = item.title || ""; title.title = item.title || "";
    if (!dialog.open) { previousFocus = document.activeElement; dialog.showModal(); }
    syncList(); connect();
  };
  let verificationActive = false, probeRequested = false, pollFailures = 0;
  const schedulePoll = (delay = 2500) => {
    clearTimeout(pollTimer);
    pollTimer = null;
    // Yalnız kullanıcının başlattığı veya sunucuda zaten çalışan WoS işi uyandırır.
    if (!stopped && !document.hidden && (probeRequested || (pollFailures < 3 && (verificationActive || items.size)))) {
      pollTimer = setTimeout(poll, delay);
    }
  };
  const requestProbe = () => {
    if (stopped) return;
    pollFailures = 0;
    // Yanıt alınırken yeni iş başladıysa eski "boş" yanıtın bildirimi yutmasını önle.
    if (pollRequest) { probeRequested = true; return; }
    if (pollTimer) return;
    probeRequested = true; schedulePoll(0);
  };
  const poll = async () => {
    pollTimer = null;
    if (stopped || document.hidden || pollRequest) return;
    probeRequested = false;
    const controller = new AbortController(); pollRequest = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch("/api/wos/verification", { cache: "no-store", credentials: "same-origin", signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (stopped || controller.signal.aborted) return;
      if (!Array.isArray(data.items)) throw new Error("Geçersiz doğrulama durumu");
      pollFailures = 0;
      verificationActive = Boolean(data.active_jobs || data.pending_jobs);
      const previous = items.get(selectedId);
      items = new Map(data.items.filter((item) => typeof item.id === "string" && item.status === "waiting" && !finished.has(item.id)).map((item) => [item.id, item]));
      listedIds = new Set(items.keys());
      if (dialog.open && !items.has(selectedId)) {
        // Son liste yanıtı, socket'in "finished" mesajından önce gelebilir.
        const live = socket && [WebSocket.OPEN, WebSocket.CONNECTING].includes(socket.readyState);
        if (live || (missingTimer && missingId === selectedId)) {
          if (previous) items.set(selectedId, previous);
          if (!missingTimer) {
            const id = selectedId; missingId = id;
            missingTimer = setTimeout(() => {
              missingTimer = null; missingId = null;
              if (!listedIds.has(id)) finish(id, "ended");
            }, 3500);
          }
        } else finish(selectedId, "ended");
      } else if (missingTimer && listedIds.has(missingId)) {
        clearTimeout(missingTimer); missingTimer = null; missingId = null;
      }
      syncList(); showNext();
    } catch { if (!stopped && !document.hidden) pollFailures += 1; /* Geçici hata canlı oturumu kapatmaz; tekrarlar sınırlıdır. */ }
    finally {
      clearTimeout(timeout); if (pollRequest === controller) pollRequest = null;
      schedulePoll(probeRequested ? 0 : pollFailures ? Math.min(15000, 2500 * 2 ** pollFailures) : 2500);
    }
  };
  const coords = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width))), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height))) };
  };
  const flushMove = () => {
    clearTimeout(moveTimer); moveTimer = null;
    if (pendingMove && inputReady()) { send(pendingMove); lastMove = performance.now(); }
    pendingMove = null;
  };
  canvas.addEventListener("pointerdown", (event) => {
    if (!inputReady() || event.button !== 0 || pointerId != null) return;
    event.preventDefault(); touchFocus = event.pointerType === "touch";
    canvas.focus({ preventScroll: true }); touchFocus = false;
    pointerId = event.pointerId; canvas.setPointerCapture(pointerId);
    send({ type: "pointer", action: "down", ...coords(event), button: 0 });
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!inputReady() || (pointerId != null && event.pointerId !== pointerId)) return;
    pendingMove = { type: "pointer", action: "move", ...coords(event), button: 0 };
    if (!moveTimer) moveTimer = setTimeout(flushMove, Math.max(0, 50 - (performance.now() - lastMove)));
  });
  canvas.addEventListener("pointerup", (event) => {
    if (pointerId !== event.pointerId) return;
    event.preventDefault(); flushMove();
    if (inputReady()) send({ type: "pointer", action: "up", ...coords(event), button: 0 });
    release();
  });
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("lostpointercapture", () => { if (pointerId != null) release(); });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault(); if (!inputReady()) return;
    const factor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    const delta = (value) => Math.max(-2000, Math.min(2000, value * factor));
    pendingWheel = { type: "wheel", ...coords(event),
      deltaX: Math.max(-2000, Math.min(2000, (pendingWheel?.deltaX || 0) + delta(event.deltaX))),
      deltaY: Math.max(-2000, Math.min(2000, (pendingWheel?.deltaY || 0) + delta(event.deltaY))) };
    if (!wheelTimer) wheelTimer = setTimeout(() => {
      wheelTimer = null; if (pendingWheel && inputReady()) send(pendingWheel); pendingWheel = null;
    }, 50);
  }, { passive: false });
  canvas.addEventListener("focus", () => { if (!touchFocus && inputReady()) keyboard.focus({ preventScroll: true }); });
  const sendText = (text) => {
    if (!inputReady()) return;
    const clean = Array.from(String(text || "").replace(/[\u0000-\u001f\u007f-\u009f]/g, ""));
    const chars = clean.slice(0, 2048);
    for (let i = 0; i < chars.length; i += 256) send({ type: "text", text: chars.slice(i, i + 256).join("") });
    if (clean.length > chars.length) setStatus("Metnin ilk 2.048 karakteri gönderildi.");
  };
  const flushText = () => { if (!composing && keyboard.value) { sendText(keyboard.value); keyboard.value = ""; } };
  keyboard.addEventListener("compositionstart", () => { composing = true; });
  keyboard.addEventListener("compositionend", () => { composing = false; queueMicrotask(flushText); });
  keyboard.addEventListener("input", flushText);
  keyboard.addEventListener("beforeinput", (event) => {
    if (composing || !inputReady()) return;
    const key = { deleteContentBackward: "Backspace", deleteContentForward: "Delete", insertLineBreak: "Enter", insertParagraph: "Enter" }[event.inputType];
    if (key) { event.preventDefault(); send({ type: "key", key }); }
  });
  const remoteKeys = new Set(["Tab", "Enter", "Backspace", "Delete", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown", " "]);
  for (const input of [canvas, keyboard]) {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape" || event.isComposing || composing || !inputReady()) return;
      if (event.key === "Tab" && event.shiftKey) { event.preventDefault(); $("[data-wos-hide]", dialog).focus(); return; }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (remoteKeys.has(event.key)) { event.preventDefault(); event.stopPropagation(); send({ type: "key", key: event.key === " " ? "Space" : event.key }); }
      else if (input === canvas && Array.from(event.key).length === 1) { event.preventDefault(); sendText(event.key); }
    });
    input.addEventListener("paste", (event) => { if (!inputReady()) return; event.preventDefault(); sendText(event.clipboardData?.getData("text/plain")); keyboard.value = ""; });
    input.addEventListener("blur", (event) => { if (event.relatedTarget !== canvas && event.relatedTarget !== keyboard) release(); });
  }
  $("[data-wos-hide]", dialog).onclick = hide;
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); hide(); });
  sessions.onchange = () => show(sessions.value);
  launcher.onclick = () => show(items.has(selectedId) ? selectedId : items.keys().next().value);
  reconnect.onclick = () => { reconnectAttempt = 0; connect(); };
  keyboardButton.onclick = () => keyboard.focus({ preventScroll: true });
  cancel.onclick = () => { if (!ready || cancelPending) return; release(); cancelPending = send({ type: "cancel" }); setStatus("Tarama atlanıyor…"); updateControls(); };
  window.addEventListener("blur", release);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      probeRequested = probeRequested || Boolean(pollRequest);
      disconnect(); clearTimeout(pollTimer); pollTimer = null; pollRequest?.abort();
    }
    else { if (dialog.open) connect(); schedulePoll(0); }
  });
  window.addEventListener("pagehide", () => {
    probeRequested = probeRequested || Boolean(pollRequest);
    stopped = true; clearTimeout(pollTimer); pollTimer = null; clearTimeout(missingTimer); missingTimer = null; missingId = null;
    pollRequest?.abort(); disconnect();
  });
  window.addEventListener("pageshow", () => { if (stopped) { stopped = false; if (dialog.open) connect(); schedulePoll(0); } });
  document.addEventListener("wos-work-requested", requestProbe);
  return { hide, isOpen: () => dialog.open };
}

const skeleton = (n = 5) => Array.from({ length: n }, () => `<div class="skel-row"><div class="skel"></div><div class="skel-lines"><div class="skel"></div><div class="skel"></div></div></div>`).join("");
const emptyState = (ic, title, text, extra = "") => `<div class="empty"><div class="em-icon">${icon(ic)}</div><h3>${esc(title)}</h3><p>${text}</p>${extra}</div>`;
function avatar(name, photo, cls = "av") {
  const img = safeImg(photo);
  return `<div class="${cls}">${esc(initials(name))}${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</div>`;
}
const profilePhoto = (c) => (c.job_id ? `/api/jobs/${encodeURIComponent(c.job_id)}/photo?v=3` : "");

const orgId = (name) => fold(name).replace(/\s+/g, "-");
const organizationColors = new Map();
function organizationColor(img) {
  const url = img.currentSrc || img.src;
  if (organizationColors.has(url)) return organizationColors.get(url);
  let color = null;
  try {
    // Beyaz zemin ve siyah yazı yerine logodaki baskın renkli alanı kullan.
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 48;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context || !img.naturalWidth || !img.naturalHeight) return null;
    const scale = Math.min(48 / img.naturalWidth, 48 / img.naturalHeight);
    context.drawImage(img, 0, 0, img.naturalWidth * scale, img.naturalHeight * scale);
    const pixels = context.getImageData(0, 0, 48, 48).data, buckets = new Map();
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b, a] = pixels.subarray(i, i + 4);
      const high = Math.max(r, g, b), low = Math.min(r, g, b), saturation = high ? (high - low) / high : 0;
      if (a < 160 || high < 35 || low > 225 || saturation < .2) continue;
      const key = `${r >> 5}:${g >> 5}:${b >> 5}`, weight = saturation * a / 255;
      const bucket = buckets.get(key) || { weight: 0, r: 0, g: 0, b: 0 };
      bucket.weight += weight; bucket.r += r * weight; bucket.g += g * weight; bucket.b += b * weight;
      buckets.set(key, bucket);
    }
    const best = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0];
    if (best) color = `rgb(${[best.r, best.g, best.b].map((v) => Math.round(v / best.weight)).join(", ")})`;
  } catch { /* Renk okunamasa da logo gösterilir; kurum için renk uydurulmaz. */ }
  organizationColors.set(url, color);
  return color;
}
function logoVisible(img) {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, 32, 32);
    const d = x.getImageData(0, 0, 32, 32).data; let ink = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60 && Math.min(d[i], d[i + 1], d[i + 2]) < 225) ink++;
    return ink > 10;  // ≈%1: beyaz zemin için çizilmiş beyaz logo ya da boş görsel
  } catch { return true; }
}
function applyOrganizationBrand(img) {
  const local = (img.currentSrc || img.src).includes("/static/logos/");
  if (!img.naturalWidth || img.naturalWidth < 8 || (!local && !logoVisible(img))) { img.parentNode?.removeChild(img); return; }
  img.parentElement.classList.add("has-logo");
  const tile = img.closest(".campus-directory .uni-card, #pList .folder");
  if (tile) {
    const tone = organizationColor(img);
    if (tone) tile.style.setProperty("--campus-tone",tone);
    return;
  }
  const card = img.closest(".identity-hero[data-org-brand]");
  if (!card) return;
  const url = new URL(img.currentSrc || img.src, location.href);
  if (url.origin !== location.origin || !/^\/(api\/organization-logo|static\/logos)\//.test(url.pathname)) return;
  card.style.setProperty("--org-logo", `url("${url.href}")`);
  const color = organizationColor(img);
  if (color) { card.style.setProperty("--org-color", color); card.classList.add("has-org-color"); }
  card.classList.add("has-org-logo");
}
function organizationLogo(kind, id, name, cls = "org-logo") {
  const remote = `/api/organization-logo/${kind}/${encodeURIComponent(id)}?v=6`;
  const src = kind === "universities" ? `/static/logos/universities/${encodeURIComponent(id)}.png` : remote;
  return `<span class="${cls} organization-logo" title="${esc(name || "Kurum")}"><span class="logo-fallback" style="--h:${[...String(name || "")].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 11)}">${esc(initials(name))}</span>${id ? `<img src="${src}" data-remote="${remote}" alt="" loading="lazy" decoding="async" onload="applyOrganizationBrand(this)" onerror="logoFallback(this)">` : ""}</span>`;
}
// Yerel YÖK logosu yoksa sunucudaki logo toplayıcıya düş
function logoFallback(img) {
  if (img.dataset.remote && !img.src.includes("/api/organization-logo/")) { img.src = img.dataset.remote; return; }
  img.remove();
}
function organizationSaveButton(kind, id) {
  const on = (S.fav[kind] || []).some((x) => x.key === id);
  return `<button class="btn sm org-save ${on ? "saved" : ""}" data-save-org="${kind}" data-org-id="${esc(id)}" type="button" aria-pressed="${on}">${icon("bookmark")}${on ? "Kütüphanemde" : "Kaydet"}</button>`;
}
async function toggleOrganization(btn) {
  const kind = btn.dataset.saveOrg, id = btn.dataset.orgId;
  btn.disabled = true;
  try {
    if ((S.fav[kind] || []).some((x) => x.key === id)) {
      await api(`/api/favorites/${kind}/${encodeURIComponent(id)}`, { method: "DELETE" });
      toast("Kütüphaneden çıkarıldı.");
    } else {
      await post(`/api/favorites/${kind}`, { item: { id } });
      toast(`${icon("bookmark")}Kütüphanene kaydedildi.`);
    }
    await loadFav();
  if (seq !== S.routeSeq) return;
    if (location.hash.startsWith("#/kutuphane")) { viewLibrary(kind); return; }
    btn.outerHTML = organizationSaveButton(kind, id);
  } catch (e) { toast(esc(e.message)); btn.disabled = false; }
}

// The side menu is always the narrow icon rail on desktop; on phones it is a drawer opened from the top bar.
function syncSidebar() {
  const mobile = matchMedia("(max-width: 860px)").matches;
  const expanded = mobile && $("#app").classList.contains("menu-open");
  const btn = $("#menuBtn");
  btn.setAttribute("aria-expanded", String(expanded));
  btn.title = expanded ? "Menüyü kapat" : "Menüyü aç";
  btn.setAttribute("aria-label", btn.title);
  $("#railHint").hidden = true;
  $("#side").inert = mobile && !expanded;
}
function toggleSidebar() {
  if (matchMedia("(max-width: 860px)").matches) $("#app").classList.toggle("menu-open");
  syncSidebar();
}
function setupSidebar() {
  const hint = $("#railHint");
  const mobile = matchMedia("(max-width: 860px)");
  $("#railClose").onclick = () => { toggleSidebar(); $("#menuBtn").focus(); };
  for (const el of $$("#side [data-nav]")) {
    const name = $(".nav-label",el)?.textContent.trim() || el.getAttribute("aria-label");
    el.setAttribute("aria-label", name);
    const show = () => {
      if (mobile.matches) return;
      const rect = el.getBoundingClientRect();
      hint.textContent = name;
      hint.style.top = (rect.top + rect.height / 2) + "px";
      hint.hidden = false;
    };
    el.onpointerenter = el.onfocus = show;
    el.onpointerleave = el.onblur = () => { hint.hidden = true; };
  }
  $("#nav").onscroll = () => { hint.hidden = true; };
  mobile.addEventListener("change", syncSidebar);
  syncSidebar();
}
function showWelcome() {
  try { if (sessionStorage.getItem("academic-welcome-v2")) return; sessionStorage.setItem("academic-welcome-v2", "1"); } catch { /* oturum depolaması kapalı */ }
  const box = document.createElement("aside");
  box.className = "welcome-toast";
  box.setAttribute("aria-label", "Akademik İz'e hoş geldiniz");
  box.innerHTML = `<div class="welcome-symbol"><img src="/static/brand-mark.svg" alt=""></div><div class="welcome-copy"><span class="eyebrow">KEŞFET · İLİŞKİLENDİR · KAYDET</span><strong>Bilginin izini birlikte sürelim.</strong><p>Akademisyenler, üniversiteler ve firmalar.<br>Kaynaklarıyla, tek yerde.</p><a href="#/" class="welcome-link">Keşfetmeye başla ${icon("arrow")}</a></div><button class="icon-btn" type="button" aria-label="Karşılama mesajını kapat">${icon("x")}</button><div class="welcome-timer"></div>`;
  document.body.appendChild(box);
  const close = () => { clearTimeout(timer); box.classList.add("leaving"); setTimeout(() => box.remove(), 280); };
  let timer = setTimeout(close, 9000);
  $("button", box).onclick = close;
  $("a", box).onclick = close;
  box.onmouseenter = box.onfocusin = () => { clearTimeout(timer); box.classList.add("paused"); };
  box.onmouseleave = box.onfocusout = () => { timer = setTimeout(close, 5000); box.classList.remove("paused"); };
}

const PROFILE_SOURCES = ["yok", "openalex", "crossref", "orcid", "scholar", "trdizin", "openaire", "tez", "wos", "scopus"];
const TOPIC_SOURCES = ["openalex", "crossref", "semantic_scholar", "trdizin", "openaire", "wos"];
const REFRESH_SECTIONS = [
  ["profile", "YÖK profili", "Kimlik, unvan, kurum ve fotoğraf", "user"],
  ["institution", "Kurum sayfası", "Üniversite sitesindeki profil bilgileri", "building"],
  ["publications", "Yayınlar", "Seçtiğin akademik kaynaklar", "book"],
  ["career", "Akademik geçmiş", "Görevler, eğitim, deneyim, editörlük ve hakemlik", "award"],
  ["courses", "Dersler", "YÖK'teki ders kayıtları", "layers"],
  ["theses", "Tezler", "YÖK ve Tez Merkezi kayıtları", "file"],
  ["projects", "Projeler ve diğer", "TÜBİTAK, projeler ve faaliyetler", "grid"],
  ["industry", "İş birlikleri", "Akademisyenler ve firmalar", "users"],
  ["patents", "Patentler", "YÖK ve varsa EPO kayıtları", "briefcase"],
  ["news", "Haberler", "Üniversite sitesi, Türkiye ve dünya basını", "news"],
];
const refreshNotices = new Set();
function sourcePicker(id, available, selected, action = false) {
  const on = new Set(Array.isArray(selected) ? selected : available.filter(s => s !== "scopus"));
  return `<details class="source-picker" id="${id}"><summary class="btn sm">${icon("layers")}Kaynaklar <span class="source-count">${available.filter((s) => on.has(s)).length}</span>${icon("chevron")}</summary><div class="source-menu"><b>Hangi kaynaklar taransın?</b><p>Seçim, yeni taramada kullanılacak kaynakları belirler.</p><div class="source-options">${available.map((s) => `<label><input type="checkbox" name="scan-source" value="${s}" ${on.has(s) ? "checked" : ""}><span>${esc(SRC_TR[s] || s)}</span></label>`).join("")}</div><div class="source-menu-foot"><button class="link" type="button" data-sources-all>Tümünü seç</button><button class="btn sm primary" type="button" data-sources-apply>${action ? "Seçilenleri tara" : "Uygula"}</button></div></div></details>`;
}
function selectedSources(root) { return $$("input[name=scan-source]:checked", root).map((el) => el.value); }
function bindSourcePicker(root, onApply) {
  if (!root) return;
  const update = () => { const count = selectedSources(root).length; $(".source-count", root).textContent = count; $("[data-sources-apply]", root).disabled = !count; };
  root.addEventListener("change", update);
  $("[data-sources-all]", root).onclick = () => { $$("input", root).forEach((el) => { el.checked = true; }); update(); };
  $("[data-sources-apply]", root).onclick = () => { const sources = selectedSources(root); if (sources.length) { root.open = false; onApply(sources); } };
  update();
}
async function runProfileRefresh(r, sections, sources) {
  wosProfileWatch?.stop();
  await startJob(r.profile.institution || r.profile.source_url || "", r.profile.name,
    () => post(`/api/jobs/${r.job_id}/refresh`, { sections, sources }), "yenileniyor", sections,
    sections.includes("publications") && sources.includes("wos"));
}
function refreshProfileModal(r) {
  const prefs = r.refresh_preferences || {};
  const chosen = new Set(prefs.sections || ["publications"]);
  openModal(`<form id="refreshForm"><div class="modal-heading"><span class="modal-emblem">${icon("refresh")}</span><div><h2 id="refreshTitle">Neyi yenileyelim?</h2><p class="muted">${esc(r.profile.name)} · Yalnız seçtiğin bilgiler taranır.</p></div></div><div class="pick-all"><button class="link" type="button" data-pick-all="section">Tümünü seç</button></div><div class="refresh-grid">${REFRESH_SECTIONS.map(([id, title, desc, ic]) => `<label class="refresh-choice"><input type="checkbox" name="section" value="${id}" ${chosen.has(id) ? "checked" : ""}><span class="choice-icon">${icon(ic)}</span><span><b>${title}</b><small>${desc}</small></span></label>`).join("")}</div><fieldset class="refresh-sources" id="refreshSources"><legend>Yayın kaynakları</legend><div class="pick-all in-box"><button class="link" type="button" data-pick-all="scan-source">Tümünü seç</button></div><div class="source-options">${PROFILE_SOURCES.map((s) => `<label><input type="checkbox" name="scan-source" value="${s}" ${(prefs.sources || PROFILE_SOURCES).includes(s) ? "checked" : ""}><span>${esc(SRC_TR[s] || s)}</span></label>`).join("")}</div></fieldset><p class="refresh-note">Seçmediğin bilgiler, sohbetin ve kayıtlı yayınların korunur.</p><div class="modal-footer"><button class="btn" type="button" data-close>Vazgeç</button><button class="btn primary" id="refreshSubmit" type="submit">${icon("refresh")}Seçilenleri yenile</button></div></form>`);
  $(".modal-box").setAttribute("aria-labelledby", "refreshTitle");
  const form = $("#refreshForm");
  const update = () => {
    const sections = $$("[name=section]:checked", form).map((el) => el.value);
    $("#refreshSources").hidden = !sections.includes("publications");
    $("#refreshSubmit").disabled = !sections.length || sections.includes("publications") && !selectedSources(form).length;
  };
  // "Tümünü seç": gruptaki bütün kutuları işaretler; hepsi işaretliyse "Seçimi kaldır" olur ve hepsini boşaltır.
  const pickers = $$("[data-pick-all]", form);
  const label = () => pickers.forEach((b) => { const boxes = $$(`[name="${b.dataset.pickAll}"]`, form); b.textContent = boxes.length && boxes.every((x) => x.checked) ? "Seçimi kaldır" : "Tümünü seç"; });
  pickers.forEach((b) => b.onclick = () => { const boxes = $$(`[name="${b.dataset.pickAll}"]`, form), all = boxes.every((x) => x.checked); boxes.forEach((x) => { x.checked = !all; }); update(); label(); });
  form.onchange = () => { update(); label(); };
  label();
  form.onsubmit = (e) => { e.preventDefault(); const sections = $$("[name=section]:checked", form).map((el) => el.value); if (!sections.length) return; const sources = selectedSources(form); closeModal(); runProfileRefresh(r, sections, sources); };
  update();
}

// ------------------------------------------------------------------- ortam, geçmiş, favoriler
async function loadEnv() {
  const el = $("#env");
  try {
    const h = await api("/api/health");
    el.className = `env ${h.llm_ready ? "ok" : "warn"}`;
    el.innerHTML = `<span class="dot"></span><span title="REA ${h.rea ? "hazır" : "yok"} · Chromium ${h.chromium ? "hazır" : "yok"}">${esc(h.llm)}</span>`;
    // Normal açılış isteğinin yerel iş özeti: boşta doğrulama isteği gönderme.
    const activity = h.wos_activity;
    if (activity && (activity.active_jobs || activity.pending_jobs || activity.waiting_verifications)) {
      document.dispatchEvent(new Event("wos-work-requested"));
    }
  } catch { el.className = "env warn"; el.innerHTML = `<span class="dot"></span><span>Sunucuya ulaşılamadı</span>`; }
}

async function loadChats() {
  try { S.chats = await api("/api/chats"); } catch { S.chats = []; }
  $("#cntProfiles").textContent = S.chats.length || "";

}

async function loadFav() {
  try { S.fav = { papers: [], people: [], universities: [], firms: [], ...await api("/api/favorites") }; } catch { /* sunucu yok */ }
  $("#cntLibrary").textContent = Object.values(S.fav).reduce((n, items) => n + (Array.isArray(items) ? items.length : 0), 0) || "";
}
const favPaper = (p) => S.fav.papers.find((f) => (p.doi && f.doi && normDoi(f.doi) === normDoi(p.doi)) || fold(f.title) === fold(p.title));
const favPerson = (key) => S.fav.people.find((f) => f.key === key);

async function toggleStar(btn) {
  const entry = S.registry.get(btn.dataset.star);
  if (!entry) return;
  const p = entry.paper, hit = favPaper(p);
  btn.classList.add("pop"); setTimeout(() => btn.classList.remove("pop"), 400);
  try {
    if (hit) {
      await api(`/api/favorites/papers/${encodeURIComponent(hit.key)}`, { method: "DELETE" });
      btn.classList.remove("on"); toast("Favorilerden çıkarıldı.");
      if (location.hash.startsWith("#/kutuphane")) { btn.closest(".paper")?.remove(); }
    } else {
      const src = entry.source || {};
      await post("/api/favorites/papers", { item: { ...p, sources: p.sources, job_id: src.jid, pid: src.pid, person: src.person } });
      btn.classList.add("on"); toast(`${icon("star")} Favori makalelere eklendi.`);
    }
  } catch (e) { toast(esc(e.message)); }
  await loadFav();
  $$("[data-star]").forEach((star) => {
    const current = S.registry.get(star.dataset.star);
    if (current) star.classList.toggle("on", !!favPaper(current.paper));
  });
}

// ------------------------------------------------------------------- yayın kartı, dışa aktarma
const TYPE_TR = { article: "Makale", "journal-article": "Makale", proceedings: "Bildiri", "proceedings-article": "Bildiri", book: "Kitap",
  "book-chapter": "Kitap bölümü", dissertation: "Tez", preprint: "Ön baskı", review: "Derleme", dataset: "Veri seti", software: "Yazılım",
  "conference-paper": "Bildiri", "conference-abstract": "Bildiri özeti", "meeting-abstract": "Bildiri özeti", "meeting abstract": "Bildiri özeti",
  "posted-content": "Ön baskı", report: "Rapor", editorial: "Editöryal", letter: "Mektup", correction: "Düzeltme", erratum: "Düzeltme",
  retraction: "Geri çekme bildirimi", "peer-review": "Hakem değerlendirmesi", "reference-entry": "Başvuru maddesi", standard: "Standart", other: "Diğer" };
const SRC_TR = { openalex: "OpenAlex", crossref: "Crossref", orcid: "ORCID", yok: "YÖK", scholar: "Scholar", semantic_scholar: "Semantic Scholar",
  trdizin: "TR Dizin", openaire: "OpenAIRE", tez: "Tez Merkezi", wos: "WoS", scopus: "Scopus" };
function sourceBadges(p) {
  const sources = p.sources || (p.source ? [p.source] : []);
  return sources.map((s) => {
    if (s === "scopus" && safeUrl(p.scopus?.url)) {
      return `<a class="badge scopus" href="${esc(safeUrl(p.scopus.url))}" target="_blank" rel="noopener">Scopus</a>`;
    }
    if (s === "wos") {
      const url = safeUrl(p.wos?.url);
      const indexes = (p.wos?.indexes || []).filter(Boolean).join(" · ");
      const year = p.wos?.year && p.year && p.wos.year !== p.year ? ` · WoS yayın yılı: ${p.wos.year}; listedeki yıl: ${p.year}` : "";
      const title = `Web of Science${indexes ? ` · ${indexes}` : ""}${year}`;
      if (url) return `<a class="badge wos" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(title)}">WoS</a>`;
      return `<span class="badge wos" title="${esc(title)}">WoS</span>`;
    }
    return `<span class="badge ${esc(s)}">${esc(SRC_TR[s] || s)}</span>`;
  }).join("");
}
function publicationKind(p) {
  return p.publication_kind || TYPE_TR[String(p.type || "").toLowerCase().replace(/_/g, "-")] || p.type || "Tür belirtilmemiş";
}
function publicationStatusLabel(p) {
  return p.publication_status?.label || "Süreç bilgisi yok";
}
function publicationStatusHtml(p, compact = false) {
  if (compact && !p.publication_status?.label && !safeUrl(p.publication_status?.url))
    return `<div class="publication-status"><span class="publication-kind">${esc(publicationKind(p))}</span></div>`;
  const status = p.publication_status || {};
  const tip = [status.source && `Kaynak: ${SRC_TR[status.source] || status.source}`,
    status.evidence && `Kayıt açıklamasındaki beyan: ${status.evidence}`].filter(Boolean).join(" · ");
  const url = safeUrl(status.url), label = esc(publicationStatusLabel(p));
  const attrs = `class="publication-stage"${tip ? ` title="${esc(tip)}"` : ""}`;
  return `<div class="publication-status"><span class="publication-kind">${esc(publicationKind(p))}</span>${url
    ? `<a ${attrs} href="${esc(url)}" target="_blank" rel="noopener">${label}</a>`
    : `<span ${attrs}>${label}</span>`}</div>`;
}
const STAGE_TR = { unknown: "Süreç bilgisi yok", in_preparation: "Gönderime hazırlanıyor", submitted: "Gönderildi",
  under_review: "Değerlendirmede", accepted: "Kabul edildi", in_press: "Baskıda", published: "Yayımlandı" };
const sourceKey = (s) => {
  const key = fold(s).replace(/ /g, "_");
  return { tr_dizin: "trdizin", web_of_science: "wos", google_scholar: "scholar", open_alex: "openalex", open_aire: "openaire" }[key] || key;
};
const publicationSources = (p) => [...new Set((p.sources || (p.source ? [p.source] : [])).map(sourceKey).filter(Boolean))];
function filterPublications(papers, filters = {}) {
  const q = fold(filters.query), from = Number(filters.fromYear) || null, to = Number(filters.toYear) || null;
  const list = papers.filter((p) => {
    const year = Number(p.year) || null;
    return (!q || fold([p.title, p.venue, ...(p.authors || []), ...(p.unit_authors || []), ...(p.variants || []).map((v) => v.title)].join(" ")).includes(q))
      && (!filters.source || publicationSources(p).includes(sourceKey(filters.source)))
      && (!from || (year != null && year >= from)) && (!to || (year != null && year <= to))
      && (!filters.stage || (p.publication_status?.code || "unknown") === filters.stage)
      && (!filters.verification || (filters.verification === "multiple" ? publicationSources(p).length > 1 : publicationSources(p).length <= 1))
      && (!filters.quartile || (filters.quartile === "none" ? !p.quartile : p.quartile?.q === filters.quartile));
  });
  const key = filters.sort || "year", direction = filters.direction || (key === "title" ? "asc" : "desc");
  const value = (p) => ({
    title: p.title || "", stage: `${publicationKind(p)} ${publicationStatusLabel(p)}`,
    source: publicationSources(p).map((s) => SRC_TR[s] || s).sort().join(" "),
    verification: publicationSources(p).length, year: p.year == null ? null : Number(p.year),
    cites: p.citations == null ? null : Number(p.citations), id: Number(String(p.id || "").replace(/^P/, "")) || null,
  })[key];
  if (key !== "rel") list.sort((a, b) => {
    const x = value(a), y = value(b);
    if (x == null && y != null) return 1;
    if (y == null && x != null) return -1;
    const result = typeof x === "string" ? x.localeCompare(y || "", "tr") : (x || 0) - (y || 0);
    return direction === "asc" ? result : -result;
  });
  return list;
}
function publicationHeader(prefix, key, label, filter = "", cls = "") {
  return `<th scope="col" data-dt-column="${key}" class="${cls}" aria-sort="none"><div class="dt-heading">
    <button class="dt-sort" type="button" data-dt-sort="${key}" data-label="${esc(label)}" title="${esc(label)} sütununu sırala">${esc(label)}<span class="dt-sort-indicator" aria-hidden="true">↕</span></button>
    ${filter ? `<button class="dt-filter-toggle" type="button" data-dt-filter="${filter}" popovertarget="${prefix}${filter}Popover" aria-label="${esc(label)} filtresi" title="${esc(label)} filtresi" aria-expanded="false">${icon("filter")}</button>` : ""}
    </div></th>`;
}
function publicationFilterPopovers(prefix) {
  const select = (suffix, label) => `<label class="dt-field">${label}<select class="dt-input" id="${prefix}${suffix}"><option value="">Tümü</option></select></label>`;
  const panels = [
    ["Title", "Başlık ve dergi", `<label class="dt-field">Başlık, yazar veya yayın yeri<input class="dt-input" type="search" id="${prefix}Filter" placeholder="Ara…" autocomplete="off"></label>${select("Quart", "Dergi çeyreği")}`],
    ["Stage", "Yayın durumu", select("Stage", "Aşama")],
    ["Year", "Yıl aralığı", `<div class="dt-year-range"><label class="dt-field">İlk yıl<input class="dt-input" id="${prefix}FromYear" type="number" min="1" max="9999" placeholder="Örn. 2020"></label><label class="dt-field">Son yıl<input class="dt-input" id="${prefix}ToYear" type="number" min="1" max="9999" placeholder="Örn. 2026"></label></div>`],
    ["Source", "Yayın kaynağı", select("Source", "Kaynak")],
    ["Verification", "Kaynak doğrulaması", `<label class="dt-field">Kaynak sayısı<select class="dt-input" id="${prefix}Verification"><option value="">Tümü</option><option value="multiple">Birden fazla kaynak</option><option value="single">Tek kaynak</option></select></label>`],
  ];
  return panels.map(([key, label, fields]) => `<div id="${prefix}${key}Popover" class="dt-filter-popover" popover="auto" role="dialog" aria-labelledby="${prefix}${key}Label">
    <strong id="${prefix}${key}Label">${label}</strong>${fields}<div class="dt-popover-actions"><button class="dt-reset" type="button" data-dt-reset="${key}">Temizle</button><button class="dt-done" type="button" popovertarget="${prefix}${key}Popover" popovertargetaction="hide">Tamam</button></div></div>`).join("");
}
function fillFilterOptions(select, options, allLabel) {
  if (!select) return;
  const selected = select.value;
  if (selected && !options.some(([value]) => value === selected)) options.push([selected, select.selectedOptions?.[0]?.textContent || STAGE_TR[selected] || SRC_TR[selected] || selected]);
  select.innerHTML = `<option value="">${esc(allLabel)}</option>${options.map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join("")}`;
  select.value = selected;
}
function syncPublicationFilters(prefix, papers) {
  const sources = [...new Set([...papers.flatMap(publicationSources), "wos", "scopus"])].sort();
  fillFilterOptions($(`#${prefix}Source`), sources.map((s) => [s, SRC_TR[s] || s]), "Tüm kaynaklar");
  const stages = [...new Set(papers.map((p) => p.publication_status?.code || "unknown"))];
  fillFilterOptions($(`#${prefix}Stage`), stages.map((s) => [s, STAGE_TR[s] || s]), "Tüm aşamalar");
  const counts = publicationQuartiles(papers), quartile = $(`#${prefix}Quart`);
  if (quartile) {
    fillFilterOptions(quartile, ["Q1", "Q2", "Q3", "Q4"].filter((q) => counts[q]).map((q) => [q, `${counts.src} ${q} (${counts[q]})`]).concat([["none", `Çeyreği yok (${papers.length - counts.total})`]]), "Tüm çeyrekler");
    quartile.closest(".dt-field").hidden = !counts.total && !quartile.value;
  }
}
function readPublicationFilters(prefix) {
  const value = (suffix) => $(`#${prefix}${suffix}`)?.value || "";
  return { query: value("Filter"), source: value("Source"), fromYear: value("FromYear"), toYear: value("ToYear"), stage: value("Stage"), quartile: value("Quart"), verification: value("Verification") };
}
function publicationTableHtml(prefix, listKey, rowId = `${prefix}Rows`) {
  return `<div class="publication-datatable"><div class="tbl-wrap"><table class="tbl publication-table" aria-label="Yayınlar"><thead><tr>
    <th scope="col">#</th>${publicationHeader(prefix, "title", "Başlık", "Title")}${publicationHeader(prefix, "stage", "Durum", "Stage", "pub-status-cell")}
    ${publicationHeader(prefix, "year", "Yıl", "Year")}${publicationHeader(prefix, "source", "Kaynak", "Source")}${publicationHeader(prefix, "verification", "Doğrulama", "Verification")}
    ${publicationHeader(prefix, "cites", "Atıf")}<th scope="col" aria-label="Favori"></th></tr></thead><tbody id="${rowId}"></tbody></table></div>
    <div class="dt-footer"><span id="${prefix}Count" class="dt-count" role="status" aria-live="polite"></span><button class="dt-reset" id="${prefix}Clear" type="button" hidden>Filtreleri temizle</button>
      <div class="dt-pagination"><label>Sayfada <select class="dt-page-size" id="${prefix}PageSize" aria-label="Sayfa başına yayın"><option value="25">25</option><option value="50">50</option><option value="100">100</option><option value="all">Tümü</option></select></label>
      <button class="dt-page-btn" type="button" id="${prefix}Prev" aria-label="Önceki sayfa">‹</button><span id="${prefix}Page" class="dt-page-number"></span><button class="dt-page-btn" type="button" id="${prefix}Next" aria-label="Sonraki sayfa">›</button></div>
      <button class="dt-export" data-export="${listKey}" type="button" title="Filtreye uyan tüm yayınları dışa aktar">${icon("download")}Dışa aktar</button></div>
    ${publicationFilterPopovers(prefix)}</div>`;
}
function publicationRows(list, sourceFor = () => ({}), prefix = "pub", offset = 0) {
  return list.map((p, i) => {
    const id = reg(p, sourceFor(p)), sources = publicationSources(p);
    return `<tr id="${esc(prefix)}-${esc(p.id || i + offset + 1)}"><td class="faint">${esc(/^P\d+$/.test(p.id || "") ? p.id : i + offset + 1)}</td>
      <td><div class="t-title" data-open="${id}">${esc(p.title)}</div>
        ${p.venue || p.quartile || p.jcr ? `<div class="variants">${esc(p.venue)}${p.quartile ? ` <span class="q-badge ${esc(String(p.quartile.q || "").toLowerCase())}" title="${esc(quartileAreas(p))}. ${esc(p.quartile.source)} Scopus tabanlıdır; WoS/JCR çeyreği değildir.">${esc(quartileLabel(p))}</span>` : ""} ${jcrBadge(p)}</div>` : ""}
        ${p.unit_authors?.length ? `<div class="variants">Birimdeki yazar: ${esc(p.unit_authors.join(", "))}</div>` : ""}
        ${p.variants?.length > 1 ? `<div class="variants">↳ ${p.variants.slice(1).map((v) => `${esc(v.title)} (${esc(v.lang)})`).join(" · ")}</div>` : ""}</td>
      <td class="pub-status-cell">${publicationStatusHtml(p, true)}</td><td>${esc(p.year || "—")}</td>
      <td><div class="chips">${sourceBadges(p)}</div></td>
      <td>${p.verified ? `<span class="vb ok">✓ ${sources.length > 1 ? sources.length + " kaynak" : (p.runs_seen || 1) + ". kez"}</span>` : `<span class="vb">${sources.length > 1 ? sources.length + " kaynak" : "tek kaynak"}</span>`}${p.is_new ? `<span class="newb">YENİ</span>` : ""}</td>
      <td>${fmtNum(p.citations)}</td><td><button class="star ${favPaper(p) ? "on" : ""}" data-star="${id}" type="button" title="Favorilere ekle">${icon("star")}</button></td></tr>`;
  }).join("") || `<tr><td colspan="8">${emptyState("file", "Yayın yok", "Filtreyi değiştirin.")}</td></tr>`;
}
// Sekmesi olmayan paneli (ör. Tezler) açar; "Yayınlara dön" ile geri gelinir.
function showPanel(name) { $$(".panel[data-panel]").forEach((p) => p.classList.toggle("active", p.dataset.panel === name)); }
document.addEventListener("click", (e) => { if (e.target.closest("[data-panel-back]")) showPanel(e.target.closest("[data-panel-back]").dataset.panelBack); });
// Publications found under the same name but without proof stay beside the list, never lost and never counted.
function mountSetAside(after, r, redraw) {
  if (!after || !r.job_id) return;
  const box = document.createElement("div"); box.className = "set-aside"; after.after(box);
  const row = (p, mine) => `<li><div><b>${p.url || p.doi ? `<a href="${esc(safeUrl(p.url || "https://doi.org/" + p.doi))}" target="_blank" rel="noopener">${esc(p.title)}</a>` : esc(p.title)}</b>
    <small>${[p.year, p.venue, (p.authors || []).slice(0, 4).join(", ")].filter(Boolean).map(esc).join(" · ")}</small></div>
    <button type="button" class="btn sm" data-own="${esc(p.key)}" data-mine="${mine ? 1 : ""}">${mine ? "Onun, ekle" : "Geri al"}</button></li>`;
  const block = (title, note, rows, mine, open) => rows.length ? `<details${open ? " open" : ""}><summary>${esc(title)}<b>${fmtNum(rows.length)}</b></summary><p>${esc(note)}</p><ul>${rows.map((p) => row(p, mine)).join("")}</ul></details>` : "";
  const draw = (opened = []) => {
    const aside = r.set_aside || [], added = r.publications.filter((p) => p.user_confirmed).map((p) => ({ ...p, key: p.own_key || p.title }));
    box.innerHTML = block("Bu kişinin olabilir", "Aynı adla bulundu ama onun olduğu kesinleşmedi. Yayın sayısına katılmaz.", aside.filter((p) => p.why !== "other"), true, opened[0])
      + block("Adaşına ait görünenler", "Alanı ya da ORCID'i bu kişiyle uyuşmuyor. Yanlış ayrıldıysa ekleyin.", aside.filter((p) => p.why === "other"), true, opened[1])
      + block("Elle eklenenler", "Bu kişinin olduğunu siz onayladınız.", added, false, opened[2]);
    box.hidden = !box.innerHTML;
  };
  box.onclick = async (e) => {
    const b = e.target.closest("[data-own]"); if (!b) return;
    const mine = !!b.dataset.mine, names = ["Bu kişinin olabilir", "Adaşına ait görünenler", "Elle eklenenler"];
    const opened = names.map((n) => $$("details", box).some((d) => d.open && d.querySelector("summary").textContent.startsWith(n)));
    b.disabled = true;
    try {
      const { publications, ...rest } = await post(`/api/jobs/${encodeURIComponent(r.job_id)}/own-paper`, { key: b.dataset.own, mine });
      r.publications.splice(0, r.publications.length, ...publications); Object.assign(r, rest);
      redraw(); updatePublicationStats(r); draw(opened);
      toast(mine ? "Yayın listeye eklendi." : "Yayın listeden çıkarıldı.");
    } catch (err) { toast(esc(err.message || "Kaydedilemedi.")); b.disabled = false; }
  };
  draw();
}
function mountPublicationTable(host, prefix, listKey, papers, defaultSort = "year", options = {}) {
  let all = papers, page = 0, sort = defaultSort, direction = defaultSort === "title" ? "asc" : "desc";
  host.innerHTML = publicationTableHtml(prefix, listKey, options.rowId);
  if (host.id === "profilePublications") {
    const table = host.querySelector(".publication-datatable");
    table.prepend(table.querySelector(".dt-footer"));
  }
  const tbody = $(`#${options.rowId || `${prefix}Rows`}`, host), wrap = $(".tbl-wrap", host);
  let kind = "";
  const kindBar = document.createElement("div"); kindBar.className = "pub-kinds"; kindBar.setAttribute("role", "group"); kindBar.setAttribute("aria-label", "Yayın türü");
  host.prepend(kindBar);
  kindBar.onclick = (e) => {
    const go = e.target.closest("[data-panel-go]");
    if (go) { showPanel(go.dataset.panelGo); return; }
    const b = e.target.closest("[data-kind]"); if (!b) return; kind = b.dataset.kind; page = 0; draw();
  };
  const sourceFor = options.sourceFor || ((p) => {
    const ref = p.profile_refs?.find((x) => x.job_id && x.pid);
    return ref ? { jid: ref.job_id, pid: ref.pid, person: ref.name } : (p.job_id && p.pid ? { jid: p.job_id, pid: p.pid, person: p.person } : {});
  });
  const groups = { Title: ["Filter", "Quart"], Stage: ["Stage"], Year: ["FromYear", "ToYear"], Source: ["Source"], Verification: ["Verification"] };
  const fields = Object.values(groups).flat();
  const draw = () => {
    const filters = readPublicationFilters(prefix), everyKind = filterPublications(all, { ...filters, sort, direction });
    // Tür çubuğu: süzülmüş listedeki türler ve sayıları; seçilen tür yalnız görünümü daraltır.
    const kinds = new Map(); everyKind.forEach((p) => kinds.set(pubCat(p), (kinds.get(pubCat(p)) || 0) + 1));
    if (kind && !kinds.has(kind)) kind = "";
    kindBar.innerHTML = kinds.size > 1 ? `<button type="button" class="${kind ? "" : "on"}" data-kind="">Tümü<b>${fmtNum(everyKind.length)}</b></button>` + PUB_CATS.filter(([k]) => kinds.has(k)).map(([k, label]) => `<button type="button" class="${kind === k ? "on" : ""}" data-kind="${k}">${esc(label)}<b>${fmtNum(kinds.get(k))}</b></button>`).join("") : "";
    const extra = options.extra;
    if (extra?.count) kindBar.innerHTML = (kindBar.innerHTML || `<button type="button" class="on" data-kind="">Tümü<b>${fmtNum(everyKind.length)}</b></button>`)
      + `<button type="button" data-panel-go="${esc(extra.panel)}">${esc(extra.label)}<b>${fmtNum(extra.count)}</b></button>`;
    const list = kind ? everyKind.filter((p) => pubCat(p) === kind) : everyKind;
    S.lists[listKey] = list;
    const size = Number($(`#${prefix}PageSize`, host).value) || Math.max(list.length, 1), pages = Math.max(1, Math.ceil(list.length / size));
    page = Math.min(page, pages - 1);
    const offset = page * size;
    $$('[data-open]', tbody).forEach((row) => S.registry.delete(row.dataset.open));
    tbody.innerHTML = publicationRows(list.slice(offset, offset + size), sourceFor, prefix, offset);
    if (!list.length && filters.source === "scopus" && !all.some(p => publicationSources(p).includes("scopus"))) {
      $("td[colspan]", tbody).innerHTML = emptyState("file", "Kayıtlı Scopus yayını yok", "Üniversite ağındayken Kaynaklar menüsünden Scopus taramasını başlatın.");
    }
    if (!list.length && filters.source === "wos" && !all.some(p => publicationSources(p).includes("wos"))) {
      $("td[colspan]", tbody).innerHTML = emptyState("file", "Kayıtlı WoS yayını yok", "WoS taramasının durumunu kontrol edin veya kaynak filtresini temizleyin.");
    }
    $(`#${prefix}Count`, host).textContent = list.length ? `${fmtNum(offset + 1)}–${fmtNum(Math.min(offset + size, list.length))} / ${fmtNum(list.length)} yayın${list.length !== all.length ? ` · toplam ${fmtNum(all.length)}` : ""}` : `0 / ${fmtNum(all.length)} yayın`;
    $(`#${prefix}Page`, host).textContent = `${page + 1} / ${pages}`;
    $(`#${prefix}Prev`, host).disabled = page === 0;
    $(`#${prefix}Next`, host).disabled = page >= pages - 1;
    $(`#${prefix}Clear`, host).hidden = !Object.values(filters).some(Boolean);
    $$("[data-dt-sort]", host).forEach((button) => {
      const selected = button.dataset.dtSort === sort;
      button.closest("th").setAttribute("aria-sort", selected ? (direction === "asc" ? "ascending" : "descending") : "none");
      $(".dt-sort-indicator", button).textContent = selected ? (direction === "asc" ? "↑" : "↓") : "↕";
      const nextDirection = selected ? (direction === "asc" ? "desc" : "asc") : (["year", "cites", "verification"].includes(button.dataset.dtSort) ? "desc" : "asc");
      button.title = `${button.dataset.label}: ${nextDirection === "asc" ? "artan" : "azalan"} sırala`;
      button.setAttribute("aria-label", button.title);
    });
    $$("[data-dt-filter]", host).forEach((button) => {
      const active = groups[button.dataset.dtFilter].some((suffix) => $(`#${prefix}${suffix}`, host).value);
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-label", `${button.closest("th").querySelector(".dt-sort").dataset.label} filtresi${active ? " · etkin" : ""}`);
    });
    hydrateIcons(tbody);
  };
  const update = (next) => {
    const scroll = host.closest(".drawer-body") || view(), top = scroll.scrollTop, left = wrap.scrollLeft;
    all = next; syncPublicationFilters(prefix, all); draw(); scroll.scrollTop = top; wrap.scrollLeft = left;
  };
  const reset = (suffixes) => { suffixes.forEach((suffix) => { $(`#${prefix}${suffix}`, host).value = ""; }); page = 0; draw(); };
  for (const suffix of fields) {
    const input = $(`#${prefix}${suffix}`, host);
    input.addEventListener(input.tagName === "SELECT" ? "change" : "input", () => { page = 0; draw(); });
  }
  $$("[data-dt-sort]", host).forEach((button) => {
    button.onclick = () => {
      const key = button.dataset.dtSort;
      direction = sort === key ? (direction === "asc" ? "desc" : "asc") : (["year", "cites", "verification"].includes(key) ? "desc" : "asc");
      sort = key; page = 0; draw();
    };
  });
  $$("[data-dt-reset]", host).forEach((button) => { button.onclick = () => reset(groups[button.dataset.dtReset]); });
  $(`#${prefix}Clear`, host).onclick = () => reset(fields);
  $(`#${prefix}PageSize`, host).onchange = () => { page = 0; draw(); };
  const move = (step) => { page += step; draw(); host.scrollIntoView({ block: "start", behavior: "instant" }); };
  $(`#${prefix}Prev`, host).onclick = () => move(-1);
  $(`#${prefix}Next`, host).onclick = () => move(1);
  $$("[data-dt-filter]", host).forEach((button) => {
    const popover = $(`#${button.getAttribute("popovertarget")}`, host);
    const position = () => {
      if (!popover.matches(":popover-open")) return;
      const rect = button.getBoundingClientRect(), pad = 12, gap = 6;
      if (!button.getClientRects().length) {  // opened from the radial menu: its column heading is hidden
        popover.style.maxHeight = `${innerHeight - 2 * pad}px`;
        popover.style.left = `${Math.max(pad, (innerWidth - popover.offsetWidth) / 2)}px`;
        popover.style.top = `${Math.max(pad, (innerHeight - popover.offsetHeight) / 2.6)}px`;
        return;
      }
      const below = innerHeight - rect.bottom - gap - pad, above = rect.top - gap - pad;
      popover.style.maxHeight = "";
      const down = below >= popover.offsetHeight || below >= above;
      const space = Math.min(innerHeight - 2 * pad, Math.max(120, down ? below : above));
      popover.style.maxHeight = `${Math.min(420, space)}px`;
      const top = down ? rect.bottom + gap : rect.top - gap - popover.offsetHeight;
      popover.style.left = `${Math.max(pad, Math.min(rect.right - popover.offsetWidth, innerWidth - popover.offsetWidth - pad))}px`;
      popover.style.top = `${Math.max(pad, Math.min(top, innerHeight - popover.offsetHeight - pad))}px`;
    };
    popover.addEventListener("toggle", (event) => {
      button.setAttribute("aria-expanded", event.newState === "open" ? "true" : "false");
      if (event.newState === "open") {
        position();
        window.addEventListener("resize", position);
        $("input, select", popover)?.focus({ preventScroll: true });
      } else window.removeEventListener("resize", position);
    });
    popover.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); popover.hidePopover(); button.focus({ preventScroll: true }); }
      if (event.key === "Enter" && event.target.tagName === "INPUT") { event.preventDefault(); popover.hidePopover(); button.focus({ preventScroll: true }); }
    });
  });
  wrap.addEventListener("scroll", () => { $$(".dt-filter-popover:popover-open", host).forEach((p) => p.hidePopover()); }, { passive: true });
  syncPublicationFilters(prefix, all); draw(); hydrateIcons(host);
  const reveal = (id) => {
    let list = filterPublications(all, { ...readPublicationFilters(prefix), sort, direction });
    if (!list.some((p) => p.id === id) && all.some((p) => p.id === id)) {
      reset(fields); list = filterPublications(all, { sort, direction });
    }
    const index = list.findIndex((p) => p.id === id);
    if (index < 0) return;
    const size = Number($(`#${prefix}PageSize`, host).value) || Math.max(list.length, 1);
    page = Math.floor(index / size); draw();
  };
  host.publicationTable = { update, draw, reveal };
  return host.publicationTable;
}
async function pollSnapshots(load, active, apply, running, next) {
  let snapshot = await load();
  while (active()) {
    apply(snapshot);
    if (!running(snapshot)) return;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    if (!active()) return;
    snapshot = await next(snapshot);
  }
}
const staffSources = (p) => [...new Set((p.sources || []).map(sourceKey).filter(Boolean))];
const staffMetric = (p, key) => p[key] == null || p[key] === "" || !Number.isFinite(Number(p[key])) ? null : Number(p[key]);
function filterStaff(people, filters = {}) {
  const q = fold(filters.query), key = filters.sort === "citations" ? "citations" : "article_count";
  return people.map((person, index) => ({ person, index })).filter(({ person: p }) =>
    (!q || fold(p.name).includes(q)) && (!filters.source || (filters.source === "unknown" ? !staffSources(p).length : staffSources(p).includes(sourceKey(filters.source)))))
    .sort((a, b) => {
      if (filters.sort !== "name") {
        const x = staffMetric(a.person, key), y = staffMetric(b.person, key);
        if (x == null && y != null) return 1;
        if (y == null && x != null) return -1;
        if (x != null && y != null && x !== y) return y - x;
      }
      return (a.person.name || "").localeCompare(b.person.name || "", "tr") || a.index - b.index;
    });
}
function mountStaffList(host, prefix, people, options = {}) {
  let all = people, ids = [];
  const compact = !options.onRefresh;  // narrow column: photo, name, title and one button
  const filters = options.filters || {};
  if (compact) { filters.source = ""; filters.sort = "name"; }  // only the name search is shown here
  host.innerHTML = `<div class="staff-filters${compact ? " compact" : ""}"><div class="input slim">${icon("search")}<input id="${prefix}StaffQuery" placeholder="Akademisyen adı" aria-label="Kadroda isim ara" value="${esc(filters.query || "")}"></div>
    ${compact ? "" : `<select class="select" id="${prefix}StaffSource" aria-label="Kadro yayın kaynağı"><option value="">Tüm kaynaklar</option></select>
    <select class="select" id="${prefix}StaffSort" aria-label="Kadro sıralaması"><option value="article_count">Makale sayısı</option><option value="citations">Atıf sayısı</option><option value="name">İsim</option></select>`}</div>
    <p class="faint staff-count" id="${prefix}StaffCount"></p><div id="${prefix}StaffRows"></div>`;
  const input = $(`#${prefix}StaffQuery`), source = $(`#${prefix}StaffSource`), sort = $(`#${prefix}StaffSort`), body = $(`#${prefix}StaffRows`);
  if (sort) sort.value = filters.sort || "article_count";
  const syncSources = () => {
    if (!source) return;
    const values = [...new Set(all.flatMap(staffSources))].sort().map((s) => [s, SRC_TR[s] || s]);
    if (all.some((p) => !staffSources(p).length)) values.push(["unknown", "Kaynak bilgisi yok"]);
    fillFilterOptions(source, values, "Tüm kaynaklar");
  };
  syncSources(); if (source) source.value = filters.source || "";
  const draw = () => {
    Object.assign(filters, { query: input.value }, source ? { source: source.value, sort: sort.value } : {});
    const list = filterStaff(all, filters);
    ids.forEach((id) => S.staffRegistry.delete(id)); ids = [];
    body.innerHTML = list.map(({ person: p }, i) => {
      const id = `staff-${++regSeq}`; ids.push(id);
      S.staffRegistry.set(id, { person: p, mode: options.mode, page: options.page, institution: options.institution, onRefresh: options.onRefresh });
      const metrics = [["article_count", "makale"], ["citations", "atıf"]].map(([key, label]) => {
        const value = staffMetric(p, key); return value == null ? "" : `${fmtNum(value)} ${label}`;
      }).filter(Boolean).join(" · ");
      const state = { idle: "Taranmadı · Yenile ile tara", pending: p.status ? "Sırada" : "", running: "Toplanıyor", done: "Tamamlandı", partial: "Kısmi sonuç", error: "Alınamadı", missing: "Eşleşmedi", cancelled: "Durduruldu" }[p.status || p.state];
      const busyRow = ["pending", "running"].includes(p.status);
      const refreshBtn = options.onRefresh && p.person_key ? `<button class="btn sm ${p.status === "idle" ? "primary" : ""}" data-staff-refresh="${id}" type="button" ${busyRow ? "disabled" : ""} title="Bu akademisyeni kaynaklardan tara (WoS hariç)">${busyRow ? '<span class="spinner" aria-hidden="true"></span>' : icon("refresh")}Yenile</button>` : "";
      return `<div class="person staff-person${compact ? " compact" : ""}" style="--i:${Math.min(i, 24)}">${avatar(p.name, p.photo)}
        <div class="p-main"><b>${esc(p.name)}</b>${options.mode === "yok" ? staffRoles(p).map((r) => `<span class="role-badge ${/^(Dekan|Bölüm Başkanı)$/.test(r) ? "lead" : ""}">${esc(r)}</span>`).join("") : ""}<span>${esc((compact ? [p.title] : [p.title, p.department]).filter(Boolean).join(" · "))}</span>
          ${compact ? (busyRow ? `<span class="faint">${esc(state)}</span>` : "") : `${metrics ? `<span class="staff-metrics">${esc(metrics)}</span>` : ""}${staffSources(p).length ? `<div class="chips">${sourceBadges({ sources: staffSources(p) })}</div>` : ""}${state ? `<span class="faint">${esc(state)}</span>` : ""}`}</div>
        <div class="p-act">
          ${!compact && safeUrl(p.site_url || p.url) ? `<a class="icon-btn" href="${esc(safeUrl(p.site_url || p.url))}" target="_blank" rel="noopener" title="Kişinin kaynak sayfası">${icon("external")}</a>` : ""}
          ${refreshBtn}<button class="btn sm ${p.chat_id || refreshBtn ? "" : "primary"}" data-staff-open="${id}" type="button" title="${p.chat_id ? "Kayıtlı profili aç" : "Bu akademisyenin profilini bizim sistemde çıkar"}">${p.chat_id ? "Aç" : `${icon("sparkle")}Profil çıkar`}</button></div></div>`;
    }).join("") || `<div class="col-empty">Filtreye uygun akademisyen yok.</div>`;
    $(`#${prefix}StaffCount`).textContent = `${fmtNum(list.length)} / ${fmtNum(all.length)} akademisyen`;
    if (options.countElement) options.countElement.textContent = all.length;
    hydrateIcons(body);
  };
  input.oninput = draw; if (source) { source.onchange = draw; sort.onchange = draw; } draw(); hydrateIcons(host);
  return { update(next) { const top = host.scrollTop; all = next; syncSources(); draw(); host.scrollTop = top; }, draw };
}
function openStaffProfile(id) {
  const entry = S.staffRegistry.get(id); if (!entry) return;
  const p = entry.person;
  if (p.chat_id) { closeDrawer(); location.hash = `#/profil/${p.chat_id}`; return; }
  closeDrawer();
  // YÖK satırı (akademik.yok.gov.tr bağlantılı) YÖK'ten; sitedeki kişi kartı ya da OpenAlex satırı kişinin sayfasından.
  if (/akademik\.yok\.gov\.tr/.test(safeUrl(p.url))) {
    startFromYok({ ...p, university: p.university || entry.institution || "" });
  } else if (safeUrl(p.site_url || p.url || entry.page)) startJob(p.site_url || p.url || entry.page, p.name);
  else newPersonModal("", p.name);
}
function paperCard(p, source, i = 0) {
  const id = reg(p, source);
  const authors = (p.authors || []).slice(0, 6).join(", ") + ((p.authors || []).length > 6 ? " vd." : "");
  return `<article class="paper" style="--i:${Math.min(i, 20)}">
    <div class="p-body">
      <div class="p-title" data-open="${id}">${esc(p.title)}</div>
      <div class="p-meta">${authors ? `${esc(authors)} · ` : ""}${p.venue ? `<b>${esc(p.venue)}</b> · ` : ""}${esc(p.year || "Yıl yok")}</div>
      ${p.unit_authors?.length ? `<div class="p-meta">Birimdeki yazar: <b>${esc(p.unit_authors.join(", "))}</b></div>` : ""}
      ${p.person ? `<div class="p-meta">Akademisyen: <b>${esc(p.person)}</b></div>` : ""}
      ${p.abstract ? `<div class="p-abs">${esc(p.abstract)}</div>` : ""}
      <div class="p-tags">${p.publication_kind || p.type ? `<span class="chip">${esc(publicationKind(p))}</span>` : ""}
        ${sourceBadges(p)}
        ${p.doi ? `<a class="chip" href="https://doi.org/${esc(normDoi(p.doi))}" target="_blank" rel="noopener">DOI ${icon("external")}</a>` : ""}</div>
    </div>
    <div class="p-side">
      <button class="star ${favPaper(p) ? "on" : ""}" data-star="${id}" type="button" title="Favorilere ekle">${icon("star")}</button>
      ${p.citations != null ? `<div class="cites"><b>${fmtNum(p.citations)}</b> atıf</div>` : ""}
    </div></article>`;
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// Çeyrek yayının yılına ve alana göre değişir: alanlar farklıysa aralık yazılır (SJR 2024 Q1–Q2), "en iyi" tek başına gösterilmez
function quartileLabel(p) {
  const k = p.quartile;
  if (!k) return "";
  const qs = [...new Set((k.categories || []).map((c) => c.q))].sort();
  const range = qs.length > 1 ? `${qs[0]}–${qs.at(-1)}` : (qs[0] || k.q);
  return `${k.source} ${k.year} ${range}`;
}
function jcrBadge(p) {
  const j = p.jcr;
  if (!j?.categories?.length || !safeUrl(j.url)) return "";
  const qs = [...new Set(j.categories.map((c) => c.q))].sort();
  const range = qs.length > 1 ? `${qs[0]}–${qs.at(-1)}` : qs[0];
  const year = j.year ? String(j.year) : "yıl belirtilmemiş";
  const checked = j.checked_at ? new Date(j.checked_at).toLocaleDateString("tr-TR") : "";
  const tip = `${j.categories.map((c) => `${c.name}: ${c.q} ${c.edition || ""}`).join("; ")}. JCR yılı: ${year}. WoS'tan kontrol: ${checked}. Yayın yılının çeyreği olduğu varsayılmaz.`;
  return `<a class="q-badge jcr" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener" title="${esc(tip)}">JCR${j.year ? ` ${esc(j.year)}` : ""} ${esc(range)}</a>`;
}

let wosProfileWatch = null;
const wosFinishNotices = new Set();
async function loadWos(r, drawPubs) {
  const tbody = $("#pubs");
  if (!tbody) return;
  if (wosProfileWatch?.tbody === tbody && wosProfileWatch.active()) { wosProfileWatch.wake(); return; }
  wosProfileWatch?.stop();
  let disposed = false, removed = false, request = null, wakeDelay = null, wakeRequested = false, publicationRevision;
  const active = () => !disposed && tbody.isConnected && S.result === r;
  const delay = (ms) => new Promise((resolve) => {
    const finish = () => { clearTimeout(timer); if (wakeDelay === finish) wakeDelay = null; resolve(); };
    const timer = setTimeout(finish, ms); wakeDelay = finish;
    if (!active() || wakeRequested) finish();
  });
  const endpoint = `/api/jobs/${encodeURIComponent(r.job_id)}/wos`;
  const read = async (method) => {
    const controller = new AbortController(); request = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    try { return await api(endpoint, { method, ...(method === "POST" ? { body: "{}" } : {}), signal: controller.signal, quiet: true }); }
    finally { clearTimeout(timeout); if (request === controller) request = null; }
  };
  const notifyFailure = (data) => {
    const report = data.publications || {}, reason = data.reason || report.reason || "";
    const status = ["blocked", "error", "partial"].includes(data.status) ? data.status : report.status;
    if (!["blocked", "error", "partial"].includes(status)) return;
    const key = `${r.job_id}:${status}:${data.finished_at ?? data.revision ?? report.at ?? ""}:${reason}`;
    if (wosFinishNotices.has(key)) return;
    wosFinishNotices.add(key);
    const reasons = {
      access_unavailable: "WoS erişimi sağlanamadı.", search_unavailable: "WoS araması tamamlanamadı.",
      human_verification: "WoS insan doğrulaması istiyor.", manual_expired: "WoS doğrulamasının süresi doldu.",
      manual_cancelled: "WoS doğrulaması atlandı.", time_budget: "WoS taraması ayrılan sürede tamamlanamadı.",
      queue_timeout: "WoS tarama sırası zaman aşımına uğradı.",
    };
    toast(esc(data.message || report.message || reasons[reason] || "WoS kontrolü tamamlanamadı; alınan yayınlar korunuyor."), 7000);
  };
  const apply = (data) => {
    let changed = false;
    const scanState = $("#profileWosState");
    if (scanState) {
      const running = ["running", "pending"].includes(data.status);
      const phases = { queued: "WoS sırası bekleniyor", publications: "WoS yayınları alınıyor", quartiles: "JCR bilgileri kontrol ediliyor" };
      const report = data.status === "idle" ? r.wos_enrichment : data.publications;
      const count = (data.publication_update?.publications || r.publications).filter(p => publicationSources(p).includes("wos")).length;
      const failed = ["partial", "error", "blocked"].includes(data.status) || ["partial", "error", "blocked"].includes(report?.status);
      const reason = report?.message || data.message || "WoS taraması tamamlanamadı.";
      const label = running ? `${phases[data.phase] || "WoS taranıyor"}${data.total ? ` · ${data.checked || 0}/${data.total}` : ""}`
        : failed ? `${reason} · ${count} kayıtlı WoS yayını` : count ? `${count} WoS yayını` : "";
      scanState.innerHTML = `${running ? '<span class="spinner"></span>' : ""}${esc(label)}`;
    }
    const update = data.publication_update;
    if (Array.isArray(update?.publications) && (data.revision == null || data.revision !== publicationRevision)) {
      for (const key of ["publications", "unique_count", "raw_count", "by_source", "paper_verification", "languages", "summary"]) {
        if (Object.hasOwn(update, key)) r[key] = update[key];
      }
      publicationRevision = data.revision;
      changed = true;
    }
    if (data.items && typeof data.items === "object") {
      for (const p of r.publications) {
        const next = data.items[p.id];
        if (JSON.stringify(p.jcr) !== JSON.stringify(next)) changed = true;
        delete p.jcr; if (next) p.jcr = next;
      }
    }
    if (changed) {
      const scroller = view(), top = scroller.scrollTop, left = tbody.closest(".tbl-wrap").scrollLeft;
      updatePublicationStats(r); drawPubs();
      scroller.scrollTop = top; tbody.closest(".tbl-wrap").scrollLeft = left;
    }
  };
  const watch = {
    tbody, active, running: false,
    stop() { disposed = true; request?.abort(); wakeDelay?.(); tbody.dataset.wosLoading = "0"; },
    wake() {
      if (!active() || removed) return;
      wakeRequested = true;
      if (watch.running) wakeDelay?.();
      else void run(true);
    },
  };
  const run = async (getFirst = false) => {
    if (!active() || removed || watch.running) return;
    watch.running = true; tbody.dataset.wosLoading = "1";
    let method = "GET", failures = 0;
    try {
      while (active()) {
        wakeRequested = false;
        let data;
        try { data = await read(method); }
        catch (error) {
          if (!active()) break;
          if ([404, 410].includes(error.status)) {
            removed = true;
            notifyFailure({ status: "error", reason: "profile_missing", message: "WoS kontrolü durdu: profil kaydına artık ulaşılamıyor." });
            break;
          }
          // Durum isteğini sınırlı sayıda yeniden dene; yeni tarama başlatma.
          method = "GET";
          if (++failures >= 5) { notifyFailure({ status: "error", reason: "connection_lost", message: "WoS durum bağlantısı kesildi. Kayıtlı veriler korunuyor." }); break; }
          await delay(Math.min(15000, 2500 * 2 ** Math.min(failures, 3)));
          continue;
        }
        if (!active()) break;
        failures = 0; apply(data);
        if (["running", "pending"].includes(data.status)) {
          document.dispatchEvent(new Event("wos-work-requested"));
          method = "GET"; await delay(document.hidden ? 15000 : 4000); continue;
        }
        if (wakeRequested) { method = "GET"; continue; }
        if (data.status === "idle") {
          // Kayıtlı profili açmak yeni tarama başlatmaz. Yenile seçimi sunucuda başlatır.
          break;
        }
        notifyFailure(data);
        break;
      }
    } finally {
      watch.running = false; tbody.dataset.wosLoading = "0";
      if (wakeRequested && active() && !removed) void run(true);
    }
  };
  wosProfileWatch = watch;
  await run();
}
document.addEventListener("wos-verification-solved", () => wosProfileWatch?.wake());

function publicationQuartiles(publications) {
  const counts = { total: 0, src: "" };
  publications.forEach((p) => {
    if (!p.quartile) return;
    counts[p.quartile.q] = (counts[p.quartile.q] || 0) + 1;
    counts.total++; counts.src = p.quartile.source;
  });
  return counts;
}
const sourceDistribution = (r) => Object.entries(r.by_source || {}).map(([k, v]) => `${SRC_TR[k] || k} ${v}`).join(" · ") || "—";
const quartileDistribution = (r, counts) => `${["Q1", "Q2", "Q3", "Q4"].map((k) => `${k} ${counts[k] || 0}`).join(" · ")} · çeyreği yok ${r.publications.length - counts.total}`;
function updatePublicationStats(r) {
  const values = {
    "#profilePubCount": fmtNum(r.unique_count),
    '[data-tab="pubs"] .n': fmtNum(r.unique_count),
    "#profileCitesCount": fmtNum(r.publications.reduce((sum, p) => sum + (p.citations || 0), 0)),
    "#profileSources": sourceDistribution(r),
    "#profileSummary": r.summary || "",
  };
  const counts = publicationQuartiles(r.publications);
  values["#profileQuartiles"] = quartileDistribution(r, counts);
  for (const [selector, value] of Object.entries(values)) {
    const el = $(selector);
    if (el && /Quartiles|Sources/.test(selector)) el.innerHTML = String(value).split(" · ").map((x) => { const m = x.match(/^(.*?)\s*([\d.]+)$/); return m ? `<span class="stat-pill"><b>${m[2]}</b>${esc(m[1])}</span>` : esc(x); }).join("");
    else if (el) el.textContent = value;
  }
  syncPublicationFilters("pub", r.publications);
}

const quartileAreas = (p) => (p.quartile?.categories || []).map((c) => `${c.name} (${c.q})`).join("; ");
// Excel (.xlsx) dosyası: bağımlılıksız, sıkıştırmasız ZIP içinde en küçük OOXML çalışma kitabı
const CRC_T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC_T[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  const u16 = (v) => [v & 255, (v >>> 8) & 255], u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), c = crc32(d);
    const common = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0)];
    const local = new Uint8Array([...u32(0x04034b50), ...common]);
    parts.push(local, n, d);
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), n);
    off += local.length + n.length + d.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  return new Blob([...parts, ...central, new Uint8Array([...u32(0x06054b50), 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(off), 0, 0])]);
}
function exportXlsx(list, name, meta = {}) {
  const cols = [["Başlık", (p) => p.title, 60], ["Yazarlar", (p) => (p.authors || []).join("; "), 40], ["Yıl", (p) => +p.year || "", 8], ["Yayın tarihi", (p) => p.date ? isoToTr(p.date) : "", 13],
    ["Kategori", catLabel, 16], ["Yayın yeri", (p) => p.venue, 32], ["Dergi çeyreği", (p) => quartileLabel(p), 18], ["Çeyrek alanları", quartileAreas, 36], ["Tür", publicationKind, 18], ["Durum", publicationStatusLabel, 38], ["DOI", (p) => normDoi(p.doi), 26],
    ["Atıf", (p) => p.citations ?? "", 8], ["Kaynak", (p) => (p.sources || [p.source]).filter(Boolean).map((s) => SRC_TR[s] || s).join(" + "), 22],
    ["Akademisyen", (p) => (p.unit_authors || []).join("; ") || p.person || meta.person || "", 24]];
  const x = (v) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").slice(0, 32000);
  const ref = (c, r) => `${String.fromCharCode(65 + c)}${r}`;
  const cell = (v, c, r, s = 0) => typeof v === "number" && Number.isFinite(v) ? `<c r="${ref(c, r)}" s="${s}"><v>${v}</v></c>`
    : `<c r="${ref(c, r)}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  const rows = [`<row r="1">${cols.map(([h], c) => cell(h, c, 1, 1)).join("")}</row>`,
    ...list.map((p, i) => `<row r="${i + 2}">${cols.map(([, f], c) => cell(f(p), c, i + 2)).join("")}</row>`)];
  const last = ref(cols.length - 1, list.length + 1);
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols.map(([, , w], c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${rows.join("")}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
  const title = x([meta.person, meta.note].filter(Boolean).join(" · ") || "Yayınlar");
  const files = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ["docProps/core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>Akademik İz</dc:creator></cp:coreProperties>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Yayınlar" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Yayınlar'!$A$1:$${last.replace(/(\d+)$/, "$$$1")}</definedName></definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEDED"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" fillId="0" borderId="0" xfId="0"/><xf fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", sheet],
  ];
  const blob = zipStore(files);
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${name}.xlsx` });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportBib(list, name, meta = {}) {
  const used = new Set();
  const entries = list.map((p) => {
    const last = fold((p.authors || ["anon"])[0]).split(" ").pop() || "anon";
    let key = `${last}${p.year || ""}${fold(p.title).split(" ").find((w) => w.length > 3) || ""}`;
    while (used.has(key)) key += "a";
    used.add(key);
    const kind = /proceed|bildiri/i.test(p.type || "") ? "inproceedings" : /book/i.test(p.type || "") ? "book" : "article";
    const f = { title: p.title, author: (p.authors || []).join(" and "), year: p.year,
      [kind === "inproceedings" ? "booktitle" : "journal"]: p.venue, doi: normDoi(p.doi) };
    return `@${kind}{${key},\n${Object.entries(f).filter(([, v]) => v).map(([k, v]) => `  ${k} = {${String(v).replace(/[{}]/g, "")}}`).join(",\n")}\n}`;
  });
  const head = meta.person ? `% ${[meta.title, meta.person].filter(Boolean).join(" ")}${meta.institution ? " — " + meta.institution : ""}\n` : "";
  const header = `${head}% ${list.length} yayın${meta.note ? " · " + meta.note : ""} · Akademik İz · ${new Date().toLocaleDateString("tr-TR")}\n\n`;
  download(`${name}.bib`, header + entries.join("\n\n"), "application/x-bibtex;charset=utf-8");
}
const exportButtons = (listKey) => `<button class="btn sm" data-export="${listKey}" type="button">${icon("download")}Dışa aktar</button>`;

// Kaynakların karışık tür adlarını birkaç anlaşılır kategoriye indirger
const PUB_CATS = [["article", "Makale"], ["proceedings", "Bildiri"], ["book", "Kitap / kitap bölümü"], ["thesis", "Tez"],
  ["preprint", "Ön baskı"], ["data", "Veri seti"], ["other", "Diğer"], ["none", "Türü belirtilmemiş"]];
function pubCat(p) {
  const t = fold(p.type || "");
  if (!t) return "none";
  if (/review|editorial|erratum|paratext|reference|supplement|presentation|deliverable|patent|software/.test(t) && !/^review$/.test(t)) return "other";
  if (/article|^review$|data paper|data-paper/.test(t)) return /data/.test(t) ? "data" : "article";
  if (/proceed|conference|bildiri/.test(t)) return "proceedings";
  if (/book|chapter|monograph/.test(t)) return "book";
  if (/thesis|dissertation|tez/.test(t)) return "thesis";
  if (/preprint|posted/.test(t)) return "preprint";
  if (/data/.test(t)) return "data";
  return "other";
}
const catLabel = (p) => Object.fromEntries(PUB_CATS)[pubCat(p)];

// Yayın tarihi aralığı: kesin gün yoksa ay, o da yoksa yılın tamamı. Dönüş: [ilk gün, son gün] "YYYY-MM-DD"
function pubSpan(p) {
  const d = String(p.date || ""), y = +p.year || +d.slice(0, 4);
  if (!y) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return [d, d];
  if (/^\d{4}-\d{2}$/.test(d)) return [`${d}-01`, `${d}-${String(new Date(+d.slice(0, 4), +d.slice(5, 7), 0).getDate()).padStart(2, "0")}`];
  return [`${y}-01-01`, `${y}-12-31`];
}
const isoToTr = (iso) => iso.split("-").reverse().join(".");
function trToIso(text, end = false) {
  const m = String(text || "").trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!m) return "";
  const [d, mo, y] = [+m[1], +m[2], +m[3]], dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : "";
}

// Dışa aktarma penceresi: tarih aralığı (gün.ay.yıl) her listede, kategori seçimi akademisyen profilinde
function exportModal(listKey) {
  const list = S.lists[listKey] || [];
  if (!list.length) { toast("Dışa aktarılacak yayın yok."); return; }
  const meta = S.listMeta[listKey] || {};
  const spans = list.map(pubSpan).filter(Boolean);
  const first = spans.length ? spans.map((x) => x[0]).sort()[0] : "", last = spans.length ? spans.map((x) => x[1]).sort().at(-1) : "";
  const noDate = list.length - spans.length, exact = list.filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date || "")).length;
  const cats = PUB_CATS.map(([k, l]) => [k, l, list.filter((p) => pubCat(p) === k).length]).filter(([, , n]) => n);
  openModal(`<h2>Yayınları dışa aktar</h2>
    <p class="muted" style="margin:6px 0 0">${esc(meta.person || meta.file || "Liste")} · ${fmtNum(list.length)} yayın${first ? ` · ${first.slice(0, 4)}–${last.slice(0, 4)}` : ""}</p>
    <form id="exForm" class="form-grid" autocomplete="off" novalidate>
      ${first ? `<div class="ex-row">
        <div class="field"><label for="exFrom">Başlangıç tarihi <small>gün.ay.yıl</small></label>
          <div class="input">${icon("calendar")}<input id="exFrom" inputmode="numeric" maxlength="10" placeholder="gg.aa.yyyy" value="${isoToTr(first)}"></div></div>
        <div class="field"><label for="exTo">Bitiş tarihi <small>gün.ay.yıl</small></label>
          <div class="input">${icon("calendar")}<input id="exTo" inputmode="numeric" maxlength="10" placeholder="gg.aa.yyyy" value="${isoToTr(last)}"></div></div></div>
        <p class="faint ex-note">${fmtNum(exact)} yayının tam tarihi biliniyor. Yalnız ayı ya da yılı bilinen yayınlar, o ay ya da yıl aralığa değiyorsa eklenir.</p>` : ""}
      ${noDate ? `<label class="ex-check"><input type="checkbox" id="exNoYear" checked> Tarihi bilinmeyen ${fmtNum(noDate)} yayını da ekle</label>` : ""}
      ${meta.cats && cats.length > 1 ? `<div class="field"><label>Kategori <small>· en az birini seçin</small></label><div class="ex-cats">
        ${cats.map(([k, l, n]) => `<label class="ex-check"><input type="checkbox" name="exCat" value="${k}" checked> ${esc(l)} <span class="faint">${fmtNum(n)}</span></label>`).join("")}</div></div>` : ""}
      <div class="field"><label>Biçim</label><div class="ex-cats">
        <label class="ex-check"><input type="radio" name="exFmt" value="xlsx" checked> Excel <span class="faint">.xlsx</span></label>
        <label class="ex-check"><input type="radio" name="exFmt" value="bib"> BibTeX <span class="faint">Zotero, Mendeley</span></label></div></div>
      <div class="actions" style="justify-content:flex-end"><span class="faint" id="exCount"></span><span class="spacer"></span>
        <button type="button" class="btn ghost" data-close>Vazgeç</button>
        <button class="btn primary" id="exGo" type="submit">${icon("download")}İndir</button></div>
    </form>`);
  const form = $("#exForm");
  // Yazarken noktaları kendisi koyar: 01022020 → 01.02.2020
  form.querySelectorAll("#exFrom, #exTo").forEach((inp) => inp.addEventListener("input", () => {
    const digits = inp.value.replace(/\D/g, "").slice(0, 8);
    if (/^[\d.]*$/.test(inp.value) && inp.value.length >= (+inp.dataset.len || 0)) inp.value = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join(".");
    inp.dataset.len = inp.value.length; update();
  }));
  const pick = () => {
    const fIn = $("#exFrom"), tIn = $("#exTo");
    let from = fIn ? trToIso(fIn.value) : "", to = tIn ? trToIso(tIn.value) : "";
    const bad = (fIn && !from) || (tIn && !to);
    fIn?.closest(".input").classList.toggle("bad", !!fIn && !from); tIn?.closest(".input").classList.toggle("bad", !!tIn && !to);
    if (from && to && from > to) [from, to] = [to, from];
    const withNoDate = $("#exNoYear")?.checked ?? true;
    const on = new Set([...form.querySelectorAll('[name="exCat"]:checked')].map((x) => x.value));
    const useCats = !!form.querySelector('[name="exCat"]');
    const out = bad ? [] : list.filter((p) => {
      const sp = pubSpan(p);
      return (sp ? (!from || (sp[1] >= from && sp[0] <= to)) : withNoDate) && (!useCats || on.has(pubCat(p)));
    });
    return { out, from, to, on, useCats, bad };
  };
  const update = () => {
    const { out, bad } = pick();
    $("#exCount").textContent = bad ? "Tarihi gün.ay.yıl biçiminde yazın (ör. 01.02.2020)." : `${fmtNum(out.length)} yayın indirilecek`;
    $("#exGo").disabled = !out.length;
  };
  form.addEventListener("change", update); update();
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { out, from, to, on, useCats } = pick();
    if (!out.length) return;
    const stem = fold(meta.file || listKey).replace(/ /g, "-").slice(0, 60) || "akademik-iz";
    const range = first && (from !== first || to !== last) ? `-${from}_${to}` : "";
    const catPart = useCats && on.size < cats.length ? `-${[...on].join("-")}` : "";
    const name = `${stem}-yayinlar${range}${catPart}-${new Date().toISOString().slice(0, 10)}`;
    const note = [range && `${isoToTr(from)}–${isoToTr(to)}`, catPart && cats.filter(([k]) => on.has(k)).map(([, l]) => l).join(", ")].filter(Boolean).join(" · ");
    (form.querySelector('[name="exFmt"]:checked').value === "xlsx" ? exportXlsx : exportBib)(out, name, { ...meta, note });
    closeModal(); toast(`${fmtNum(out.length)} yayın indirildi.`);
  });
}

// ------------------------------------------------------------------- yayın ayrıntısı (modal)
let modalPreviousFocus = null;
// Klasör ve sayfa çevirme hareketleri kendi bileşenlerinde kalır.
function openModal(html) {
  $(".welcome-toast")?.remove();
  const modal = $("#modal"), box = $(".modal-box", modal), wasHidden = modal.hidden || modal.classList.contains("closing");
  if (modal.hidden) modalPreviousFocus = document.activeElement;
  box.classList.remove("modal-full", "modal-wide");
  $("#modalBody").innerHTML = html; hydrateIcons($("#modalBody"));
  box.removeAttribute("aria-labelledby");
  const title = $("h2", box) || $("#modalContext");
  if (title) { title.id ||= "modalTitle"; box.setAttribute("aria-labelledby", title.id); }
  modal.classList.remove("closing"); modal.hidden = false;
  $("#app").inert = true;
  $("#modalBody").scrollTop = 0;
  window.decorateDialog?.($("#modalBody"));
  if (wasHidden) revealCard(box, modal);
  else uiMotion($("#modalBody"), [{opacity:.25,transform:"translateY(10px)"},{opacity:1,transform:"none"}]);
  requestAnimationFrame(() => { if (!modal.hidden && !modal.classList.contains("closing")) $("input:not([disabled]), button", box)?.focus({ preventScroll: true }); });
}
function closeModal() {
  S.paperRequest?.abort(); S.paperRequest = null;
  const modal = $("#modal");
  if (modal.hidden) return;
  const finish = () => {
    modal.hidden = true; modal.classList.remove("closing"); $("#app").inert = false;
    if (modalPreviousFocus?.isConnected) modalPreviousFocus.focus({ preventScroll: true });
    modalPreviousFocus = null;
  };
  modal.classList.add("closing");
  dismissCard($(".modal-box", modal), finish, modal);
}

function formatAnswer(text) {
  return esc(text).replace(/\[(P\d+)\]/g, (_, id) => `<span class="cite" data-pub="${id}">${id}</span>`)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
}

async function readSse(res, onEvent, signal) {
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) { buf += dec.decode(); break; }
      buf += dec.decode(value, { stream: true });
      const parts = buf.split(/\r?\n\r?\n/); buf = parts.pop();
      for (const part of parts) {
        const data = part.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        if (data && !signal?.aborted && onEvent(JSON.parse(data)) === false) return;
      }
    }
    const tail = buf.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
    if (tail) onEvent(JSON.parse(tail));
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

function scopusPreview(host, token) {
  if (!host || !token) return;
  const box = document.createElement("details");
  box.innerHTML = '<summary>Scopus · canlı önizleme</summary><img alt="Scopus tarayıcı görüntüsü" style="width:100%;height:auto" hidden>';
  host.append(box);
  const img = $("img", box);
  let socket, src;
  const stop = () => {
    if (socket) { socket.onclose = socket.onmessage = null; socket.close(); socket = null; }
    if (src) URL.revokeObjectURL(src);
    img.hidden = true;
  };
  box.ontoggle = () => {
    stop();
    if (!box.open) return;
    const url = new URL("/api/scopus/preview/" + encodeURIComponent(token), location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(url);
    socket.onmessage = ({data}) => {
      if (!box.isConnected) return stop();
      if (src) URL.revokeObjectURL(src);
      img.src = src = URL.createObjectURL(data);
      img.hidden = false;
    };
    socket.onclose = () => { stop(); box.remove(); };
  };
  return () => { stop(); box.remove(); };
}

async function openPaper(regId) {
  const entry = S.registry.get(regId);
  if (!entry) return;
  const p = entry.paper, src = entry.source || {};
  rememberPaper(p);
  S.paperRequest?.abort();
  const controller = new AbortController(); S.paperRequest = controller;
  openModal(`<div class="m-kicker">${sourceBadges(p)}
      <span>${esc(p.year || "")}</span>${p.citations != null ? `<span>· ${fmtNum(p.citations)} atıf</span>` : ""}</div>
    <h2 class="m-title">${esc(p.title)}</h2>
    <div id="mMeta" class="muted">${esc(p.venue || "")}</div><div id="mAuthors"></div>
    <div class="m-publication-status">${publicationStatusHtml(p)}</div>
    <div class="m-h">Türkçe özet</div><div id="mSum" class="m-sum typing"></div>
    <div class="m-h">Özet (abstract)</div><div id="mAbs" class="m-abs muted"><div class="loading-line"><span class="spinner"></span>Kaynak okunuyor…</div></div>
    <div id="mLinks" class="chips" style="margin-top:16px"></div>
    <details class="pub-log"><summary>Kaynak sorgulama ayrıntıları</summary><div id="mStages" class="stages"></div></details><div id="mJournals" class="m-thesis"></div><div id="mThesis" class="m-thesis"></div>`);
  journalBox(p);
  if (src.jid) thesisIdeaBox(p);
  const sumEl = $("#mSum"), absEl = $("#mAbs"), stages = $("#mStages"), meta = $("#mMeta"), links = $("#mLinks");
  if (p.abstract?.trim()) {
    absEl.textContent = p.abstract;
    S.paperMeta = { ...p };
  }
  loadPaperAuthors(p);
  let text = "", failure = "", closePreview;
  const timer = setTimeout(() => controller.abort(), 210000);
  try {
    const res = src.jid && src.pid
      ? await fetch(`/api/jobs/${src.jid}/papers/${src.pid}`, { signal: controller.signal })
      : await fetch("/api/paper", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paper: p }), signal: controller.signal });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || `HTTP ${res.status}`); }
    await readSse(res, (m) => {
      if (S.paperRequest !== controller) return false;
      if (m.scopus_preview) closePreview = scopusPreview(stages, m.scopus_preview);
      if (m.stage) stages.insertAdjacentHTML("beforeend", `<div>› ${esc(m.stage)}</div>`);
      if (m.meta) {
        const d = m.meta; S.paperMeta = { ...d, title: p.title };
        meta.innerHTML = `${esc(d.journal || "")}${d.date ? " · " + esc(d.date) : ""}<br><span class="faint">${esc((d.authors || []).slice(0, 14).join(", "))}</span>
          ${d.keywords?.length ? `<div class="chips" style="margin-top:10px">${d.keywords.map((k) => `<span class="chip">${esc(k)}</span>`).join("")}</div>` : ""}
          ${Object.entries(d.bibliography || {}).map(([k, v]) => `<div class="faint"><b>${esc(k)}:</b> ${esc(v)}</div>`).join("")}`;
        absEl.innerHTML = `${d.tldr ? `<div class="notice" style="margin-bottom:10px">${icon("sparkle")}<div><b>TL;DR:</b> ${esc(d.tldr)}</div></div>` : ""}${esc(d.abstract || "Bu kayıtta özet metni alınamadı.")}
          <div class="faint" style="margin-top:8px">${esc(d.source_note || "")}</div>`;
        links.innerHTML = [safeUrl(d.scopus_url) && d.scopus_url !== d.final_url && `<a class="btn sm" href="${esc(safeUrl(d.scopus_url))}" target="_blank" rel="noopener">Scopus kaydına git</a>`, safeUrl(d.final_url) && `<a class="btn sm" href="${esc(safeUrl(d.final_url))}" target="_blank" rel="noopener">${icon("external")}${esc(d.source_label || "Kaynağa git")}</a>`,
          (safeUrl(d.pdf) || p.doi || d.doi) && `<button class="btn sm primary" type="button" data-pdf="${esc(safeUrl(d.pdf) || "")}" data-doi="${esc(p.doi || d.doi || "")}" data-title="${esc(p.title)}">${icon("book")}PDF oku</button>`].filter(Boolean).join("");
        hydrateIcons($("#modalBody"));
      }
      if (m.delta) { text += m.delta; sumEl.innerHTML = formatAnswer(text); sumEl.classList.remove("typing"); }
      if (m.error) failure = m.error;
      return m.done ? false : undefined;
    }, controller.signal);
    if (failure) throw new Error(failure);
    if (!text) sumEl.textContent = "Özet metni bulunamadığı için Türkçe özet üretilmedi.";
  } catch (e) {
    if (e.name === "AbortError" && S.paperRequest !== controller) return;
    if (!text) sumEl.textContent = "Yayın ayrıntısı tamamlanamadı.";
    stages.closest("details").open = true;
    stages.insertAdjacentHTML("beforeend", `<div style="color:var(--warn)">${esc(e.name === "AbortError" ? "Bekleme süresi doldu." : e.message)}</div>`);
  } finally {
    closePreview?.(); clearTimeout(timer); sumEl.classList.remove("typing");
    if (S.paperRequest === controller) S.paperRequest = null;
  }
}

// =================================================================== TEKNOFEST
// Üniversitenin Genel bakışına ve akademisyenin Projeler sekmesine "Teknofest takımları" kartı. Kullanıcı düğmeye basınca okunur.
// Takım ayrıntısı: takım sayfasındaki üyeler ve "Takım Hakkında" metni, kaynağıyla.
function tfModal(x) {
  const people = (x.members || []).map((m) => `<span class="chip">${personLink(m)}</span>`).join("");
  openModal(`<div class="project-modal"><div class="pm-head"><span class="chip gold">${esc(x.result || "Finalist")}</span><span class="chip blue">${esc(x.competition || "Teknofest")}</span>${x.year ? `<span class="chip">${esc(x.year)}</span>` : ""}${x.role ? `<span class="chip teal">${esc(x.role)}</span>` : ""}</div>
    <h2>${esc(x.team)}</h2>
    <div class="pm-fact-grid">${x.school ? `<div class="pm-fact"><small>Kurum</small><b>${esc(x.school)}</b></div>` : ""}<div class="pm-fact"><small>Takım</small><b>${(x.members || []).length ? `${fmtNum(x.members.length)} kişi` : "üye listesi yok"}</b></div><div class="pm-fact"><small>Yarışma</small><b>${esc(x.competition || "—")}</b></div></div>
    <h4 class="pm-sub">Danışman</h4><div class="pm-text">${x.advisor ? `${esc(x.advisor)} <span class="faint">(takım metninden)</span>` : `<i class="faint">Takım sayfasında danışman bilgisi yok.</i>`}</div>
    ${people ? `<h4 class="pm-sub">Takım üyeleri</h4><div class="chips">${people}</div>` : ""}
    <h4 class="pm-sub">Takım hakkında</h4><div class="pm-text">${x.about ? esc(x.about) : `<i class="faint">Takım sayfasında açıklama yok.</i>`}</div>
    <footer class="tf-src"><a class="source-link" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${icon("external")}teknofest.org'daki takım sayfası</a><span class="faint">alındı: ${esc(x.fetched)}</span></footer></div>`);
  $(".modal-box")?.classList.add("modal-full"); hydrateIcons($("#modalBody"));
}
function tfCard(host, query, lead) {
  if (!host || $("[data-tf]", host)) return;
  host.insertAdjacentHTML("beforeend", `<section class="card card-pad" data-tf hidden><div class="card-title">${icon("layers")}Teknofest<span class="spacer"></span><span class="count" data-tf-n></span><span class="badge">TEKNOFEST</span></div>
    <p class="muted cv-lead">${esc(lead)}</p><div data-tf-out></div></section>`);
  const card = $("[data-tf]", host), out = $("[data-tf-out]", card);
  hydrateIcons(card);
  api(`/api/teknofest?${new URLSearchParams(query)}`, { quiet: true }).then((r) => {
    if (!card.isConnected || !r.items.length) { if (query.uni && card.isConnected && r.teams) { card.hidden = false; out.innerHTML = `<p class="muted cv-none">Teknofest kayıtlarında bu üniversitenin adı geçmiyor.</p>`; } return; }
    card.hidden = false;
    if (query.person) { const n = $('.tab[data-tab="more"] .n'); if (n && !n.dataset.tf) { n.dataset.tf = "1"; n.textContent = fmtNum((parseInt(n.textContent.replace(/\D/g, ""), 10) || 0) + r.items.length); } }
    const years = [...new Set(r.items.map((x) => parseInt(x.year, 10)).filter(Boolean))].sort(), opts = (pick) => years.map((y) => `<option ${y === pick ? "selected" : ""}>${y}</option>`).join("");
    out.innerHTML = `<div class="tf-filters"><label>Başlangıç<select class="select" data-tf-from>${opts(years[0])}</select></label><label>Bitiş<select class="select" data-tf-to>${opts(years[years.length - 1])}</select></label>
        <label>Sonuç<select class="select" data-tf-kind><option value="">Tümü</option><option value="rank">Dereceye girenler</option><option value="final">Finalistler</option></select></label></div>
      <div class="tbl-wrap"><table class="tbl tf-table"><thead><tr><th>Yıl</th><th>Yarışma</th><th>Takım</th>${query.person ? "<th>Kurum</th>" : ""}<th>Sonuç</th>${query.person ? "<th>Yeri</th>" : ""}</tr></thead><tbody></tbody></table></div>
      <p class="faint">Kaynak: teknofest.org finalist takımlar ve derece listeleri · alındı: ${esc(r.built || "")}. Site yalnız finalistleri ve dereceye girenleri yayımlar; yarı final ve çeyrek final listeleri yayımlanmaz.</p>`;
    const body = $("tbody", out);
    const draw = () => {
      const from = +$("[data-tf-from]", out).value, to = +$("[data-tf-to]", out).value, kind = $("[data-tf-kind]", out).value;
      const list = r.items.map((x, i) => ({ x, i })).filter(({ x }) => { const y = parseInt(x.year, 10) || 0, ranked = x.result !== "Finalist"; return (!y || (y >= from && y <= to)) && (!kind || (kind === "rank") === ranked); });
      $("[data-tf-n]", card).textContent = fmtNum(list.length);
      body.innerHTML = list.map(({ x, i }) => `<tr data-tf-i="${i}" tabindex="0"><td>${esc(x.year || "—")}</td><td>${esc(x.competition || "—")}</td><td><b>${esc(x.team)}</b></td>${query.person ? `<td>${esc(x.school || "—")}</td>` : ""}
        <td><span class="chip ${x.result === "Finalist" ? "" : "gold"}">${esc(x.result)}</span></td>${query.person ? `<td>${esc(x.role || "")}</td>` : ""}</tr>`).join("") || `<tr><td colspan="6" class="muted">Bu aralıkta kayıt yok.</td></tr>`;
    };
    $$("select", out).forEach((el) => { el.onchange = draw; });
    body.onclick = (e) => { const row = e.target.closest("[data-tf-i]"); if (row) tfModal(r.items[+row.dataset.tfI]); };
    body.onkeydown = (e) => { if (e.key === "Enter") e.target.closest("[data-tf-i]")?.click(); };
    draw();
  }).catch(() => {});
}
document.addEventListener("click", (e) => {
  if (e.target.closest('[data-tab="more"]') && S.result?.profile?.name) setTimeout(() => tfCard($('[data-panel="more"] .stack'), { person: S.result.profile.name, institution: S.result.profile.institution || "" }, "Bu akademisyenin üniversitesinden, takım listesinde ya da danışman olarak adının geçtiği Teknofest takımları. Satıra tıklayınca takım ayrıntısı açılır."), 80);
});

// =================================================================== NEREDE YAYIMLAYAYIM? (dergi önerisi)
// Listed journals published similar work recently; the server keeps the list per article (local, git, OpenAlex).
function journalBox(p, open = false) {
  const box = $("#mJournals");
  if (!box || !p.title) return;
  if (!open) {
    box.innerHTML = `<button class="btn" type="button" data-journals>${icon("book")}Nerede yayımlayayım?</button>`;
    hydrateIcons(box);
    $("[data-journals]", box).onclick = () => journalBox(p, true);
    return;
  }
  const load = async (refresh) => {
    const meta = S.paperMeta?.title === p.title ? S.paperMeta : {};
    if (!refresh) box.innerHTML = `<div class="loading-line" role="status"><span class="spinner"></span>Benzer çalışmaları yayımlayan dergiler aranıyor…</div>`;
    let r;
    try {
      r = await post("/api/journal-suggestions", { title: p.title.slice(0, 500), abstract: (p.abstract || meta.abstract || "").slice(0, 8000), keywords: (meta.keywords || p.keywords || []).slice(0, 30).map(String),
        doi: String(p.doi || meta.doi || "").slice(0, 200), venue: String(p.venue || meta.venue || "").slice(0, 300), refresh });
    } catch (e) { if (refresh) throw e; if (box.isConnected) box.innerHTML = `<p class="muted">${esc(e.message || "Dergi önerisi alınamadı.")}</p>`; return; }
    if (!box.isConnected) return;
    const access = (x) => x.oa == null ? "—" : x.oa ? `Açık${x.apc ? ` · ${fmtNum(x.apc)} $` : ""}` : "Abonelik";
    const draw = () => {
      const q = $("[data-jq]", box)?.value || "", oa = $("[data-joa]", box)?.checked;
      const list = r.items.filter((x) => (!q || (x.quartile?.q || "") === q) && (!oa || x.oa));
      $("tbody", box).innerHTML = list.map((x) => `<tr><td>${x.url ? `<a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener"><b>${esc(x.name)}</b></a>` : `<b>${esc(x.name)}</b>`}${x.own ? ` <span class="chip teal">bu makalenin dergisi</span>` : ""}<br><small class="faint">${esc([x.publisher, (x.issn || [])[0]].filter(Boolean).join(" · "))}</small></td>
        <td>${x.quartile?.q ? `<span class="chip ${x.quartile.q === "Q1" ? "gold" : ""}" title="SJR ${esc(String(x.quartile.year || ""))}">${esc(x.quartile.q)}</span>` : "—"}</td><td>${access(x)}${x.doaj ? `<br><small class="faint">DOAJ'da</small>` : ""}</td><td>${x.hits == null ? "—" : fmtNum(x.hits)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">Bu süzgeçte dergi yok.</td></tr>`;
    };
    box.innerHTML = `<div class="m-h">Nerede yayımlayayım?</div>${r.checked_at ? freshChip(r.checked_at, "journals", r.source || "OpenAlex") : ""}
      ${r.error || r.note ? `<p class="notice">${esc(r.error || r.note)}</p>` : ""}
      ${r.items.length ? `<div class="tf-filters"><label>Çeyrek<select class="select" data-jq><option value="">Tümü</option><option>Q1</option><option>Q2</option><option>Q3</option><option>Q4</option></select></label><label><input type="checkbox" data-joa> Yalnız açık erişim</label></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Dergi</th><th>Çeyrek (SJR)</th><th>Erişim / ücret</th><th>Benzer makale</th></tr></thead><tbody></tbody></table></div>
        <p class="faint">Son 5 yılda bu konuya benzer makaleleri en çok yayımlayan dergiler. Kabul şansını göstermez; kapsamı ve güncel ücreti derginin sitesinden kontrol edin.</p>`
        : r.error ? "" : `<p class="muted">Bu konuda dergi bulunamadı.</p>`}`;
    hydrateIcons(box);
    if (r.items.length) { $("[data-jq]", box).onchange = $("[data-joa]", box).onchange = draw; draw(); }
    if (refresh && r.error) throw new Error(r.error);
  };
  FRESH_ACT.journals = () => load(true);
  return load(false);
}

// =================================================================== YAYINDAN TEZ ÖNERİSİ
// Tezden üretilmemiş yayınlarda görünür. Ad/bölüm/düzey yalnız tarayıcıda kalır; mesajı arayüz doldurur, sistem göndermez.
function thesisEligible(p) {
  const y = S.result?.profile?.yok || {}, t = fold(p.title || "");
  if (!S.result || !t || /tez|thesis|dissertation/i.test([p.type, publicationKind(p), ...(p.labels || [])].join(" "))) return false;
  const known = [...(y.tez_merkezi?.own || []), ...(y.tez_merkezi?.advised || [])].flatMap((c) => [c.title, c.alt_title])
    .concat((y.education || []).map((e) => e.note), ((y.sections || {}).theses || []).map((x) => x.title)).filter(Boolean).map(fold);
  return !known.some((k) => k === t || (k.length > 25 && (t.includes(k) || k.includes(t))));
}
function thesisIdeaBox(p) {
  const box = $("#mThesis");
  if (!box || !thesisEligible(p)) return;
  box.innerHTML = `<button class="btn primary" type="button" data-idea-go>${icon("sparkle")}Bu yayını teze dönüştür</button>`;
  hydrateIcons(box);
  $("[data-idea-go]", box).onclick = async () => {
    const meta = S.paperMeta?.title === p.title ? S.paperMeta : {}, abstract = p.abstract || meta.abstract || "";
    box.innerHTML = `<div class="loading-line" role="status"><span class="spinner"></span>Tez yönleri hazırlanıyor…</div>`;
    let r;
    try { r = (S.ideas ||= new Map()).get(p.title) || await post("/api/thesis-idea", { title: p.title, abstract, year: String(p.year || ""), authors: (p.authors || meta.authors || []).slice(0, 30), keywords: (meta.keywords || p.keywords || []).slice(0, 30) }); }
    catch (e) { box.innerHTML = `<p class="muted">${esc(e.message || "Öneri üretilemedi.")}</p>`; return; }
    S.ideas.set(p.title, r);
    const teacher = S.result?.profile?.name || "";
    box.innerHTML = `<div class="m-h">Tez önerisi</div>${r.has_abstract ? "" : `<p class="notice">Bu kayıtta özet yok; öneriler yalnızca başlığa dayanıyor.</p>`}
      <div class="idea-list">${r.directions.map((x, i) => `<label class="idea ${i ? "" : "on"}"><input type="radio" name="ideaDir" value="${i}" ${i ? "" : "checked"}><b>${esc(x.title)}</b><span>${esc(x.text)}</span>
        <small>${x.basis ? `Dayandığı cümle: “${esc(x.basis)}”` : "Dayanak cümlesi yayında birebir bulunamadı; öneri başlığa dayanıyor."}</small></label>`).join("")}</div>
      <div class="m-h">Hocaya mesaj taslağı</div>
      <div class="idea-form"><div class="input"><input id="ideaName" maxlength="60" placeholder="Adın soyadın"></div><div class="input"><input id="ideaDept" maxlength="80" placeholder="Bölümün / mezun olduğun bölüm"></div>
        <select class="select" id="ideaLevel" aria-label="Düzey"><option>yüksek lisans</option><option>doktora</option></select></div>
      <textarea id="ideaMsg" class="idea-msg" rows="7" aria-label="Mesaj taslağı"></textarea>
      <div class="actions"><button class="btn sm primary" type="button" data-idea-mail>${icon("mail")}Mail gönder</button><button class="btn sm" type="button" data-idea-copy>${icon("file")}Kopyala</button><span class="faint">Mail senin Gmail hesabından, Gönder'e basınca gider. Yazdıkların saklanmaz.</span></div>`;
    hydrateIcons(box);
    const fill = () => {
      const x = r.directions[+($("input[name=ideaDir]:checked", box)?.value || 0)], name = $("#ideaName").value.trim() || "[adınız]", dept = $("#ideaDept").value.trim() || "[bölümünüz]";
      $$(".idea", box).forEach((el) => el.classList.toggle("on", $("input", el).checked));
      $("#ideaMsg").value = `Merhaba Sayın Hocam,\n\nBen ${name}; ${dept} alanından geliyorum ve ${$("#ideaLevel").value} yapmayı planlıyorum. “${p.title}”${p.year ? ` (${p.year})` : ""} başlıklı çalışmanız üzerine yazıyorum.\n\n${x.message || x.text}\n\nBu konuda danışmanlığınız hakkında görüşmek üzere uygun olduğunuz bir zamanda kısa bir görüşme rica ediyorum.\n\nSaygılarımla,\n${name}`;
    };
    $$("input, select", box).forEach((el) => { if (el.id !== "ideaMsg") el.oninput = el.onchange = fill; });
    $("[data-idea-mail]", box).onclick = () => {
      const prof = S.result?.profile || {}, y = prof.yok || {};
      mailModal({ to: y.email || prof.email || "", subject: `Tez danışmanlığı hakkında: ${p.title}`.slice(0, 200), body: $("#ideaMsg").value,
        refTitle: p.title, refMeta: [teacher, p.year, p.venue].filter(Boolean).join(" · ") });
    };
    $("[data-idea-copy]", box).onclick = async () => { try { await navigator.clipboard.writeText($("#ideaMsg").value); toast("Mesaj kopyalandı."); } catch { $("#ideaMsg").select(); toast("Kopyalanamadı; metni seçip kopyalayın."); } };
    fill();
  };
}

// =================================================================== KENDİ TEZLERİ (akademik geçmiş)
// Tez Merkezi kaydı varsa oradan; yoksa YÖK özgeçmişindeki tez adı, üniversite ve yıl. Danışman tek tek, kullanıcı isteyince okunur.
const personLink = (raw) => {
  const name = String(raw || "").replace(/\b(prof|doç|doc|dr|öğr|ogr|üyesi|uyesi|yrd|yard)\.?\b/gi, "").replace(/\s+/g, " ").trim();
  const hits = S.chats.filter((c) => fold(c.name) === fold(name));
  return hits.length === 1 ? `<a href="#/profil/${esc(hits[0].id)}">${esc(raw)}</a>` : esc(raw);  // emin olunamayan eşleşme bağlanmaz
};
function ownThesesHtml(y, when) {
  const own = (y.tez_merkezi?.own || []), seen = own.map((c) => fold(c.title));
  const cv = (y.education || []).filter((e) => e.note && !seen.some((t) => t === fold(e.note) || t.includes(fold(e.note)) || fold(e.note).includes(t)));
  if (!own.length && !cv.length) return "";
  const stamp = when ? new Date(when).toLocaleDateString("tr-TR") : "";
  const row = (title, [degree, year, school], people, src) => `
    <article class="ot-row">
      <div class="ot-meta">${degree ? `<span>${esc(degree)}</span>` : ""}${year ? `<strong>${esc(year)}</strong>` : ""}</div>
      <b>${esc(String(title || "").replace(/^tez adı\s*:\s*/i, ""))}</b>
      ${school ? `<div class="ot-school">${icon("building")}${esc(school)}</div>` : ""}
      ${people}
      <footer>${src}${stamp ? `<span class="faint">Alındı · ${esc(stamp)}</span>` : ""}</footer>
    </article>`;
  const noRec = `<i class="faint">kayıt bulunamadı</i>`;
  return `<section class="card card-pad ot-card"><div class="card-title">${icon("file")}Kendi tezleri <span class="count">${own.length + cv.length}</span></div><div class="ot-list">${own.map((c, i) => row(c.title, [c.type, c.year, c.university],
      `<dl class="ot-people"><div><dt>Danışman</dt><dd data-ot-advisor="${i}">${c.advisor ? personLink(c.advisor) : `<span class="faint" data-ot-load="${i}">Tez Merkezi'nden okunuyor…</span>`}</dd></div><div><dt>Jüri / hakemler</dt><dd data-ot-jury="${i}">${c.jury ? c.jury.split(/[;,]\s*/).map(personLink).join(", ") : noRec}</dd></div></dl>`,
      `<a class="source-link" href="${esc(safeUrl(c.pdf) || "https://tez.yok.gov.tr/UlusalTezMerkezi/")}" target="_blank" rel="noopener">${icon("external")}YÖK Tez Merkezi</a>`)).join("")}
    ${cv.map((e) => row(e.note, [e.role, e.period, e.place], `<dl class="ot-people"><div><dt>Danışman</dt><dd><span class="faint" data-ot-find="${esc(e.note)}">Tez Merkezi'nde aranıyor…</span></dd></div><div><dt>Jüri / hakemler</dt><dd>${noRec}</dd></div></dl>`,
      `<span class="faint">YÖK özgeçmişi</span>`)).join("")}</div></section>`;
}
// Akademik geçmiş açılınca kendi tezlerinin danışmanı Tez Merkezi'nden kendiliğinden gelir (tek tek, sırayla; sonuç sunucuda saklanır).
async function fillOwnTheses() {
  for (const el of $$("[data-ot-find]:not([data-busy]), [data-ot-load]:not([data-busy])")) {
    if (!el.isConnected) continue;
    el.dataset.busy = "1";
    await otFill(el);
  }
}
document.addEventListener("click", (e) => { if (e.target.closest('[data-tab="career"]')) setTimeout(fillOwnTheses, 60); });
async function otFill(target) {
  const find = target.matches("[data-ot-find]") ? target : null;
  if (find) {
    const cell = find.parentElement, name = S.result?.profile?.name || "";
    try {
      const d = await api(`/api/tez/find?${new URLSearchParams({ name, title: find.dataset.otFind })}`, { quiet: true });
      cell.innerHTML = d.advisor ? `${personLink(d.advisor)} <a class="source-link" href="${esc(safeUrl(d.pdf) || "https://tez.yok.gov.tr/UlusalTezMerkezi/")}" target="_blank" rel="noopener">YÖK Tez Merkezi</a>`
        : `<i class="faint">${d.title ? "kayıtta danışman yok" : "Tez Merkezi'nde kayıt bulunamadı"}</i>`;
      const jury = cell.closest(".ot-people")?.querySelector("div:last-child dd");
      if (jury && d.jury) jury.innerHTML = d.jury.split(/[;,]\s*/).map(personLink).join(", ");
    } catch (err) { cell.innerHTML = `<i class="faint">${esc(err.message || "Tez Merkezi'ne ulaşılamadı.")}</i>`; }
    return;
  }
  const b = target;
  const i = +b.dataset.otLoad, c = S.result?.profile?.yok?.tez_merkezi?.own?.[i], cell = b.parentElement;
  if (!c) return;
  try {
    const d = await api(`/api/tez/detail?${new URLSearchParams({ kayitno: c.kayitno, tezno: c.tezno })}`, { quiet: true });
    c.advisor = d.advisor || ""; c.jury = d.jury || "";
    cell.innerHTML = c.advisor ? personLink(c.advisor) : `<i class="faint">kayıt bulunamadı</i>`;
    const jury = document.querySelector(`[data-ot-jury="${i}"]`);
    if (jury && c.jury) jury.innerHTML = c.jury.split(/[;,]\s*/).map(personLink).join(", ");
  } catch (err) { cell.innerHTML = `<i class="faint">${esc(err.message || "Tez Merkezi'ne ulaşılamadı.")}</i>`; }
}

// =================================================================== ANA SAYFA
function viewHome() {
  setCrumbs([{ label: "Ana sayfa" }]);
  // Ana sayfa örnekleri oturumdan ve kayıtlı profillerden bağımsızdır.
  const topics = [
    ["Yapay zekâ", "Görüntü işleme", "Tıbbi görüntüler", "Bilgisayar", "Derin öğrenme", "Akıllı tanı", "Görüntü analizi"],
    ["Temiz enerji", "Güneş panelleri", "Enerji depolama", "Enerji sistemleri", "Fotovoltaik", "Akıllı şebeke", "Pil ömrü"],
    ["Kent yaşamı", "Akıllı ulaşım", "Kentsel tasarım", "Şehir planlama", "Ulaşım ağları", "Trafik tahmini", "Yaya hareketleri"]
  ];
  const features = [
    ["users","Akademisyen profili","Bir araştırmacının yayınlarını, derslerini ve akademik geçmişini aynı profilde inceleyin.","Uzmanlık alanı","Akademik geçmiş"],
    ["building","Üniversite keşfi","Fakülteden bölüme, bölümden ders planına ve akademik kadroya geçin.","Bölüm","Ders planı"],
    ["briefcase","Sanayi iş birlikleri","Ortak yayınlar ve projeler üzerinden firmalarla araştırmacılar arasındaki bağları görün.","Ortak proje","Proje ekibi"],
    ["book","Literatür taraması","Bir araştırma sorusundan ilgili yayınlara ulaşın. Özetteki bulguları kaynaklarıyla birlikte okuyun.","Araştırma sorusu","Kaynaklar"],
    ["cap","Danışman eşleşmesi","Tez konunuzu araştırmacıların güncel çalışma alanlarıyla eşleştirip adayları inceleyin.","Tez konusu","Danışman adayları"],
    ["scale","Karşılaştırma","Üniversiteleri, firmaları veya akademisyenleri aynı ölçütlerle yan yana değerlendirin.","Yayınlar","Atıflar"],
    ["filecheck","Tez kontrolü","Tez taslağında eksik bölümleri, tablo numaralarını ve kaynakçada karşılığı olmayan atıfları görün.","Tez taslağı","Kontrol raporu"],
    ["partners","Proje ortağı bulma","Aynı alanda çalışan ve henüz birlikte yayın yapmadığınız araştırmacılardan ekip kurun.","Proje fikri","Ortak adayı"],
    ["users","Hakem önerileri","Makale başlığı veya özetiyle ilgili yayınları olan hakem adaylarını bulun. Makalenin yazarlarını listeden çıkarın.","Makale","Hakem adayı"],
    ["compass","Konu araştırması","Türkçe veya İngilizce bir konuyu arayın. Aynı yayının farklı dizinlerdeki kayıtlarını birlikte görün.","Arama konusu","Birleştirilmiş kayıt"],
    ["book","Araştırma boşlukları","Yayın özetlerinden yola çıkarak az incelenen soruları keşfedin ve ilgili tezlere göz atın.","İncelenen alan","Açık soru"],
    ["layers","Dergi önerileri","Makalenizin konusuna uygun dergi önerilerini inceleyin ve yayın kapsamlarını karşılaştırın.","Makale konusu","Örnek dergi"],
    ["news","Haberler","Akademisyenler, üniversiteler ve firmalarla ilgili gelişmeleri kurum sitelerinden ve basından izleyin.","Kurum duyurusu","Basında"],
    ["award","Akademik puanlama","Yayın, proje ve patentlerin tahmini puanlara katkısını inceleyin. Üniversitelerin atama ölçütlerine bakın.","Akademik faaliyet","Örnek puan dağılımı"],
    ["bookmark","Kütüphanem","Yayınları ve araştırmacıları kaydedin. Okuma köşesinde alanınıza göre açık erişimli makaleleri keşfedin.","Kayıtlı yayın","Okuma köşesi"],
    ["file","Patentler","Üniversitelerin ve firmaların buluşlarını inceleyin. Patent özetinden özgün belgenin sayfalarına geçin.","Buluş","Özgün belge"],
    ["cap","Öğrenci rehberliği","İlginizi çeken bölümün ders planını ve mezuniyet sonrası meslek seçeneklerini keşfedin.","Ders","Meslek seçeneği"],
    ["sparkle","Akademik asistan","Sorunuzu yazın veya sesli sorun. Asistanla ilgili bölüm, kurum ve araştırmacıları keşfedin.","Örnek soru","Örnek yanıt"]
  ];
  const groups = [
    ["Genel bakış", [0,1,2,3,4,5]],
    ["Araştırma ve tez", [6,9,10,7,8,11]],
    ["Takip ve araçlar", [12,13,14,15,16,17]]
  ];
  const actions = ["Akademik geçmişi göster", "Ders planını göster", "Proje ekibini göster", "Kaynakları göster", "Adayları göster", "Atıfları karşılaştır",
    "Raporu incele", "Ortak adayını gör", "Hakem adayını gör", "Kaynakları birleştir", "Açık soruyu gör", "Dergi önerisini gör",
    "Basındaki haberi gör", "Puanları incele", "Okuma köşesini göster", "Belgeyi önizle", "Mesleği keşfet", "Yanıtı göster"];
  const dots = [];
  for (let j = -12; j <= 12; j++) {
    const lat = j * Math.PI / 26, n = Math.round(45 * Math.cos(lat));
    for (let k = 0; k <= n; k++) {
      const angle = (k / n - .5) * Math.PI;
      const x = 300 + 144 * Math.cos(lat) * Math.sin(angle);
      const y = 190 + 144 * Math.sin(lat);
      dots.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(.65+Math.cos(angle)*.85).toFixed(2)}"/>`);
    }
  }
  const globe = `<svg class="ex-globe" viewBox="0 0 600 380" aria-hidden="true">
    <defs><radialGradient id="exSea" cx="35%" cy="26%" r="80%"><stop stop-color="#308adb"/><stop offset=".67" stop-color="#114f9a"/><stop offset="1" stop-color="#052453"/></radialGradient></defs>
    <g stroke="#93d6ff" fill="none" opacity=".4"><circle cx="300" cy="190" r="173" stroke-dasharray="2 7"/><ellipse cx="300" cy="190" rx="282" ry="94" transform="rotate(-21 300 190)"/></g>
    <circle cx="300" cy="190" r="145" fill="url(#exSea)" stroke="#73cfff"/>
    <g fill="#a1e5ff" opacity=".78" transform="rotate(-19 300 190)">${dots.join("")}</g>
    ${["M60 112 Q253 -8 375 170 T558 254","M56 277 Q235 397 327 155 T548 101","M85 82 Q218 347 520 194","M91 295 Q352 10 536 125"].map((d,i)=>`<path d="${d}" fill="none" stroke="#bfeaff" opacity=".46"/><path class="ex-flow" d="${d}" pathLength="100" fill="none" stroke="#89ffea" stroke-linecap="round" stroke-width="3" style="animation-delay:-${i*1.1}s"/>`).join("")}
    ${[[180,112],[333,87],[404,264],[232,297],[456,161],[116,262]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="9" fill="#86ffdf44"/><circle cx="${x}" cy="${y}" r="4" fill="#baffed"/>`).join("")}
  </svg>`;
  setView(`<div class="exhibit">
    <section class="ex-intro">
      <div class="ex-copy">
        <div class="ex-eyebrow">${icon("compass")} Akademik İz</div>
        <h1>Bir konudan<br><em>kimlere ulaşılır?</em></h1>
        <p>Bir araştırma konusunun yayınlar, akademisyenler ve kurumlar arasında nasıl bağ kurduğunu keşfedin.</p>
        <div class="ex-options" role="group" aria-label="Örnek konu seçin">${topics.map(([name],i)=>`<button type="button" data-example="${i}" aria-pressed="${i===0}">${name}</button>`).join("")}</div>
      </div>
      <div class="ex-map">${globe}<div class="ex-nodes" aria-live="polite"></div></div>
    </section>
    <div class="ex-heading"><h2>Akademik İz ile neler yapabilirsiniz?</h2><span>Örnekler kurgusaldır</span></div>
    <div class="ex-groups" role="group" aria-label="Özellik grupları">
      ${groups.map(([label],i)=>`<button type="button" aria-pressed="${i===0}" aria-controls="exCards">${label}</button>`).join("")}
    </div>
    <div class="ex-grid" id="exCards"></div>
  </div>`, "ex-home");
  const root = $(".exhibit",view()), grid = $(".ex-grid",root);
  let topic = 0, group = 0;
  const line = (ic, text) => `<div class="ex-line">${icon(ic)}<span>${text}</span></div>`;
  const tags = (...items) => `<div class="ex-tags">${items.map(item=>`<span>${item}</span>`).join("")}</div>`;
  const barsHtml = rows => `<div class="ex-bars">${rows.map(([label,value])=>`<div><span>${label}</span><div><i style="--bar:${100*value/Math.max(...rows.map(r=>r[1]))}%"></i></div><b>${value}</b></div>`).join("")}</div>`;
  const person = (initials, name, sub) => `<div class="ex-person"><b>${initials}</b><div><strong>${name}</strong><small>${sub}</small></div></div>`;
  function draw(card, i, second) {
    const [name,field,paper,dept,lesson,project,thesis] = topics[topic];
    const bars = second ? [78,48,92] : [43,86,65];
    const scene = [
      second ? `<div class="ex-path">${["Doktora","Doçentlik","Profesörlük"].map((s,j)=>`<span><b>${2012+j*6}</b>${s}</span>`).join("")}</div>`
        : `${person("DA","Dr. Deniz Aydın",field)}<div class="ex-tags"><span>${name}</span><span>${paper}</span></div>`,
      second ? `<div class="ex-line">${icon("book")} ${lesson}</div><div class="ex-line">${icon("layers")} ${field}</div>`
        : `<div class="ex-tree">${icon("building")} Örnek Üniversitesi</div><div class="ex-branch">${icon("grid")} ${dept}</div>`,
      second ? person("EK","Ela Kaya","Ar-Ge ekibi") + person("DA","Deniz Aydın","Araştırma ekibi")
        : `<div class="ex-pair">${icon("building")}<span></span>${icon("briefcase")}</div><strong>${project}</strong>`,
      second ? `<div class="ex-line">${icon("file")} ${paper} üzerine bir derleme</div><div class="ex-line">${icon("file")} ${field} uygulamaları</div>`
        : `<div class="ex-question">${icon("search")}<strong>${["Yapay zekâ tıbbi görüntülerde hataları nasıl saptar?","Güneş enerjisi nasıl daha uzun süre depolanır?","Toplu taşıma yaya hareketlerini nasıl etkiler?"][topic]}</strong></div>`,
      second ? person("DA","Deniz Aydın",field)+person("SU","Selin Uçar",lesson)
        : `<div class="ex-pair">${icon("cap")}<span></span>${icon("users")}</div><strong>${thesis}</strong>`,
      barsHtml(bars.map((v,j)=>["ABC"[j]+" Üniversitesi",second?v*6:v])),
      second ? line("check","Bölümler tamam") + line("filecheck","Aydın (2024) kaynakçada eksik")
        : line("file",thesis+" üzerine bir inceleme") + tags("Yüksek lisans","84 sayfa"),
      second ? person("SU","Selin Uçar",field) + tags("Ortak yayın yok")
        : line("partners",project) + tags(field,lesson),
      second ? person("ET","Ege Tan",lesson) + tags("Yazarlar hariç")
        : line("file",paper+" için yeni yöntemler") + line("user","Yazar · Deniz Aydın"),
      second ? line("file",field+" uygulamaları") + tags("OpenAlex","Crossref","TR Dizin")
        : line("search",field) + tags(name,lesson),
      second ? line("compass",["Model farklı hastanelerde aynı doğruluğu koruyor mu?","Kış koşulları pil ömrünü nasıl etkiliyor?","Gece seferleri yaya güvenliğini nasıl etkiliyor?"][topic])
        : line("book",paper) + tags(field,"Yayın özetleri"),
      second ? line("book",["Görüntü Bilimi Dergisi","Enerji Araştırmaları","Kent ve Planlama"][topic]) + tags(field,lesson)
        : line("file",field+" üzerine bir çalışma") + tags(name),
      second ? line("news",project+" projesi ilk sonuçlarını açıkladı") + tags("Bilim gazetesi")
        : line("building",project+" araştırma ekibi kuruldu") + tags("Örnek Üniversitesi"),
      second ? barsHtml([["Yayın",40],["Proje",20],["Patent",10]])
        : line("award",project) + tags("2 yayın","1 proje","1 patent"),
      second ? line("book",field+" alanında yeni yöntemler") + tags("Açık erişim")
        : line("bookmark",paper+" üzerine bir derleme") + tags(name),
      second ? `<div class="ex-spec">${icon("layers")}<span>Şekil 1<br>Parça yerleşimi</span></div>`
        : line("file",["Tıbbi görüntü tarayıcısı","Güneş paneli bağlantı aparatı","Akıllı yaya sensörü"][topic]) + tags("Patent başvurusu"),
      second ? line("briefcase",["Görüntü işleme uzmanı","Enerji mühendisi","Şehir plancısı"][topic]) + tags(field)
        : line("cap",lesson) + tags(dept,"5 AKTS"),
      second ? line("sparkle","Örnek Üniversitesi bünyesinde bu konuyu çalışan bir ekip var.") + tags(project)
        : line("message",project+" projesi hangi üniversitede yürütülüyor?")
    ][i];
    card.dataset.step = second ? "1" : "0";
    $(".ex-scene",card).innerHTML = `<div class="ex-art"><small>${features[i][second?4:3]}</small>${scene}</div>`;
    const action = second ? "İlk örneğe dön" : actions[i];
    $(".ex-step span",card).textContent = action;
    $(".ex-step",card).setAttribute("aria-label", features[i][1] + " · " + action);
  }
  function showGroup(index) {
    group = index;
    $$(".ex-groups button",root).forEach((btn,j)=>btn.setAttribute("aria-pressed",String(index===j)));
    grid.innerHTML = groups[group][1].map((i,j)=>{
      const [ic,title,desc] = features[i];
      return `<article class="ex-card ex-c${j}" style="--delay:${j*45}ms">
        <div class="ex-scene" aria-live="polite"></div>
        <div class="ex-description"><h3>${icon(ic)}${title}</h3><p>${desc}</p></div>
        <button class="ex-step" type="button"><span></span>${icon("arrow")}</button>
      </article>`;
    }).join("");
    [...grid.children].forEach((card,j)=>{
      const i = groups[group][1][j];
      draw(card,i,false);
      $(".ex-step",card).onclick = () => draw(card,i,card.dataset.step==="0");
    });
  }
  function select(i) {
    topic = i;
    const t = topics[i];
    $$(".ex-options button",root).forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));
    $(".ex-nodes",root).innerHTML = [t[0],t[1],t[4],t[5]].map((v,j)=>`<span>${icon(["compass","book","cap","briefcase"][j])}${v}</span>`).join("");
    showGroup(group);
  }
  select(0);
  $$(".ex-options button",root).forEach((btn,i)=>btn.onclick=()=>{if(topic!==i) select(i);});
  $$(".ex-groups button",root).forEach((btn,i)=>btn.onclick=()=>{if(group!==i) showGroup(i);});
}

function searchBox() {
  return `<div class="omni" id="omni">
    <form class="input" role="search">${icon("search")}<input id="omniQ" autocomplete="off" aria-label="Akademisyen, üniversite, firma veya konu ara" placeholder="Akademisyen, üniversite, firma veya konu ara" spellcheck="false">
    <button type="submit" aria-label="Ara">${icon("arrow")}</button></form>
    <div class="omni-pop" id="omniPop" hidden></div>
  </div>`;
}

function closeQuickSearch() {
  const dialog = $("#quickSearch");
  if (dialog.open) dismissCard(dialog, () => dialog.close());
}
$("#quickSearch").oncancel = e => { e.preventDefault(); closeQuickSearch(); };
function quickSearch() {
  if (!$("#modal").hidden || $("#app").inert) return;
  if ($("#quickSearch").open) return;
  if ($("#omniQ")) {
    $("#omniQ").scrollIntoView({block:"center"});
    $("#omniQ").focus();
    return;
  }
  const dialog = $("#quickSearch");
  dialog.innerHTML = `<header><h2>Hızlı arama</h2><button type="button" class="icon-btn" aria-label="Kapat">${icon("x")}</button></header>
    ${searchBox()}<nav aria-label="Kısayollar">${$$("#nav a[data-nav]").slice(1).flatMap(a => a.dataset.nav === "ara" ? RESEARCH_TOOLS.map(([k, ic, label]) => ["#/" + k, ic, label]) : [[a.hash, $("i",a).dataset.icon, $(".nav-label",a).textContent]])
      .map(([href, ic, label]) => `<a href="${href}">${icon(ic)}${esc(label)}</a>`).join("")}</nav>`;
  $("header button",dialog).onclick = closeQuickSearch;
  setupOmni();
  dialog.showModal();
  revealCard(dialog);
  $("#omniQ").focus();
}
$("#quickLaunch").onclick = quickSearch;
$("#quickLaunch kbd").textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";
$("#quickSearch").onclick = e => {
  if (e.target.closest("a") || e.target === e.currentTarget) closeQuickSearch();
};
$("#quickSearch").onclose = e => { if (!e.target.open) e.target.replaceChildren(); };
window.addEventListener("hashchange", () => {
  const d = $("#quickSearch");
  if (d.open) closeQuickSearch();
});
document.addEventListener("keydown", e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !e.altKey && !e.isComposing) {
    e.preventDefault();
    quickSearch();
  }
  if (e.key === "Escape" && $("#quickSearch").open) {
    e.preventDefault(); e.stopImmediatePropagation(); closeQuickSearch();
  }
}, true);

// Tek arama kutusu: yerel öneriler (profil, üniversite, firma) + "akademisyen ara" ve "konu ara" eylemleri.
function setupOmni() {
  const input = $("#omniQ"), pop = $("#omniPop");
  const narrow = matchMedia("(max-width:600px)");
  if (narrow.matches) input.placeholder = "Kişi, kurum veya konu ara";
  input.form.onsubmit = e => {
    e.preventDefault();
    if (!input.value.trim()) { input.focus(); return; }
    const selected = !pop.hidden && $(".omni-item.on", pop);
    location.hash = selected ? selected.hash : "#/akademisyenler?q=" + encodeURIComponent(input.value.trim());
    if (input.closest("#quickSearch")) closeQuickSearch();
  };
  let seq = 0, timer, active = 0;
  const links = () => $$(".omni-item", pop);
  const mark = () => links().forEach((a, i) => a.classList.toggle("on", i === active));
  const draw = (q, d) => {
    const eq = encodeURIComponent(q);
    const rows = [
      ...d.people.map((c) => ({ g: "İncelenen akademisyenler", href: `#/profil/${c.id}`, av: avatar(c.name, profilePhoto(c)), t: c.name, s: [c.title, c.institution].filter(Boolean).join(" · ") })),
      ...d.universities.map((u) => ({ g: "Üniversiteler", href: `#/universite/${u.id}`, ic: "building", t: u.name, s: "Fakülte, bölüm, kadro" })),
      ...d.firms.map((f) => ({ g: "Firmalar", href: `#/firma/${f.id}`, ic: "briefcase", t: f.name, s: f.cities.join(", ") })),
      { g: "Ara", href: `#/akademisyenler?q=${eq}`, ic: "users", t: `“${q}” adlı akademisyeni ara`, s: "YÖK Akademik" },
      { g: "Ara", href: `#/ara?q=${eq}`, ic: "book", t: `“${q}” konusunu ara`, s: "Yayınlar" },
    ];
    let group = "";
    pop.innerHTML = rows.map((r, i) => {
      const head = r.g !== group ? `<div class="omni-g">${esc(r.g)}</div>` : "";
      group = r.g;
      return `${head}<a class="omni-item" href="${esc(r.href)}" style="--i:${i}">${r.av || `<span class="fi">${icon(r.ic)}</span>`}<span class="oi-main"><b>${esc(r.t)}</b>${r.s ? `<span>${esc(r.s)}</span>` : ""}</span></a>`;
    }).join("");
    hydrateIcons(pop); active = 0; mark(); pop.hidden = false;
  };
  const search = async () => {
    const q = input.value.trim(), mine = ++seq;
    if (fold(q).length < 2) { pop.hidden = true; return; }
    let d;
    try { d = await api(`/api/lookup?q=${encodeURIComponent(q)}`); } catch { d = { people: [], universities: [], firms: [] }; }
    if (mine === seq && input.isConnected && input.value.trim() === q && document.activeElement === input) draw(q, d);
  };
  input.oninput = () => { ++seq; pop.hidden = true; pop.replaceChildren(); clearTimeout(timer); timer = setTimeout(search, 160); };
  input.onfocus = () => { if (input.value.trim() && pop.innerHTML) pop.hidden = false; };
  input.onkeydown = (e) => {
    const all = links();
    if (e.key === "Escape") { ++seq; clearTimeout(timer); pop.hidden = true; return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (all.length) { active = (active + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length; mark(); all[active].scrollIntoView({ block: "nearest" }); }
    } else if (e.key === "Enter") {
      e.preventDefault();
      input.form.requestSubmit();
    }
  };
  $$("[data-try]").forEach((b) => { b.onclick = () => { input.value = b.dataset.try; input.focus(); search(); }; });
}

// YÖK'ün alan kodlarını ve metinden yanlış ayrılmış parçaları ilgi alanı listelerinden temizler
function cleanInterest(v) {
  const s = String(v || "").replace(/\s+[0-9A-F]{16}$/, "").trim();
  return s.length > 2 && !/^(include|but are not limited to|theses)$/i.test(s) ? s : "";
}
const chatInterests = (c) => [...new Map((c.interests || []).map(cleanInterest).filter(Boolean).map((x) => [fold(x), x])).values()];

function profileRow(c, i = 0) {
  const ints = chatInterests(c);
  return `<div class="person-row pr-v2" data-org-brand role="link" tabindex="0" aria-label="${esc(c.name)} profilini aç" style="--i:${Math.min(i, 24)}" data-chat="${esc(c.id)}" data-q="${esc(fold(`${c.name} ${c.institution || ""}`))}" data-ints="${esc(ints.map(fold).join("|"))}">
    ${avatar(c.name, profilePhoto(c), "av pr-av")}
    <div class="pr-main"><b>${esc(c.name || "?")}</b><span class="pr-title">${esc(c.title || "")}${c.title ? " · " : ""}<em class="pr-count">${fmtNum(c.papers)} yayın</em></span></div>
    ${c.institution ? `<div class="pr-uni">${organizationLogo("universities", orgId(c.institution), c.institution, "pr-logo")}<span>${esc(c.institution)}</span></div>` : ""}
    <button class="h-del" data-delchat="${esc(c.id)}" type="button" aria-label="Sil" title="Profili sil">${icon("x")}</button></div>`;
}
document.addEventListener("keydown", (event) => {
  if (event.target.matches?.('.person-row[role="link"][data-chat]') && ["Enter", " "].includes(event.key)) {
    event.preventDefault(); event.target.click();
  }
});

// --------------------------------------------------------- klasör görünümü (üniversiteye göre gruplu)
const peopleView = () => { try { return localStorage.getItem("peopleView") || "folders"; } catch { return "folders"; } };
function chatGroups(chats) {
  const map = new Map();
  for (const c of chats) {
    const key = orgId(c.institution || "") || "_";
    if (!map.has(key)) map.set(key, { key, name: c.institution || "Kurumu bilinmeyen", items: [] });
    map.get(key).items.push(c);
  }
  return [...map.values()].sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, "tr"));
}
function folderGrid(chats) {
  S.folders = chatGroups(chats);
  return `<div class="folder-grid stagger">${S.folders.map((g, i) => {
    const ints = [...new Set(g.items.flatMap((c) => chatInterests(c).map(fold)))];
    const preview = g.items.slice(0, g.items.length > 9 ? 8 : 9), more = g.items.length - preview.length;
    return `<button type="button" class="folder" data-folder="${i}" style="--i:${Math.min(i, 16)}" data-q="${esc(fold(`${g.name} ${g.items.map((c) => c.name).join(" ")}`))}" data-ints="${esc(ints.join("|"))}" aria-label="${esc(g.name)}: ${g.items.length} profil">
      <span class="folder-box"><span class="folder-icons" data-size="${g.items.length > 4 ? "s" : g.items.length > 1 ? "m" : "l"}">${preview.map((c) => `<span class="fi-cell">${avatar(c.name, profilePhoto(c))}</span>`).join("")}${more > 0 ? `<span class="fi-cell fi-more">+${more}</span>` : ""}</span></span>
      <span class="folder-label">${g.key !== "_" ? organizationLogo("universities",g.key,g.name,"folder-logo") : `<span class="folder-logo folder-none">${icon("users")}</span>`}<span><b>${esc(g.name)}</b><small>${fmtNum(g.items.length)} profil</small></span></span></button>`;
  }).join("")}</div>`;
}
// Yatay sayfalama: sürükleme iptalinde temel görünüm her zaman geri yüklenir.
function mountPager(host, { per, render, pageClass = "", empty = "" }) {
  let items = [], page = 0, gesture = null, suppressUntil = 0;
  host.classList.add("pager"); host.tabIndex = 0;
  host.innerHTML = `<button class="pager-arrow prev" type="button" aria-label="Önceki sayfa">${icon("chevron")}</button><div class="pager-stage"></div><button class="pager-arrow next" type="button" aria-label="Sonraki sayfa">${icon("chevron")}</button><div class="pager-dots"></div>`;
  hydrateIcons(host);
  const stage = $(".pager-stage", host), dots = $(".pager-dots", host);
  const pages = () => Math.max(1, Math.ceil(items.length / per));
  const sheet = n => {
    const el = document.createElement("div"); el.className = `pager-page ${pageClass}`;
    el.innerHTML = items.length ? items.slice(n * per, n * per + per).map(render).join("") : empty;
    hydrateIcons(el); return el;
  };
  const reset = () => {
    const previous = gesture; gesture = null;
    previous?.events.abort(); host.classList.remove("dragging");
    if (previous && stage.hasPointerCapture(previous.id)) stage.releasePointerCapture(previous.id);
    for (const child of stage.children) {
      child.getAnimations().forEach(animation => animation.cancel());
      child.style.removeProperty("transform"); child.style.removeProperty("transform-origin");
      child.style.removeProperty("opacity"); child.style.removeProperty("filter");
    }
    stage.querySelectorAll("[data-pager-leaving]").forEach(child => child.remove());
  };
  const ui = () => {
    const n = pages();
    $(".prev", host).disabled = page === 0; $(".next", host).disabled = page >= n - 1;
    host.classList.toggle("single", n < 2);
    dots.innerHTML = n < 2 ? "" : n > 12 ? `<span>${page + 1} / ${n}</span>`
      : Array.from({ length: n }, (_, i) => `<button type="button" class="${i === page ? "on" : ""}" data-page="${i}" aria-label="Sayfa ${i + 1}"></button>`).join("");
  };
  const go = n => {
    n = Math.max(0, Math.min(pages() - 1, n));
    reset();
    if (n === page) return;
    const direction = n > page ? 1 : -1, previous = stage.firstElementChild;
    page = n;
    const next = sheet(page); stage.replaceChildren(next); ui();
    if (!calmMotion()) {
      // Küp: iki yüz ortak merkez etrafında birlikte döner, yön gidilen sayfaya göre
      TX.cube(next, direction, "in");
      if (previous) {
        previous.dataset.pagerLeaving = "";
        previous.inert = true;
        previous.setAttribute("aria-hidden", "true");
        stage.append(previous);
        const animation = TX.cube(previous, direction, "out");
        animation.onfinish = animation.oncancel = () => previous.remove();
      }
    }
  };
  const end = (event, commit = false) => {
    if (!gesture || (event.pointerId != null && event.pointerId !== gesture.id)) return;
    const dx = Number.isFinite(event.clientX) ? event.clientX - gesture.x : gesture.dx;
    const moved = gesture.moved;
    reset();
    if (!moved) return;
    suppressUntil = performance.now() + 300;
    if (commit && Math.abs(dx) > Math.min(100, stage.clientWidth * .18)) go(page + (dx < 0 ? 1 : -1));
  };
  stage.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.isPrimary === false || event.target.closest("input, textarea, select")) return;
    reset(); suppressUntil = 0;
    const events = new AbortController(), options = { signal: events.signal };
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, moved: false, events };
    window.addEventListener("pointermove", move => {
      if (!gesture || move.pointerId !== gesture.id) return;
      if (move.pointerType === "mouse" && move.buttons === 0) { end(move); return; }
      const dx = move.clientX - gesture.x, dy = move.clientY - gesture.y;
      gesture.dx = dx;
      if (!gesture.moved) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { end(move); return; }
        if (Math.abs(dx) < 8) return;
        gesture.moved = true; host.classList.add("dragging");
        stage.setPointerCapture(move.pointerId);
      }
      if (move.cancelable) move.preventDefault();
      const atEdge = (page === 0 && dx > 0) || (page === pages() - 1 && dx < 0);
      const offset = Math.max(-stage.clientWidth * .35, Math.min(stage.clientWidth * .35, dx * (atEdge ? .15 : .7)));
      if (stage.firstElementChild && !calmMotion()) {
        const face = stage.firstElementChild;
        face.style.transformOrigin = "50% 50%";
        face.style.transform = TX.cubeFrame(offset / Math.max(1, stage.clientWidth) * 90, Math.max(160, face.offsetWidth) / 2);
      }
    }, { ...options, passive: false });
    window.addEventListener("pointerup", event => end(event, true), options);
    window.addEventListener("pointercancel", event => end(event), options);
    window.addEventListener("blur", event => end(event), options);
    document.addEventListener("visibilitychange", event => { if (document.hidden) end(event); }, options);
  });
  stage.addEventListener("lostpointercapture", event => end(event));
  host.addEventListener("dragstart", event => event.preventDefault());
  host.addEventListener("click", event => {
    if (performance.now() < suppressUntil) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  $(".prev", host).onclick = () => go(page - 1);
  $(".next", host).onclick = () => go(page + 1);
  dots.onclick = event => { const button = event.target.closest("[data-page]"); if (button) go(Number(button.dataset.page)); };
  host.addEventListener("keydown", event => {
    if (event.target.closest("input, textarea, select")) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); go(page + (event.key === "ArrowRight" ? 1 : -1)); }
    if (event.key === "Escape") reset();
  });
  return { set(list) { reset(); items = list; page = 0; stage.replaceChildren(sheet(0)); ui(); }, go };
}
// Daktilo: metin harf harf yazılır
function typeText(el, text, speed = 38) {
  if (!el) return;
  clearInterval(el._typer);
  if (calmMotion()) { el.textContent = text; return; }
  let i = 0; el.textContent = ""; el.classList.add("typing-title");
  el._typer = setInterval(() => {
    el.textContent = text.slice(0, ++i);
    if (i >= text.length) { clearInterval(el._typer); setTimeout(() => el.classList.remove("typing-title"), 900); }
  }, speed);
}
// ⋮ seçenek menüsü
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".kebab-btn");
  $$(".kebab-menu:not([hidden])").forEach((m) => { if (!btn || m !== btn.nextElementSibling) m.hidden = true; });
  if (btn) { const m = btn.nextElementSibling; m.hidden = !m.hidden; }
});
// Apple Watch ızgarası: petek dizilim; merkeze yakın balon büyük ve öne, kenardakiler küçülüp geriye eğilir
function mountWatch(body) {
  const grid = $(".watch-grid", body);
  let zoom = 1, raf = 0, inertia = 0, items = [], positions = [], columns = 1, visible = new Set();
  body.tabIndex = 0; body.setAttribute("aria-label", "Firma peteği; ok tuşlarıyla gezin, artı ve eksiyle yakınlaştırın");
  const shell = document.createElement("div"); shell.className = "watch-shell"; body.before(shell); shell.appendChild(body);
  const scrollbar = document.createElement("input"); scrollbar.type = "range"; scrollbar.className = "watch-scrollbar";
  scrollbar.min = "0"; scrollbar.max = "1"; scrollbar.step = "1"; scrollbar.value = "0"; scrollbar.setAttribute("aria-label", "Firmalarda aşağı yukarı gezin");
  shell.appendChild(scrollbar);
  const syncScroll = () => { scrollbar.max = String(Math.max(0, body.scrollHeight - body.clientHeight)); scrollbar.value = String(body.scrollTop); scrollbar.disabled = Number(scrollbar.max) === 0; };
  scrollbar.oninput = () => { body.scrollTop = Number(scrollbar.value); };
  let drag = null, suppressUntil = 0;
  const endDrag = event => {
    if (!drag || (event?.pointerId != null && drag.id !== event.pointerId)) return;
    const previous = drag; drag = null;
    previous.events.abort(); body.classList.remove("panning");
    if (previous.moved) suppressUntil = performance.now() + 300;
    if (body.hasPointerCapture(previous.id)) body.releasePointerCapture(previous.id);
    syncScroll();
    if (event?.type === "pointerup" && previous.moved && !calmMotion()) {
      let vx = previous.vx, vy = previous.vy, last = performance.now();
      if (last - previous.time > 90) return;
      const coast = now => {
        if (!body.isConnected) return;
        const dt = Math.min(32, now - last); last = now;
        const left = body.scrollLeft, top = body.scrollTop;
        body.scrollLeft -= vx * dt; body.scrollTop -= vy * dt;
        vx *= Math.exp(-dt / 180); vy *= Math.exp(-dt / 180);
        if (Math.hypot(vx, vy) > .02 && (body.scrollLeft !== left || body.scrollTop !== top)) inertia = requestAnimationFrame(coast);
      };
      inertia = requestAnimationFrame(coast);
    }
  };
  body.addEventListener("dragstart", event => event.preventDefault());
  body.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.isPrimary === false || event.target.closest("input, button, textarea, select")
        || event.clientX - body.getBoundingClientRect().left >= body.clientWidth) return;
    cancelAnimationFrame(inertia); endDrag(); suppressUntil = 0;
    const events = new AbortController(), options = { signal: events.signal, capture: true };
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, top: body.scrollTop, left: body.scrollLeft, moved: false, events, vx: 0, vy: 0, lastX: event.clientX, lastY: event.clientY, time: performance.now() };
    window.addEventListener("pointermove", move => {
      if (!drag || drag.id !== move.pointerId) return;
      if (!body.isConnected || (move.pointerType === "mouse" && move.buttons === 0)) { endDrag(move); return; }
      const dx = move.clientX - drag.x, dy = move.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) {
        drag.moved = true; body.classList.add("panning");
        body.setPointerCapture(move.pointerId);
      }
      if (move.cancelable) move.preventDefault();
      const now = performance.now(), dt = Math.max(1, now - drag.time);
      drag.vx = .6 * drag.vx + .4 * (move.clientX - drag.lastX) / dt;
      drag.vy = .6 * drag.vy + .4 * (move.clientY - drag.lastY) / dt;
      drag.lastX = move.clientX; drag.lastY = move.clientY; drag.time = now;
      body.scrollTop = drag.top - dy; body.scrollLeft = drag.left - dx;
    }, { ...options, passive: false });
    window.addEventListener("pointerup", endDrag, options);
    window.addEventListener("pointercancel", endDrag, options);
    window.addEventListener("blur", endDrag, options);
    window.addEventListener("pagehide", endDrag, options);
    window.addEventListener("hashchange", endDrag, options);
    document.addEventListener("visibilitychange", event => { if (document.hidden) endDrag(event); }, options);
  });
  body.addEventListener("lostpointercapture", endDrag);
  body.addEventListener("pointerleave", event => { if (drag && !drag.moved) endDrag(event); });
  body.addEventListener("click", event => {
    if (performance.now() < suppressUntil) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  // Position the centre of each tile, including partially filled rows.
  const pitch = 148, rowHeight = 156;
  let offsetX = 0, offsetY = 0;
  const paint = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!body.isConnected) return;
      const width = body.clientWidth, height = body.clientHeight;
      const cx = body.scrollLeft + width / 2, cy = body.scrollTop + height / 2;
      const next = new Set();
      const first = Math.max(0, Math.floor((body.scrollTop-offsetY)/(rowHeight*zoom))-1);
      const last = Math.ceil((body.scrollTop+height-offsetY)/(rowHeight*zoom))+1;
      for (let i=first*columns; i<Math.min(items.length,last*columns); i++) {
        const [x,y] = positions[i], px = offsetX+x*zoom, py = offsetY+y*zoom;
        if (Math.abs(px-cx) > width/2 + pitch*zoom) continue;
        const el = items[i];
        next.add(i);
        if (!visible.has(i)) el.style.opacity = "1";
        const dx = (px-cx)/width, dy = (py-cy)/height;
        const depth = 1 - Math.min(.105, .22*(dx*dx+dy*dy));
        el.style.transform = `translate3d(${Math.round(px)-66}px,${Math.round(py)-70}px,0) scale(${(zoom*depth).toFixed(3)})`;
      }
      for (const i of visible) if (!next.has(i) && items[i]) items[i].style.opacity = "0";
      visible = next;
    });
  };
  const sizeCanvas = () => {
    const rows = Math.ceil(items.length/columns);
    const w = pitch * (columns + (rows > 1 && columns > 1 ? .5 : 0));
    const h = rowHeight * rows;
    offsetX = Math.max(12, (body.clientWidth-w*zoom)/2);
    offsetY = Math.max(18, (body.clientHeight-h*zoom)/2);
    grid.style.width = `${Math.ceil(2*offsetX+w*zoom)}px`;
    grid.style.height = `${Math.ceil(2*offsetY+h*zoom)}px`;
    percentage.textContent = Math.round(zoom*100) + "%";
  };
  const layout = () => {
    items = $$(".bubble:not([hidden])",grid);
    const capacity = (body.clientWidth - 24)/pitch;
    columns = Math.max(1, Math.min(items.length, Math.floor(capacity >= items.length ? capacity : capacity-.5)));
    visible = new Set();
    positions = items.map((b,i) => {
      const row = Math.floor(i/columns), col = i%columns;
      const count = Math.min(columns,items.length-row*columns);
      const stagger = columns === 1 || items.length <= columns ? 0 : count < columns ? .25 : (row%2)*.5;
      b.style.opacity = "0";
      b.style.transform = `translate3d(${col*pitch}px,${row*rowHeight}px,0)`;
      return [(col+.5+stagger+(columns-count)/2)*pitch, (row+.5)*rowHeight];
    });
    sizeCanvas(); syncScroll(); paint();
  };
  const zoomTo = (value, anchorX = body.clientWidth/2, anchorY = body.clientHeight/2) => {
    cancelAnimationFrame(inertia); endDrag();
    const x = (body.scrollLeft+anchorX-offsetX)/zoom, y = (body.scrollTop+anchorY-offsetY)/zoom;
    zoom = Math.max(.65,Math.min(2,value));
    sizeCanvas();
    body.scrollLeft = offsetX+x*zoom-anchorX;
    body.scrollTop = offsetY+y*zoom-anchorY;
    syncScroll(); paint();
  };
  const controls = document.createElement("div"); controls.className = "watch-zoom";
  controls.innerHTML = '<button type="button" aria-label="Uzaklaştır">−</button><button type="button" aria-label="Görünümü sıfırla" title="Sıfırla">100%</button><button type="button" aria-label="Yakınlaştır">+</button>';
  $(".firm-tools",body.closest("#fBody")).append(controls);
  const [minus,percentage,plus] = $$("button",controls);
  minus.onclick = () => zoomTo(zoom-.15);
  plus.onclick = () => zoomTo(zoom+.15);
  percentage.onclick = () => { zoomTo(1); body.scrollTo(0,0); };
  body.addEventListener("wheel", e => { e.preventDefault(); const rect = body.getBoundingClientRect(); zoomTo(zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? .03 : .002)), e.clientX - rect.left, e.clientY - rect.top); }, { passive: false });
  body.addEventListener("scroll", () => { syncScroll(); paint(); }, { passive: true });
  body.addEventListener("keydown", event => {
    if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomTo(zoom * 1.15); }
    if (event.key === "-") { event.preventDefault(); zoomTo(zoom / 1.15); }
  });
  body.addEventListener("focusin", event => {
    const index = items.indexOf(event.target.closest(".bubble"));
    if (index < 0) return;
    if (!event.target.matches(":focus-visible") || drag) return;
    const [x, y] = positions[index];
    body.scrollTo({ left: offsetX + x*zoom - body.clientWidth/2, top: offsetY + y*zoom - body.clientHeight/2 });
  });
  const observer = new ResizeObserver(() => { endDrag(); if (!body.isConnected) observer.disconnect(); else layout(); }); observer.observe(body);
  layout();
  return { layout };
}
// Klasör paneli ve sayfalı profil listesi
function openFolder(btn) {
  const g = S.folders?.[+btn.dataset.folder]; if (!g) return;
  const layer = document.createElement("div");
  layer.className = "folder-layer";
  layer.innerHTML = `<div class="folder-scrim"></div><section class="folder-open" role="dialog" aria-modal="true" aria-label="${esc(g.name)}">
    <header><div class="fo-brand">${g.key !== "_" ? organizationLogo("universities", g.key, g.name, "folder-logo xl") : ""}<div class="fo-title"><h2>${esc(g.name)}</h2><span>${g.items.length} incelenen profil</span></div></div>
      <div class="input slim">${icon("search")}<input placeholder="Bu klasörde ara" aria-label="Klasörde ara"></div><button class="icon-btn" type="button" data-folder-close aria-label="Kapat">${icon("x")}</button></header>
    <div class="folder-body"><div class="folder-pager"></div></div></section>`;
  document.body.appendChild(layer); hydrateIcons(layer);
  const panel = $(".folder-open", layer);
  revealCard(panel, $(".folder-scrim", layer));
  const search = $("header input", layer);
  const pager = mountPager($(".folder-pager", layer), { per: 6, pageClass: "pcard-grid", empty: `<p class="faint">Eşleşen akademisyen yok.</p>`,
    render: (c) => `<button type="button" class="pcard" data-chat="${esc(c.id)}" aria-label="${esc(c.name)}">${avatar(c.name, profilePhoto(c), "av pcard-av")}<span class="pcard-name">${esc(c.name)}</span><span class="pcard-sub">${esc(c.title || "")}</span></button>` });
  pager.set(g.items);
  search.oninput = () => { const q = fold(search.value); pager.set(g.items.filter((c) => !q || fold(c.name).includes(q))); };
  search.focus({ preventScroll: true });
  let closing = false;
  const finish = () => {
    layer.remove();
    document.removeEventListener("keydown", onKey);
    if (btn.isConnected) btn.focus({preventScroll:true});
  };
  const close = () => {
    if (closing) return;
    closing = true;
    dismissCard(panel, finish, $(".folder-scrim", layer));
  };
  const onKey = (e) => { if (e.key !== "Escape") return; if (layer.peek) layer.peek.close(); else close(); };
  document.addEventListener("keydown", onKey);
  layer.addEventListener("click", (e) => {
    if (e.target.closest(".peek")) { e.stopPropagation(); return; }
    if (e.target.closest("[data-folder-close]") || e.target.classList.contains("folder-scrim")) { if (layer.peek) layer.peek.close(); else close(); return; }
    const row = e.target.closest(".pcard[data-chat], .person-row[data-chat]");
    if (row && !e.target.closest("[data-delchat]")) {
      e.stopPropagation();
      const c = g.items.find((x) => x.id === row.dataset.chat);
      if (c) openPeek(row, chatPerson(c), { layer, panel, finish });
    }
  });
}
document.addEventListener("click", (e) => { const f = e.target.closest(".folder[data-folder]"); if (f) openFolder(f); });

// ------------------------------------------------------------- önizleme kartı (kişi / üniversite)
const chatByName = (name) => S.chats.find((c) => fold(c.name) === fold(name || ""));
const chatPerson = (c) => ({ chat: c.id, name: c.name, email: c.email, title: c.title, institution: c.institution, photo: profilePhoto(c), papers: c.papers, interests: chatInterests(c) });
function personPeekHtml(P) {
  return `<div class="peek-side"><div class="av peek-side-av"><span class="portrait-initials">${esc(initials(P.name))}</span>${safeImg(P.photo) ? `<img src="${esc(safeImg(P.photo))}" alt="${esc(P.name)}" onerror="this.remove()">` : ""}</div></div>
    <div class="peek-body">
      <div class="peek-top"><div class="peek-mid"><span class="peek-title">${esc(P.title || "")}</span><h3>${esc(P.name)}</h3><span class="identity-mail" data-peek-email>${esc(P.email || "")}</span><span class="peek-dept" data-peek-dept>${esc(P.department || "")}</span></div>
        ${P.institution ? `<div class="peek-uni">${organizationLogo("universities", orgId(P.institution), P.institution, "peek-logo")}<span>${esc(P.institution)}</span></div>` : ""}</div>
      ${P.chat ? `<div class="peek-stats"><div><b>${fmtNum(P.papers)}</b><span>yayın</span></div><div><b data-peek-cites>…</b><span>atıf</span></div><div><b data-peek-src>…</b><span>kaynak</span></div><div><b data-peek-last>…</b><span>son yayın</span></div></div>` : ""}
      ${P.extra || ""}
      <div class="peek-actions">${P.chat ? `<button class="btn primary peek-go" type="button" data-peek-go="#/profil/${esc(P.chat)}">Profile git ${icon("arrow")}</button>`
        : `<button class="btn primary peek-go" type="button" data-peek-new="${esc(P.name)}">${icon("sparkle")}Profil çıkar</button>`}</div>
    </div>`;
}
async function loadPersonPeek(peek, P) {
  if (!P.chat) return;
  try {
    const d = await api(`/api/chats/${encodeURIComponent(P.chat)}`);
    if (!peek.isConnected) return;
    const r = d.result || {}, p = r.profile || {}, y = p.yok || {}, pubs = r.publications || [];
    const years = pubs.map((x) => Number(x.year) || 0).filter(Boolean);
    $("[data-peek-dept]", peek).textContent = p.department || "";
    $("[data-peek-cites]", peek).textContent = fmtNum(pubs.reduce((a, x) => a + (Number(x.citations) || 0), 0));
    $("[data-peek-src]", peek).textContent = Object.keys(r.by_source || {}).length;
    $("[data-peek-last]", peek).textContent = years.length ? Math.max(...years) : "—";
    $("[data-peek-email]", peek).textContent = y.email || p.email || P.email || "";
  } catch { /* önizleme temel bilgilerle kalır */ }
}
// Kart yerinden büyüyerek açılır; klasör içindeyse klasör sola çekilir.
function openPeek(src, P, ctx = {}) {
  const ease = "cubic-bezier(.22,.9,.24,1)";
  let layer = ctx.layer, own = false;
  const panel = ctx.panel || null;
  if (!layer) {
    own = true; layer = document.createElement("div"); layer.className = "folder-layer peek-layer";
    layer.innerHTML = `<div class="folder-scrim"></div>`; document.body.appendChild(layer);
  }
  if (layer.peek) layer.peek.close(true);
  $$(".peeked").forEach((r) => r.classList.remove("peeked"));
  src?.classList.add("peeked");
  const peek = document.createElement("section");
  peek.className = `peek peek-${P.kind || "person"}`; peek.setAttribute("role", "dialog"); peek.setAttribute("aria-label", P.name || "Önizleme");
  peek.innerHTML = `<button class="icon-btn peek-x" type="button" data-peek-close aria-label="Kapat">${icon("x")}</button>${P.html || personPeekHtml(panel ? {...P, institution: null} : P)}`;
  layer.appendChild(peek); hydrateIcons(peek);

  function dock(active, animate) {
    const left = panel.getBoundingClientRect().left;
    layer.classList.toggle("has-person", active);
    const dx = left - panel.getBoundingClientRect().left;
    if (animate && dx) panel.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 260, easing: ease });
  }
  if (panel) {
    dock(true, !calmMotion());
    revealCard(peek, null, innerWidth > 700);
  } else {
    peek.style.width = `min(${P.kind === "university" ? 600 : 760}px, 100vw - 24px)`;
    Object.assign(peek.style, { left: "50%", top: "50%", translate: "-50% -50%", maxHeight: "calc(100dvh - 32px)" });
    revealCard(peek, $(".folder-scrim",layer));
  }
  const onKey = (e) => { if (e.key === "Escape" && own) api_.close(); };
  document.addEventListener("keydown", onKey);
  const api_ = {
    close(instant) {
      if (layer.peek !== api_) return; layer.peek = null; src?.classList.remove("peeked"); document.removeEventListener("keydown", onKey);
      const done = () => {
        peek.remove();
        if (own) layer.remove();
        else if (panel && !layer.peek && !instant) dock(false, !calmMotion());
      };
      if (instant) { cardMotions.get(peek)?.cancel(); done(); return; }
      dismissCard(peek, done, own ? $(".folder-scrim", layer) : null, !!panel && innerWidth > 700);
    },
    go(hash) {
      dismissCard(peek, () => {
        document.removeEventListener("keydown", onKey);
        if (ctx.finish) ctx.finish();
        else layer.remove();
        location.hash = hash;
      }, layer);
    },
  };
  layer.peek = api_;
  peek.addEventListener("click", (e) => {
    if (e.target.closest("[data-peek-close]")) { e.stopPropagation(); api_.close(); return; }
    const go = e.target.closest("[data-peek-go]");
    if (go) { e.stopPropagation(); api_.go(go.dataset.peekGo); return; }
    const nw = e.target.closest("[data-peek-new]");
    if (nw) { e.stopPropagation(); api_.go(`#/akademisyenler?q=${encodeURIComponent(nw.dataset.peekNew)}`); return; }
  });
  if (own) layer.addEventListener("click", (e) => { if (e.target.classList.contains("folder-scrim")) api_.close(); });
  (P.load || loadPersonPeek)(peek, P);
}
// Üniversite önizlemesi: künye kartı (sayaçlar) + Genel bakış / Kadro ve öğrenci / Araştırma sekmeleri
function uniTrend(trend) {
  if (!trend?.length) return "";
  const max = Math.max(...trend.map((t) => t.works), 1);
  return `<div class="uf-trend" role="img" aria-label="Son ${trend.length} yılın yayın sayıları">${trend.map((t, i) => `<div class="uf-bar grow" style="--h:${Math.max(4, Math.round(t.works / max * 100))}%;--i:${i}" title="${t.year}: ${fmtNum(t.works)} yayın"><span>${fmtNum(t.works)}</span><i></i><em>${String(t.year).slice(2)}</em></div>`).join("")}</div>`;
}
function uniStack(parts, total, note) {
  const sum = total || parts.reduce((a, p) => a + p.value, 0) || 1;
  return `<div class="uf-stack">${parts.map((p, i) => `<i class="grow" style="--w:${(p.value / sum * 100).toFixed(2)}%;--c:var(--uf-${i});--i:${i}" title="${esc(p.label)}: ${fmtNum(p.value)}"></i>`).join("")}</div>
    <ul class="uf-legend">${parts.map((p, i) => `<li><i style="--c:var(--uf-${i})"></i><span>${esc(p.label)}</span><b>${count(p.value)}</b>${p.year ? `<small>${esc(p.year)}</small>` : ""}</li>`).join("")}</ul>
    ${note ? `<p class="uf-src">${esc(note)}</p>` : ""}`;
}
function uniStaffBlock(ac) {
  if (!ac?.total) return `<div class="peek-h">Akademik kadro</div><div class="loading-line"><span class="spinner"></span>Unvan dağılımı YÖK Akademik'ten okunuyor…</div>`;
  const titles = (ac.titles || []).filter((t) => t.count > 0);
  return `<div class="peek-h">Akademik kadro · ${count(ac.total)} kişi</div>${titles.length ? uniStack(titles.map((t) => ({ label: t.title, value: t.count })), ac.total, "Kaynak: YÖK Akademik")
    : `<p class="uf-empty">Unvan dağılımı (profesör, doçent…) henüz okunmadı; <b>Yenile → Künye ve sayılar</b> ile YÖK'ten alınır.</p><p class="uf-src">Kaynak: YÖK Akademik</p>`}`;
}
// Temel alanlara göre akademisyen dağılımı (YÖK Akademik; "Yenile" ile sayılır).
function uniAreasBlock(ac) {
  const areas = ac?.areas || [];
  if (!areas.length) return "";
  const max = areas[0].count || 1;
  return `<div class="peek-h">Temel alanlara göre akademisyen</div><div class="uf-areas">${areas.map((a, i) => `<div class="uf-area" style="--i:${i}"><span>${esc(a.name)}</span><i><b style="width:${Math.max(3, Math.round(a.count / max * 100))}%"></b></i><em>${count(a.count)}</em></div>`).join("")}</div><p class="uf-src">Kaynak: YÖK Akademik</p>`;
}
// Genel bakışın ek blokları: Erasmus kaydı (AB HEI kaydı) ve, refresh ise, YÖK'ten unvan + temel alan dağılımı.
async function loadUniExtra(d, refresh = false) {
  let x;
  try { x = await api(`/api/universities/${encodeURIComponent(d.id)}/extra${refresh ? "?refresh=1" : ""}`, { quiet: true }); } catch { return; }
  if (S.uni !== d) return;
  const er = $("[data-uf-erasmus]"), e = x.erasmus;
  if (er && e) {
    const year = (v) => String(v || "").slice(0, 4);
    er.innerHTML = `<div class="uf-row"><span class="uf-ic">${icon("globe")}</span><div><small>Erasmus</small><p><b>${esc(e.code || "—")}</b>${e.eche ? ` · Erasmus Beyannamesi (ECHE) ${esc(year(e.start))}–${esc(year(e.end))}` : " · ECHE kaydı yok"}${e.pic ? ` · PIC ${esc(e.pic)}` : ""}</p></div></div>`;
    hydrateIcons(er);
  }
  const st = $("[data-uf-students]"), sd = x.students;
  if (st && sd?.total?.total) {
    // Öğrenci dağılımı: düzeylere göre (YÖK İstatistik), cinsiyet ve öğrenim türü kırılımıyla.
    const parts = [["associate", "Önlisans"], ["undergrad", "Lisans"], ["graduate", "Yüksek lisans"], ["doctoral", "Doktora"]].filter(([k]) => sd[k]?.total).map(([k, label]) => ({ label, value: sd[k].total }));
    const pct = (v) => `%${Math.round(v / sd.total.total * 100)}`;
    st.innerHTML = `<div class="peek-h">Öğrenci dağılımı · ${count(sd.total.total)} öğrenci · ${esc(sd.year)}</div>${uniStack(parts, sd.total.total, "")}
      <div class="uf-chips" style="margin-top:8px"><span class="chip">Kadın ${count(sd.total.female)} (${pct(sd.total.female)})</span><span class="chip">Erkek ${count(sd.total.male)} (${pct(sd.total.male)})</span>${Object.entries(sd.modes || {}).map(([k, v]) => `<span class="chip blue">${esc(tTitle(k.replace("Ö.", "öğretim")))} ${count(v)}</span>`).join("")}</div>
      <p class="uf-src">Kaynak: YÖK İstatistik · ${esc(sd.year)} öğretim yılı</p>`;
  }
  if (x.staff?.total) {
    const staff = $("[data-uf-staff]"), areas = $("[data-uf-areas]");
    if (staff) staff.innerHTML = uniStaffBlock(x.staff);
    if (areas) areas.innerHTML = uniAreasBlock(x.staff);
  }
}
function uniFactsHtml(d, people, compact = false) {
  const id = d.identity || {}, sc = d.scale || {}, ac = d.academics || {}, rs = d.research || {}, un = d.units || {};
  const line = [id.founded && `Kuruluş ${id.founded}`, id.type, id.city].filter(Boolean);
  const stat = (v, label, extra = "") => `<div><b>${v == null || v === "" ? "—" : typeof v === "number" ? count(v) : esc(v)}</b><span>${esc(label)}${extra}</span></div>`;
  const studentYear = sc.students?.year ? ` · ${esc(sc.students.year)}` : "";
  const deps = un.departments ? `${fmtNum(un.departments)}${!un.departments_source && un.scanned < un.faculties ? "+" : ""}` : "";
  const row = (ic, label, value) => value ? `<div class="uf-row"><span class="uf-ic">${icon(ic)}</span><div><small>${esc(label)}</small><p>${value}</p></div></div>` : "";
  const link = (url, text) => safeUrl(url) ? `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${esc(text)} ${icon("external")}</a>` : "";
  const studentParts = [["associate", "Önlisans"], ["undergrad", "Lisans"], ["graduate", "Yüksek lisans"], ["doctoral", "Doktora"]]
    .filter(([k]) => sc[k]).map(([k, label]) => ({ label, value: sc[k].value, year: sc[k].year }));
  const titleParts = (ac.titles || []).map((t) => ({ label: t.title, value: t.count }));
  const website = id.website || l.website || "";
  const site = website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const overview = `${row("user", "Rektör", esc(id.rector || ""))}
    ${row("map", "Şehir", esc(id.city || ""))}
    ${row("building", "Adres", esc(id.address || ""))}
    ${row("layers", "Yerleşke", esc(id.campus || ""))}
    ${row("globe", "Eğitim dili", esc(id.language || ""))}
    ${row("bookmark", "Bağlı olduğu vakıf", esc(id.affiliation || ""))}
    ${row("external", "Bağlantılar", [link(id.website, site), link(id.wikipedia, "Vikipedi")].filter(Boolean).join(" · "))}
    <div data-uf-erasmus></div>
    ${d.firms?.length ? `<div class="uf-block"><div class="peek-h">Ortak yayın yapan firmalar</div><div class="uf-chips uf-companies">${d.firms.map((f) => `<a class="uf-company" href="#/firma/${esc(f.id)}">${organizationLogo("firms", f.id, f.name, "uf-company-logo")}<span>${esc(f.name)}</span><b>${esc(f.people)}</b></a>`).join("")}</div></div>` : ""}
    ${people.length ? `<div class="uf-block"><div class="peek-h">İncelediğiniz akademisyenler</div><div class="peek-faces">${people.slice(0, 12).map((c) => `<a href="#/profil/${esc(c.id)}" title="${esc(c.name)}">${avatar(c.name, profilePhoto(c))}</a>`).join("")}${people.length > 12 ? `<span class="fi-more">+${people.length - 12}</span>` : ""}</div></div>` : ""}
    ${!id.rector && !id.city && !id.address ? `<p class="uf-empty">Bu kurumun künye bilgisi Vikipedi/Wikidata'da bulunamadı.</p>` : ""}
    ${d.sources?.identity ? `<p class="uf-src">Kaynak: ${esc(d.sources.identity)}</p>` : ""}`;
  const scale = `<div class="uf-block" data-uf-staff>${uniStaffBlock(ac)}</div>
    <div class="uf-block" data-uf-areas>${uniAreasBlock(ac)}</div>
    <div class="uf-block" data-uf-students><div class="peek-h">Öğrenci dağılımı${sc.students ? ` · ${count(sc.students.value)} öğrenci` : ""}</div>${studentParts.length ? uniStack(studentParts, 0, d.sources?.students ? `Kaynak: ${d.sources.students}` : "Kaynak: Vikipedi bilgi kutusu (yıl yanında)") : `<p class="uf-empty">Önlisans / lisans / lisansüstü kırılımı kamuya açık kaynaklarda bulunamadı.</p>`}</div>
    ${sc.graduates ? `<div class="uf-block"><div class="peek-h">Mezun</div><p class="uf-big">${count(sc.graduates.value)} <small>${esc(sc.graduates.year || "")}</small></p></div>` : ""}`;
  const research = rs.works ? `<div class="uf-mini">${stat(rs.works, "yayın")}${stat(rs.citations, "atıf")}${stat(rs.h_index, "h-index")}${stat(rs.i10_index, "i10-index")}</div>
    <div class="uf-block"><div class="peek-h">Son ${rs.trend?.length || 0} yılda yayın</div>${uniTrend(rs.trend)}</div>
    ${rs.topics?.length ? `<div class="uf-block"><div class="peek-h">En çok çalışılan konular</div><div class="uf-chips">${rs.topics.map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div></div>` : ""}
    ${rs.partners?.length ? `<div class="uf-block"><div class="peek-h">En çok birlikte yayın yapılan kurumlar</div><ol class="uf-partners">${rs.partners.map((x) => `<li><span>${esc(x.name)}</span><b>${count(x.count)}</b></li>`).join("")}</ol></div>` : ""}
    <p class="uf-src">Kaynak: OpenAlex · ${esc(rs.name || "")}</p><div class="uf-block" data-uf-patents></div>` : `<p class="uf-empty">OpenAlex'te kurum kaydı bulunamadı.</p><div class="uf-block" data-uf-patents></div>`;
  return `${line.length || id.motto ? `<div class="uf-id">${line.length ? `<p class="uf-line">${line.map(item => `<span>${esc(item)}</span>`).join(" · ")}</p>` : ""}${id.motto ? `<p class="uf-motto">“${esc(id.motto)}”</p>` : ""}</div>` : ""}
    <div class="uf-stats">${stat(sc.students?.value, "öğrenci", studentYear)}${d.academics ? stat(ac.total, "akademisyen") : `<div data-uf-staff-stat><b class="sk-num"></b><span>akademisyen</span></div>`}${stat(un.faculties, "fakülte")}${stat(deps, "bölüm")}${stat(rs.works, "yayın")}${stat(rs.h_index, "h-index")}</div>
    ${compact ? `<div class="uf-panes"><div class="uf-pane on">${overview}</div></div>` : `<div class="uf-tabs" role="tablist"><button class="on" type="button" data-uf-tab="0" role="tab">Genel bakış</button><button type="button" data-uf-tab="1" role="tab">Kadro ve öğrenci</button><button type="button" data-uf-tab="2" role="tab">Araştırma</button><i class="uf-ink"></i></div>
    <div class="uf-panes"><div class="uf-pane on">${overview}</div><div class="uf-pane">${scale}</div><div class="uf-pane">${research}</div></div>`}`;
}
function openUniPeek(card, id, name, people) {
  // Kart açılırken üniversite sayfasının parçaları sunucuda arka planda hazırlanır (fakülteler, site, öğrenci özeti):
  // sayfaya geçince beklemeden açılır.
  api(`/api/universities/${encodeURIComponent(id)}`, { quiet: true }).catch(() => {});
  api(`/api/universities/${encodeURIComponent(id)}/student`, { quiet: true }).catch(() => {});
  const html = `<div class="peek-cover uni">${organizationLogo("universities", id, name, "peek-logo xl")}</div>
    <div class="peek-head center"><div class="peek-id"><h3>${esc(name)}</h3></div></div>
    <div class="uf-host"><div class="uf-stats">${["öğrenci", "akademisyen", "fakülte", "bölüm", "yayın", "h-index"].map((l) => `<div><b class="sk-num"></b><span>${l}</span></div>`).join("")}</div>
      <div class="loading-line"><span class="spinner"></span>Künye Vikipedi, YÖK Akademik ve OpenAlex'ten derleniyor…</div></div>
    <div class="peek-actions"><button class="btn primary peek-go" type="button" data-peek-go="#/universite/${esc(id)}">Üniversite sayfası ${icon("arrow")}</button></div>`;
  openPeek(card, { kind: "university", name, html, load: async (peek) => {
    const host = $(".uf-host", peek);
    try {
      const d = await api(`/api/universities/${encodeURIComponent(id)}/facts`, { quiet: true });
      if (!peek.isConnected) return;
      host.innerHTML = uniFactsHtml(d, people, true); hydrateIcons(host);
      if (!calmMotion()) host.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
      animateCounts($(".uf-stats", host)); animateCounts($(".uf-pane.on", host));
      const tabs = $$("[data-uf-tab]", host), panes = $$(".uf-pane", host), ink = $(".uf-ink", host);
      const place = (b) => { if (!ink || !b) return; ink.style.width = `${b.offsetWidth}px`; ink.style.transform = `translateX(${b.offsetLeft}px)`; };
      requestAnimationFrame(() => place(tabs[0]));
      tabs.forEach((b) => b.onclick = () => {
        const i = +b.dataset.ufTab, prev = panes.findIndex((p) => p.classList.contains("on"));
        if (i === prev) return;
        tabs.forEach((t) => t.classList.toggle("on", t === b)); place(b);
        panes[prev].classList.remove("on"); panes[i].classList.add("on");
        if (!calmMotion()) panes[i].animate([{ opacity: 0, transform: `translateX(${i > prev ? 24 : -24}px)` }, { opacity: 1, transform: "none" }], { duration: 320, easing: EASE });
        animateCounts(panes[i]);
        panes[i].querySelectorAll(".grow").forEach((el) => { el.classList.remove("grow"); void el.offsetWidth; el.classList.add("grow"); });
      });
      if (!d.academics) {
        try {
          const ac = await api(`/api/universities/${encodeURIComponent(id)}/staff-counts`, { quiet: true });
          if (!peek.isConnected) return;
          const st = $("[data-uf-staff-stat]", host);
          if (st) { st.outerHTML = `<div><b>${count(ac.total)}</b><span>akademisyen</span></div>`; animateCounts($(".uf-stats", host)); }
          const block = $("[data-uf-staff]", host); block.innerHTML = uniStaffBlock(ac);
          if (block.closest(".uf-pane.on")) animateCounts(block);
        } catch (e) {
          const block = $("[data-uf-staff]", host), st = $("[data-uf-staff-stat] b", host);
          if (block) block.innerHTML = `<div class="peek-h">Akademik kadro</div><p class="uf-empty">${esc(e.message)}</p>`;
          if (st) { st.classList.remove("sk-num"); st.textContent = "—"; }
        }
      }
    } catch (e) { if (peek.isConnected) host.innerHTML = `<p class="uf-empty">Künye alınamadı: ${esc(e.message)}</p>`; }
  } });
}
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const uni = e.target.closest(".uni-card[data-uni-peek]");
  if (uni) { e.preventDefault(); openUniPeek(uni, uni.dataset.uniPeek, $(".uc-main b", uni)?.textContent || "", S.chats.filter((c) => orgId(c.institution || "") === uni.dataset.uniPeek)); return; }
  const fp = e.target.closest("[data-peek-person]");
  if (fp && !e.target.closest("a, summary, details") && (!e.target.closest("button") || e.target.closest("button") === fp)) {
    const p = S.firmPeople?.[+fp.dataset.peekPerson]; if (!p) return;
    const c = p.chat_id ? S.chats.find((x) => x.id === p.chat_id) : null;
    openFirmPerson(p, c);
    return;
  }
  const co = e.target.closest("[data-collab]");
  if (co && !e.target.closest("a")) {
    const x = S.collabs?.[+co.dataset.collab]; if (!x) return;
    const c = chatByName(x.name), last = fold(x.name).split(" ").pop();
    const shared = (S.collabPubs || []).filter((pub) => (pub.authors || []).some((a) => fold(a).includes(last) && fold(a)[0] === fold(x.name)[0]));
    if (c) { location.hash = `#/profil/${c.id}`; return; }
    askBox({ icon: "users", title: `${x.name} için profil çıkarılsın mı?`,
      text: `${[x.title, x.institution].filter(Boolean).join(", ")}${shared.length ? ` · ${shared.length} ortak yayın` : ""}. Yayınları, dersleri ve projeleri kaynaklardan toplanır; birkaç dakika sürebilir.`,
      ok: "Profili çıkar", cancel: "Vazgeç" }).then((yes) => { if (yes) startFromYok({ name: x.name, url: x.url, university: x.institution, department: x.unit, source: "yok" }); });
  }
});

// =================================================================== AKADEMİSYENLER
const existingChat = (p) => S.chats.find((c) => fold(c.name) === fold(p.name)
  && (!c.institution || fold(c.institution).includes(fold(p.university)) || fold(p.university).includes(fold(c.institution))));
const startFromYok = (p) => p.source === "openalex"
  ? (p.site ? startJob(p.site, p.name) : newPersonModal("", p.name))  // YÖK yokken: kurum sitesinden, açık kaynaklarla
  : extractProfileModal(p);

// Yeni profil: neyin çıkarılacağı sorulur; yayınlar seçiliyse WoS'ta da taranıp taranmayacağı ayrıca sorulur.
function extractProfileModal(p) {
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem("extractPrefs") || "{}") || {}; } catch { prefs = {}; }
  const chosen = new Set(prefs.sections || REFRESH_SECTIONS.map(([id]) => id));
  chosen.add("profile");
  if (REFRESH_SECTIONS.every(([id]) => id === "news" || chosen.has(id)) && !prefs.news) chosen.add("news");  // "everything" saved before news existed
  openModal(`<form id="extractForm"><div class="modal-heading"><span class="modal-emblem">${icon("user")}</span><div><h2 id="extractTitle">Neyi çıkarmak istiyorsunuz?</h2><p class="muted">${esc(p.name)}${p.university ? ` · ${esc(p.university)}` : ""} · Yalnız seçtiğin bilgiler toplanır.</p></div></div><div class="pick-all"><button class="link" type="button" data-pick-all>Tümünü seç</button></div><div class="refresh-grid">${REFRESH_SECTIONS.map(([id, title, desc, ic]) => `<label class="refresh-choice"><input type="checkbox" name="section" value="${id}" ${chosen.has(id) ? "checked" : ""} ${id === "profile" ? "disabled" : ""}><span class="choice-icon">${icon(ic)}</span><span><b>${title}</b><small>${id === "profile" ? "Kimlik bilgisi her zaman alınır" : desc}</small></span></label>`).join("")}</div><fieldset class="refresh-sources" id="extractWos"><legend>Ek yayın kaynakları</legend><label><input type="checkbox" name="scopus" ${prefs.scopus ? "checked" : ""}> Scopus başlıklarını al (üniversite ağı)</label><p class="muted" style="margin:0 0 8px">Yayınlar Web of Science'ta da taransın mı? Daha uzun sürer, bazen doğrulama ister.</p><div class="source-options"><label><input type="radio" name="wos" value="1" ${prefs.wos !== false ? "checked" : ""}><span>Evet, WoS da taransın</span></label><label><input type="radio" name="wos" value="0" ${prefs.wos === false ? "checked" : ""}><span>Hayır, WoS olmasın</span></label></div></fieldset><div class="modal-footer"><button class="btn" type="button" data-close>Vazgeç</button><button class="btn primary" id="extractSubmit" type="submit">${icon("user")}Profili çıkar</button></div></form>`);
  $(".modal-box").setAttribute("aria-labelledby", "extractTitle");
  const form = $("#extractForm"), boxes = $$("[name=section]:not([disabled])", form), picker = $("[data-pick-all]", form);
  const picked = () => ["profile", ...boxes.filter((b) => b.checked).map((b) => b.value)];
  const update = () => {
    $("#extractWos").hidden = !picked().includes("publications");
    picker.textContent = boxes.every((b) => b.checked) ? "Seçimi kaldır" : "Tümünü seç";
  };
  picker.onclick = () => { const all = boxes.every((b) => b.checked); boxes.forEach((b) => { b.checked = !all; }); update(); };
  form.onchange = update;
  form.onsubmit = (e) => {
    e.preventDefault();
    const sections = picked(), all = REFRESH_SECTIONS.every(([id]) => id === "news" || sections.includes(id));
    const wos = sections.includes("publications") && $("[name=wos]:checked", form)?.value === "1";
    const scopus = sections.includes("publications") && $("[name=scopus]", form).checked;
    localStorage.setItem("extractPrefs", JSON.stringify({ sections, wos, scopus, news: true }));
    closeModal();
    startJob(p.university, p.name, () => post("/api/jobs", { name: p.name, yok_url: p.url, university: p.university, department: p.department || p.faculty || "", email: p.email || "", sections, wos, scopus }),
      "hazırlanıyor", all ? null : sections, wos);
  };
  update();
}

async function viewPeople(q = "") {
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Akademisyenler" }]);
  const seq = S.routeSeq;
  if (!S.chats.length) { await loadChats(); if (seq !== S.routeSeq) return; }
  else if (!viewPeople.bg) { viewPeople.bg = true; loadChats().then(() => { viewPeople.bg = false; }); }
  // Filtre seçenekleri: en çok kişide geçen alan üstte; aynı alan yazım farkıyla tekrar etmez
  const interestMap = new Map();
  S.chats.forEach((c) => chatInterests(c).forEach((x) => {
    const e = interestMap.get(fold(x)) || [fold(x), x, 0];
    e[2]++; interestMap.set(fold(x), e);
  }));
  const interestOpts = [...interestMap.values()].sort((a, b) => b[2] - a[2] || a[1].localeCompare(b[1], "tr"));
  setView(`<div class="section-head"><div><h1>Akademisyenler</h1><p>YÖK Akademik’te bir isim arayın veya incelediğiniz profillere dönün.</p></div>
      </div>
    <form class="card quick-search" id="pSearch"><div class="input">${icon("search")}<input id="pQ" value="${esc(q)}" placeholder="Ad Soyad, ör. Şimşek Demir" aria-label="Akademisyen adı ve soyadı" autocomplete="off"></div>
      <button class="btn primary" type="submit">YÖK'te ara</button></form>
    <div id="pResults"></div>
    <div class="row-head"><h3>İncelenen profiller</h3><span class="count">${S.chats.length}</span><span class="spacer"></span>
      ${S.chats.length ? `${interestOpts.length ? `<select class="select int-select" id="pInterest" aria-label="İlgi alanı"><option value="">Tüm ilgi alanları</option>${interestOpts.map(([k, l, n]) => `<option value="${esc(k)}">${esc(l)} (${n})</option>`).join("")}</select>` : ""}
        <div class="input slim">${icon("search")}<input data-filter="pList" placeholder="Listede ara"></div>
        <div class="seg" role="tablist" aria-label="Görünüm"><button type="button" data-pview="folders" class="${peopleView() === "folders" ? "on" : ""}">Klasör</button><button type="button" data-pview="list" class="${peopleView() === "list" ? "on" : ""}">Liste</button></div>
        <button class="link" type="button" data-clearall>Tümünü sil</button>` : ""}</div>
    <div class="${peopleView() === "folders" ? "folder-host" : "card list-card"}" id="pList">${S.chats.length ? (peopleView() === "folders" ? folderGrid(S.chats) : `<div class="stagger profile-card-list">${S.chats.map(profileRow).join("")}</div>`)
      : emptyState("users", "Henüz profil yok", "Yukarıdan bir akademisyen arayın.")}</div>`);
  $$("[data-pview]").forEach((b) => b.onclick = () => { try { localStorage.setItem("peopleView", b.dataset.pview); } catch { /* yok */ } viewPeople($("#pQ")?.value.trim() || ""); });
  $("#pSearch").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("#pQ").value.trim();
    if (fold(v).length < 3) { toast("En az 3 harf yazın."); return; }
    const next = `#/akademisyenler?q=${encodeURIComponent(v)}`;
    if (location.hash === next) searchPeople(v); else location.hash = next;
  });
  const intSel = $("#pInterest");
  if (intSel) intSel.onchange = () => {
    let shown = 0;
    $$("#pList .person-row, #pList .folder").forEach((row) => {
      const hit = !intSel.value || row.dataset.ints.split("|").includes(intSel.value);
      row.classList.toggle("int-off", !hit); shown += hit;
    });
    $(".row-head .count").textContent = shown;
  };
  if (q) searchPeople(q); else $("#pQ").focus();
}

async function searchPeople(q) {
  const box = $("#pResults");
  box.innerHTML = `<div class="card list-card result-card"><div class="loading-line"><span class="spinner"></span>YÖK Akademik'te aranıyor…</div>${skeleton(2)}</div>`;
  let items, source = "yok", notice = "";
  try { ({ items, source = "yok", notice = "" } = await api(`/api/people/search?q=${encodeURIComponent(q)}`)); }
  catch (e) { box.innerHTML = `<div class="notice err result-card">${icon("info")}<div>${esc(e.message)}</div></div>`; hydrateIcons(box); return; }
  if (!box.isConnected) return;
  S.candidates = items;
  box.innerHTML = (notice ? `<div class="notice warn result-card">${icon("info")}<div>${esc(notice)}</div></div>` : "") + (items.length ? `<div class="card list-card result-card"><div class="lc-head"><h3>${source === "openalex" ? "OpenAlex'te bulunanlar" : "YÖK'te bulunanlar"}</h3><span class="count">${items.length}</span></div>
      <div class="stagger">${items.map(candidateRow).join("")}</div></div>`
    : `<div class="card result-card">${emptyState("search", `“${q}” YÖK'te bulunamadı`, "Yazımı kontrol edin. Akademisyen YÖK'te yoksa kurum sitesinin bağlantısıyla başlatabilirsiniz; aradığınız bir konuysa Konular'a bakın.",
      `<div class="actions" style="justify-content:center;margin-top:14px"><button class="btn sm" type="button" data-byurl="${esc(q)}">${icon("globe")}Site bağlantısıyla başlat</button>
       <a class="btn sm" href="#/ara?q=${encodeURIComponent(q)}">${icon("book")}Konu olarak ara</a></div>`)}</div>`);
  hydrateIcons(box);
}

function candidateRow(p, i) {
  const chat = existingChat(p);
  return `<div class="person-row plain" style="--i:${Math.min(i, 24)}">${avatar(p.name, p.photo)}
    <div class="pr-main"><b>${esc(p.name)}</b><span>${esc([p.title, p.university].filter(Boolean).join(" · "))}</span>
      <span class="faint">${esc([p.faculty, p.department].filter(Boolean).join(" / "))}</span></div>
    ${p.orcid ? `<a class="chip teal hide-sm" href="https://orcid.org/${esc(p.orcid)}" target="_blank" rel="noopener">ORCID</a>` : ""}
    ${chat ? `<button class="btn sm" type="button" data-chat="${esc(chat.id)}">Profili aç</button>` : `<button class="btn sm primary" type="button" data-candidate="${i}">${icon("sparkle")}Profil çıkar</button>`}</div>`;
}

// =================================================================== YENİ AKADEMİSYEN
// Opens an academic by name: saved profile, then saved staff lists, then a YÖK search. One match opens the "what to
// extract" window, several are offered as a list. Returns false when nobody is found; the caller decides what next.
async function openAcademic(name, university = "", button = null, siteUrl = "") {
  if (!S.chats.length) await loadChats();
  const saved = S.chats.filter((c) => fold(c.name) === fold(name)
    && (!university || !c.institution || fold(c.institution).includes(fold(university)) || fold(university).includes(fold(c.institution))));
  if (saved.length === 1) { closeModal(); location.hash = `#/profil/${saved[0].id}`; return true; }
  const label = button?.innerHTML;
  if (button) { button.disabled = true; button.innerHTML = `<span class="spinner"></span>Aranıyor…`; }
  let r;
  try { r = await api(`/api/people/search?q=${encodeURIComponent(name)}&uni=${encodeURIComponent(university)}`); }
  catch (e) { if (!siteUrl) { toast(esc(e.message)); return true; } r = { items: [] }; }
  finally { if (button) { button.disabled = false; button.innerHTML = label; } }
  const items = r.items || [];
  if (!items.length) {
    if (!siteUrl) toast(`“${esc(name)}” YÖK'te bulunamadı.`);
    return false;
  }
  if (items.length === 1 && (r.in_uni || (!university && fold(items[0].name) === fold(name))) && r.source !== "openalex") {
    const chat = existingChat(items[0]);
    if (chat) { closeModal(); location.hash = `#/profil/${chat.id}`; } else startFromYok(items[0]);
    return true;
  }
  S.candidates = items;
  openModal(`<h2>Hangisi?</h2><p class="muted" style="margin:6px 0 12px">${university && !r.in_uni ? `${esc(university)} kadrosunda bu adla kimse bulunamadı. Başka kurumlarda bulunanlar:` : "Bu ada uyan kişiler:"}</p>
    <div class="list-card">${items.slice(0, 20).map(candidateRow).join("")}</div>
    ${siteUrl ? `<div class="actions" style="justify-content:flex-end;margin-top:14px"><button class="btn ghost" type="button" id="npSite">${icon("globe")}Hiçbiri değil, siteden başlat</button></div>` : ""}`);
  $$("#modalBody [data-chat]").forEach((b) => b.addEventListener("click", () => closeModal()));
  if ($("#npSite")) $("#npSite").onclick = () => { closeModal(); startJob(siteUrl, name); };
  return true;
}

function newPersonModal(prefUrl = "", prefName = "", university = "") {
  openModal(`<h2>${university ? "Akademisyen ara" : "Site bağlantısıyla başlat"}</h2><p class="muted" style="margin:6px 0 0">${university
    ? `${esc(university)} içinde aranır. Profili varsa açılır, yoksa YÖK'ten bulunup çıkarılır.`
    : "Kişi önce kayıtlı profillerde ve YÖK'te aranır; orada yoksa verdiğiniz bağlantıdan başlanır."}</p>
    <form id="npForm" class="form-grid" autocomplete="off">
      <div class="field"><label for="npName">Akademisyen adı</label>
        <div class="input">${icon("user")}<input id="npName" required placeholder="Ad Soyad" value="${esc(prefName)}"></div></div>
      <div class="field"><label for="npUrl">Üniversite / kadro bağlantısı${university ? " (yalnız YÖK'te yoksa kullanılır)" : ""}</label>
        <div class="input">${icon("globe")}<input id="npUrl" type="url" ${university ? "" : "required"} placeholder="https://…/akademik-kadro" value="${esc(prefUrl)}"></div></div>
      <div class="actions" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Vazgeç</button>
        <button class="btn primary" type="submit">${icon(university ? "search" : "sparkle")}${university ? "Bul ve aç" : "Profili hazırla"}</button></div>
    </form>`);
  $("#npForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget, url = $("#npUrl").value.trim(), name = $("#npName").value.trim();
    if (name.length < 3 || (url && !safeUrl(url)) || (!university && !url)) { toast(university ? "Ad Soyad yazın." : "Bağlantı ve ad gerekli."); return; }
    const done = await openAcademic(name, university, $("[type=submit]", form), url);
    if (done || !form.isConnected || $("#modal").hidden) return;  // closed meanwhile: do not start a job
    if (url) { closeModal(); startJob(url, name); }
  });
  setTimeout(() => (prefName && !prefUrl ? $("#npUrl") : $("#npName"))?.focus(), 50);
}

// =================================================================== İŞ (profil hazırlanıyor)
const PHASES = [["reverse", "Site yapısı çözümleniyor"], ["scrape", "Akademisyen sitede aranıyor"], ["bot", "Bot koruması aşılıyor"],
  ["collect", "YÖK ve akademik kaynaklardan bilgiler toplanıyor"], ["merge", "Yayınlar birleştiriliyor ve doğrulanıyor"]];
const PHASE_NOW = { reverse: "Sitenin arka planda kullandığı istekler inceleniyor…", scrape: "Sayfalar okunuyor, akademisyen aranıyor…",
  bot: "Sitenin bot koruması aşılıyor…", collect: "YÖK profili, dersler, tezler ve yayınlar toplanıyor…",
  merge: "Tekrarlanan kayıtlar birleştiriliyor, bilgiler kaynaklar arasında doğrulanıyor…", ai: "Araştırma profili çıkarılıyor…" };
function phaseOf(ev) {
  if (/Scopus/i.test(ev.message)) return "collect";
  if (/duvar|stealth|cloudflare|turnstile|bot koruma|418|403|429/i.test(ev.message)) return "bot";
  return { rea: "reverse", scrape: "scrape", crawl: "scrape", yok: "collect", publications: "collect", dedup: "merge", verify: "merge", analysis: "ai" }[ev.step] || "scrape";
}

async function startJob(sub, name, create, verb = "hazırlanıyor", selection = null, expectWos = selection === null) {
  let job;
  try { job = await (create ? create() : post("/api/jobs", { url: sub, name })); } catch (e) { toast(esc(e.message)); return; }
  if (expectWos) document.dispatchEvent(new Event("wos-work-requested"));
  const phases = selection ? PHASES.filter(([key]) => ["collect", "merge"].includes(key) || key === "scrape" && selection.includes("institution")) : PHASES;
  const node = document.createElement("div");
  node.className = "card job enter";
  node.innerHTML = `<div class="m-kicker"><span class="spinner"></span>Profil ${verb}</div>
    <h2 style="margin-top:10px">${esc(name)}</h2><div class="job-sub">${esc(sub)}</div>
    <div class="progress"><div></div></div>
    <div class="steps">${phases.map(([k, l]) => `<div class="step" data-phase="${k}" ${k === "bot" ? "hidden" : ""}><span class="dot"></span>${esc(l)}</div>`).join("")}</div>
    <div class="now"></div>
    <section class="live-profile" hidden><div class="live-head"></div>
      <div class="live-list-head"><b>Yayınlar</b><span class="live-count"></span></div>
      <div class="live-list"></div><div class="live-loading loading-line"><span class="spinner"></span><span></span></div></section>
    <details class="tech"><summary>Teknik ayrıntılar</summary><div class="log"></div></details>`;
  S.jobs[job.id] = { node, name, done: false };
  // Canlı liste: kaynaklar bittikçe yayınlar eklenir; aynı yayın (DOI ya da başlık) tek satır, kaynakları birleşir
  const live = new Map();
  const liveKey = (r) => r.doi ? `doi:${normDoi(r.doi)}` : `t:${fold(r.title).replace(/[^a-z0-9]/g, "").slice(0, 120)}`;
  function renderLive(ev) {
    const box = $(".live-profile", node); box.hidden = false;
    if (ev.profile) {
      const p = ev.profile;
      $(".live-head", box).innerHTML = `${avatar(p.name || name, p.photo)}<div><b>${esc(p.name || name)}</b><span>${esc([p.title, p.institution, p.department].filter(Boolean).join(" · "))}</span></div>`;
    }
    for (const r of ev.records || []) {
      const k = liveKey(r), old = live.get(k);
      if (old) { if (r.source && !old.sources.includes(r.source)) old.sources.push(r.source); old.year ||= r.year; old.venue ||= r.venue; }
      else live.set(k, { ...r, sources: r.source ? [r.source] : [] });
    }
    const rows = [...live.values()].sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
    $(".live-count", box).textContent = rows.length ? `${fmtNum(rows.length)} yayın şimdiye kadar` : "";
    $(".live-list", box).innerHTML = rows.slice(0, 150).map((r, i) => `<div class="live-row" style="--i:${Math.min(i, 12)}"><span class="live-year">${esc(r.year || "—")}</span><div><b>${esc(r.title)}</b>${r.venue ? `<span>${esc(r.venue)}</span>` : ""}</div><span class="live-src">${esc(r.sources.map((x) => SRC_TR[x] || x).join(" + "))}</span></div>`).join("")
      + (rows.length > 150 ? `<div class="faint">+${fmtNum(rows.length - 150)} yayın daha; profil açılınca tamamı görünür.</div>` : "");
    const pending = ev.pending || [];
    $(".live-loading span:last-child", box).textContent = pending.length
      ? `Yükleniyor · bekleniyor: ${pending.join(", ")}`
      : "Kaynaklar tamam · yayınlar birleştiriliyor ve doğrulanıyor…";
    hydrateIcons(box);
  }
  location.hash = `#/is/${job.id}`;
  const order = PHASES.map(([k]) => k);
  const es = new EventSource(`/api/jobs/${job.id}/events`);
  S.jobs[job.id].es = es;
  let closeScopusPreview;
  es.onmessage = (e) => {
    const ev = JSON.parse(e.data);
    if (ev.type === "scopus_preview") {
      closeScopusPreview?.();
      closeScopusPreview = scopusPreview($(".tech", node), ev.token);
      return;
    }
    if (["end", "error", "result"].includes(ev.type)) closeScopusPreview?.();
    if (ev.type === "log") {
      const phase = phaseOf(ev), st = $(`.step[data-phase="${phase}"]`, node);
      if (st) {
        st.hidden = false;
        $$(".step.running", node).forEach((x) => {
          if (x !== st && (order.indexOf(x.dataset.phase) < order.indexOf(phase) || x.dataset.phase === "bot")) { x.className = "step done"; $(".dot", x).textContent = "✓"; }
        });
        if (!st.classList.contains("done")) st.className = "step running";
        $(".now", node).textContent = selection ? ev.message : PHASE_NOW[phase] || "";
        $(".progress div", node).style.width = `${Math.max(8, ((order.indexOf(phase) + 1) / order.length) * 92)}%`;
      }
      const line = document.createElement("div");
      line.className = ev.status === "warning" ? "warning" : "";
      line.innerHTML = `<span class="t">${ev.t.toFixed(1).padStart(5)}s</span> <span class="s">${esc(ev.step)}</span> ${esc(ev.message)}`;
      const log = $(".log", node); log.appendChild(line); log.scrollTop = log.scrollHeight;
    } else if (ev.type === "partial") {
      renderLive(ev);
    } else if (ev.type === "result") {
      finish(ev.data);
    } else if (ev.type === "error") {
      S.jobs[job.id].failed = true;
      $(".now", node).innerHTML = `<div class="notice err">${icon("info")}<div>${esc(ev.message)}</div></div>`; hydrateIcons(node);
    } else if (ev.type === "end") { es.close(); }
  };
  function finish(r) {
    if (S.jobs[job.id].done) return;
    S.jobs[job.id].done = true;
    if (expectWos) document.dispatchEvent(new Event("wos-work-requested"));
    $(".progress div", node).style.width = "100%";
    $$(".step:not([hidden])", node).forEach((x) => { x.className = "step done"; $(".dot", x).textContent = "✓"; });
    loadChats();
    loadFav();
    if (location.hash === `#/is/${job.id}`) { S.result = r; S.chatId = r.chat_id; location.hash = `#/profil/${r.chat_id}`; return; }
    if (S.result?.chat_id === r.chat_id) {  // yenilenen profil o sırada açıksa yerinde güncellenir
      S.result = r;
      if (location.hash === `#/profil/${r.chat_id}`) renderProfile(r, null);
    }
    toast(`${icon("user")} <span><b>${esc(r.profile.name)}</b> profili hazır. <a href="#/profil/${esc(r.chat_id)}">Aç</a></span>`, 8000);
  }
  // Telefon ekranı kapanınca ya da tünel bağlantıyı kesince canlı akış kopar; iş sunucuda sürer.
  // Bu durumda sonuç hazır olana kadar birkaç saniyede bir sorulur (en fazla 10 dk).
  es.onerror = () => {
    es.close();
    if (S.jobs[job.id].done || S.jobs[job.id].failed || S.jobs[job.id].polling) return;
    S.jobs[job.id].polling = true;
    $(".now", node).textContent = "Bağlantı koptu; işlem sunucuda sürüyor, sonuç bekleniyor…";
    const until = Date.now() + 600000;
    const poll = async () => {
      if (S.jobs[job.id].done) return;
      try {
        const res = await fetch(`/api/jobs/${job.id}/result`);
        if (res.ok) { finish(await res.json()); return; }
      } catch { /* ağ geri gelene kadar dene */ }
      if (Date.now() < until) setTimeout(poll, 3000);
      else $(".now", node).textContent = "Sonuç alınamadı; profil hazırsa Akademisyenler listesinde görünür.";
    };
    poll();
  };
}

function viewJob(jid) {
  const job = S.jobs[jid];
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: job ? job.name : "Profil" }]);
  if (!job) { setView(emptyState("clock", "Bu iş bulunamadı", "Sayfa yenilendiği için ilerleme bilgisi kayboldu. Tamamlanan profiller Akademisyenler listesinde.")); return; }
  const v = view(); v.innerHTML = ""; v.appendChild(job.node); v.scrollTop = 0;
}

// =================================================================== ÜNİVERSİTELER (YÖK)
// Dizin kapağı için ölçeklenebilir kampüs çizimi.
function campusPrint() {
  const repeat = (n, step, motif) => Array.from({length:n}, (_,i) =>
    `<g transform="translate(${i*step} 0)">${motif}</g>`).join("");
  const wing = `<path fill="#173558" d="M0 209V104L28 82H174L202 104V209Z"/>
    <path d="M0 104H202M0 110H202M0 156H202M0 161H202M0 203H202"/>
    <g transform="translate(11 117)">${repeat(8,23,'<path d="M0 32V8a7 7 0 0 1 14 0V32ZM7 1V32M0 11H14M0 78V52H14V78ZM7 52V78M0 62H14"/>')}</g>`;
  const tree = `<path fill="#133355" d="M0 187Q-26 182 0 101Q26 182 0 187Z"/><path d="M0 150V211m0-37 6-11m-6 17-7-13"/>`;
  return `<svg class="campus-print" aria-hidden="true" viewBox="0 0 640 240" fill="none">
    <circle cx="473" cy="89" r="62" fill="#ffcf91"/>
    <g stroke="#8be8e1" stroke-width=".8" opacity=".56">
      <path d="M20 154Q131 77 210 120T380 126T640 118M0 170Q130 103 220 134T420 142T640 129"/>
      <path d="M65 83H196M150 75H230M429 56H582M42 94H130M523 65H607"/>
      <circle cx="473" cy="89" r="71" stroke-dasharray="2 4"/>
      <path d="M223 34l4 5 6-8m-22 13 4 4 5-6m161-15 4 4 6-8"/>
    </g>
    <g stroke="#a9e0e1" stroke-width="1.25" stroke-linejoin="round">
      <g transform="translate(70 0)">${wing}</g><g transform="translate(368 0)">${wing}</g>
      <path fill="#193658" d="M276 103V64Q320-21 364 64V103Z"/>
      <path d="M320 20V4M314 22Q291 42 291 64M326 22Q349 42 349 64M320 20V63M271 64H369V70H271Z"/>
      <path fill="#193658" stroke="#ffdaac" d="M208 121L320 65L432 121Z M229 116L320 73L411 116Z"/>
      <circle cx="320" cy="98" r="11" stroke="#ffdaac"/><path d="M320 90V98L326 101"/>
      <path fill="#173355" d="M214 121H426V130H214Z M219 130H421V204H219Z"/>
      <g transform="translate(221 130)">${repeat(6,36,'<path d="M0 0H18L15 5H3ZM3 5V69H15V5M7 6V69M11 6V69M0 74V69H18V74Z"/>')}</g>
      <path d="M210 204H430V210H210ZM202 210H438V216H202ZM193 216H447V222H193ZM19 210H202M438 210H620M92 222H184M456 222H565"/>
      <g transform="translate(38 0)">${tree}</g><g transform="translate(62 40) scale(.8)">${tree}</g>
      <g transform="translate(573 0)">${tree}</g><g transform="translate(602 38) scale(.82)">${tree}</g>
    </g></svg>`;
}

async function viewUnis() {
  setCrumbs([{ label:"Ana sayfa", href:"#/" }, { label:"Üniversiteler" }]);
  const root = setView(`
    <header class="campus-head">
      ${campusPrint()}
      <div class="campus-copy">
        <div class="campus-eyebrow">${icon("building")} YÖK Akademik</div>
        <h1>Üniversiteler</h1>
        <label class="input">${icon("search")}<input id="uQ" type="search" placeholder="Üniversite adı veya kısaltması" aria-label="Üniversite ara" autocomplete="off"></label>
      </div>
    </header>
    <div id="uSub" role="status" class="campus-summary"></div>
    <div id="uGrid" class="uni-grid">${skeleton(6)}</div>`, "campus-directory");
  const grid = $("#uGrid",root), query = $("#uQ",root);
  let items;
  try { ({items} = await api("/api/universities")); }
  catch (e) {
    grid.innerHTML = emptyState("building","Liste alınamadı",esc(e.message));
    return;
  }
  if (!root.isConnected) return;
  grid.className = "";
  // Measure the stationary link, never the tilted face.
  const tiltEnabled = matchMedia("(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)");
  let target = null, frame = 0, x = 0, y = 0;
  function clearTilt() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!target) return;
    target.classList.remove("is-raised");
    target.firstElementChild.style.removeProperty("--pitch");
    target.firstElementChild.style.removeProperty("--yaw");
    target = null;
  }
  function tilt(event) {
    const card = event.target.closest(".uni-card");
    if (target !== card) clearTilt();
    if (!card || event.buttons || event.pointerType === "touch" || !tiltEnabled.matches || grid.classList.contains("dragging")) {
      clearTilt();
      return;
    }
    target = card;
    x = event.clientX; y = event.clientY;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!target?.isConnected) return clearTilt();
      const r = target.getBoundingClientRect();
      const face = target.firstElementChild;
      face.style.setProperty("--pitch", ((.5-(y-r.top)/r.height)*22).toFixed(2)+"deg");
      face.style.setProperty("--yaw", (((x-r.left)/r.width-.5)*24).toFixed(2)+"deg");
      face.style.setProperty("--gx", ((x-r.left)/r.width*100).toFixed(1)+"%");
      face.style.setProperty("--gy", ((y-r.top)/r.height*100).toFixed(1)+"%");
      target.classList.add("is-raised");
    });
  }
  grid.addEventListener("pointermove",tilt,{passive:true});
  grid.addEventListener("pointerover",tilt,{passive:true});
  for (const type of ["pointerleave","pointerdown","pointercancel","focusout"]) grid.addEventListener(type,clearTilt);
  const pager = mountPager(grid, { per: 24, pageClass:"uni-grid",
    empty: '<p class="campus-empty">Bu seçimle eşleşen üniversite bulunamadı.</p>',
    render: x => `<a class="uni-card" data-uni-peek="${esc(x.id)}" href="#/universite/${encodeURIComponent(x.id)}">
      <span class="campus-face">
      ${organizationLogo("universities",x.id,x.name,"uni-mark")}
      <span class="uc-main"><b>${esc(x.name)}</b>${x.people.length ? `<span>${icon("users")} ${fmtNum(x.people.length)} profil incelendi</span>` : ""}</span></span></a>` });
  function draw() {
    const q = fold(query.value);
    const list = items.filter(x => {
      const name = fold(x.name);
      return !q || name.includes(q) || name.split(" ").map(w=>w[0]).join("").startsWith(q);
    });
    clearTilt();
    $("#uSub",root).textContent = `${list.length} üniversite`;
    pager.set(list);
  }
  query.oninput = draw;
  draw();
}

async function viewUni(uid) {
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Üniversiteler", href: "#/universiteler" }, { label: "…" }]);
  if (S.uni?.id !== uid) S.uni = { id: uid, data: null, fac: null, facData: null, dep: null };
  const d = S.uni, col = (id, ic, title, ph, body) => `<section class="card col" id="${id}">
      <div class="col-head"><span class="ch-icon">${icon(ic)}</span><h3>${title}</h3><span class="count" id="${id}N"></span></div>
      <div class="col-filter"><div class="input">${icon("search")}<input data-filter="${id}" placeholder="${ph}"></div></div>
      <div class="col-body">${body}</div></section>`;
  setView(`<section class="card identity-hero identity-org" data-org-brand>
      <div class="identity-main">
        <div class="identity-avatar" id="uLogo">${organizationLogo("universities", uid, d.data?.name || "Üniversite", "hero-logo")}</div>
        <div class="identity-info"><div class="uni-kicker">Üniversite profili</div><h1 id="uName">${esc(d.data?.name || "Üniversite")}</h1><div class="meta" id="uMeta"></div></div>
        <div class="kebab"><button class="icon-btn kebab-btn" type="button" aria-label="Ayarlar ve yenileme" title="Ayarlar ve yenileme">${icon("settings")}</button><div class="kebab-menu" id="uAct" hidden></div></div>
      </div>
      <div id="uFigures" class="uf-stats"><div><b>…</b><span>akademik birim</span></div></div></section>
    <div class="detail-layout uni-layout"><div class="audience-tabs tabs" role="tablist" aria-label="Üniversite görünümü"><button data-audience="overview" type="button" role="tab" aria-controls="universityOverview">${icon("building")}Genel bakış</button><button class="active" data-audience="academic" type="button" role="tab" aria-selected="true" aria-controls="academicUniversity">${icon("users")}Akademisyen bakışı</button><button data-audience="student" type="button" role="tab" aria-selected="false" aria-controls="studentView">${icon("cap")}Öğrenci bakışı</button><button data-audience="candidate" type="button" role="tab" aria-selected="false" aria-controls="candidateView">${icon("grid")}Aday danışmanı</button><button data-audience="career" type="button" role="tab" aria-selected="false" aria-controls="careerView">${icon("briefcase")}Meslek Danışmanı</button><button data-audience="news" type="button" role="tab" aria-selected="false" aria-controls="uniNews">${icon("news")}Haberler</button></div>
    <div class="uni-content"><div id="academicUniversity" role="tabpanel"><div class="miller">${col("colFac", "layers", "Fakülte ve yüksekokullar", "Birimlerde ara", skeleton(7))}
      ${col("colDep", "grid", "Bölümler", "Bölümlerde ara", `<div class="col-empty">Soldan bir fakülte seçin.</div>`)}
      ${col("colStaff", "users", "Akademisyenler", "Akademisyenlerde ara", `<div class="col-empty">Bir bölüm seçin.</div>`)}</div></div><div id="studentView" role="tabpanel" hidden></div><div id="careerView" role="tabpanel" hidden></div><div id="candidateView" role="tabpanel" hidden></div><div id="uniNews" role="tabpanel" hidden><div class="card card-pad"></div></div><div id="universityOverview" role="tabpanel" hidden></div><div id="uniUrap" hidden></div><div id="uniYok" hidden></div><div id="uniCriteria" hidden></div><div id="uniQuality" hidden></div><div id="uniPatents" hidden></div><div id="uniProjects" hidden></div><div id="uniTeknofest" hidden></div></div></div>`);
  if (d.data?.name) { $("#uName").dataset.typed = d.data.name; typeText($("#uName"), d.data.name); }
  const facultyColumn = $("#colFac");
  if (!d.data) {
    try { d.data = await api(`/api/universities/${encodeURIComponent(uid)}`); }
    catch (e) { d.failed = e.message; if (facultyColumn.isConnected) $(".col-body", facultyColumn).innerHTML = `<div class="col-empty">${esc(e.message)}</div>`; }
    if (S.uni !== d || !facultyColumn.isConnected) return;
  }
  if (d.data) { d.failed = ""; renderUni(); }
  if (d.data?.yok_error) $(".col-body", facultyColumn)?.insertAdjacentHTML("afterbegin", `<div class="notice warn"><div>${esc(d.data.yok_error)}</div></div>`);
  $(".audience-tabs").dataset.bound = "1";
  $$("[data-audience]").forEach((button) => { button.onclick = () => setUniversityAudience(button.dataset.audience); });
  // Sekme ve danışman adımı adresten okunur (yenileme ve paylaşılan bağlantı); adreste yoksa son açık sekme.
  const st = uniHashState();
  if (st?.id === uid && st.audience && st.answers.length) (d.advAnswers ||= {})[st.audience] = st.answers;
  setUniversityAudience((st?.id === uid && st.audience) || d.audience || (d.data ? "overview" : "student"), { fromHash: true });
  if (d.data && d.facData) { renderYokDeps(); if (d.dep != null) renderYokStaff(); if (d.fac != null) loadYokRoles(d, d.data.items[d.fac].raw); }
}

const STUDENT_SECTIONS = [
  ["erasmus", "Erasmus ve değişim", "Anlaşmalı kurumlar, ülkeler ve başvurular", "globe"],
  ["work_travel", "Work and Travel", "Üniversitenin yayımladığı duyurular", "briefcase"],
  ["campus", "Kampüs ve ulaşım", "Yerleşkeler, konum ve iletişim", "building"],
];
function studentState(d) {
  d.studentResults ||= new Map(); d.studentPending ||= new Map();
  d.studentFaculties ||= new Map(); d.studentFacultyPending ||= new Map();
  return d;
}
// Grow from the currently visible size, including when the user reverses direction.
const foldMotion = new WeakMap();
function resizeFold(el, start, end, finish, opening = true) {
  foldMotion.get(el)?.cancel();
  foldMotion.delete(el);
  if (calmMotion() || !el.animate || Math.abs(start-end)<1) { finish?.(); return; }
  const motion = el.animate([
    {height:start+"px",overflow:"clip"},
    {height:end+"px",overflow:"clip"}
  ], {duration:opening ? 340 : 245,easing:"cubic-bezier(.22,.72,.24,1)"});
  foldMotion.set(el,motion);
  motion.onfinish = () => {
    if (foldMotion.get(el)!==motion) return;
    foldMotion.delete(el);
    finish?.();
  };
}
function softenChange(el, change) {
  const height = el.offsetHeight;
  foldMotion.get(el)?.cancel();
  change();
  resizeFold(el,height,el.offsetHeight);
}

// Older engines without intrinsic-size interpolation need measured heights.
if (!(CSS.supports("selector(details::details-content)") && CSS.supports("interpolate-size:allow-keywords") && CSS.supports("transition-behavior:allow-discrete"))) {
  document.addEventListener("click", event => {
    const summary = event.target.closest("summary");
    const box = summary?.parentElement;
    if (!box?.matches("details:not(.source-picker)") || event.defaultPrevented || calmMotion() ||
        event.target.closest("a,button,input,select,textarea,label,[contenteditable]")) return;
    event.preventDefault();
    const opening = !box.open || box.hasAttribute("data-closing");
    const start = box.offsetHeight;
    foldMotion.get(box)?.cancel();
    box.toggleAttribute("data-closing", !opening);
    box.open = true;
    const css = getComputedStyle(box);
    const closed = summary.offsetHeight + ["paddingTop","paddingBottom","borderTopWidth","borderBottomWidth"]
      .reduce((sum,k)=>sum+(parseFloat(css[k])||0),0);
    resizeFold(box,start,opening ? box.offsetHeight : closed,()=>{
      if (!opening) box.open = false;
      box.removeAttribute("data-closing");
    },opening);
  });
}
function updateStudentContent(details, render) {
  const box = details.querySelector(":scope > .student-content");
  if (!box || !box.offsetHeight || box.offsetHeight > innerHeight * 2) return render();
  softenChange(box,render);
}
// Sayfa başlığı: "Home | Erasmus", "Ostim Teknik Üniversitesi : Yüksek Lisans" → anlamlı parça
function cleanPageTitle(t, fallback = "Resmî sayfa") {
  const parts = String(t || "").split(/\s[|–—:-]\s/).map((x) => x.trim()).filter(Boolean);
  const good = parts.filter((x) => !/^(home|anasayfa|ana sayfa|homepage|index)$/i.test(x) && !/üniversitesi$|university$/i.test(x));
  return good.sort((a, b) => b.length - a.length)[0] || parts[0] || fallback;
}
const hostPath = (u) => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, "") + x.pathname).replace(/\/$/, "").slice(0, 70); } catch { return ""; } };
function studentFactCard(item, section) {
  const src = safeUrl(item.source_url);
  return `<article class="sv-card"><h4>${esc(item.title)}</h4>${item.period ? `<span class="chip">${esc(item.period)}</span>` : ""}
    ${item.detail ? `<p>${esc(item.detail)}</p>` : ""}${src ? `<a class="sv-src" href="${esc(src)}" target="_blank" rel="noopener">${icon("external")}Kaynağı aç</a>` : ""}${item.alinma_tarihi ? `<small class="faint">alındı: ${esc(item.alinma_tarihi)}</small>` : ""}</article>`;
}
// Hazır veri setindeki ders: amaç, içerik, haftalık konular ve öğrenme çıktıları kayıtla birlikte gelir (kaynak sayfası
// ayrıca okunmaz). İçerik metnindeki "Haftalık konular: 1. hafta: …; 2. hafta: …" kısmı hafta listesine ayrılır.
function datasetCourseHtml(item) {
  const text = String(item.content || ""), cut = text.search(/Haftalık konular\s*:/i);
  const body = (cut >= 0 ? text.slice(0, cut) : text).trim();
  const weeks = cut < 0 ? [] : text.slice(cut).replace(/^Haftalık konular\s*:\s*/i, "").split(/;\s*(?=\d{1,2}\.\s*hafta\b)/i)
    .map((row) => { const m = row.match(/^\s*(\d{1,2})\.\s*hafta\s*:?\s*([\s\S]*)$/i); return m ? { week: m[1], topic: m[2].trim().replace(/[;.]+$/, ""), prep: "" } : null; })
    .filter((w) => w && w.topic);
  const outcomes = String(item.outcomes || "").split(/\n+/).map((x) => x.replace(/^\s*\d{1,2}[.)]\s*/, "").trim()).filter(Boolean);
  const parts = [["Dersin amacı", item.objective], ["Dersin içeriği", body]].filter(([, value]) => value && String(value).trim());
  if (!parts.length && !weeks.length && !outcomes.length) return "";
  return `<div class="course-description">${parts.map(([heading, value]) => `<section><h4>${heading}</h4><p>${esc(String(value).trim())}</p></section>`).join("")}${weeks.length || outcomes.length ? syllabusHtml({ weeks, outcomes }) : ""}</div>`;
}
// Birim bilgisi (hazır veri setinden): fakültenin dekanı, bölüm başkanı ve mezunların iş alanları.
function studentItems(group, section) {
  const items = group.items;
  if (section === "courses" && group.format === "course_catalog") {
    const periods = new Map();
    items.forEach((item) => {
      const key = (item.period || "Dönemi belirtilmeyen dersler").replace(/^(\d+)\s*\.\s*(?:dönem|yarıyıl)/i, "$1. dönem");
      if (!periods.has(key)) periods.set(key, []);
      periods.get(key).push(item);
    });
    // Dönemler sırayla: 1. dönem … 12. dönem, sınıf grupları, adlı gruplar, seçmeliler, en sonda dönemi belirtilmeyenler.
    const rank = (key) => {
      const n = key.match(/^(\d+)\.\s*(dönem|sınıf)/i);
      if (n) return (n[2].toLowerCase() === "dönem" ? 0 : 100) + Number(n[1]);
      return /^Dönemi belirtilmeyen/.test(key) ? 400 : /seçmeli/i.test(key) ? 300 : 200;
    };
    const sorted = [...periods].map((entry, i) => [entry, i]).sort((a, b) => rank(a[0][0]) - rank(b[0][0]) || a[1] - b[1]);
    periods.clear();
    sorted.forEach(([[key, courses]]) => periods.set(key, courses));
    const source = (item) => safeUrl(item.source_url) ? `<a class="source-link" href="${esc(safeUrl(item.source_url))}" target="_blank" rel="noopener">${icon("external")}Kaynağı aç</a>` : "";
    const progUrl = items.map((x) => x.source_url || "").find((u) => /\/oibs\/bologna\/.*curSunit=\d+/i.test(u));
    return `<div class="student-catalog">${progUrl && safeUrl(progUrl) ? `<div class="program-profile" data-program-url="${esc(safeUrl(progUrl))}"></div>` : ""}<p class="student-hint">${items.length} ders kaydı · İçeriği görmek için bir dönem ve ders seçin.</p>${[...periods].map(([period, courses]) => `<details class="student-term"><summary><b>${esc(period)}</b><span>${courses.length} kayıt</span>${icon("chevron")}</summary><div class="student-term-courses">${courses.map((item) => `<details class="student-course" ${safeUrl(item.detail_url) ? `data-course-url="${esc(safeUrl(item.detail_url))}"` : ""}><summary><span>${esc(item.title)}</span>${icon("chevron")}</summary><div>${item.detail ? `<p>${esc(item.detail)}</p>` : ""}${item.detail_url ? `<div class="course-description"></div>` : datasetCourseHtml(item)}${source(item)}</div></details>`).join("")}</div></details>`).join("")}</div>`;
  }
  // Tablo satırları (ör. anlaşmalı kurum listeleri) ayrı, aranabilir bir listede; metin bilgileri kart olarak
  const rows = items.filter((x) => x.evidence_kind === "table"), facts = items.filter((x) => x.evidence_kind !== "table");
  const summaries = facts.filter((x) => x.evidence_kind === "summary" || !x.evidence_kind), raw = facts.filter((x) => x.evidence_kind && x.evidence_kind !== "summary");
  const seen = new Set(), unique = [...summaries, ...raw].filter((x) => { const k = fold(`${x.title} ${x.detail}`).slice(0, 160); if (seen.has(k)) return false; seen.add(k); return true; });
  const pages = new Map();
  unique.forEach((item) => { const k = item.source_url || ""; if (!pages.has(k)) pages.set(k, []); pages.get(k).push(item); });
  const groupHtml = ([url, entries]) => {
    const title = cleanPageTitle(entries.find((x) => x.source_title)?.source_title || (group.links || []).find((l) => l.url === url)?.title);
    return `<div class="sv-group"><div class="sv-group-head"><b>${esc(title)}</b><span>${entries.length} bilgi</span></div><div class="sv-cards">${entries.slice(0, 4).map((x) => studentFactCard(x, section)).join("")}</div>
      ${entries.length > 4 ? `<details class="student-links sv-more"><summary>${entries.length - 4} bilgi daha</summary><div class="sv-cards">${entries.slice(4).map((x) => studentFactCard(x, section)).join("")}</div></details>` : ""}</div>`;
  };
  // En çok bilgi içeren sayfalar önde; beşten fazlası tek başlık altında
  const ordered = [...pages].sort((a, b) => b[1].length - a[1].length);
  const groups = ordered.slice(0, 5).map(groupHtml).join("") + (ordered.length > 5
    ? `<details class="student-links sv-more"><summary>${ordered.length - 5} kaynak sayfası daha</summary>${ordered.slice(5).map(groupHtml).join("")}</details>` : "");
  const table = rows.length ? `<div class="sv-group"><div class="sv-group-head"><b>${section === "erasmus" ? "Anlaşmalı kurumlar" : section === "clubs" ? "Öğrenci toplulukları" : "Tablo kayıtları"}</b><span>${fmtNum(rows.length)} ${section === "clubs" ? "topluluk" : "satır"}${rows[0].alinma_tarihi ? ` · alındı: ${esc(rows[0].alinma_tarihi)}` : ""}</span></div>
    <div class="input slim sv-rows-q">${icon("search")}<input placeholder="${section === "erasmus" ? "Ülke veya üniversite ara" : section === "clubs" ? "Topluluk ara" : "Tabloda ara"}" data-sv-rows-q></div>
    <ul class="sv-rows">${rows.map((x) => { let t = x.quote || x.title; if (x.context_quote && t.startsWith(x.context_quote)) t = t.slice(x.context_quote.length).trim(); return `<li data-q="${esc(fold(t))}"><span>${esc(t)}</span>${x.period ? `<small>${esc(x.period)}</small>` : ""}</li>`; }).join("")}</ul></div>` : "";
  return `${groups}${table}`;
}
function studentSectionResult(data, section) {
  const group = data.groups?.[section] || { items: [], links: [] };
  const date = (value) => value ? new Date(value * 1000).toLocaleDateString("tr-TR") : "—";
  const previous = (group.items?.length || group.links?.length) && group.previously_checked_at;
  // Derslerde madde yoksa yalnız ders planı/müfredat adlı bağlantılar gösterilir (haber, kalite belgesi, arşiv değil).
  const planLink = (l) => /öğretim planı|ogretim plani|ders planı|ders plani|müfredat|mufredat|curriculum|course plan|ders içerik|ders icerik|ders tanım|ders tanim|ders-tanim|bilgi paketi|program listesi|resmî sayfa/i.test(`${l.title} ${l.url}`) && !/\.(rar|zip|7z)$/i.test(l.url);
  const links = (section === "courses" ? (group.items?.length ? [] : (group.links || []).filter(planLink)) : group.links || []).filter((l) => safeUrl(l.url) && !/^(türkçe|turkce|english|ingilizce|tr|en)$/i.test((l.title || "").trim()) && (section !== "work_travel" || /work.?(and|&)?.?travel|\bwat\b/i.test(`${l.title} ${l.url}`)));
  const hasItems = Boolean(group.items?.length), web = section !== "courses" ? (data.web || []) : [];
  // Arama motoru sonuçları (kurumun kendi sayfaları önce) üstte; sayfalardan çıkarılan ayrıntılar katlanmış bölümde.
  const webHtml = web.length ? `<div class="sv-group"><div class="sv-group-head"><b>Öne çıkan sonuçlar</b><span>${web.length} sonuç</span></div><div class="sv-web">${web.map((x) => {
    const src = safeUrl(x.source_url);
    return `<a class="sv-web-card ${x.official ? "official" : ""}" href="${esc(src)}" target="_blank" rel="noopener"><span class="sv-web-host">${icon(x.official ? "building" : "globe")}${x.official ? '<i class="chip teal">resmî</i>' : "Kaynak"}</span><b>${esc(x.title)}</b>${x.detail ? `<p>${esc(x.detail)}</p>` : ""}</a>`;
  }).join("")}</div></div>` : "";
  // Model özeti: arama sonuçlarındaki sayfalar okunup öğrenci için kaynaklı maddelere çevrilir.
  const brief = null;  // yapay zekâ özeti kullanılmıyor: arama sonuçları ve (kampüste) harita yeterli
  const briefHtml = brief && (brief.summary || brief.points?.length) ? `<div class="sv-brief"><div class="sv-brief-head"><span class="ai-orb sm">${icon("sparkle")}</span><div><b>Özet</b><small>Resmî sayfalardan okunup yapay zekâ ile özetlendi · ${(brief.sources || []).length} kaynak</small></div></div>
      ${brief.summary ? `<p class="sv-brief-sum">${esc(brief.summary)}</p>` : ""}
      ${brief.points?.length ? `<div class="sv-brief-points">${brief.points.map((x, i) => `<article style="--i:${i}"><h4>${esc(x.heading)}</h4><p>${esc(x.text)}</p>${safeUrl(x.source_url) ? `<a class="sv-src" href="${esc(safeUrl(x.source_url))}" target="_blank" rel="noopener">${icon("external")}${esc(hostPath(safeUrl(x.source_url)))}</a>` : ""}</article>`).join("")}</div>` : ""}</div>` : "";
  const empty = !hasItems && !links.length && !web.length
    ? `<div class="sv-empty">${icon("info")}<div><b>${data.partial ? "Aranıyor…" : data.missing_note ? "Ders planı yayımlanmamış" : section === "courses" && data.errors?.length ? "Bu bölüm için ders içeriği bulunamadı" : data.errors?.length ? "Bu bilgi şu an alınamadı" : section === "work_travel" ? "Üniversitenin sitesinde Work and Travel sayfası yok" : "Resmî sayfalarda bu başlıkta bilgi bulunamadı"}</b><p>${data.partial ? "Bulunanlar geldikçe burada görünecek." : data.missing_note ? esc(data.missing_note) : section === "courses" && data.errors?.length ? "Yukarıdaki nota bakın; istersen yeniden tarayabilirsin." : data.errors?.length ? "Kurum sitesi geç yanıt vermiş olabilir; yeniden tarayabilirsin." : section === "work_travel" ? "Work and Travel genellikle özel ajanslarla yürütülür; üniversite yalnız duyuru yayımlıyorsa burada görünür. Uluslararası ofis sayfaları Erasmus başlığında." : "Kurum bu konuyu sitesinde yayımlamıyor olabilir. Asistana sorarak diğer sayfalara da baktırabilirsin."}</p></div></div>` : "";
  // Hazır veri setinden gelen dersler taranmadan gösterilir; "Yeniden tara" üniversitenin sitesini canlı tarar.
  const checked = data.status === "dataset" ? `Hazır veri setinden · ${date(data.checked_at)}`
    : `${previous ? "Önceki kayıt" : "Son kontrol"}: ${date(previous || data.checked_at)} · ${fmtNum(data.pages_read || 0)} sayfa okundu`;
  return `<div class="student-section-meta"><span>${checked}</span><button class="btn sm" type="button" data-student-refresh>${icon("refresh")}Yeniden tara</button></div>
    ${data.program_note ? `<div class="notice"><div>${esc(data.program_note)}</div></div>` : ""}
    ${data.errors?.length && !data.partial ? `<div class="notice warn"><div>${data.errors.map(esc).join(" ")}</div></div>` : ""}
    ${section === "campus" ? campusMapHtml(data.map?.groups?.length ? data.map : (S.uni?.campusMap || data.map)) : ""}${briefHtml}${webHtml}
    ${hasItems ? (web.length ? `<details class="student-links sv-more sv-extracted"><summary>Sayfalardan çıkarılan ayrıntılar (${fmtNum(group.items.length)})</summary>${studentItems(group, section)}</details>` : studentItems(group, section)) : ""}${empty}
    ${links.length && group.format !== "course_catalog" ? `<div class="sv-group"><div class="sv-group-head"><b>${hasItems ? "İlgili resmî sayfalar" : "Resmî sayfalarda bulunanlar"}</b><span>${links.length} sayfa</span></div>
      <div class="sv-previews">${links.slice(0, hasItems ? 4 : 8).map(linkPreviewCard).join("")}</div>
      ${links.length > (hasItems ? 4 : 8) ? `<details class="student-links sv-more"><summary>${links.length - (hasItems ? 4 : 8)} sayfa daha</summary><div class="sv-previews">${links.slice(hasItems ? 4 : 8).map(linkPreviewCard).join("")}</div></details>` : ""}</div>` : ""}`;
}
// Kampüs çevresi (OpenStreetMap): harita + yakındaki toplu taşıma, yurt, kütüphane, yeme-içme, sağlık noktaları.
// Kampüs kartlarının ikonları (ulaşım türleri ve yer grupları); 24x24, çizgi ikon.
const CAMPUS_SVG = {
  transit: '<rect x="4" y="3" width="16" height="14" rx="3"/><path d="M4 10h16M9 21l-2-4M15 21l2-4"/><circle cx="8.5" cy="13.5" r="1"/><circle cx="15.5" cy="13.5" r="1"/>',
  subway: '<rect x="5" y="3" width="14" height="14" rx="4"/><path d="M5 10h14M8 21l2-4M16 21l-2-4M10 6h4"/><circle cx="9" cy="13.5" r="1"/><circle cx="15" cy="13.5" r="1"/>',
  tram: '<rect x="5" y="6" width="14" height="12" rx="3"/><path d="M5 12h14M9 3l3 3l3-3M8 21l1-3M16 21l-1-3"/><circle cx="9" cy="15" r="1"/><circle cx="15" cy="15" r="1"/>',
  train: '<rect x="4" y="3" width="16" height="15" rx="2"/><path d="M4 11h16M12 3v8M7 21l2-3M17 21l-2-3"/><circle cx="8" cy="14.5" r="1"/><circle cx="16" cy="14.5" r="1"/>',
  bus: '<rect x="3" y="4" width="18" height="13" rx="3"/><path d="M3 11h18M7 17v3M17 17v3M3 8H2M22 8h-1"/><circle cx="7.5" cy="14" r="1"/><circle cx="16.5" cy="14" r="1"/>',
  ferry: '<path d="M3 15l2 5h14l2-5l-9-3zM6 13V7h12v6M10 7V4h4v3"/><path d="M2 22c2 0 2-1 4-1s2 1 4 1s2-1 4-1s2 1 4 1s2-1 4-1"/>',
  cafe: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3"/>',
  pharmacy: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 7v10M7 12h10"/>',
  mall: '<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
  dorm: '<path d="M3 20V8l9-5l9 5v12M3 20h18M9 20v-6h6v6"/>',
  library: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
  sport: '<circle cx="12" cy="12" r="9"/><path d="M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18M3 12h18"/>',
};
const campusIcon = (key) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CAMPUS_SVG[key] || CAMPUS_SVG.transit}</svg>`;
const campusDist = (v) => v >= 1000 ? `${(v / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} km` : `${fmtNum(v)} m`;
const TRANSIT_RAIL = ["subway", "light_rail", "train", "monorail"], TRANSIT_TRAM = ["tram", "funicular"];
// Haritanın altındaki düğme kartlar: her biri kendi penceresini açar. [anahtar, başlık, ikon, renk, içindeki gruplar]
const CAMPUS_CARDS = [["transit", "Ulaşım", "transit", "#d92d20", ["rail", "bus", "ferry"]], ["food", "Kafe ve yeme-içme", "cafe", "#b54708", ["cafe", "food"]],
  ["health", "Eczane ve sağlık", "pharmacy", "#067647", ["pharmacy", "health"]], ["mall", "AVM ve market", "mall", "#7a5af8", ["mall"]],
  ["dorm", "Yurtlar", "dorm", "#0a97d9", ["dorm"]], ["library", "Kütüphaneler", "library", "#3b5bdb", ["library"]], ["sport", "Spor", "sport", "#e8590c", ["sport"]]];
function campusMapHtml(m) {
  if (!m?.center) return "";
  CAMPUS.map = m;
  const group = (key) => (m.groups || []).find((g) => g.key === key);
  const cards = CAMPUS_CARDS.map(([key, title, ic, color, keys], i) => {
    const gs = keys.map(group).filter(Boolean), n = gs.reduce((a, g) => a + g.count, 0);
    const lines = key === "transit" ? (m.lines || []).length : 0;
    if (!n && !lines) return "";
    const nearest = gs.length ? Math.min(...gs.map((g) => g.nearest)) : null;
    const sub = key === "transit" ? [lines && `${fmtNum(lines)} hat`, n && `${fmtNum(n)} durak`].filter(Boolean).join(" · ") : gs.map((g) => `${fmtNum(g.count)} ${g.label.toLocaleLowerCase("tr-TR")}`).join(" · ");
    return `<button type="button" class="campus-btn" data-campus-open="${key}" style="--c:${color};--i:${i}"><span class="campus-btn-ic">${campusIcon(ic)}</span><span class="campus-btn-main"><b>${esc(title)}</b><small>${esc(sub)}</small></span>
      <span class="campus-btn-side">${nearest != null ? `<em>${campusDist(nearest)}</em><small>en yakını</small>` : ""}</span>${icon("chevron")}</button>`;
  }).join("");
  return `<div class="sv-group"><div class="sv-group-head"><b>Kampüs ve çevresi</b><span>${fmtNum(m.radius)} m içinde · OpenStreetMap</span></div>
    <div class="campus-view"><div class="campus-view-tabs"><button type="button" class="on" data-campus-view="2d">Harita</button><button type="button" data-campus-view="3d">3B görünüm</button></div>
      <geo-map kind="campus"></geo-map><div class="campus-3d" data-campus-3d hidden></div></div>
    <div class="campus-btns">${cards || '<p class="faint">Yakın çevrede kayıtlı nokta bulunamadı.</p>'}</div>
    <div class="campus-foot">${m.directions ? `<a class="btn sm primary" href="${esc(m.directions)}" target="_blank" rel="noopener">${icon("map")}Bulunduğum yerden yol tarifi al (toplu taşıma)</a>` : ""}
      <a class="sv-src" href="${esc(m.map)}" target="_blank" rel="noopener">${icon("external")}Haritayı OpenStreetMap'te aç</a></div></div>`;
}
// Options of the campus <geo-map> (geo-map.js): the campus itself, and the listed places around it as the nearby layer.
function campusGeoOptions() {
  const m = CAMPUS.map; if (!m?.center) return null;
  const name = S.uni?.data?.name || "Kampüs";
  const color = (key) => CAMPUS_CARDS.find((c) => c[4].includes(key))?.[3];
  return { name, places: [{ lat: m.center.lat, lon: m.center.lon, name }],
    nearby: async () => (m.groups || []).flatMap((g) => g.items.map((x) => ({ lat: x.lat, lon: x.lon, name: x.name, note: g.label, distance: x.distance, color: color(g.key) }))) };
}
const CAMPUS = { map: null }, CAMPUS_LINES = [], CAMPUS_NEAR = new Set();
// Ulaşım türüne özel canlandırma: hat boyunca ilerleyen belirgin araç (metro/tren dizisi, tramvay, otobüs, vapur).
function transitAnim(mode) {
  const rail = TRANSIT_RAIL.includes(mode), tram = TRANSIT_TRAM.includes(mode), ferry = mode === "ferry";
  const stops = [40, 120, 200, 280, 360].map((x) => `<circle class="ta-stop" cx="${x}" cy="54" r="5"/>`).join("");
  const car = (x, w) => `<rect class="ta-body" x="${x}" y="-30" width="${w}" height="26" rx="7"/><rect class="ta-stripe" x="${x}" y="-12" width="${w}" height="4"/>${Array.from({ length: Math.floor((w - 10) / 13) }, (_, k) => `<rect class="ta-win" x="${x + 7 + k * 13}" y="-25" width="9" height="9" rx="2"/>`).join("")}`;
  const wheels = (...xs) => xs.map((x) => `<circle class="ta-wheel" cx="${x}" cy="-2" r="4.5"/><circle class="ta-hub" cx="${x}" cy="-2" r="1.6"/>`).join("");
  const vehicle = ferry
    ? `<g class="ta-vehicle ta-boat"><path class="ta-body" d="M-46 -6h92l-14 18h-64z"/><rect class="ta-cabin" x="-28" y="-24" width="52" height="18" rx="4"/>${[-22, -8, 6].map((x) => `<rect class="ta-win" x="${x}" y="-19" width="9" height="8" rx="2"/>`).join("")}<rect class="ta-body" x="-6" y="-36" width="12" height="12" rx="2"/><path class="ta-stripe-line" d="M-40 2h80"/></g>`
    : rail ? `<g class="ta-vehicle">${car(-88, 56)}${car(-28, 56)}${car(32, 56)}<path class="ta-nose" d="M88 -30q14 2 14 26h-14z"/>${wheels(-74, -46, -14, 14, 46, 74)}</g>`
    : tram ? `<g class="ta-vehicle">${car(-46, 92)}<path class="ta-panto" d="M-10 -30l10 -14l10 14M-14 -44h28"/>${wheels(-30, 0, 30)}</g>`
    : `<g class="ta-vehicle">${car(-40, 80)}<rect class="ta-win ta-front" x="26" y="-26" width="11" height="13" rx="2"/><rect class="ta-door" x="-6" y="-24" width="11" height="20" rx="2"/>${wheels(-22, 24)}</g>`;
  return `<svg class="transit-anim ${esc(mode)}" viewBox="0 0 400 68" aria-hidden="true">
    ${ferry ? `<path class="ta-wave" d="M-40 56q10 -8 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0"/><path class="ta-wave ta-wave2" d="M-40 63q10 -6 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0"/>` : `<line class="ta-rail" x1="0" y1="54" x2="400" y2="54"/><line class="ta-track" x1="0" y1="54" x2="400" y2="54"/>${stops}`}
    <g transform="translate(0 ${ferry ? 44 : 50})">${vehicle}</g></svg>`;
}
// Yer listesi (kafe, eczane, AVM…): ad, not, çalışma saati, uzaklık; satıra basınca haritada açılır.
function campusPlaces(g, color) {
  const items = [...g.items].sort((a, b) => (b.note === "AVM") - (a.note === "AVM") || a.distance - b.distance);
  return `<div class="place-list">${items.map((x, i) => `<div class="place-row" role="button" tabindex="0" title="3B haritada göster" data-place="${x.lat},${x.lon}" data-place-name="${esc(x.name)}" data-place-note="${esc([x.note, campusDist(x.distance)].filter(Boolean).join(" · "))}" data-place-color="${color}" style="--i:${Math.min(i, 24)};--c:${color}">
      <span class="place-no">${i + 1}</span><span class="place-main"><b>${esc(x.name)}</b>${x.note || x.hours ? `<small>${esc([x.note, x.hours].filter(Boolean).join(" · "))}</small>` : ""}</span><em>${campusDist(x.distance)}</em><a class="place-ext" title="OpenStreetMap'te aç" aria-label="OpenStreetMap'te aç" href="https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lon}#map=18/${x.lat}/${x.lon}" target="_blank" rel="noopener">${icon("external")}</a></div>`).join("")}</div>
    ${g.count > items.length ? `<p class="faint" style="margin:10px 0 0">Haritada adı yazılı ${items.length} nokta listelendi; toplam ${fmtNum(g.count)} nokta var.</p>` : ""}`;
}
// Sekmeli kampüs penceresi: tabs = [{ label, icon, color, html }]
function openCampusModal(title, sub, color, iconKey, tabs) {
  const shown = tabs.filter((t) => t.html);
  openModal(`<div class="campus-modal" style="--c:${color}"><header class="campus-modal-head"><span class="campus-btn-ic big">${campusIcon(iconKey)}</span><div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div></header>
    ${shown.length > 1 ? `<div class="campus-tabs" role="tablist">${shown.map((t, k) => `<button type="button" role="tab" data-cm-tab="${k}" class="${k ? "" : "on"}" style="--c:${t.color || color}"><span>${campusIcon(t.icon)}</span>${esc(t.label)}${t.count != null ? `<small>${fmtNum(t.count)}</small>` : ""}</button>`).join("")}</div>` : ""}
    ${shown.map((t, k) => `<div class="campus-pane ${k ? "" : "on"}" data-cm-pane="${k}" style="--c:${t.color || color}">${t.html}</div>`).join("")}</div>`);
  const box = $(".modal-box"); box.classList.add("modal-wide"); hydrateIcons(box);
  $$("[data-cm-tab]", box).forEach((b) => b.onclick = () => {
    $$("[data-cm-tab]", box).forEach((t) => t.classList.toggle("on", t === b));
    $$("[data-cm-pane]", box).forEach((t) => t.classList.toggle("on", t.dataset.cmPane === b.dataset.cmTab));
  });
}
const MODE_COLOR = { subway: "#d92d20", light_rail: "#d92d20", monorail: "#d92d20", train: "#b54708", tram: "#7a5af8", funicular: "#7a5af8", ferry: "#0a97d9", bus: "#067647", trolleybus: "#067647", share_taxi: "#067647" };
const MODE_ICON2 = { subway: "subway", light_rail: "subway", monorail: "subway", train: "train", tram: "tram", funicular: "tram", ferry: "ferry", bus: "bus", trolleybus: "bus", share_taxi: "bus" };
// Ulaşım penceresi: kaç ulaşım türü varsa o kadar sekme; her sekmede o türün aracı, yakın duraklar ve hatlar.
function openCampusTransit() {
  const m = CAMPUS.map; if (!m) return;
  CAMPUS_LINES.length = 0; CAMPUS_NEAR.clear();
  const stopsOf = (key) => (m.groups || []).find((g) => g.key === key);
  ["rail", "bus", "ferry"].forEach((k) => (stopsOf(k)?.items || []).forEach((x) => { if (x.distance <= 500) CAMPUS_NEAR.add(fold(x.name)); }));
  const byMode = new Map();
  (m.lines || []).forEach((x) => { if (!byMode.has(x.mode)) byMode.set(x.mode, { label: x.label, rows: [] }); byMode.get(x.mode).rows.push(x); });
  // Hattı kayıtlı olmayan ama durağı olan türler de sekme olur (ör. yalnız iskele).
  if (stopsOf("ferry") && !byMode.has("ferry")) byMode.set("ferry", { label: "Vapur", rows: [] });
  if (stopsOf("bus") && !byMode.has("bus")) byMode.set("bus", { label: "Otobüs", rows: [] });
  if (stopsOf("rail") && ![...byMode.keys()].some((k) => TRANSIT_RAIL.includes(k) || TRANSIT_TRAM.includes(k))) byMode.set("subway", { label: "Raylı sistem", rows: [] });
  const routeOf = (x) => x.ends?.length === 2 ? `${x.ends[0]} → ${x.ends[1]}` : String(x.name || "").replace(x.ref || "\u0000", "").replace(/^[\s:\-–]+/, "") || x.name || "";
  const tabs = [...byMode].map(([mode, g]) => {
    const stopGroup = stopsOf(mode === "ferry" ? "ferry" : ["bus", "trolleybus", "share_taxi"].includes(mode) ? "bus" : "rail");
    const stops = (stopGroup?.items || []).slice(0, 8);
    return { label: g.label, icon: MODE_ICON2[mode] || "transit", color: MODE_COLOR[mode] || "#067647", count: g.rows.length || stopGroup?.count,
      html: `<div class="transit-hero ${esc(mode)}">${transitAnim(mode)}<div><b>${esc(g.label)}</b><span>${[g.rows.length && `${g.rows.length} hat`, stopGroup && `${fmtNum(stopGroup.count)} durak`, stopGroup && `en yakını ${campusDist(stopGroup.nearest)}`].filter(Boolean).join(" · ")}</span></div></div>
        ${stops.length ? `<h4 class="campus-sub">Kampüse en yakın duraklar</h4><div class="stop-chips">${stops.map((x) => `<a class="stop-chip" href="https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lon}#map=18/${x.lat}/${x.lon}" target="_blank" rel="noopener"><b>${esc(x.name)}</b><em>${campusDist(x.distance)}</em></a>`).join("")}</div>` : ""}
        ${g.rows.length ? `<h4 class="campus-sub">Hatlar <small>hatta basınca durakları açılır</small></h4><div class="line-acc">${g.rows.map((x) => { CAMPUS_LINES.push(x); return `<details class="line-item" data-line-item="${CAMPUS_LINES.length - 1}"><summary><b class="line-ref ${esc(x.mode)}">${esc(x.ref || x.label)}</b><span>${esc(routeOf(x))}</span>${icon("chevron")}</summary><div class="line-body"></div></details>`; }).join("")}</div>`
          : `<p class="faint" style="margin-top:12px">Bu tür için haritada kayıtlı hat güzergâhı yok; yakın duraklar yukarıda.</p>`}` };
  });
  openCampusModal("Kampüse ulaşım", `${S.uni?.data?.name || ""} · ${[...byMode.values()].map((g) => g.label).join(", ")}`, "#d92d20", "transit", tabs.length ? tabs
    : [{ label: "Ulaşım", icon: "transit", html: `<p class="faint">Haritada bu yerleşke için kayıtlı toplu taşıma durağı ya da hattı bulunamadı.</p>` }]);
  const box = $(".modal-box");
  if (m.directions) $(".campus-modal", box).insertAdjacentHTML("beforeend", `<a class="btn sm primary" style="justify-self:start" href="${esc(m.directions)}" target="_blank" rel="noopener">${icon("map")}Bulunduğum yerden yol tarifi al</a>`);
  hydrateIcons(box);
  $$("[data-line-item]", box).forEach((el) => el.addEventListener("toggle", () => { if (el.open && !el.dataset.ready) { el.dataset.ready = "1"; loadLineStops(el, CAMPUS_LINES[+el.dataset.lineItem]); } }));
}
// Hattın durakları (pencere içinde, hat satırının altında açılır): gidiş ve dönüş yönü, kampüse yakın duraklar işaretli.
async function loadLineStops(el, x) {
  const body = $(".line-body", el);
  body.innerHTML = `<div class="loading-line"><span class="spinner"></span>Duraklar okunuyor…</div>`;
  const parts = await Promise.all((x.ids || []).slice(0, 2).map((id) => api(`/api/campus/line/${encodeURIComponent(id)}`, { quiet: true }).catch(() => null)));
  if (!body.isConnected) return;
  const ways = parts.filter((d) => d && d.stops?.length), info = ways[0] || parts.find(Boolean) || {};
  const near = (n) => { const k = fold(n); return CAMPUS_NEAR.has(k) || [...CAMPUS_NEAR].some((v) => v.length > 4 && (k.includes(v) || v.includes(k))); };
  const meta = [["İşletmeci", info.operator], ["Sefer aralığı", info.interval], ["Çalışma saatleri", info.hours]].filter(([, v]) => v);
  body.innerHTML = `${meta.length ? `<div class="line-meta">${meta.map(([k, v]) => `<span><small>${k}</small><b>${esc(v)}</b></span>`).join("")}</div>` : ""}
    ${ways.length ? `<div class="line-ways">${ways.map((d) => `<section><h5>${esc(d.from || d.stops[0])} → ${esc(d.to || d.stops.at(-1))} <small>${d.stops.length} durak</small></h5>
      <ol class="line-stops">${d.stops.map((n, k) => `<li class="${k === 0 || k === d.stops.length - 1 ? "end" : ""} ${near(n) ? "near" : ""}" style="--i:${Math.min(k, 30)}"><i></i><span>${esc(n)}</span>${near(n) ? "<em>kampüse yakın</em>" : ""}</li>`).join("")}</ol></section>`).join("")}</div>`
      : `<p class="faint">Bu hat için OpenStreetMap'te durak sırası kayıtlı değil ya da şu an okunamadı.</p>`}`;
}
function openCampusCard(key) {
  const m = CAMPUS.map; if (!m) return;
  if (key === "transit") { openCampusTransit(); return; }
  const def = CAMPUS_CARDS.find((c) => c[0] === key); if (!def) return;
  const [, title, ic, color, keys] = def, ICON = { cafe: "cafe", food: "cafe", pharmacy: "pharmacy", health: "pharmacy", mall: "mall", dorm: "dorm", library: "library", sport: "sport" };
  let tabs = keys.map((k) => (m.groups || []).find((g) => g.key === k)).filter(Boolean).map((g) => ({ label: g.label, icon: ICON[g.key] || ic, count: g.count, html: campusPlaces(g, color) }));
  if (key === "mall" && tabs[0]) {
    // AVM ve marketler ayrı sekmede.
    const g = (m.groups || []).find((x) => x.key === "mall"), malls = g.items.filter((x) => x.note !== "Market"), markets = g.items.filter((x) => x.note === "Market");
    tabs = [malls.length && { label: "AVM ve mağaza", icon: "mall", count: malls.length, html: campusPlaces({ ...g, items: malls, count: malls.length }, color) },
      markets.length && { label: "Marketler", icon: "mall", count: markets.length, html: campusPlaces({ ...g, items: markets, count: markets.length }, color) }].filter(Boolean);
  }
  openCampusModal(title, `${S.uni?.data?.name || ""} · kampüs çevresi`, color, ic, tabs);
}
// 3B kampüs görünümü (three.js): binalar zeminden yükselerek gelir, gölgeli; kamera yukarıdan süzülerek yerleşir.
// Sürükle: döndür · Sağ tık/Shift+sürükle: kaydır · Tekerlek: yakınlaş · Bina üstüne gel: adı.
async function mountCampus3d(host, uid, opts = {}) {
  if (host.dataset.ready) return;
  host.dataset.ready = "1";
  host.innerHTML = `<div class="loading-line" style="padding:16px"><span class="spinner"></span>Binalar OpenStreetMap'ten okunuyor…</div>`;
  let data, THREE;
  const sceneUrl = opts.url || `/api/universities/${encodeURIComponent(uid)}/campus3d`, ownLabel = opts.own || "Üniversite", pinLabel = opts.pin || "Kampüs";
  try { [data, THREE] = await Promise.all([api(sceneUrl, { quiet: true }), import("/static/vendor/three.module.min.js")]); }
  catch (e) { host.dataset.ready = ""; host.innerHTML = `<p class="faint" style="padding:16px">3B görünüm şu an hazırlanamadı (${esc(e.message || "veri alınamadı")}).</p>`; return; }
  if (!host.isConnected) return;
  host.innerHTML = `<canvas></canvas><div class="campus-3d-tip" data-3d-tip>Sürükle: döndür · Shift+sürükle: kaydır · Tekerlek: yakınlaş</div><div class="campus-3d-legend"><span><i style="background:#4263eb"></i>${esc(ownLabel)}</span><span><i style="background:#ced4da"></i>Diğer binalar</span><span><i style="background:#e03131"></i>${esc(pinLabel)}</span></div>`;
  const canvas = $("canvas", host), dark = document.documentElement.dataset.theme === "dark" || document.body.classList.contains("dark");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = dark ? .95 : 1.12;
  const scene = new THREE.Scene(), R = data.radius;
  const sky = dark ? 0x0d1420 : 0xdcebf7;
  scene.background = new THREE.Color(sky); scene.fog = new THREE.Fog(sky, R * 2.2, R * 5);
  const camera = new THREE.PerspectiveCamera(38, 1, 2, R * 12);
  scene.add(new THREE.HemisphereLight(dark ? 0x8fa4c4 : 0xffffff, dark ? 0x141b27 : 0xc8d6e2, dark ? .75 : .95));
  const sun = new THREE.DirectionalLight(dark ? 0xcfdcff : 0xfff3df, dark ? 1.25 : 1.75);
  sun.position.set(-R * .9, R * 1.5, R * .7); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004;
  Object.assign(sun.shadow.camera, { left: -R * 1.3, right: R * 1.3, top: R * 1.3, bottom: -R * 1.3, near: 1, far: R * 5 });
  scene.add(sun);
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, metalness: .02, ...extra });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(R * 1.5, 96), std(dark ? 0x172130 : 0xe9eef3, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const shape = (pts) => { const sh = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y))); return sh; };
  const flat = (pts, material, y) => { const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape(pts)), material); mesh.rotation.x = -Math.PI / 2; mesh.position.y = y; mesh.receiveShadow = true; scene.add(mesh); };
  const green = std(dark ? 0x1e3a2b : 0xb9e2bd, { roughness: 1 }), blue = std(dark ? 0x1c4263 : 0x9ccdf0, { roughness: .35, metalness: .1 });
  (data.greens || []).forEach((pts) => flat(pts, green, .3));
  (data.water || []).forEach((pts) => flat(pts, blue, .35));
  const roadMat = std(dark ? 0x2b384a : 0xffffff, { roughness: 1 }), pathMat = std(dark ? 0x394557 : 0xf1e6cc, { roughness: 1 });
  (data.roads || []).forEach((r) => { for (let k = 1; k < r.p.length; k += 1) {
    const [x1, y1] = r.p[k - 1], [x2, y2] = r.p[k], len = Math.hypot(x2 - x1, y2 - y1); if (len < .5) continue;
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(len + r.w * .5, r.w), r.f ? pathMat : roadMat);
    seg.rotation.x = -Math.PI / 2; seg.rotation.z = Math.atan2(y2 - y1, x2 - x1); seg.position.set((x1 + x2) / 2, r.f ? .5 : .65, -(y1 + y2) / 2); seg.receiveShadow = true; scene.add(seg);
  } });
  // Binalar: üniversite binaları mavi; diğerleri yüksekliğe göre hafifçe tonlanmış açık gri. Kenar çizgileri hatları belirginleştirir.
  const uniMat = std(0x4263eb, { roughness: .55 }), hot = std(0xf59f00, { roughness: .5, emissive: 0x5a3a00 });
  const tones = (dark ? [0x4b5a70, 0x56667d, 0x62738b] : [0xdfe4ea, 0xd3d9e0, 0xc6cdd6]).map((c) => std(c));
  const edgeMat = new THREE.LineBasicMaterial({ color: dark ? 0x1b2533 : 0x8794a3, transparent: true, opacity: .45 });
  const buildings = [];
  (data.buildings || []).forEach((b) => {
    let geo; try { geo = new THREE.ExtrudeGeometry(shape(b.p), { depth: b.h, bevelEnabled: false }); } catch { return; }
    const base = b.u ? uniMat : tones[b.h > 24 ? 2 : b.h > 12 ? 1 : 0];
    const mesh = new THREE.Mesh(geo, base);
    mesh.rotation.x = -Math.PI / 2; mesh.castShadow = true; mesh.receiveShadow = true;
    const cx = b.p.reduce((a, q) => a + q[0], 0) / b.p.length, cy = b.p.reduce((a, q) => a + q[1], 0) / b.p.length;
    mesh.userData = { name: b.n, base, h: b.h, delay: Math.hypot(cx, cy) / R * 900 };
    mesh.scale.z = .001;
    if (b.u || b.h > 14) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edgeMat));
    scene.add(mesh); buildings.push(mesh);
  });
  // Kampüs işareti: yerde nabız gibi büyüyen halka + süzülen iğne.
  const pin = new THREE.Mesh(new THREE.ConeGeometry(10, 30, 20), std(0xe03131, { emissive: 0x4a0d0d })); pin.rotation.x = Math.PI; scene.add(pin);
  const ring = new THREE.Mesh(new THREE.RingGeometry(14, 18, 48), new THREE.MeshBasicMaterial({ color: 0xe03131, transparent: true, opacity: .7, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 1.2; scene.add(ring);
  // Kamera: hedef noktası çevresinde yörünge (theta, phi, dist) + kaydırma (target).
  const target = new THREE.Vector3(0, 0, 0), view = { theta: -.9, phi: .35, dist: R * 3.4 }, goal = { theta: -.55, phi: 1.02, dist: R * 1.75 };
  const place = () => { camera.position.set(target.x + view.dist * Math.sin(view.phi) * Math.sin(view.theta), view.dist * Math.cos(view.phi), target.z + view.dist * Math.sin(view.phi) * Math.cos(view.theta)); camera.lookAt(target); };
  let drag = null, raf = 0, idle = true, last = null, fly = null, frameExtra = null; const started = performance.now(), calm = calmMotion();
  const size = () => { const w = host.clientWidth, h = host.clientHeight || 460; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); };
  const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  const frame = (now) => {
    raf = 0;
    if (!host.isConnected) { renderer.dispose(); return; }
    const t = now - started, intro = calm ? 1 : ease(t / 2200);
    if (idle) {
      // Giriş: kamera yukarıdan süzülür; sonra yavaşça döner.
      view.phi = .35 + (goal.phi - .35) * intro; view.dist = R * 3.4 + (goal.dist - R * 3.4) * intro;
      view.theta = -.9 + (goal.theta + .9) * intro + (calm ? 0 : Math.max(0, t - 2200) * .00006);
    }
    buildings.forEach((b) => { if (b.scale.z < 1) b.scale.z = calm ? 1 : Math.max(.001, ease((t - b.userData.delay) / 900)); });
    pin.position.y = 62 + Math.sin(now / 420) * 5;
    const pulse = (now / 1600) % 1; ring.scale.setScalar(1 + pulse * 2.2); ring.material.opacity = .7 * (1 - pulse);
    place(); frameExtra?.(now); if (fly) place(); renderer.render(scene, camera);
    if (!host.hidden) raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  // Seçilen yer: renkli iğne + yerde halka + adını taşıyan etiket; kamera oraya yumuşakça uçar.
  const spotPin = new THREE.Mesh(new THREE.ConeGeometry(8, 24, 20), std(0xe8590c, { emissive: 0x3a1500 })); spotPin.rotation.x = Math.PI; spotPin.visible = false; scene.add(spotPin);
  const spotRing = new THREE.Mesh(new THREE.RingGeometry(10, 13, 48), new THREE.MeshBasicMaterial({ color: 0xe8590c, transparent: true, opacity: .8, side: THREE.DoubleSide }));
  spotRing.rotation.x = -Math.PI / 2; spotRing.position.y = 1.4; spotRing.visible = false; scene.add(spotRing);
  const spotLabel = document.createElement("div"); spotLabel.className = "campus-3d-spot"; spotLabel.hidden = true; host.appendChild(spotLabel);
  const kx = 111320 * Math.cos(data.center.lat * Math.PI / 180);
  // Yol ağı: sahnedeki yol çizgilerinin köşe noktaları düğüm, ardışık noktalar kenar. Kampüsten seçilen yere en kısa
  // yol bu ağ üzerinde bulunur (Dijkstra) ve sokakları izleyen mavi şerit olarak çizilir.
  const nodes = new Map(), nodeOf = (q) => { const k = q[0] + "," + q[1]; let n = nodes.get(k); if (!n) { n = { x: q[0], y: q[1], to: [] }; nodes.set(k, n); } return n; };
  (data.roads || []).forEach((r) => { for (let k = 1; k < r.p.length; k += 1) { const a = nodeOf(r.p[k - 1]), b = nodeOf(r.p[k]), d = Math.hypot(a.x - b.x, a.y - b.y); if (d > 0) { a.to.push([b, d]); b.to.push([a, d]); } } });
  const nearest = (x, y) => { let best = null, bd = Infinity; nodes.forEach((n) => { const d = (n.x - x) ** 2 + (n.y - y) ** 2; if (d < bd) { bd = d; best = n; } }); return best; };
  const shortest = (from, to) => {
    if (!from || !to) return null;
    const dist = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]], done = new Set();
    const push = (item) => { heap.push(item); let i = heap.length - 1; while (i > 0) { const up = (i - 1) >> 1; if (heap[up][0] <= heap[i][0]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [d, n] = pop(); if (done.has(n)) continue; done.add(n);
      if (n === to) { const path = [n]; let c = n; while (prev.has(c)) { c = prev.get(c); path.push(c); } return path.reverse(); }
      n.to.forEach(([m, w]) => { const nd = d + w; if (nd < (dist.get(m) ?? Infinity)) { dist.set(m, nd); prev.set(m, n); push([nd, m]); } });
    }
    return null;
  };
  const routeMat = new THREE.MeshBasicMaterial({ color: 0x2f7cf6 }), routeEdge = new THREE.MeshBasicMaterial({ color: 0xffffff });
  let route = null;  // { group, parts: [{mesh, a, b}], total, at }
  const drawRoute = (pts) => {
    if (route) { scene.remove(route.group); route.group.traverse((o) => o.geometry?.dispose()); }
    const group = new THREE.Group(), parts = []; let total = 0;
    for (let k = 1; k < pts.length; k += 1) {
      const [x1, y1] = pts[k - 1], [x2, y2] = pts[k], len = Math.hypot(x2 - x1, y2 - y1); if (len < .2) continue;
      [[routeEdge, 11.5, 1.5], [routeMat, 8, 1.7]].forEach(([mat, w, y]) => {
        const seg = new THREE.Mesh(new THREE.PlaneGeometry(len, w), mat); seg.rotation.x = -Math.PI / 2; seg.rotation.z = Math.atan2(y2 - y1, x2 - x1);
        seg.position.set((x1 + x2) / 2, y, -(y1 + y2) / 2); seg.visible = false; group.add(seg); parts.push({ mesh: seg, a: total });
        const joint = new THREE.Mesh(new THREE.CircleGeometry(w / 2, 20), mat); joint.rotation.x = -Math.PI / 2; joint.position.set(x2, y, -y2); joint.visible = false; group.add(joint); parts.push({ mesh: joint, a: total + len });
      });
      total += len;
    }
    scene.add(group); route = { group, parts, total, at: performance.now() };
    return total;
  };
  host._focus = (spot) => {
    host._pending = null;
    const x = (spot.lon - data.center.lon) * kx, z = -(spot.lat - data.center.lat) * 111320;
    // Rota: kampüs → seçilen yer. Yol ağında bağlantı yoksa (ya da yer sahnenin dışındaysa) düz çizgiyle tamamlanır.
    const path = shortest(nearest(0, 0), nearest(x, -z));
    const pts = [[0, 0], ...(path || []).map((n) => [n.x, n.y]), [x, -z]];
    const meters = drawRoute(pts), walk = Math.max(1, Math.round(meters / 80));
    spot = { ...spot, note: `yürüyerek yaklaşık ${meters >= 950 ? (meters / 1000).toFixed(1).replace(".", ",") + " km" : Math.round(meters / 10) * 10 + " m"} · ${walk} dk` };
    const span = Math.hypot(x, z);
    spotPin.material.color.set(spot.color); spotRing.material.color.set(spot.color);
    spotPin.position.set(x, 46, z); spotRing.position.set(x, 1.4, z); spotPin.visible = spotRing.visible = true;
    spotLabel.innerHTML = `<b>${esc(spot.name)}</b>${spot.note ? `<small>${esc(spot.note)}</small>` : ""}`;
    spotLabel.style.setProperty("--c", spot.color); spotLabel.hidden = false;
    idle = false;
    // Kamera rotanın tamamını görecek şekilde iki ucun ortasına uçar.
    fly = { at: performance.now(), from: { x: target.x, z: target.z, dist: view.dist, phi: view.phi }, to: { x: x / 2, z: z / 2, dist: Math.max(300, Math.min(R * 2.2, span * 1.9)), phi: .8 } };
    kick();
  };
  frameExtra = (now) => {
    if (fly) {
      const k = calm ? 1 : ease((now - fly.at) / 1100);
      target.x = fly.from.x + (fly.to.x - fly.from.x) * k; target.z = fly.from.z + (fly.to.z - fly.from.z) * k;
      view.dist = fly.from.dist + (fly.to.dist - fly.from.dist) * k; view.phi = fly.from.phi + (fly.to.phi - fly.from.phi) * k;
      if (k >= 1) fly = null;
    }
    if (route) {
      // Şerit kampüsten yere doğru uzar (yaklaşık 1,8 sn).
      const shown = calm ? route.total : route.total * ease((now - route.at) / 1800);
      route.parts.forEach((part) => { part.mesh.visible = part.a <= shown; });
    }
    if (spotPin.visible) {
      spotPin.position.y = 46 + Math.sin(now / 360) * 4;
      const pulse = (now / 1300) % 1; spotRing.scale.setScalar(1 + pulse * 2); spotRing.material.opacity = .8 * (1 - pulse);
      const v = new THREE.Vector3(spotPin.position.x, 66, spotPin.position.z).project(camera);
      spotLabel.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * host.clientWidth}px, ${((1 - v.y) / 2) * host.clientHeight}px)`;
      spotLabel.style.opacity = v.z < 1 ? "1" : "0";
    }
  };
  if (host._pending) host._focus(host._pending);
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 2 }; idle = false; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointerup = () => { drag = null; };
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), tip = $("[data-3d-tip]", host), TIP = tip.textContent;
  canvas.onpointermove = (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.pan) { const k = view.dist / 700, c = Math.cos(view.theta), sn = Math.sin(view.theta); target.x = Math.max(-R, Math.min(R, target.x - (dx * c + dy * sn) * k)); target.z = Math.max(-R, Math.min(R, target.z - (dy * c - dx * sn) * k)); }
      else { view.theta -= dx * .006; view.phi = Math.min(1.5, Math.max(.15, view.phi - dy * .005)); }
      drag.x = e.clientX; drag.y = e.clientY; return;
    }
    const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(buildings, false)[0]?.object || null;
    if (hit !== last) { if (last) last.material = last.userData.base; if (hit) hit.material = hot; last = hit;
      tip.textContent = hit ? `${hit.userData.name || "Adsız bina"} · yaklaşık ${Math.round(hit.userData.h)} m` : TIP; }
  };
  canvas.onwheel = (e) => { e.preventDefault(); idle = false; view.dist = Math.min(R * 3.6, Math.max(90, view.dist * (1 + Math.sign(e.deltaY) * .09))); };
  new ResizeObserver(() => { size(); kick(); }).observe(host);
  host._kick = kick; size(); kick();
}
// Listeden seçilen yer (kafe, eczane, AVM…) 3B haritada gösterilir: kamera oraya uçar, üstünde adıyla bir iğne belirir.
function showPlaceIn3d(row) {
  const [lat, lon] = row.dataset.place.split(",").map(Number), wrap = $(".campus-view");
  if (!wrap || !S.uni || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const box = $("[data-campus-3d]", wrap), spot = { lat, lon, name: row.dataset.placeName || "", note: row.dataset.placeNote || "", color: row.dataset.placeColor || "#e8590c" };
  closeModal();
  $$("[data-campus-view]", wrap).forEach((b) => b.classList.toggle("on", b.dataset.campusView === "3d"));
  $("geo-map", wrap).hidden = true; box.hidden = false;
  box._pending = spot;  // sahne henüz yükleniyorsa hazır olunca uygulanır
  mountCampus3d(box, S.uni.id); box._focus?.(spot); box._kick?.();
  wrap.scrollIntoView({ behavior: calmMotion() ? "auto" : "smooth", block: "center" });
}
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-place]")) { e.preventDefault(); showPlaceIn3d(e.target); }
});
document.addEventListener("click", (e) => {
  const spot = e.target.closest("[data-place]");
  if (spot && !e.target.closest(".place-ext")) { showPlaceIn3d(spot); return; }
  const open = e.target.closest("[data-campus-open]");
  if (open) { openCampusCard(open.dataset.campusOpen); return; }
  const tab = e.target.closest("[data-campus-view]");
  if (tab) {
    const wrap = tab.closest(".campus-view"), three = tab.dataset.campusView === "3d", box = $("[data-campus-3d]", wrap);
    $$("[data-campus-view]", wrap).forEach((b) => b.classList.toggle("on", b === tab));
    const flat = $("geo-map", wrap); if (flat) flat.hidden = three; box.hidden = !three;
    if (!three) flat?._kick?.();
    if (three && S.uni) { mountCampus3d(box, S.uni.id); box._kick?.(); }
  }
});
// Arama canlandırması (Konu bul, Danışman bul, hakem): ortadaki sorgudan kaynaklara uzanan ağ. Kaynak düğümleri sırayla
// yanar, sorgudan onlara sinyal gider; üstüne gelinen düğüm öne çıkar. "Hareketi azalt" ayarında durağan kalır.
const SCAN_SOURCES = { topic: ["OpenAlex", "Crossref", "Semantic Scholar", "TR Dizin", "OpenAIRE"], advisor: ["OpenAlex", "YÖK Akademik", "Tez Merkezi", "TR Dizin"], reviewer: ["OpenAlex", "YÖK Akademik", "Crossref"],
  literature: ["OpenAlex", "Crossref", "Semantic Scholar", "TR Dizin", "OpenAIRE", "Tez Merkezi"] };
function scanAnim(kind, query, text) {
  const names = SCAN_SOURCES[kind] || SCAN_SOURCES.topic, n = names.length, cx = 300, cy = 120;
  const nodes = names.map((name, i) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return { name, i, x: cx + Math.cos(a) * 210, y: cy + Math.sin(a) * 82 }; });
  const label = text || (kind === "topic" ? "Akademik kaynaklar taranıyor…" : "Konuda yayın yapanlar taranıyor…");
  return `<div class="scan" role="status" aria-live="polite" style="--n:${n}"><svg viewBox="0 0 600 240" aria-hidden="true">
    <g class="scan-rings"><ellipse cx="${cx}" cy="${cy}" rx="210" ry="82"/><ellipse cx="${cx}" cy="${cy}" rx="130" ry="50"/></g>
    ${nodes.map((d) => `<g class="scan-link" style="--i:${d.i}"><line x1="${cx}" y1="${cy}" x2="${d.x.toFixed(1)}" y2="${d.y.toFixed(1)}"/><circle r="4"><animateMotion dur="1.6s" begin="${(d.i * .45).toFixed(2)}s" repeatCount="indefinite" path="M${cx} ${cy}L${d.x.toFixed(1)} ${d.y.toFixed(1)}"/></circle></g>`).join("")}
    ${nodes.map((d) => `<g class="scan-node" style="--i:${d.i}" transform="translate(${d.x.toFixed(1)} ${d.y.toFixed(1)})"><circle class="scan-halo" r="17"/><circle class="scan-dot" r="9"/><text y="${d.y < cy ? -24 : 34}" text-anchor="middle">${esc(d.name)}</text></g>`).join("")}
    <g class="scan-core" transform="translate(${cx} ${cy})"><circle class="scan-pulse" r="30"/><circle class="scan-pulse p2" r="30"/><circle class="scan-center" r="27"/><circle class="scan-lens" cx="-3" cy="-3" r="9"/><line class="scan-lens" x1="4" y1="4" x2="11" y2="11"/></g>
  </svg><div class="scan-text"><b>${esc(label)}</b>${query ? `<small>“${esc(String(query).slice(0, 90))}”</small>` : ""}</div></div>`;
}
function linkPreviewCard(link) {
  const url = safeUrl(link.url);
  return `<article class="lp" data-lp-url="${esc(url)}"><header><span class="lp-ic">${icon(/\.pdf(\?|$)/i.test(url) ? "file" : "globe")}</span><div><b>${esc(cleanPageTitle(link.title, "Resmî sayfa"))}</b></div>
    <a class="icon-btn" href="${esc(url)}" target="_blank" rel="noopener" title="Sayfayı aç" aria-label="Sayfayı aç">${icon("external")}</a></header>
    <div class="lp-body"><span class="sk-line"></span><span class="sk-line short"></span></div></article>`;
}
function linkPreviewBody(p) {
  const secs = (p.sections || []).filter((s) => s.items?.length).slice(0, 3);
  const item = (x) => safeUrl(x.url) ? `<li><a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${esc(x.text)}</a></li>` : `<li>${esc(x.text)}</li>`;
  const body = `${p.description ? `<p class="lp-desc">${esc(p.description)}</p>` : ""}${(p.paragraphs || []).slice(0, p.description ? 1 : 2).map((x) => `<p>${esc(x)}</p>`).join("")}
    ${secs.map((s) => `<div class="lp-sec">${s.heading ? `<h5>${esc(s.heading)}</h5>` : ""}<ul>${s.items.slice(0, 6).map(item).join("")}</ul>${s.items.length > 6 ? `<small>+${s.items.length - 6} madde</small>` : ""}</div>`).join("")}`;
  return body.trim() || `<p class="faint">Bu sayfada okunabilir metin bulunamadı; sayfayı açarak inceleyebilirsin.</p>`;
}
document.addEventListener("click", (e) => { const c = e.target.closest(".sv-card"); if (c && !e.target.closest("a")) c.classList.toggle("open"); });
// Önizlemeler görünür oldukça, en fazla üç paralel istekle yüklenir (sonuçlar sunucuda 14 gün saklanır)
function mountLinkPreviews(root, d) {
  const cards = $$(".lp[data-lp-url]:not([data-lp-state])", root);
  if (!cards.length) return;
  let active = 0; const queue = [];
  const pump = () => {
    while (active < 3 && queue.length) {
      const card = queue.shift(); active++;
      api(`/api/universities/${encodeURIComponent(d.id)}/student/preview?url=${encodeURIComponent(card.dataset.lpUrl)}`, { quiet: true })
        .then((p) => {
          const b = $(".lp-body", card); if (!b) return;
          if (p.title && !/^(home|anasayfa)$/i.test(p.title)) $("header b", card).textContent = cleanPageTitle(p.title);
          b.innerHTML = linkPreviewBody(p); card.dataset.lpState = "done";
          if (!calmMotion()) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
        })
        .catch((e) => { const b = $(".lp-body", card); if (b) b.innerHTML = `<p class="faint">${esc(e.message || "Önizleme alınamadı.")}</p>`; card.dataset.lpState = "error"; })
        .finally(() => { active--; pump(); });
    }
  };
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    io.unobserve(en.target); en.target.dataset.lpState = "queued"; queue.push(en.target); pump();
  }), { rootMargin: "200px" });
  cards.forEach((c) => io.observe(c));
}
async function loadStudentSection(details, d, refresh = false) {
  if (S.uni !== d || !details.isConnected) return;
  studentState(d);
  const section = details.dataset.studentSection, faculty = details.dataset.faculty || "", department = details.dataset.department || "";
  const key = JSON.stringify([section, faculty, department]), box = $(":scope > .student-content", details);
  if (section === "courses" && d.studentResults.has(key) && d.studentResults.get(key).collection_version !== 6) d.studentResults.delete(key);
  if (section === "courses" && department && !d.studentResults.has(key) && !d.studentPending.has(key)) {
    // Arka plan bölümü sitedeki adıyla taramış olabilir (YÖK adından biraz farklı): aynı sonuç kullanılır.
    const site = d.studentSiteNames?.get(JSON.stringify([faculty, nameKey(department)]));
    const alt = site && site !== department ? JSON.stringify([section, faculty, site]) : "";
    if (alt && d.studentResults.has(alt)) d.studentResults.set(key, d.studentResults.get(alt));
    else if (alt && d.studentPending.has(alt)) { d.studentPending.set(key, d.studentPending.get(alt)); if (d.studentBackground?.has(alt)) d.studentBackground.add(key); }
  }
  const opts = details._svOpts || {};
  const draw = (data) => {
    if (S.uni !== d || !details.isConnected) return;
    updateStudentContent(details, () => {
      box.innerHTML = studentSectionResult(data, section);
    });
    $("[data-student-refresh]", box).onclick = () => loadStudentSection(details, d, true);
    mountLinkPreviews(box, d);
    bindCourseDetails(box, d);
    loadProgramProfile(box, d);
    $$("[data-sv-rows-q]", box).forEach((input) => input.oninput = () => {
      const q = fold(input.value);
      $$(".sv-rows li", input.closest(".sv-group")).forEach((li) => { li.hidden = Boolean(q) && !li.dataset.q.includes(q); });
    });
  };
  if (d.studentResults.has(key) && !refresh && !d.studentPending.has(key)) {
    // Hazır sonuç (önbellek, veri seti, arka plan) da her açılışta iskeletten uçarak yerleşir; sonra tam çizilir.
    const data = d.studentResults.get(key);
    if (data.groups?.[section]?.items?.length && !opts.instant) {
      box.innerHTML = studentSkeleton(section);
      await fillStudentSkeleton(details, box, data, section, d);
    }
    draw(data);
    return;
  }
  if (d.studentResults.has(key)) draw(d.studentResults.get(key));
  else box.innerHTML = studentSkeleton(section);  // sonucun iskeleti hemen; veri geldikçe dolar
  if (section === "campus") {
    // Harita, sayfa taramasını beklemeden hemen gelir (ayrı ve hızlı istek); tarama bitince sonuçlar altına eklenir.
    const early = (m) => { if (!m || S.uni !== d || !box.isConnected || $(".campus-view", box)) return; box.insertAdjacentHTML("beforeend", `<div data-campus-early>${campusMapHtml(m)}</div>`); $(".sk-cards", box)?.remove(); hydrateIcons(box); };
    if (d.campusMap) early(d.campusMap);
    else api(`/api/universities/${encodeURIComponent(d.id)}/campus-map`, { quiet: true }).then((m) => { d.campusMap = m; early(m); }).catch(() => {});
  }
  $("[data-student-refresh]", box)?.setAttribute("disabled", "");
  if (!$(".student-loading", box)) box.insertAdjacentHTML("afterbegin", `<div class="loading-line student-loading" role="status"><span class="spinner"></span>${esc(department || STUDENT_SECTIONS.find(([id]) => id === section)?.[1] || "Seçilen bilgiler")} alınıyor…</div>`);
  d.studentClicks = (d.studentClicks || 0) + 1;  // arka plan hazırlığı bu sürerken bekler
  let pending = d.studentPending.get(key);
  if (pending && d.studentBackground?.has(key)) {
    // Arka planda sürüyor: aynı istek önceliksiz gitmişti; tıklanınca öne alınır (sunucu aynı taramaya bağlanır).
    d.studentBackground.delete(key);
    pending = null;
  }
  if (!pending) {
    const query = new URLSearchParams({ section });
    if (faculty) query.set("faculty", faculty);
    if (department) query.set("department", department);
    if (section === "courses" && department) Object.entries(unitUrls(d, faculty, department)).forEach(([k, v]) => query.set(k, v));
    if (refresh) query.set("refresh", "1");
    pending = api(`/api/universities/${encodeURIComponent(d.id)}/student?${query}`, { quiet: true, signal: opts.signal });
    d.studentPending.set(key, pending);
  }
  // Beklerken sunucudaki süren toplamanın bulduğu maddeler iskeletteki yerlerine yerleşir (ağa yeni istek atılmaz).
  let live = true, shown = 0;
  const poll = async () => {
    while (live && S.uni === d && details.isConnected) {
      await new Promise((r) => setTimeout(r, 600));
      if (!live) break;
      const query = new URLSearchParams({ section, faculty, department });
      const p = await api(`/api/universities/${encodeURIComponent(d.id)}/student/progress?${query}`, { quiet: true }).catch(() => null);
      if (!live || !p?.partial) continue;
      const count = p.groups?.[section]?.items?.length || 0;
      if (count > shown) { fillStudentSkeleton(details, box, p, section, d); shown = count; }
    }
  };
  poll();
  try {
    const data = await pending; live = false; d.studentResults.set(key, data);
    if (S.uni === d && details.isConnected && (data.groups?.[section]?.items?.length || 0) > shown && !$(".student-section-meta", box)) await fillStudentSkeleton(details, box, data, section, d);
    draw(data);
  }
  catch (error) {
    live = false;
    if (S.uni !== d || !details.isConnected || error.name === "AbortError") return;
    if (d.studentResults.has(key)) draw(d.studentResults.get(key)); else box.innerHTML = "";
    box.insertAdjacentHTML("afterbegin", `<div class="notice warn"><div>${esc(error.message)} <button class="link" data-student-retry type="button">Tekrar dene</button></div></div>`);
    $("[data-student-retry]", box).onclick = () => loadStudentSection(details, d, true);
  } finally { d.studentClicks -= 1; if (d.studentPending.get(key) === pending) d.studentPending.delete(key); }
}
// YÖK'e yalnız tıklanan fakülte için gidilir. Diğer fakültelerin bölümleri (ve bağlantıları) arka planda
// üniversitenin kendi sitesinden okunur: fakülte yapısı bir kez öğrenilir, kalanlar aynı tariften üç paralel
// istekle gelir. YÖK'e arka planda istek atılmaz.
// background: ön yükleme (arama motoruna gidilmez); başarısız olursa önbellekten düşer, tıklamada aramalı yeniden istenir.
function siteDepartments(d, facultyRaw, background = false) {
  d.studentSiteDeps ||= new Map();
  let pending = d.studentSiteDeps.get(facultyRaw);
  if (!pending) {
    pending = api(`/api/universities/${encodeURIComponent(d.id)}/site-departments?faculty=${encodeURIComponent(facultyRaw)}${background ? "&background=true" : ""}`, { quiet: true });
    pending.catch(() => { if (d.studentSiteDeps.get(facultyRaw) === pending) d.studentSiteDeps.delete(facultyRaw); });
    d.studentSiteDeps.set(facultyRaw, pending);
  }
  return pending;
}
// Bölüm ve fakülte sitelerinin adresi (kurumun menüsünden): tarif bunlara göre göreli yol olarak uygulanır.
function rememberUnitUrls(d, facultyRaw, data) {
  d.studentUnitUrls ||= new Map(); d.studentFacUrls ||= new Map(); d.studentSiteNames ||= new Map();
  if (data?.faculty_url) d.studentFacUrls.set(facultyRaw, data.faculty_url);
  (data?.departments || []).forEach((dep) => {
    const k = JSON.stringify([facultyRaw, nameKey(dep.name)]);
    if (dep.url) d.studentUnitUrls.set(k, dep.url);
    if (!d.studentSiteNames.has(k)) d.studentSiteNames.set(k, dep.name);
  });
}
function unitUrls(d, facultyRaw, department) {
  const out = {};
  const dep = d.studentUnitUrls?.get(JSON.stringify([facultyRaw, nameKey(department)]));
  const fac = d.studentFacUrls?.get(facultyRaw);
  if (dep) out.dept_url = dep;
  if (fac) out.faculty_url = fac;
  return out;
}
// Bölüm kadrosu: yalnız o bölüm (YÖK bölüm süzgeci, çoğunlukla tek küçük istek); aynı bölüm için tek istek.
function departmentStaff(d, facultyRaw, depName, background = false, refresh = false) {
  d.studentStaffPending ||= new Map();
  const key = JSON.stringify([facultyRaw, depName]);
  let pending = refresh ? null : d.studentStaffPending.get(key);
  if (!pending) {
    pending = api(`/api/universities/${encodeURIComponent(d.id)}/department-staff?${new URLSearchParams({ faculty: facultyRaw, department: depName, background: background ? "true" : "false", refresh: refresh ? "true" : "false" })}`, { quiet: true });
    pending.catch(() => { if (d.studentStaffPending.get(key) === pending) d.studentStaffPending.delete(key); });
    d.studentStaffPending.set(key, pending);
  }
  return pending;
}
// "Akademik kadro" açılınca: bölümün kadrosu (genelde önceden hazır); YÖK'ten gelmezse bölüm sitesi.
async function studentStaffBox(host, data, facultyRaw, dep, d, refresh = false) {
  if (data.staff_error && !data.people) { siteStaff(host, dep, d); return; }
  let people = data.people && !refresh ? data.people.filter((p) => nameKey(p.department) === nameKey(dep.key)) : null;
  if (!people) {
    host.innerHTML = '<div class="loading-line" role="status"><span class="spinner"></span>Bölümün akademik kadrosu alınıyor…</div>';
    let notice = "";
    try { const r = await departmentStaff(d, facultyRaw, dep.name, false, refresh); people = r.people; notice = r.notice || ""; }
    catch { if (host.isConnected) siteStaff(host, dep, d); return; }
    if (!host.isConnected) return;
    renderStudentStaff(host, people, d);
    if (notice) host.insertAdjacentHTML("afterbegin", `<div class="notice"><div>${esc(notice)}</div></div>`);
  } else renderStudentStaff(host, people, d);
  host.insertAdjacentHTML("beforeend", `<div class="student-section-meta"><span>Kadro 6 ay saklanır</span><button class="btn sm" type="button" data-staff-reload>${icon("refresh")}Kadroyu yenile</button></div>`);
  $("[data-staff-reload]", host).onclick = () => { if (data.people) data.people = null; studentStaffBox(host, data, facultyRaw, dep, d, true); };
  addSitePhotos(host, people, facultyRaw, dep.name, d);
}
// YÖK kadrosu alınamadığında bölümün kendi sayfasından kadro (ad, unvan, profil fotoğrafı); YÖK'e istek atmaz.
async function siteStaff(box, dep, d) {
  const fail = `<div class="notice warn"><div>Kadro YÖK Akademik'ten şu an alınamadı${dep.url ? ", bölüm sayfasında da kadro listesi bulunamadı" : ""}. Bölüm ve ders içeriği etkilenmez.</div></div>`;
  if (!dep.url) { box.innerHTML = fail; return; }
  box.innerHTML = '<div class="loading-line" role="status"><span class="spinner"></span>Kadro bölümün sitesinden okunuyor…</div>';
  try {
    const data = await api("/api/directory/staff", { method: "POST", body: JSON.stringify({ url: dep.url }), quiet: true });
    if (!box.isConnected) return;
    if (!data.items?.length) { box.innerHTML = fail; return; }
    renderStudentStaff(box, data.items.map((p) => ({ ...p, site_url: p.url })), d);
    box.insertAdjacentHTML("afterbegin", `<p class="student-hint">YÖK'e ulaşılamadığı için kadro bölümün sitesinden gösteriliyor.</p>`);
  } catch { if (box.isConnected) box.innerHTML = fail; }
}
// Sonucun iskeleti: ders içeriğinde müfredat kartı ve dönem kartları, diğer başlıklarda bilgi kartları (gri, parlayan).
function studentSkeleton(section) {
  const bar = (w = "") => `<span class="sk-line${w}"></span>`;
  if (section === "courses") return `<div class="student-catalog sk-catalog"><p class="student-hint">Müfredat hazırlanıyor…</p>${
    Array.from({ length: 8 }, (_, i) => `<div class="student-term sk-term"><b>${i + 1}. dönem</b>${bar(" short")}</div>`).join("")}</div>`;
  return `<div class="sk-cards">${Array.from({ length: 3 }, () => `<div class="sk-card">${bar()}${bar(" short")}${bar()}</div>`).join("")}</div>`;
}
// Bulunan maddeler iskeletteki yerlerine tek tek, dışarıdan sıçrayarak oturur.
async function fillStudentSkeleton(details, box, data, section, d) {
  const tmp = document.createElement("div");
  tmp.innerHTML = studentSectionResult(data, section);
  if (section === "courses") {
    const terms = $$(".student-term", tmp), catalog = $(".sk-catalog", box);
    if (!catalog || !terms.length) return;
    const hint = $(".student-hint", tmp);
    if (hint) $(".student-hint", catalog).textContent = hint.textContent;
    for (const term of terms) {
      const label = fold($("summary b", term)?.textContent || "");
      const placed = $$(".student-term:not(.sk-term)", catalog).find((t) => fold($("summary b", t)?.textContent || "") === label);
      if (placed) {  // dönem önceden kondu, yeni dersler geldi: yerinde güncellenir (açık/kapalı durumu korunur)
        if (term.innerHTML.length > placed.innerHTML.length) updateStudentContent(details, () => { term.open = placed.open; placed.replaceWith(term); });
        continue;
      }
      const slot = $$(".sk-term", catalog).find((t) => fold($("b", t).textContent) === label) || $(".sk-term", catalog);
      updateStudentContent(details, () => { if (slot) slot.replaceWith(term); else catalog.append(term); });
      uiMotion(term,[{opacity:.2,transform:"translateY(6px)"},{opacity:1,transform:"none"}],290);
    }
    bindCourseDetails(box, d);
    return;
  }
  const items = $$(".sv-group, .sv-item", tmp), host = $(".sk-cards", box);
  if (!host) return;
  updateStudentContent(details, () => { host.classList.remove("sk-cards"); host.innerHTML = ""; items.forEach((el) => host.append(el)); });
  await Promise.all(items.map((el, i) => new Promise((done) => setTimeout(() => flyIn(el, i % 2 ? 1 : -1).then(done), i * 110))));
}
// YÖK kadrosuna fotoğraf: kişinin fakülte/bölüm sayfasındaki kartından, ad eşleşmesiyle (YÖK'e istek atmaz).
async function addSitePhotos(box, people, faculty, department, d) {
  if (!people.length || people.every((p) => p.photo)) return;
  try {
    const r = await api(`/api/universities/${encodeURIComponent(d.id)}/site-photos?${new URLSearchParams({ faculty, department })}`, { quiet: true });
    const site = Object.entries(r.photos || {}).map(([name, photo]) => ({ key: nameKey(name), photo, url: r.urls?.[name] || "" }));
    if (!site.length || !box.isConnected) return;
    $$(".student-person", box).forEach((card, i) => {
      const person = people[i], hit = person && !person.photo && site.find((s) => s.key === nameKey(person.name));
      const img = hit && safeImg(hit.photo);
      if (!img) return;
      const av = $(".av", card);
      if (!av || $("img", av)) return;
      av.insertAdjacentHTML("beforeend", `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">`);
      flyIn(av, 0);
    });
  } catch { /* fotoğraf yoksa baş harfler kalır */ }
}
// Ad karşılaştırma anahtarı: unvanlar atılır, harf/aksan duyarsız, kelime sırası önemsiz.
const nameKey = (name) => fold(name || "").replace(/\b(prof|doc|dr|ogr|uyesi|gor|ars|arastirma|gorevlisi|ogretim|yrd|uzm)\b/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
function renderStudentStaff(box, people, d) {
  box.innerHTML = `<div class="student-staff">${people.map((person) => {
    const saved = existingChat({ name: person.name, university: d.data.name });
    const source = safeUrl(person.site_url || person.url);
    return `<article class="student-person">${avatar(person.name, person.photo)}<div><b>${esc(person.name)}</b><span>${esc(person.title || "")}</span></div><div class="student-person-links">${saved ? `<a class="source-link" href="#/profil/${esc(saved.id)}">Kayıtlı profil ${icon("chevron")}</a>` : ""}${source ? `<a class="source-link" href="${esc(source)}" target="_blank" rel="noopener">Kaynak ${icon("external")}</a>` : ""}</div></article>`;
  }).join("") || '<p class="student-missing">Bu bölümde kadro kaydı bulunamadı.</p>'}</div>`;
}
const UNI_AUDIENCES = ["overview", "academic", "student", "career", "candidate", "news"];
// "#/universite/<id>?v=student&a=P1:…&a=K1:C" ↔ { id, audience, answers: [[düğüm, değer], …] }
function uniHashState(hash = location.hash) {
  const [path, qs] = (hash || "#/").slice(1).split("?"), parts = path.split("/").filter(Boolean);
  if (parts[0] !== "universite" || !parts[1]) return null;
  const p = new URLSearchParams(qs || ""), v = p.get("v");
  const answers = p.getAll("a").map((x) => { const i = x.indexOf(":"); return i > 0 ? [x.slice(0, i), x.slice(i + 1)] : null; }).filter(Boolean);
  return { id: parts[1], audience: UNI_AUDIENCES.includes(v) ? v : "", answers };
}
function uniHash(id, audience, answers = []) {
  const p = new URLSearchParams();
  if (audience) p.set("v", audience);
  answers.forEach(([node, value]) => p.append("a", `${node}:${value}`));
  const qs = p.toString();
  return `#/universite/${id}${qs ? `?${qs}` : ""}`;
}
// Aynı üniversitede yalnız sorgu değişti (sekme ya da danışman adımı; Geri/İleri dahil): sayfa yeniden kurulmaz.
function syncUniversityFromHash() {
  const st = uniHashState(), d = S.uni;
  if (!st || !d || d.id !== st.id || !$(".audience-tabs")?.dataset.bound) return false;
  const audience = st.audience || d.audience || "overview";
  if (audience === "student" || audience === "career") (d.advAnswers ||= {})[audience] = st.answers;
  if (audience !== d.audience) setUniversityAudience(audience, { fromHash: true });
  else if (audience === "student" || audience === "career") advisorSync(audience, st.answers);
  return true;
}
// Kart hareketi yalnızca sekme ve seçim değişiminde çalışır.
// Fotoğraf ve idari görev güncellemeleri hareketi yeniden başlatmaz.
const academicSlides = new WeakMap();
function slideAcademicCards(target = "all") {
  const cards = $$("#academicUniversity .miller > .col");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  cards.forEach((card, index) => {
    if (target === "colStaff" && card.id !== target) return;
    if (target === "colDep" && !index) return;
    academicSlides.get(card)?.cancel();
    academicSlides.delete(card);
    if (target === "stop" || reduced || !card.animate || !card.offsetWidth) return;
    if (target !== "all" && card.id !== target) return;
    const horizontal = index && card.offsetLeft > cards[index - 1].offsetLeft;
    const slide = card.animate([
      { opacity: 0, transform: horizontal ? "translateX(-38%) scale(.97)" : "translateY(-24px) scale(.98)",
        easing: "cubic-bezier(.2,.7,.28,1)" },
      { offset: .68, opacity: 1, transform: horizontal ? "translateX(6px)" : "translateY(4px)",
        easing: "cubic-bezier(.22,.61,.36,1)" },
      { opacity: 1, transform: "none" }
    ], { duration: 460, delay: target === "all" ? index * 115 : 75, fill: "backwards" });
    academicSlides.set(card, slide);
    slide.onfinish = () => {
      if (academicSlides.get(card) === slide) academicSlides.delete(card);
    };
  });
}

function setUniversityAudience(audience, { fromHash = false } = {}) {
  if (!S.uni) return;
  if (!UNI_AUDIENCES.includes(audience) || (!S.uni.data && !["student", "career", "academic"].includes(audience))) audience = S.uni.data ? "overview" : "academic";
  S.uni.audience = audience;
  const previous = $(".audience-tabs .active");
  if (!fromHash) {  // sekmeye basıldı: adres güncellenir, geçmişe girdi eklenmez (Geri, sekmeler arasında dolaşmaz)
    history.replaceState(null, "", uniHash(S.uni.id, audience, ["student", "career"].includes(audience) ? advisorAnswersFor(S.uni, audience) : []));
    lastRouteHash = location.hash;
  }
  $$("[data-audience]").forEach((button) => { const on = button.dataset.audience === audience; button.classList.toggle("active", on); button.setAttribute("aria-selected", String(on)); });
  $("#academicUniversity").hidden = audience !== "academic";
  $("#studentView").hidden = audience !== "student";
  if ($("#careerView")) $("#careerView").hidden = audience !== "career";
  if (audience === "career") renderCareerAdvisor();
  $("#universityOverview").hidden = audience !== "overview";
  $("#candidateView").hidden = audience !== "candidate";
  if ($("#uniNews")) $("#uniNews").hidden = audience !== "news";
  if (audience === "news" && !$("#uniNews").dataset.loaded) {
    $("#uniNews").dataset.loaded = "1";
    loadNews($("#uniNews > .card"), `/api/universities/${encodeURIComponent(S.uni.id)}/news`, "Üniversitenin sitesi");
  }
  $("#uniPatents").hidden = audience !== "overview";
  // Genel bilgiler: künye, altında patentler, onun altında AB projeleri ve Teknofest (ayrı sekme yok)
  if ($("#uniProjects")) { $("#uniProjects").hidden = audience !== "overview"; $("#uniTeknofest").hidden = audience !== "overview"; }
  ["#uniUrap", "#uniYok", "#uniCriteria", "#uniQuality"].forEach((id) => { if ($(id)) $(id).hidden = audience !== "overview"; });
  if (audience === "overview") {
    renderUniUrap(); renderUniYok(); renderUniCriteria(); renderUniQuality();
    renderUniPatents(); renderUniProjects();
    if (S.uni.data?.name) tfCard($("#uniTeknofest"), { uni: S.uni.data.name }, "Bu üniversitenin Teknofest'te finale kalan ve dereceye giren takımları. Satıra tıklayınca takım ayrıntısı açılır.");
  }
  if (audience === "overview") renderUniversityOverview();
  if (audience === "student") renderStudentAdvisor();
  if (audience === "candidate") renderCandidateView();
  const next = $(".audience-tabs .active");
  if (next) revealSection(next, previous, document.getElementById(next.getAttribute("aria-controls")));
  if (audience !== "academic") slideAcademicCards("stop");
  else if (previous !== next || fromHash) slideAcademicCards();

}

// Aday danışmanı: yıllara göre çizgi grafik (SVG, kütüphanesiz). invert: küçük değer iyidir (başarı sırası); iyi yön
// her grafikte yukarıdır. Her noktada değer yazılı; ekran okuyucu için tüm değerler aria-label'da.
function adayLine(points, { title, invert = false, digits = 0, num, note: given = "" }) {
  const pts = points.filter((p) => p.v != null);
  if (!pts.length) return "";
  const W = 320, H = 132, PX = 32, PT = 26, PB = 24, vals = pts.map((p) => p.v), lo = Math.min(...vals), span = Math.max(...vals) - lo || 1;
  const x = (i) => pts.length === 1 ? W / 2 : PX + i * (W - 2 * PX) / (pts.length - 1);
  const y = (v) => { const t = (v - lo) / span; return PT + (invert ? t : 1 - t) * (H - PT - PB); };
  const xy = pts.map((p, i) => [x(i).toFixed(1), y(p.v).toFixed(1)]);
  const first = pts[0], last = pts[pts.length - 1], d = last.v - first.v, better = invert ? d < 0 : d > 0;
  const note = given || (pts.length < 2 || !d ? "değişmedi" : invert
    ? `${first.year}'den bu yana ${num(Math.abs(d))} sıra ${d < 0 ? "yükseldi · zorlaştı" : "geriledi · kolaylaştı"}`
    : `${first.year}'den bu yana ${d > 0 ? "+" : "−"}${num(Math.abs(d), digits)} puan`);
  const area = xy.length > 1 ? `<path class="al-area" d="M${xy[0][0]},${H - PB} L${xy.map((p) => p.join(",")).join(" L")} L${xy[xy.length - 1][0]},${H - PB} Z"/>` : "";
  return `<figure class="aday-chart"><figcaption><b>${esc(title)}</b><span class="${!d ? "" : better ? "up" : "down"}">${esc(note)}</span></figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${title}: ${pts.map((p) => `${p.year} ${num(p.v, digits)}`).join(", ")}`)}">
      <line class="al-grid" x1="${PX - 12}" x2="${W - PX + 12}" y1="${H - PB}" y2="${H - PB}"/>${area}
      ${xy.length > 1 ? `<polyline class="al-line" points="${xy.map((p) => p.join(",")).join(" ")}"/>` : ""}
      ${pts.map((p, i) => `<circle class="al-dot${i === pts.length - 1 ? " last" : ""}" cx="${xy[i][0]}" cy="${xy[i][1]}" r="${i === pts.length - 1 ? 4.5 : 3.5}"/><text class="al-val" x="${xy[i][0]}" y="${xy[i][1] - 10}">${num(p.v, digits)}</text><text class="al-yr" x="${xy[i][0]}" y="${H - 6}">${p.year}</text>`).join("")}
    </svg></figure>`;
}
// Aday danışmanı: YÖK Atlas'tan programların taban puanı, başarı sırası, kontenjanı, puan türü, dili ve bursu.
// Üniversite başına tek istek; fakülteye göre gruplanır, arama ve puan türü süzgeci tarayıcıda çalışır.
async function renderCandidateView() {
  const d = S.uni, box = $("#candidateView");
  if (!d || !box) return;
  if (!d.atlas) {
    box.innerHTML = `<div class="card card-pad"><div class="loading-line" role="status"><span class="spinner"></span>YÖK Atlas'tan program bilgileri alınıyor…</div></div>`;
    try { d.atlas = await api(`/api/universities/${encodeURIComponent(d.id)}/atlas`, { quiet: true }); }
    catch { d.atlas = { programs: [], missing: true }; }
    if (S.uni !== d || !box.isConnected) return;
  }
  const all = d.atlas.programs || [];
  if (!all.length) {
    box.innerHTML = `<div class="card card-pad"><p class="student-missing">Bu üniversitenin program bilgileri YÖK Atlas'tan şu an alınamadı. <button class="link" type="button" data-atlas-retry>Tekrar dene</button></p></div>`;
    $("[data-atlas-retry]", box).onclick = () => { d.atlas = null; renderCandidateView(); };
    return;
  }
  const types = [...new Set(all.map((x) => x.score_type).filter(Boolean))].sort();
  const st = d.atlasFilter ||= { q: "", type: "", level: "", sort: "rank" };
  st.sort ||= "rank";
  const lisans = all.filter((x) => x.level === "Lisans"), cur = (x) => x.years?.[0] || {};
  const fills = all.map((x) => cur(x).quota && cur(x).placed != null ? cur(x).placed / cur(x).quota : null).filter((v) => v != null);
  const best = all.filter((x) => cur(x).rank != null).sort((a, b) => cur(a).rank - cur(b).rank)[0];
  const harder = all.filter((x) => x.years?.[0]?.rank != null && x.years?.[1]?.rank != null && x.years[0].rank < x.years[1].rank).length;
  const byType = types.map((t) => [t, all.filter((x) => x.score_type === t).length]);
  const stat = (v, label, sub = "") => `<div class="aday-stat"><b>${v}</b><span>${esc(label)}</span>${sub ? `<small>${sub}</small>` : ""}</div>`;
  const summary = `<div class="aday-stats">
    ${stat(fmtNum(lisans.length), "lisans programı", `${fmtNum(all.length - lisans.length)} ön lisans`)}
    ${stat(fmtNum(all.reduce((a, x) => a + (cur(x).quota ?? x.quota ?? 0), 0)), "toplam kontenjan")}
    ${stat(fills.length ? `%${Math.round(fills.reduce((a, v) => a + v, 0) / fills.length * 100)}` : "—", "ortalama doluluk", `${fills.filter((v) => v < 1).length} program boş kontenjanlı`)}
    ${stat(best ? fmtNum(cur(best).rank) : "—", "en yüksek başarı sırası", best ? esc(best.name) : "")}
    ${stat(fmtNum(harder), "program zorlaştı", "başarı sırası geçen yıla göre yükseldi")}
    ${stat(fmtNum(all.filter((x) => x.language && x.language !== "Türkçe").length), "yabancı dilde", `${fmtNum(all.filter((x) => x.scholarship && x.scholarship !== "Ücretsiz").length)} burslu/indirimli`)}
  </div><div class="aday-types">${byType.map(([t, n]) => `<span class="chip blue">${esc(t)} <b>${n}</b></span>`).join("")}</div>`;
  box.innerHTML = `<div class="card card-pad aday">
    ${freshChip(d.atlas.checked_at, "atlas", "YÖK Atlas")}
    <div class="aday-head"><div><b>${fmtNum(all.length)}</b> program · ${esc(String(d.atlas.year || ""))} tercih kılavuzu<small class="muted"> · Kaynak: <a href="https://yokatlas.yok.gov.tr/" target="_blank" rel="noopener">YÖK Atlas</a></small></div>
      <div class="aday-filters"><input type="search" placeholder="Program ara" value="${esc(st.q)}" data-aday-q aria-label="Program ara">
        <select data-aday-type aria-label="Puan türü"><option value="">Tüm puan türleri</option>${types.map((t) => `<option ${st.type === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
        <select data-aday-level aria-label="Düzey"><option value="">Lisans ve ön lisans</option><option ${st.level === "Lisans" ? "selected" : ""}>Lisans</option><option ${st.level === "Ön lisans" ? "selected" : ""}>Ön lisans</option></select>
        <select data-aday-sort aria-label="Sırala">${[["rank", "Başarı sırasına göre"], ["score", "Taban puana göre"], ["quota", "Kontenjana göre"], ["change", "En çok yükselen"], ["name", "Ada göre"]].map(([k, l]) => `<option value="${k}" ${st.sort === k ? "selected" : ""}>${l}</option>`).join("")}</select></div></div>
    ${summary}
    <div data-aday-list></div></div>`;
  const draw = () => {
    const q = fold(st.q);
    const rows = all.filter((x) => (!st.type || x.score_type === st.type) && (!st.level || x.level === st.level) && (!q || fold(`${x.name} ${x.faculty}`).includes(q)));
    const groups = new Map();
    rows.forEach((x) => { if (!groups.has(x.faculty)) groups.set(x.faculty, []); groups.get(x.faculty).push(x); });
    const num = (v, digits = 0) => v == null ? "—" : Number(v).toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const row = (x) => {
      const [now, prev] = [x.years?.[0], x.years?.[1]];
      // Başarı sırası küçüldüyse program zorlaşmış (daha üst sıradan öğrenci almış) demektir.
      const diff = now?.rank != null && prev?.rank != null ? now.rank - prev.rank : null;
      const trend = diff == null || diff === 0 ? "" : `<small class="aday-trend ${diff < 0 ? "up" : "down"}" title="${prev.year} başarı sırası: ${num(prev.rank)}">${diff < 0 ? "▲" : "▼"} ${num(Math.abs(diff))}</small>`;
      const past = (x.years || []).slice(1).map((y) => `<span title="${y.year}">${y.year}: ${num(y.score, 2)} · ${num(y.rank)}</span>`).join("");
      return `<tr class="aday-row" data-aday-code="${esc(String(x.code || ""))}" tabindex="0" title="Ayrıntılar için tıkla"><td><b>${esc(x.name)}</b><div class="aday-tags"><span class="chip blue">${esc(x.score_type || "—")}</span>${x.language && x.language !== "Türkçe" ? `<span class="chip">${esc(x.language)}</span>` : ""}${x.scholarship !== "Ücretsiz" ? `<span class="chip gold">${esc(x.scholarship)}</span>` : ""}${x.level !== "Lisans" ? `<span class="chip">${esc(x.level)}</span>` : ""}${x.study && x.study !== "Örgün Öğretim" ? `<span class="chip">${esc(x.study)}</span>` : ""}</div>${past ? `<div class="aday-past">${past}</div>` : ""}</td>
        <td>${num(now?.quota ?? x.quota)}${now?.placed != null ? `<small> / ${num(now.placed)}</small>` : ""}</td><td>${num(now?.score, 2)}</td><td>${num(now?.rank)}${trend}</td></tr>`;
    };
    // Ayrıntı: yıllara göre başarı sırası ve taban puan (Atlas'ın verdiği 4 yıl), doluluk, süre, ilçe, akreditasyon.
    const detail = (x) => {
      const ys = [...(x.years || [])].reverse();  // eskiden yeniye
      // Künye: tek şerit, ikonlu. Ücret, il/ilçe, üniversite türü ve program kodu gösterilmez (kod YÖK Atlas bağlantısında).
      const facts = [["clock", "Süre", x.duration ? `${x.duration} yıl` : ""], ["book", "Öğretim", x.study], ["globe", "Dil", x.language], ["award", "Burs", x.scholarship],
        ["layers", "Program grubu", x.group], ["star", "Akreditasyon", x.accreditation], ["briefcase", "Uygulamalı eğitim", x.applied]]
        .filter(([, , v]) => v).map(([ic, k, v]) => `<div class="aday-fact"><span class="aday-fact-ic" aria-hidden="true">${icon(ic)}</span><div><dt>${k}</dt><dd>${esc(String(v))}</dd></div></div>`).join("");
      const fillRows = ys.filter((y) => y.quota).map((y) => { const p = y.placed == null ? null : Math.min(100, Math.round(y.placed / y.quota * 100));
        return `<li><span>${y.year}</span><i role="presentation"><b style="--w:${p ?? 0}%"></b></i><em>${p == null ? "—" : `%${p}`}<small>${num(y.placed)} / ${num(y.quota)}</small></em></li>`; }).join("");
      return `<tr class="aday-detail"><td colspan="4"><div class="aday-detail-box">
        <dl class="aday-facts">${facts}</dl>
        <div class="aday-charts">${adayLine(ys.map((y) => ({ year: y.year, v: y.rank })), { title: "Başarı sırası", invert: true, num })}${adayLine(ys.map((y) => ({ year: y.year, v: y.score })), { title: "Taban puan", digits: 2, num })}
          ${fillRows ? `<figure class="aday-chart"><figcaption><b>Doluluk</b><span>yerleşen / kontenjan</span></figcaption><ul class="aday-bars">${fillRows}</ul></figure>` : ""}</div>
        ${(x.quotas || []).length ? `<div><div class="aday-yrs-h">Kontenjan ve yerleşme</div><table class="aday-quota"><thead><tr><th>Kontenjan türü</th><th>Kontenjan</th><th>Yerleşen</th></tr></thead><tbody>${x.quotas.map((q) => `<tr><td>${esc(q.name)}</td><td>${num(q.quota)}</td><td>${num(q.placed)}</td></tr>`).join("")}</tbody></table></div>` : ""}
        <div data-aday-nets="${esc(String(x.code || ""))}"><div class="aday-yrs-h">Son yerleşen adayın netleri</div><div class="loading-line"><span class="spinner"></span>YÖK Atlas'tan okunuyor…</div></div>
        ${(x.conditions || []).length ? `<details class="student-links"><summary>Programa yerleşme koşulları (${x.conditions.length})</summary><ol class="aday-cond">${x.conditions.map((c) => `<li><b>Koşul ${esc(c.code)}</b> ${esc(c.text)}</li>`).join("")}</ol></details>` : ""}
        <div class="aday-links">${x.code ? `<a class="source-link" href="https://yokatlas.yok.gov.tr/detay/${encodeURIComponent(x.code)}" target="_blank" rel="noopener">${icon("external")}YÖK Atlas program sayfası · kod ${esc(String(x.code))}</a>` : ""}</div></div></td></tr>`;
    };
    const sorters = { rank: (a, b) => (a.years?.[0]?.rank ?? 9e9) - (b.years?.[0]?.rank ?? 9e9), score: (a, b) => (b.years?.[0]?.score ?? -1) - (a.years?.[0]?.score ?? -1),
      quota: (a, b) => (b.years?.[0]?.quota ?? b.quota ?? 0) - (a.years?.[0]?.quota ?? a.quota ?? 0), name: (a, b) => a.name.localeCompare(b.name, "tr"),
      change: (a, b) => ((a.years?.[0]?.rank ?? 0) - (a.years?.[1]?.rank ?? a.years?.[0]?.rank ?? 0)) - ((b.years?.[0]?.rank ?? 0) - (b.years?.[1]?.rank ?? b.years?.[0]?.rank ?? 0)) };
    const head = `<thead><tr><th>Program</th><th>Kontenjan<small> / yerleşen</small></th><th>Taban puan</th><th>Başarı sırası</th></tr></thead>`;
    $("[data-aday-list]", box).innerHTML = [...groups].sort((a, b) => a[0].localeCompare(b[0], "tr")).map(([fac, list], i) =>
      `<details class="student-accordion student-branch" ${groups.size <= 3 || q || i === 0 ? "open" : ""}><summary><span class="student-summary-icon">${icon("building")}</span><span><b>${esc(tTitle(fac))}</b><small>${fmtNum(list.length)} program</small></span>${icon("chevron")}</summary>
        <div class="student-content"><table class="aday-table">${head}<tbody>${list.sort(sorters[st.sort] || sorters.rank).map(row).join("")}</tbody></table></div></details>`).join("")
      || '<p class="student-missing">Süzgece uyan program yok.</p>';
    hydrateIcons($("[data-aday-list]", box));
    $$(".aday-row", box).forEach((tr) => {
      const toggle = () => {
        const open = tr.nextElementSibling?.classList.contains("aday-detail");
        if (open) { tr.nextElementSibling.remove(); tr.classList.remove("open"); return; }
        const x = all.find((p) => String(p.code) === tr.dataset.adayCode);
        if (!x) return;
        tr.insertAdjacentHTML("afterend", detail(x)); tr.classList.add("open"); hydrateIcons(tr.nextElementSibling);
        loadAdayNets(tr.nextElementSibling, x.code);
      };
      tr.onclick = toggle;
      tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } };
    });
  };
  draw();
  $("[data-aday-sort]", box).onchange = (e) => { st.sort = e.target.value; draw(); };
  $("[data-aday-q]", box).oninput = (e) => { st.q = e.target.value; draw(); };
  $("[data-aday-type]", box).onchange = (e) => { st.type = e.target.value; draw(); };
  $("[data-aday-level]", box).onchange = (e) => { st.level = e.target.value; draw(); };
}

// Ekstra bilgi: YÖK'teki temel alan / bilim alanı / anahtar kelimeler, dizin kimlikleri (Scopus, ResearcherID, ORCID),
// BM Sürdürülebilir Kalkınma Amaçları (OpenAlex yayın sınıflaması) ve ödüller (YÖK).
// Kurum sayfası: kişinin üniversite sitesindeki sayfası, oradaki unvanı ve fotoğrafın kaynağı. Bilgi "Yenile → Kurum
// sayfası" ile gelir (kişi, bölümünün kadro listesinde ad eşleşmesiyle bulunur).
function siteInfoHtml(p) {
  const site = p.site || {}, url = safeUrl(site.url || p.source_url || p.links?.institution);
  const row = (label, value) => value ? `<div class="pm-row"><small>${label}</small><span>${value}</span></div>` : "";
  const link = (u, text) => safeUrl(u) ? `<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener">${esc(text)} ${icon("external")}</a>` : "";
  const body = url || site.unit_url ? `<div class="site-info">
      <div class="pm-table">${row("Profil sayfası", link(url, hostPath(url || "")))}${row("Sayfadaki unvan", esc(site.title || ""))}${row("Birim", esc([tTitle(site.faculty || ""), tTitle(site.department || "")].filter(Boolean).join(" · ")))}
        ${row("Araştırma alanları", (site.interests || []).length ? `<span class="chips">${site.interests.map((x) => `<span class="chip">${esc(x)}</span>`).join("")}</span>` : "")}${row("Ofis", esc(site.office || ""))}
        ${row("Birim sayfası", link(site.unit_url, hostPath(safeUrl(site.unit_url) || "")))}
        ${row("Son kontrol", site.checked_at ? new Date(site.checked_at * 1000).toLocaleDateString("tr-TR") : "")}</div></div>`
    : `<p class="faint">Bu profil için kurum sayfası bilgisi henüz alınmadı. <b>Yenile</b> penceresinde <b>Kurum sayfası</b>'nı seçince kişi bölümünün kadro listesinde aranır; profil sayfası ve fotoğrafı buraya gelir.</p>`;
  return `<section class="card card-pad" style="margin-top:18px"><h3>Kurum sayfası</h3>${body}<p class="faint">Kaynak: üniversitenin kendi sitesi</p></section>`;
}
function extraYokHtml(y, sec, pubs) {
  const awards = sec.awards || [];
  return `<div class="extra-info-grid" style="margin-top:18px">
    <section class="card card-pad" id="yokAreaBox">${yokAreaHtml(y)}</section>
    <section class="card card-pad" id="yokMetricsBox">${yokMetricsHtml(null, y)}</section>
  </div>
  <section class="card card-pad" id="yokSdgBox" style="margin-top:18px">${yokSdgHtml(null)}</section>
  <section class="card card-pad" style="margin-top:18px"><h3>Ödüller <span class="count">${awards.length}</span></h3>${awards.length ? sectionView(awards) : `<p class="faint">YÖK'te ödül kaydı yok.</p>`}</section>`;
}
function yokAreaHtml(y) {
  const field = (label, value, cls = "") => value ? `<div class="yk-field ${cls}"><small>${label}</small><div>${value}</div></div>` : "";
  const keys = (y.keywords || []).map((k) => `<span class="chip">${esc(k)}</span>`).join("");
  const body = field("Temel alan", esc(y.area || ""), "lead") + field("Bilim alanı", esc(y.field || "")) + field("Anahtar kelimeler", keys ? `<div class="chips">${keys}</div>` : "");
  return `<h3>Araştırma alanları</h3>${body ? `<div class="yk-fields">${body}</div>` : `<p class="faint">YÖK'te alan bilgisi yok.</p>`}<p class="faint">Kaynak: YÖK Akademik</p>`;
}
// Metrikler: YÖK Akademik'in gösterdiği Web of Science ve Scopus sayıları (yayın, atıf, h-indeks) ve dizin kimlikleri.
function yokMetricsHtml(d, y = {}) {
  const m = d?.metrics || {}, ids = d?.ids || { scopus: y.scopus_id, researcher: y.researcher_id };
  const date = (v) => v ? new Date(v).toLocaleDateString("tr-TR") : "";
  const block = (cls, title, x, href) => `<div class="mt-box ${cls}"><h4>${title}${href ? `<a href="${esc(href)}" target="_blank" rel="noopener" title="Profili aç">${icon("external")}</a>` : ""}</h4>
    ${x && (x.pubs != null || x.cites != null) ? `<dl><div><dt>Yayınlar</dt><dd>${fmtNum(x.pubs ?? 0)}</dd></div><div><dt>Atıflar</dt><dd>${fmtNum(x.cites ?? 0)}</dd></div><div><dt>H-indeks</dt><dd>${fmtNum(x.h ?? 0)}</dd></div></dl>${x.date ? `<small>Son güncelleme: ${esc(date(x.date))}</small>` : ""}`
      : `<p class="faint">${d ? "YÖK'te kayıt yok." : "YÖK'ten okunuyor…"}</p>`}</div>`;
  return `<h3>Metrikler</h3><div class="mt-grid">${block("wos", "Web of Science", m.wos, ids.researcher ? `https://www.webofscience.com/wos/author/record/${encodeURIComponent(ids.researcher)}` : "")}
    ${block("scopus", "Scopus", m.scopus, ids.scopus ? `https://www.scopus.com/authid/detail.uri?authorId=${encodeURIComponent(ids.scopus)}` : "")}</div>
    <div class="chips" style="margin-top:10px">${ids.scopus ? `<span class="chip">Scopus ID ${esc(ids.scopus)}</span>` : ""}${ids.researcher ? `<span class="chip">ResearcherID ${esc(ids.researcher)}</span>` : ""}${ids.orcid ? `<span class="chip">ORCID ${esc(ids.orcid)}</span>` : ""}${ids.scholar ? `<a class="chip" href="https://scholar.google.com/citations?user=${encodeURIComponent(ids.scholar)}" target="_blank" rel="noopener">Google Scholar ${icon("external")}</a>` : ""}</div>
    <p class="faint">Kaynak: YÖK Akademik</p>`;
}
// BM Sürdürülebilir Kalkınma Amaçları: YÖK profilindeki amaçlar, resmî renkleriyle numaralı kutucuklar.
const SDG_COLORS = ["#E5243B", "#DDA63A", "#4C9F38", "#C5192D", "#FF3A21", "#26BDE2", "#FCC30B", "#A21942", "#FD6925", "#DD1367", "#FD9D24", "#BF8B2E", "#3F7E44", "#0A97D9", "#56C02B", "#00689D", "#19486A"];
function yokSdgHtml(d) {
  const goals = d?.sdgs || [];
  return `<h3>BM Sürdürülebilir Kalkınma Amaçları${goals.length ? ` <span class="count">${goals.length}</span>` : ""}</h3>${goals.length
    ? `<div class="sdg-tiles">${goals.map((g, i) => `<div class="sdg-tile" style="--c:${SDG_COLORS[(g.id - 1) % 17]};--i:${i}" title="${esc(g.name)}"><b>${g.id}</b><span>${esc(g.name)}</span></div>`).join("")}</div>`
    : `<p class="faint">${d ? "YÖK profilinde Sürdürülebilir Kalkınma Amacı kaydı yok." : "YÖK'ten okunuyor…"}</p>`}<p class="faint">Kaynak: YÖK Akademik</p>`;
}
// "Son kontrol · Yenile": veri kayıttan gelir ve Yenile'ye basılana kadar durur; bu parça verinin ne zaman alındığını
// gösterir, Yenile kaynağa yeniden gider. İşleyiciler FRESH_ACT'e adla kaydolur (tek tıklama dinleyicisi aşağıda).
const FRESH_ACT = {};
function freshChip(ts, action, source = "") {
  const t = Number(ts) > 1e11 ? Number(ts) : Number(ts) * 1000, when = ts ? new Date(t) : null;
  const age = when ? Math.floor((Date.now() - t) / 86400000) : null;
  const ago = age == null ? "" : age < 1 ? "bugün" : age < 2 ? "dün" : age < 31 ? `${age} gün önce` : age < 365 ? `${Math.floor(age / 30)} ay önce` : `${Math.floor(age / 365)} yıl önce`;
  return `<span class="fresh${age != null && age > 180 ? " old" : ""}" role="group" aria-label="Verinin durumu">
    <span class="fresh-when" title="${when ? esc(when.toLocaleString("tr-TR")) : ""}">${icon("clock")}<span>Son kontrol: <b>${when ? esc(when.toLocaleDateString("tr-TR")) : "—"}</b>${ago ? `<small> · ${esc(ago)}</small>` : ""}${source ? `<small> · ${esc(source)}</small>` : ""}</span></span>
    <button type="button" class="fresh-btn" data-fresh="${esc(action)}" title="Kaynaktan yeniden al">${icon("refresh")}<span>Yenile</span></button></span>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-fresh]");
  const run = b && FRESH_ACT[b.dataset.fresh];
  if (!run || b.disabled) return;
  b.disabled = true; b.classList.add("spinning"); b.setAttribute("aria-busy", "true");
  try { await run(); toast("Veri güncellendi."); }
  catch (err) { toast(`Veri alınamadı: ${esc(err?.message || "bağlantı hatası")}`); }
  finally { if (b.isConnected) { b.disabled = false; b.classList.remove("spinning"); b.removeAttribute("aria-busy"); } }
});
FRESH_ACT.fac = async () => {
  const d = S.uni; if (!d) return;
  const raw = d.data?.items?.[d.fac]?.raw;
  d.data = await api(`/api/universities/${encodeURIComponent(d.id)}?refresh=1`);
  if (raw != null) { const at = d.data.items.findIndex((x) => x.raw === raw); d.fac = at < 0 ? null : at; }  // the list may have grown
  if (S.uni === d) renderUni();
};
FRESH_ACT.dep = async () => { const d = S.uni; if (d?.fac != null) await selectYokFaculty(d.fac, true); };
FRESH_ACT.uniPatents = () => renderUniPatents(true);
FRESH_ACT.uniProjects = () => renderUniProjects(true);
FRESH_ACT.uniUrap = () => renderUniUrap(true);
FRESH_ACT.uniCriteria = () => renderUniCriteria(true);
FRESH_ACT.uniQuality = () => renderUniQuality(true);
FRESH_ACT.personRank = () => loadPersonRank(S.result?.job_id, true);
FRESH_ACT.atlas = async () => {
  const d = S.uni; if (!d) return;
  d.atlas = await api(`/api/universities/${encodeURIComponent(d.id)}/atlas?refresh=1`, { quiet: true });
  if (S.uni === d) renderCandidateView();
};

// Unit kinds: [group title, "all of it" label, head of the unit]
const UNIT_KIND = { fakulte: ["Fakülteler", "Tüm fakülte", "Dekan"], yuksekokul: ["Yüksekokullar", "Tüm yüksekokul", "Müdür"], myo: ["Meslek yüksekokulları", "Tüm meslek yüksekokulu", "Müdür"],
  konservatuvar: ["Konservatuvarlar", "Tüm konservatuvar", "Müdür"], enstitu: ["Enstitüler", "Tüm enstitü", "Müdür"], diger: ["Merkezler ve diğer birimler", "Tüm birim", "Müdür"] };
function renderUni() {
  const d = S.uni, items = d.data.items;
  if (d.data.name && !$("#uName").dataset.visited) {
    rememberVisit("university", d.id, d.data.name);
    $("#uName").dataset.visited = "1";
  }
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Üniversiteler", href: "#/universiteler" }, { label: d.data.name }]);
  if ($("#uName").dataset.typed !== d.data.name) { $("#uName").dataset.typed = d.data.name; typeText($("#uName"), d.data.name); }
  $("#uMeta").innerHTML = `<span>Kaynak: YÖK Akademik</span>${d.data.home ? `<span>${esc(new URL(d.data.home).hostname.replace(/^www\./, ""))}</span>` : ""}`;
  $("#uLogo").innerHTML = organizationLogo("universities", d.id, d.data.name, "hero-logo");
  $("#uAct").innerHTML = organizationSaveButton("universities", d.id) + (d.data.home ? `<a class="btn sm" href="${esc(safeUrl(d.data.home))}" target="_blank" rel="noopener">${icon("globe")}Kurum sitesi</a>
    <button class="btn sm" id="uNewPerson" type="button">${icon("plus")}Akademisyen ara</button>` : "")
    + `<button class="btn sm" type="button" id="uRefresh" title="Yenilenecek bilgileri seç">${icon("refresh")}Yenile</button>`;
  if ($("#uNewPerson")) $("#uNewPerson").onclick = () => newPersonModal(d.data.home, "", d.data.name);
  $("#uRefresh").onclick = () => { $("#uAct").hidden = true; refreshUniversityModal(d); };
  hydrateIcons($("#uAct"));
  const figures = $("#uFigures");
  if (figures && !figures.dataset.loaded) {
    const seen = S.chats.filter(c => orgId(c.institution || "") === d.id);
    figures.innerHTML = `<div><b>${fmtNum(items.length)}</b><span>akademik birim</span></div>
      <div><b>${fmtNum(seen.length)}</b><span>incelenen profil</span></div>`;
  }
  $("#colFacN").textContent = items.length;
  $("#colFac .col-body").innerHTML = freshChip(d.data.checked_at, "fac", "YÖK") + (items.length ? `<div class="stagger">${items.map((u, i) => `${UNIT_KIND[u.kind] && u.kind !== items[i - 1]?.kind && items.some((x) => x.kind !== u.kind) ? `<div class="unit-group">${UNIT_KIND[u.kind][0]}</div>` : ""}<div class="unit ${d.fac === i ? "active" : ""}" data-unit="yfac" data-i="${i}" style="--i:${Math.min(i, 24)}" data-q="${esc(fold(u.name))}">
      <div class="u-main"><b>${esc(u.name)}</b></div>${icon("chevron")}</div>`).join("")}</div>` : `<div class="col-empty">Bu üniversitenin birimleri YÖK'te listelenmemiş.</div>`);
  hydrateIcons($("#colFac"));
}

async function selectYokFaculty(i, refresh = false) {
  const d = S.uni, fac = d.data.items[i], request = Symbol("faculty"), hash = routeInfo(location.hash).path;
  d.facRequest = request; d.fac = i; d.dep = null; d.facData = null;
  const body = $("#colDep .col-body");
  const active = () => S.uni === d && d.facRequest === request && body.isConnected && routeInfo(location.hash).path === hash;
  $$("#colFac .unit").forEach((x) => x.classList.toggle("active", +x.dataset.i === i));
  body.innerHTML = `<div class="loading-line"><span class="spinner"></span>Kadro YÖK'ten alınıyor…</div>${skeleton(6)}`;
  $("#colStaff .col-body").innerHTML = `<div class="col-empty">Bir bölüm seçin.</div>`;
  $("#colStaffN").textContent = ""; $("#colDepN").textContent = "";
  if (!refresh) slideAcademicCards("colDep");
  try {
    const data = await api(`/api/universities/${encodeURIComponent(d.id)}/faculty?name=${encodeURIComponent(fac.raw)}${refresh ? "&refresh=1" : ""}`);
    if (!active()) return;
    if (!data.people.length && !data.departments?.length) { body.innerHTML = `<div class="col-empty">Bu birimde akademisyen kaydı bulunamadı (YÖK Akademik ve üniversite sitesi).</div>`; return; }
    d.facData = data; renderYokDeps();
    if (!data.people.length) body.insertAdjacentHTML("afterbegin", `<div class="col-empty">Bölümler YÖK'te kayıtlı ama henüz akademisyen kaydı yok (yeni birim olabilir).</div>`);
    if (data.source === "site") body.insertAdjacentHTML("afterbegin", `<div class="col-empty">${esc(data.notice)}</div>`);
    loadYokRoles(d, fac.raw, refresh);  // YÖK'te kayıtlı görev yoksa dekan/bölüm başkanı hazır veri setinden
  } catch (e) { if (active()) body.innerHTML = `<div class="col-empty">${esc(e.message)}</div>`; }
}
// Dekan / bölüm başkanı: YÖK "İdari Görevler" (yalnız süren görevler); ilk açılış birkaç saniye, sonra önbellek
async function loadYokRoles(d, facRaw, refresh = false) {
  if (!refresh && d.roles?.fac === facRaw && d.roles.data) return;
  d.roles = { fac: facRaw, data: null, loading: true };
  if (refresh || $("#colDep .fac-lead")) renderYokDeps();
  try {
    const query = new URLSearchParams({ name: facRaw, ...(refresh ? { refresh: "1" } : {}) });
    (d.facData?.departments || []).forEach((x) => query.append("dep", x.name));  // veri setindeki bölüm başkanları için
    const data = await api(`/api/universities/${encodeURIComponent(d.id)}/roles?${query}`, { quiet: true });
    if (d.roles?.fac !== facRaw) return;
    d.roles = { fac: facRaw, data, loading: false };
  } catch { if (d.roles?.fac === facRaw) d.roles = { fac: facRaw, data: null, loading: false, failed: true }; }
  if (S.uni !== d || d.data.items[d.fac]?.raw !== facRaw || !$("#colDep")) return;
  renderYokDeps();
  if (d.dep != null) d.staffController?.draw();
}
const ROLE_ORDER = ["Dekan", "Bölüm Başkanı", "Dekan Yardımcısı", "Bölüm Başkan Yardımcısı", "Rektör Yardımcısı", "Rektör", "Müdür"];
function staffRoles(p) {
  const roles = S.uni?.roles?.data?.roles?.[p.yok_id] || [];
  const names = [...new Set(roles.map((r) => r.role))];
  return names.sort((a, b) => (ROLE_ORDER.findIndex((x) => a.startsWith(x)) + 99) % 99 - (ROLE_ORDER.findIndex((x) => b.startsWith(x)) + 99) % 99).slice(0, 2);
}

function renderYokDeps() {
  const d = S.uni, f = d.facData;
  $("#colDepN").textContent = f.departments.length;
  const roles = d.roles?.fac === d.data.items[d.fac]?.raw ? d.roles : null, info = roles?.data;
  const head = (name) => { const h = info?.heads?.[name]; return h ? `<span class="u-head">${icon("user")}Bölüm Başkanı: <b>${esc(`${h.title || ""} ${h.name}`.trim())}</b></span>` : ""; };
  const unitKind = UNIT_KIND[d.data.items[d.fac]?.kind] || UNIT_KIND.fakulte, boss = unitKind[2];
  const lead = roles?.loading ? `<div class="fac-lead loading"><span class="spinner"></span>${boss} ve bölüm başkanları okunuyor…</div>`
    : info?.dean ? `<div class="fac-lead"><span class="fl-badge">${boss}</span><div><b>${esc(`${info.dean.title || ""} ${info.dean.name}`.trim())}</b><small>${info.dean.since ? `${esc(info.dean.since)} yılından beri · YÖK İdari Görevler${info.dean.checked_at ? ` · ${esc(new Date(info.dean.checked_at * 1000).toLocaleDateString("tr-TR"))} tarihli bilgi` : ""}` : "Hazır veri seti"}</small></div></div>`
    : info ? `<div class="fac-lead muted">${info.checked ? `${boss} bilgisi bu birimin YÖK profillerinde bulunamadı.` : `${boss} bilgisi henüz alınmadı. Yenile'ye basınca YÖK'ten okunur.`}</div>` : "";
  const row = (name, n, i, q) => `<div class="unit ${d.dep === i ? "active" : ""}" data-unit="ydep" data-i="${i}" style="--i:${Math.min(i + 1, 24)}" data-q="${esc(q)}">
    <div class="u-main"><b>${esc(name)}</b><span>${n} akademisyen</span>${i >= 0 ? head(name) : ""}</div>
    <div class="u-act"><button class="btn sm" data-yokpapers="${i}" type="button" title="Bu birimin yayınları">${icon("file")}Yayınlar</button></div>${icon("chevron")}</div>`;
  $("#colDep .col-body").innerHTML = `${f.source === "site" ? "" : freshChip(f.checked_at, "dep", "YÖK")}${lead}<div class="stagger">${row(unitKind[1], f.people.length, -1, "tum fakulte")}${f.departments.map((x, i) => row(x.name, x.count, i, fold(x.name))).join("")}</div>`;
  hydrateIcons($("#colDep"));
}

const yokStaff = () => { const d = S.uni; return d.dep < 0 ? d.facData.people : d.facData.people.filter((p) => p.department === d.facData.departments[d.dep].key); };
function selectYokDept(i) {
  S.uni.dep = i;
  $$("#colDep .unit").forEach((x) => x.classList.toggle("active", +x.dataset.i === i));
  renderYokStaff();
  slideAcademicCards("colStaff");
  addYokStaffPhotos(i);
}
// Akademisyen bakışı: YÖK kadrosuna, bölümlerin kendi sitesindeki kişi kartlarından fotoğraf (ad birebir eşleşirse).
// Liste önce fotoğrafsız çizilir; fotoğraflar geldikçe yeniden çizilir. Bölüm seçiliyse o bölüm, "Tüm fakülte"
// seçiliyse bütün bölümler sırayla (aynı anda en çok üç site isteği). YÖK'e istek atmaz.
async function sitePhotosForDept(d, i) {
  const dep = d.facData?.departments?.[i], fac = d.data?.items?.[d.fac];
  if (!dep || !fac) return 0;
  d.sitePhotoDone ||= new Set();
  const key = JSON.stringify([fac.raw, dep.key]);
  if (d.sitePhotoDone.has(key)) return 0;
  d.sitePhotoDone.add(key);
  const people = d.facData.people.filter((p) => p.department === dep.key && !p.photo);
  if (!people.length) return 0;
  let changed = 0;
  try {
    const r = await api(`/api/universities/${encodeURIComponent(d.id)}/site-photos?${new URLSearchParams({ faculty: fac.raw, department: dep.name })}`, { quiet: true });
    const site = new Map(Object.entries(r.photos || {}).map(([name, photo]) => [nameKey(name), photo]));
    people.forEach((p) => { const photo = site.get(nameKey(p.name)); if (photo && safeImg(photo)) { p.photo = photo; changed += 1; } });
  } catch { /* kurum sayfası okunamadı: YÖK fotoğrafı denenir */ }
  return changed;
}
async function addYokStaffPhotos(i) {
  const d = S.uni, facIndex = d?.fac;
  if (!d?.facData) return;
  const same = () => S.uni === d && d.fac === facIndex && d.dep === i;
  if (i >= 0) { if (await sitePhotosForDept(d, i) && same()) renderYokStaff(); }
  // "Tüm fakülte" görünümünde bölüm bölüm istek atılmaz; fotoğraf yalnız tıklanan bölüm için gelir.
}
function renderYokStaff() {
  const d = S.uni, people = yokStaff(), host = $("#colStaff .col-body");
  $("#colStaff .col-filter").hidden = true;
  d.staffFilters ||= {};
  d.staffController = mountStaffList(host, "yok", people, { filters: d.staffFilters, mode: "yok", institution: d.data.name, countElement: $("#colStaffN") });
}

function openYokPapers(i) {
  const d = S.uni, f = d.facData, fac = d.data.items[d.fac], dep = i < 0 ? null : f.departments[i];
  const name = dep ? dep.name : fac.name;
  unitPapersDrawer(name, `${dep ? "Bölüm" : "Fakülte"} yayınları · ${d.data.name}`, `${d.data.name} ${name}`,
    "Kadro yayınları akademisyen profilleri üzerinden kaynaklardan toplanıyor…",
    (refresh = false) => post("/api/universities/papers", { uid: d.id, faculty: fac.raw, department: dep ? dep.key : null, refresh }));
}

// =================================================================== KURUM SİTESİ DİZİNİ
async function viewDirectory(url) {
  if (!safeUrl(url)) { location.hash = "#/"; return; }
  const host = new URL(url).hostname;
  if (!S.dir || S.dir.url !== url) S.dir = { url, host, data: null, fac: null, dep: null, deps: null, staff: null };
  const d = S.dir;
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Üniversiteler", href: "#/universiteler" }, { label: d.data?.name || host }]);
  setView(`
    <div class="card org-head">
      <div class="org-logo">${icon("building")}</div>
      <div><h1 id="orgName">${esc(d.data?.name || host)}</h1>
        <div class="meta"><span>${icon("globe")} <a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${esc(host)}</a></span><span id="orgMeta"></span></div></div>
      <div class="actions"><button class="btn sm" id="orgRefresh" type="button">${icon("refresh")}Yenile</button>
        <button class="btn sm primary" id="orgNewPerson" type="button">${icon("plus")}Akademisyen ara</button></div>
    </div>
    <div class="miller">
      <section class="card col" id="colFac">
        <div class="col-head"><span class="ch-icon">${icon("layers")}</span><h3>Fakülteler</h3><span class="count" id="nFac"></span></div>
        <div class="col-filter"><div class="input">${icon("search")}<input data-filter="colFac" placeholder="Fakültelerde ara"></div></div>
        <div class="col-body">${skeleton(7)}</div></section>
      <section class="card col" id="colDep">
        <div class="col-head"><span class="ch-icon">${icon("grid")}</span><h3>Bölümler</h3><span class="count" id="nDep"></span></div>
        <div class="col-filter"><div class="input">${icon("search")}<input data-filter="colDep" placeholder="Bölümlerde ara"></div></div>
        <div class="col-body"><div class="col-empty">Soldan bir fakülte seçin.</div></div></section>
      <section class="card col" id="colStaff">
        <div class="col-head"><span class="ch-icon">${icon("users")}</span><h3>Akademisyenler</h3><span class="count" id="nStaff"></span></div>
        <div class="col-filter"><div class="input">${icon("search")}<input data-filter="colStaff" placeholder="Akademisyenlerde ara"></div></div>
        <div class="col-body"><div class="col-empty">Bir bölüm seçin.</div></div></section>
    </div>`);
  $("#orgRefresh").onclick = () => loadFaculties(true);
  $("#orgNewPerson").onclick = () => newPersonModal(d.staff?.page || url);
  if (d.data) { renderFaculties(); if (d.deps) renderDeps(); if (d.staff) renderStaff(); }
  else loadFaculties(false);
}

async function loadFaculties(refresh) {
  const d = S.dir;
  $("#colFac .col-body").innerHTML = `<div class="loading-line"><span class="spinner"></span>Site menüsü okunuyor, fakülteler seçiliyor…</div>${skeleton(6)}`;
  try {
    d.data = await post("/api/directory/faculties", { url: d.url, refresh });
    d.fac = null; d.deps = null; d.staff = null;
    renderFaculties();
    $("#colDep .col-body").innerHTML = `<div class="col-empty">Soldan bir fakülte seçin.</div>`;
    $("#colStaff .col-body").innerHTML = `<div class="col-empty">Bir bölüm seçin.</div>`;
  } catch (e) {
    $("#colFac .col-body").innerHTML = `<div class="col-empty">${esc(e.message)}<br><br><button class="btn sm" onclick="loadFaculties(true)">Tekrar dene</button></div>`;
  }
}

function unitRow(u, kind, i, active) {
  return `<div class="unit ${active ? "active" : ""}" data-unit="${kind}" data-i="${i}" style="--i:${Math.min(i, 24)}" data-q="${esc(fold(u.name))}">
    <div class="u-main"><b>${esc(u.name)}</b><span>${esc(u.url.replace(/^https?:\/\//, ""))}</span></div>
    <div class="u-act"><button class="btn sm" data-unitpapers="${kind}" data-i="${i}" type="button" title="Bu birimin yayınları">${icon("file")}Yayınlar</button></div>
    ${icon("chevron")}</div>`;
}

function renderFaculties() {
  const d = S.dir, items = d.data.items || [];
  $("#orgName").textContent = d.data.name || d.host;
  $("#orgMeta").textContent = `${items.length} birim · ${d.data.method === "gemini" ? "Yapay zekâ ile seçildi" : "kurallarla seçildi"} · ${d.data.at || ""}`;
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Üniversiteler", href: "#/universiteler" }, { label: d.data.name || d.host }]);
  $("#nFac").textContent = items.length;
  $("#colFac .col-body").innerHTML = items.length ? `<div class="stagger">${items.map((u, i) => unitRow(u, "fac", i, d.fac === i)).join("")}</div>`
    : `<div class="col-empty">Fakülte bağlantısı bulunamadı. Fakültelerin listelendiği sayfanın bağlantısını girerek tekrar deneyin.</div>`;
  hydrateIcons($("#colFac"));
}

async function selectFaculty(i) {
  const d = S.dir, request = Symbol("faculty"), hash = routeInfo(location.hash).path;
  d.facRequest = request; d.staffRequest = null; d.fac = i; d.dep = null; d.staff = null;
  const body = $("#colDep .col-body"), active = () => S.dir === d && d.facRequest === request && body.isConnected && routeInfo(location.hash).path === hash;
  $$("#colFac .unit").forEach((x) => x.classList.toggle("active", +x.dataset.i === i));
  body.innerHTML = `<div class="loading-line"><span class="spinner"></span>Fakülte sayfası okunuyor…</div>${skeleton(6)}`;
  $("#colStaff .col-body").innerHTML = `<div class="col-empty">Bir bölüm seçin.</div>`; $("#nStaff").textContent = "";
  try {
    const data = await post("/api/directory/departments", { url: d.data.items[i].url });
    if (!active()) return;
    d.deps = data; renderDeps();
  } catch (e) { if (active()) body.innerHTML = `<div class="col-empty">${esc(e.message)}</div>`; }
}

function renderDeps() {
  const d = S.dir, items = d.deps.items || [];
  $("#nDep").textContent = items.length;
  $("#colDep .col-body").innerHTML = items.length ? `<div class="stagger">${items.map((u, i) => unitRow(u, "dep", i, d.dep === i)).join("")}</div>`
    : `<div class="col-empty">Bu fakültede bölüm bağlantısı bulunamadı.<br><br><button class="btn sm" data-facstaff type="button">${icon("users")}Fakülte kadrosunu göster</button></div>`;
  hydrateIcons($("#colDep"));
}

async function selectDept(i, unitUrl) {
  const d = S.dir, request = Symbol("staff"), hash = location.hash;
  d.staffRequest = request; d.dep = i;
  const body = $("#colStaff .col-body"), active = () => S.dir === d && d.staffRequest === request && body.isConnected && routeInfo(location.hash).path === hash;
  $$("#colDep .unit").forEach((x) => x.classList.toggle("active", +x.dataset.i === i));
  body.innerHTML = `<div class="loading-line"><span class="spinner"></span>Akademik kadro sayfası aranıyor…</div>${skeleton(6)}`;
  try {
    const data = await post("/api/directory/staff", { url: unitUrl || d.deps.items[i].url });
    if (!active()) return;
    d.staff = data; renderStaff();
  } catch (e) { if (active()) body.innerHTML = `<div class="col-empty">${esc(e.message)}</div>`; }
}

function renderStaff() {
  const d = S.dir, host = $("#colStaff .col-body");
  $("#colStaff .col-filter").hidden = true;
  d.staffFilters ||= {};
  d.staffController = mountStaffList(host, "directory", d.staff.items || [], { filters: d.staffFilters, mode: "directory", page: d.staff.page, institution: d.data?.name, countElement: $("#nStaff") });
}

function openUnitPapers(kind, i) {
  const d = S.dir, unit = kind === "fac" ? d.data.items[i] : d.deps.items[i];
  unitPapersDrawer(unit.name, `${kind === "fac" ? "Fakülte" : "Bölüm"} yayınları · ${d.data.name || d.host}`, `${unit.name} ${d.data.name || d.host}`,
    "Kadro yayınları akademisyen profilleri üzerinden kaynaklardan toplanıyor…",
    (refresh = false) => post("/api/directory/papers", { url: unit.url, level: kind === "fac" ? "faculty" : "department", name: unit.name, refresh }));
}

async function unitPapersDrawer(name, sub, file, waiting, load) {
  const request = Symbol("unit"), routeHash = routeInfo(location.hash).path;
  S.unitRequest = request;
  openDrawer(`<div class="unit-drawer-heading"><h2>${esc(name)}</h2><button id="unitRescan" class="btn sm" type="button" disabled aria-busy="true"><span class="spinner" aria-hidden="true"></span>Tekrar tara</button></div><p>${esc(sub)}</p>`, `<div id="unitProgress" class="loading-line" role="status" aria-live="polite"><span class="spinner"></span>Kayıtlı yayınlar yükleniyor…</div>
    <div id="unitStats"></div><div id="unitErrors"></div>
    <details class="unit-staff"><summary>Akademik kadro <span id="unitStaffTotal"></span></summary><div id="unitStaff"></div></details>
    <div id="unitTable"></div>`);
  $("#drawer").classList.add("publication-drawer");
  const body = $("#drawerBody"), rescan = $("#unitRescan");
  const active = () => S.unitRequest === request && body.isConnected && rescan.isConnected && routeInfo(location.hash).path === routeHash && $("#drawer").classList.contains("open");
  const listKey = `unit-${fold(file).replace(/ /g, "-")}`;
  S.listMeta[listKey] = { file };
  const table = mountPublicationTable($("#unitTable"), "dw", listKey, []);
  let paperRevision, staffRevision, loadEpoch = 0, busy = false, lastJob = null, polling = false;
  const staff = mountStaffList($("#unitStaff"), "unit", [], { institution: sub, mode: "directory", onRefresh: (p) => refreshPerson(p) });
  const setBusy = (value) => {
    busy = value; rescan.disabled = value; rescan.setAttribute("aria-busy", String(value));
    rescan.innerHTML = `${value ? '<span class="spinner" aria-hidden="true"></span>' : icon("refresh")}Tekrar tara`;
    if (!value) hydrateIcons(rescan);
  };
  const apply = (r) => {
    const papers = r.papers || [], people = r.staff || [], total = r.total_people ?? r.people ?? people.length;
    if (r.job_id) lastJob = r.job_id;
    const idle = people.filter((p) => p.status === "idle").length;
    const complete = r.completed ?? r.matched ?? 0;
    const state = r.status === "running" ? "Kaynaklar taranıyor" : r.cached
      ? `Kayıtlı sonuçlar${r.status === "error" ? " · toplama tamamlanamadı" : r.status === "partial" ? " · kısmi sonuç" : r.status === "cancelled" ? " · tarama durduruldu" : ""}`
      : r.status === "error" ? "Toplama tamamlanamadı" : r.status === "partial" ? "Kısmi sonuç" : r.status === "cancelled" ? "Tarama durduruldu" : "Toplama tamamlandı";
    $("#unitProgress").innerHTML = `${r.status === "running" ? '<span class="spinner"></span>' : ""}${state} · ${fmtNum(complete)} / ${fmtNum(total)} akademisyen tamamlandı${idle ? ` · ${fmtNum(idle)} kişi taranmadı (kadrodaki satırdan Yenile)` : ""}`;
    if (idle && r.status !== "running") $(".unit-staff").open = true;
    $("#unitStats").innerHTML = `<div class="stat-row"><div class="stat"><b>${fmtNum(papers.length)}</b><span>birleştirilmiş yayın</span></div>
      <div class="stat"><b>${fmtNum(r.matched ?? 0)} / ${fmtNum(total)}</b><span>profili eşleşen akademisyen</span></div>
      <div class="stat"><b>${fmtNum(papers.reduce((sum, p) => sum + (Number(p.citations) || 0), 0))}</b><span>toplam atıf</span></div></div>
      <p class="faint">${esc(sourceDistribution(r))}</p>`;
    const errors = (r.errors || []).map((e) => typeof e === "string" ? e : [e.name, e.error].filter(Boolean).join(": "));
    errors.push(...(r.warnings || []).map((e) => typeof e === "string" ? e : [e.name, e.message].filter(Boolean).join(": ")));
    if (r.cache_error) errors.push(r.cache_error);
    if (r.missing?.length) errors.push(`Eşleşmeyen veya tamamlanamayan: ${r.missing.join(", ")}`);
    $("#unitErrors").innerHTML = errors.length ? `<div class="notice warn"><div>${errors.map(esc).join("<br>")}</div></div>` : "";
    $("#unitStaffTotal").textContent = `(${fmtNum(people.length)})`;
    const nextPapers = JSON.stringify(papers), nextStaff = JSON.stringify(people);
    if (paperRevision !== nextPapers) { paperRevision = nextPapers; table.update(papers); }
    if (staffRevision !== nextStaff) {
      staffRevision = nextStaff; staff.update(people);
      const merge = (items) => items.map((person) => {
        const latest = people.find((p) => (p.person_key && p.person_key === person.person_key)
          || (p.url && p.url === person.url && fold(p.name) === fold(person.name)));
        if (!latest) return person;
        const next = { ...person };
        for (const key of ["publication_count", "article_count", "citations", "sources", "chat_id", "job_id", "status"]) if (Object.hasOwn(latest, key)) next[key] = latest[key];
        return next;
      });
      if (S.uni?.facData?.people && location.hash.startsWith("#/universite/")) {
        S.uni.facData.people = merge(S.uni.facData.people);
        if (S.uni.dep != null) S.uni.staffController?.update(yokStaff());
      }
      if (S.dir?.staff?.items && location.hash.startsWith("#/kurum")) {
        S.dir.staff.items = merge(S.dir.staff.items); S.dir.staffController?.update(S.dir.staff.items);
      }
    }
  };
  const run = async (refresh = false) => {
    if (!active() || busy) return;
    const epoch = ++loadEpoch, current = () => active() && epoch === loadEpoch;
    setBusy(true);
    $("#unitProgress").innerHTML = `<span class="spinner"></span>${refresh ? esc(waiting) : "Kayıtlı yayınlar yükleniyor…"}`;
    try {
      await pollSnapshots(() => load(refresh), current, apply, (r) => r.status === "running" && !!r.job_id,
        (r) => api(`/api/units/papers/${encodeURIComponent(r.job_id)}`));
    } catch (e) {
      if (!current()) return;
      $("#unitProgress").textContent = "Sonuç güncellemesi durdu; alınan yayınlar gösteriliyor.";
      $("#unitErrors").innerHTML = `<div class="notice err"><div>${esc(e.message)}</div></div>`;
    } finally {
      if (current()) setBusy(false);
    }
  };
  // Satırdaki Yenile: yalnız o kişi taranır; çekmece açıkken sonuç gelene kadar izlenir
  async function refreshPerson(p) {
    if (!lastJob || !active()) return;
    try {
      const first = await post(`/api/units/papers/${encodeURIComponent(lastJob)}/people/${encodeURIComponent(p.person_key)}`, {});
      if (polling) { apply(first); return; }
      polling = true;
      const epoch = loadEpoch, current = () => active() && epoch === loadEpoch;
      await pollSnapshots(async () => first, current, apply, (r) => r.status === "running" && !!r.job_id,
        (r) => api(`/api/units/papers/${encodeURIComponent(r.job_id)}`));
    } catch (e) { toast(esc(e.message)); }
    finally { polling = false; }
  }
  rescan.onclick = () => run(true);
  await run(false);
}

function openDrawer(head, body) {
  $("#drawer").classList.remove("publication-drawer");
  $("#drawerTitle").innerHTML = head; $("#drawerBody").innerHTML = body; hydrateIcons($("#drawer"));
  $("#drawer").classList.add("open"); $("#drawer").setAttribute("aria-hidden", "false");
}
function closeDrawer() { S.unitRequest = null; $("#drawer").classList.remove("open", "publication-drawer"); $("#drawer").setAttribute("aria-hidden", "true"); }

// =================================================================== PROFİL
async function viewProfile(cid) {
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Akademisyenler", href: "#/akademisyenler" }, { label: "…" }]);
  let chat = null;
  if (!(S.result && S.result.chat_id === cid)) {
    setView(`<div class="card card-pad">${skeleton(4)}</div>`);
    try {
      const seq = S.routeSeq;
      const data = await api(`/api/chats/${encodeURIComponent(cid)}`);
      if (seq !== S.routeSeq) return;
      if (!data.result) { setView(emptyState("user", "Profil sonucu bulunamadı", "Bu sohbetin profil sonucu silinmiş olabilir.")); return; }
      S.result = data.result; chat = data.chat;
    } catch { setView(emptyState("user", "Profil bulunamadı", "Bu kayıt silinmiş olabilir.")); return; }
  }
  S.chatId = cid; S.jobId = S.result.job_id;
  rememberVisit("person", cid, S.result.profile.name);
  renderProfile(S.result, chat);
}

// Kapakta kendiliğinden kayan bilgi şeridi (fare üstündeyken durur)
function mountSlider(box) {
  if (!box) return;
  const slides = $$(".ph-slide", box), dots = $(".ph-dots", box);
  if (!slides.length) return;
  let i = 0, timer = 0;
  dots.innerHTML = slides.length > 1 ? slides.map((_, k) => `<button type="button" aria-label="${k + 1}"></button>`).join("") : "";
  const show = (n) => { i = (n + slides.length) % slides.length; slides.forEach((sl, k) => sl.classList.toggle("on", k === i)); $$("button", dots).forEach((d, k) => d.classList.toggle("on", k === i)); };
  const start = () => { clearInterval(timer); if (slides.length > 1) timer = setInterval(() => { if (!box.isConnected) clearInterval(timer); else show(i + 1); }, 4200); };
  dots.onclick = (e) => { const b = e.target.closest("button"); if (b) { show($$("button", dots).indexOf(b)); start(); } };
  const prev = $(".ph-prev", box), next = $(".ph-next", box);
  if (prev) prev.onclick = () => { show(i - 1); start(); };
  if (next) next.onclick = () => { show(i + 1); start(); };
  if (slides.length < 2) $(".ph-ctrl", box)?.setAttribute("hidden", "");
  box.onmouseenter = () => clearInterval(timer); box.onmouseleave = start;
  show(0); start();
}
// API sırası korunur: YÖK Akademik, ardından kurum.
async function loadPortraits(button, jobId, round = 0) {
  let data;
  try { data = await api(`/api/jobs/${encodeURIComponent(jobId)}/photos`, { quiet: true }); } catch { return; }
  const loaded = (await Promise.all((data.photos || []).map((p) => new Promise((done) => {
    const probe = new Image();
    probe.onload = () => done(p); probe.onerror = () => done(null); probe.src = p.url;
  })))).filter(Boolean);
  if (!button.isConnected) return;
  if (loaded.length) {
    let img = $("img", button);
    if (!img) { img = new Image(); img.alt = ""; $(".av", button).append(img); }
    if (img.getAttribute("src") !== loaded[0].url) img.src = loaded[0].url;
  }
  button.portraits = loaded;
  button.dispatchEvent(new Event("portraitsready"));
  $(".ph-count", button)?.remove();
  if (loaded.length > 1) {
    button.insertAdjacentHTML("beforeend", `<span class="ph-count" aria-hidden="true">${loaded.length} foto</span>`);
    button.setAttribute("aria-label", `${loaded.length} fotoğraf ve iletişim`);
  }
  if (data.pending && round < 5) setTimeout(() => button.isConnected && loadPortraits(button, jobId, round + 1), 5000);
}
function photoPop(src, linksHtml) {
  const layer = document.createElement("div");
  layer.className = "photo-pop";
  layer.innerHTML = `<div class="folder-scrim"></div><div class="pp-card" role="dialog" aria-modal="true" aria-label="Fotoğraf ve iletişim">
    <button class="icon-btn pp-close" type="button" aria-label="Kapat">${icon("x")}</button>
    <div class="pp-gallery">
      <div class="pp-photo" aria-label="Profil fotoğrafları"></div>
      <div class="pp-nav" hidden>
        <button type="button" aria-label="Önceki fotoğraf">${icon("chevron")}</button>
        <span role="status" aria-live="polite"></span>
        <button type="button" aria-label="Sonraki fotoğraf">${icon("chevron")}</button>
      </div>
    </div>
    <div class="pp-links">${linksHtml || `<span class="faint">İletişim bilgisi yok.</span>`}</div></div>`;
  document.body.appendChild(layer);
  hydrateIcons(layer);
  const card = $(".pp-card", layer), scrim = $(".folder-scrim", layer);
  const frame = $(".pp-photo", layer), nav = $(".pp-nav", layer);
  const [prev, next] = nav.querySelectorAll("button");
  let at = 0, drag = null, shots = [];
  const mark = i => {
    at = i;
    $("span", nav).textContent = `${at + 1} / ${shots.length}`;
    prev.disabled = !at;
    next.disabled = at >= shots.length - 1;
  };
  const show = i => {
    if (!shots.length) return;
    mark(Math.max(0, Math.min(i, shots.length - 1)));
    frame.scrollTo({ left: at * frame.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const render = () => {
    const selected = shots.length > 1 ? shots[at]?.url : null;
    const preview = $("img", src);
    shots = src.portraits?.length ? src.portraits : preview ? [{ url: preview.src }] : [];
    nav.hidden = shots.length < 2;
    frame.classList.toggle("slides", !nav.hidden);
    frame.replaceChildren(...shots.map(shot => {
      const img = new Image();
      img.alt = shot.label || "Profil fotoğrafı";
      img.draggable = false;
      img.src = shot.url;
      const slide = document.createElement("div");
      slide.className = "pp-slide";
      slide.append(img);
      return slide;
    }));
    if (!shots.length) {
      frame.append($(".av", src).cloneNode(true));
      return;
    }
    mark(Math.max(0, shots.findIndex(s => s.url === selected)));
    frame.scrollLeft = at * frame.clientWidth;
  };
  render();
  src.addEventListener("portraitsready", render);
  prev.onclick = () => show(at - 1);
  next.onclick = () => show(at + 1);
  frame.onscroll = () => {
    if (!drag && frame.clientWidth && shots.length > 1) {
      const index = Math.round(frame.scrollLeft / frame.clientWidth);
      if (index !== at && index >= 0 && index < shots.length) mark(index);
    }
  };
  frame.onpointerdown = e => {
    if (nav.hidden || e.pointerType !== "mouse" || e.button !== 0) return;
    frame.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, left: frame.scrollLeft, id: e.pointerId };
    frame.classList.add("dragging");
  };
  frame.onpointermove = e => {
    if (drag?.id === e.pointerId) frame.scrollLeft = drag.left + drag.x - e.clientX;
  };
  frame.onpointerup = frame.onpointercancel = frame.onlostpointercapture = e => {
    if (drag?.id !== e.pointerId) return;
    const delta = drag.x - e.clientX;
    drag = null;
    frame.classList.remove("dragging");
    show(at + (e.type === "pointerup" && Math.abs(delta) > 30 ? Math.sign(delta) : 0));
  };
  revealCard(card, scrim);
  const close = () => {
    document.removeEventListener("keydown", onKey);
    src.removeEventListener("portraitsready", render);
    dismissCard(card, () => layer.remove(), scrim);
  };
  const onKey = e => {
    if (e.key === "Escape") close();
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      show(at + (e.key === "ArrowLeft" ? -1 : 1));
    }
  };
  document.addEventListener("keydown", onKey);
  $(".pp-close", layer).onclick = scrim.onclick = close;
}
function evidence(ids) {
  return (ids || []).map((id) => {
    const p = S.result.publications.find((x) => x.id === id);
    return p ? `<a class="ev" href="#" data-open="${reg(p, { jid: S.result.job_id, pid: p.id, person: S.result.profile.name })}" title="${esc(p.title)}">${esc(id)} · ${esc(p.title)}</a>` : "";
  }).join("");
}
function claims(items, tl = false) {
  if (!items?.length) return `<p class="muted">Desteklenen bir çıkarım bulunamadı.</p>`;
  return items.map((c) => `<div class="claim"><strong>${esc(tl ? c.period : c.label)}</strong>${esc(c.text)}<div>${evidence(c.evidence)}</div></div>`).join("");
}
// Akademik basamaklar: Arş. Gör. → Dr. Öğr. Üyesi → Doç. Dr. → Prof. Dr. Ulaşılan basamaklar dolu, bulunulan basamak yanıp söner.
const LADDER = [["Arş. Gör.", /ara[şs]t[ıi]rma\s*g[öo]r|ar[şs]\.?\s*g[öo]r/i], ["Dr. Öğr. Üyesi", /[öo][ğg]r\w*\.?\s*[üu]ye|yard[ıi]mc[ıi]\s*do[çc]|yrd/i], ["Doç. Dr.", /do[çc]/i], ["Prof. Dr.", /prof/i]];
function ladderStep(role) {
  const r = String(role || "");
  if (LADDER[3][1].test(r)) return 3;
  if (LADDER[1][1].test(r)) return 1;
  if (LADDER[2][1].test(r)) return 2;
  return LADDER[0][1].test(r) ? 0 : -1;
}
function careerLadder(career, title) {
  const years = [null, null, null, null];
  (career || []).forEach((x) => {
    const i = ladderStep(x.role), y = Math.min(...(String(x.period || "").match(/\b(?:19|20)\d{2}\b/g) || []).map(Number));
    if (i >= 0 && Number.isFinite(y)) years[i] = years[i] ? Math.min(years[i], y) : y;
  });
  const top = Math.max(ladderStep(title), ...years.map((y, i) => (y ? i : -1)));
  if (top < 0) return "";
  const tick = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7.5"/></svg>';
  const all = top === 3;
  const lead = all ? `Dört basamağın tümü tamamlandı${years[3] ? `; profesörlüğe ${years[3]} yılında ulaşıldı` : ""}.`
    : `Şu an ${LADDER[top][0]} basamağında; sıradaki basamak ${LADDER[top + 1][0]}.`;
  return `<section class="card card-pad ladder-card ${all ? "all" : ""}"><div class="card-title">${icon("cap")}Akademik basamaklar<span class="spacer"></span>${all ? `<span class="ladder-done">${tick}Tamamlandı</span>` : ""}</div>
    <p class="ladder-lead">${esc(lead)}</p>
    <div class="ladder" style="--to:${(top / 3).toFixed(3)}"><div class="ladder-track"><i></i></div><ol>${LADDER.map(([name], i) => {
      const state = i < top || (all && i === top) ? "done" : i === top ? "now" : "next";
      return `<li class="${state}" style="--i:${i}"><span class="ladder-dot">${state === "next" ? "" : tick}</span><b>${name}</b><small>${years[i] || (state === "next" ? "Sırada" : state === "now" ? "Şu an" : "Geçildi")}</small></li>`;
    }).join("")}</ol></div></section>`;
}
function timeline(items, cls = "") {
  if (!items?.length) return `<p class="muted">Kayıt yok.</p>`;
  return `<ul class="timeline ${cls}">${items.map((x) => `<li><div class="tl-period">${esc(x.period)}</div>
    ${x.role ? `<div class="tl-role">${esc(x.role)}</div>` : ""}<div class="tl-place">${esc(x.place)}</div>
    ${x.unit ? `<div class="tl-unit">${esc(x.unit)}</div>` : ""}${x.note ? `<div class="tl-note">${esc(x.note)}</div>` : ""}</li>`).join("")}</ul>`;
}
function sectionView(rows, cls = "") {
  if (!rows?.length) return `<p class="muted">Kayıt yok.</p>`;
  if ("period" in rows[0]) return timeline(rows, cls);
  if ("title" in rows[0] && "labels" in rows[0]) {
    return `<div class="list-rows">${rows.map((r) => `<div class="list-row"><div class="chips" style="margin-bottom:6px">${(r.labels || []).map((l) => `<span class="chip">${esc(l)}</span>`).join("")}</div>
      <b>${esc(r.title)}</b>${r.detail ? `<div class="chips">${String(r.detail).split(" · ").map((x) => `<span class="chip">${esc(x)}</span>`).join("")}</div>` : ""}${r.extra ? `<div class="faint">${esc(r.extra)}</div>` : ""}</div>`).join("")}</div>`;
  }
  const groups = {};
  rows.forEach((r) => (groups[r.group || ""] ||= []).push(r));
  return Object.entries(groups).map(([g, list]) => {
    const cols = Object.keys(list[0]).filter((k) => !["group", "url"].includes(k));
    const longest = cols.reduce((a, k) => (String(list[0][k] || "").length > String(list[0][a] || "").length ? k : a), cols[0]);
    return `${g ? `<div class="group-title">${esc(g)} · ${list.length}</div>` : ""}<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
      <tbody>${list.map((r) => `<tr>${cols.map((c) => `<td>${c === longest && safeUrl(r.url) ? `<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${esc(r[c])}</a>` : esc(r[c])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }).join("");
}

function profileCourses(rows) {
  if (!rows?.length || rows.some(row => !row["Ders Adı"]))
    return `<div class="card card-pad">${sectionView(rows)}</div>`;
  const groups = new Map(), terms = new Set();
  for (const row of rows) {
    const level = row.group || "Dersler";
    if (!groups.has(level)) groups.set(level, []);
    groups.get(level).push(row);
    if (row["Dönem"]) terms.add(String(row["Dönem"]));
  }
  const fields = new Set(["group","url","Ders Adı","Dönem","Dili","Saat"]);
  function course(row) {
    const url = safeUrl(row.url), name = esc(row["Ders Adı"]);
    const extra = Object.entries(row).filter(([k,v]) => !fields.has(k) && v != null && v !== "");
    return `<article class="course-tile" data-term="${esc(row["Dönem"] || "")}">
      <header>${icon("book")} ${esc(row["Dönem"] || "Dönem belirtilmemiş")}</header>
      <h4>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${name} ${icon("external")}</a>` : name}</h4>
      ${extra.map(([k,v]) => `<small>${esc(k)} · ${esc(v)}</small>`).join("")}
      <footer>${row.Dili ? `<span>${icon("globe")}${esc(row.Dili)}</span>` : ""}
        ${row.Saat != null && row.Saat !== "" ? `<span>${icon("clock")}${esc(row.Saat)} saat</span>` : ""}</footer>
    </article>`;
  }
  return `<div class="course-catalog">
    <div class="course-tools"><label>${icon("search")}<input type="search" placeholder="Ders ara" aria-label="Ders ara"></label>
    <select aria-label="Dönem"><option value="">Tüm dönemler</option>${[...terms].sort().reverse().map(t => `<option>${esc(t)}</option>`).join("")}</select></div>
    ${[...groups].map(([level, list]) => `<section><h3>${esc(level)} <span class="count">${list.length}</span></h3>
      <div class="course-grid">${list.map(course).join("")}</div></section>`).join("")}
    <p hidden role="status">Bu seçimle eşleşen ders bulunamadı.</p></div>`;
}

document.addEventListener("input", event => {
  const catalog = event.target.closest(".course-catalog");
  if (!catalog) return;
  const term = catalog.querySelector("select").value, query = fold(catalog.querySelector("input").value);
  let total = 0;
  catalog.querySelectorAll("section").forEach(group => {
    let count = 0;
    group.querySelectorAll(".course-tile").forEach(tile => {
      tile.hidden = !!((term && tile.dataset.term !== term) || !fold(tile.textContent).includes(query));
      if (!tile.hidden) count++;
    });
    group.hidden = !count;
    group.querySelector(".count").textContent = count;
    total += count;
  });
  catalog.querySelector("[role=status]").hidden = !!total;
});

function renderProfile(r, chat) {
  const p = r.profile, a = r.analysis, y = p.yok || {}, sec = y.sections || {};
  // Birlikte çalışılanlar listesinden kişinin kendisi çıkarılır (YÖK kimliği ya da adı aynı olan kayıt).
  const ownId = (String(p.links?.yok || "").match(/authorGuidId=([0-9A-F]{16})|authorId=([0-9A-F]{16})/) || []).slice(1).find(Boolean) || "";
  if (Array.isArray(y.collaborators)) y.collaborators = y.collaborators.filter((c) => !(ownId && c.yok_id === ownId) && fold(c.name || "") !== fold(p.name || ""));
  const scopusAuthor = String(y.scopus_id || p.scopus_id || "").trim();
  const hasScopusId = /^\d{6,15}$/.test(scopusAuthor);
  const scopusWarning = r.scopus_report?.warning || "";
  const scopusBlocked = hasScopusId && /HTTP 403|Cloudflare/i.test(scopusWarning);
  const key = r.job_id;
  const isFav = !!favPerson(key);
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Akademisyenler", href: "#/akademisyenler" }, { label: p.name }]);
  const links = [
    y.email && `<a class="chip blue" href="mailto:${esc(y.email)}">${icon("mail")}${esc(y.email)}</a>`,
    p.orcid && `<a class="chip teal" href="https://orcid.org/${esc(p.orcid)}" target="_blank" rel="noopener">ORCID ${esc(p.orcid)}</a>`,
    safeUrl(p.links?.yok) && `<a class="chip" href="${esc(safeUrl(p.links.yok))}" target="_blank" rel="noopener">${icon("cap")}YÖK Akademik</a>`,
    safeUrl(p.links?.scholar) && `<a class="chip" href="${esc(safeUrl(p.links.scholar))}" target="_blank" rel="noopener">Google Scholar</a>`,
    safeUrl(p.source_url) && `<a class="chip" href="${esc(safeUrl(p.source_url))}" target="_blank" rel="noopener">${icon("building")}Kurum sayfası</a>`,
  ].filter(Boolean).join("");
  const totalCites = r.publications.reduce((s, x) => s + (x.citations || 0), 0);
  // h-index kaynağa göre gösterilir: kaynaklar farklı yayınları sayar, tek sayıya indirilmez
  const qCounts = publicationQuartiles(r.publications);
  const srcMeta = r.recon?.sources_meta || {};
  const hIndex = [["scholar", "Scholar"], ["openalex", "OpenAlex"]].filter(([k]) => srcMeta[k]?.h_index != null).map(([k, l]) => [srcMeta[k].h_index, l]);
  const tez = y.tez_merkezi || {}, trProjects = y.tr_projects || [];
  const nTheses = Math.max((sec.theses || []).length, (tez.advised || []).length);
  const tabs = [
    ["pubs", "Yayınlar", r.unique_count], ["career", "Akademik geçmiş", (y.career || []).length + (y.education || []).length],
    ["courses", "Dersler", (sec.courses || []).length],
    ["more", "Projeler", (sec.projects || []).length + trProjects.length],
    ["collab", "İş birlikleri", (y.collaborators || []).length + (r.industry || []).length],
    ["patents", "Patentler", patentCount(r.patents)],
    ["score", "Puan sistemi", ""], ["interests", "Ekstra bilgi", ""], ...(r.job_id ? [["news", "Haberler", ""]] : []),
  ];
  // Patentler kendi sekmesinde, ödüller Ekstra bilgi'de; burada projeler (YÖK + TR Dizin TÜBİTAK), üyelikler, sanat.
  const otherSections = [["projects", "Projeler", "briefcase"], ["memberships", "Üyelikler", "users"], ["art", "Sanatsal faaliyetler", "sparkle"]];
  const pubSrc = (x) => ({ jid: r.job_id, pid: x.id, person: p.name });
  S.lists.pubs = r.publications;
  S.listMeta.pubs = { file: p.name, person: p.name, title: p.title, institution: p.institution, cats: true };

  S.collabs = y.collaborators || []; S.collabPubs = r.publications || [];
  const heroInts = (p.verification?.interests?.length ? p.verification.interests.map((x) => cleanInterest(x.value)) : (p.interests || []).map(cleanInterest)).filter(Boolean);
  const root = setView(`
    <section class="card profile-hero identity-hero" data-org-brand>
      <div class="ph-branding"><div class="ph-band identity-cover"><div class="ph-institution">${organizationLogo("universities", orgId(p.institution), p.institution, "band-logo")}<span>${esc(p.institution || "Akademik profil")}</span></div>
      </div>
      <div class="ph-body identity-main">
        <button type="button" class="ph-photo identity-avatar" id="phPhoto" aria-label="Fotoğraf ve iletişim">${avatar(p.name, r.job_id ? `/api/jobs/${encodeURIComponent(r.job_id)}/photo?v=6` : (y.photo || p.photo))}</button>
        <div class="ph-info identity-info">
          <div class="ph-title">${esc(p.title || "Unvan bilinmiyor")}</div>
          <h1>${esc(p.name)}</h1>
          <span class="identity-mail">${esc(y.email || p.email || "")}</span>
          <div class="ph-lines"><span>${esc(p.department || "Bölüm bilinmiyor")}</span></div>
        </div>
        <div class="kebab ph-gear"><button class="icon-btn kebab-btn" type="button" aria-label="Profil ayarları" title="Profil ayarları">${icon("settings")}Profil ayarları ${icon("chevron")}</button><div class="kebab-menu" hidden>
          <button class="btn ${isFav ? "" : "primary"}" id="favPersonBtn" type="button">${icon("star")}${isFav ? "Favorilerde" : "Favorilere ekle"}</button>
          <button class="btn" id="refreshProfileBtn" type="button" title="Yenilenecek bilgileri ve kaynakları seç">${icon("refresh")}Yenile</button>
          <button class="btn" id="followPubsBtn" type="button" title="Yeni yayın yayımlayınca WhatsApp'tan haber ver">${icon("book")}Yayınlarını takip et</button>
        </div></div>
      </div>
      </div><div class="kpis">
        <div class="kpi"><b id="profilePubCount">${count(r.unique_count)}</b><span>benzersiz yayın</span></div>
        <div class="kpi"><b id="profileCitesCount">${count(totalCites)}</b><span>toplam atıf</span></div>
        <div class="kpi"><b>${count((sec.courses || []).length)}</b><span>ders</span></div>
        ${hIndex.length ? `<div class="kpi kpi-h" title="Kaynaklar farklı yayınları saydığı için değerler farklı olabilir. Web of Science ve Scopus değerleri dahil değildir.">${hIndex.map(([v, l]) => `<b>${count(v)}<small>${esc(l)}</small></b>`).join("")}<span>h-index</span></div>` : ""}
        <div class="kpi"><b>${count(nTheses)}</b><span>yönetilen tez</span></div>
        <div class="kpi"><b>${count((y.collaborators || []).length)}</b><span>iş birliği</span></div>
      </div>
    </section>

    <div class="tabs" role="tablist">${tabs.map(([k, l, n], i) => `<button class="tab ${i === 0 ? "active" : ""}" data-tab="${k}" type="button" ${k === "patents" && !n ? "hidden" : ""}>${esc(l)}${n !== "" && n != null ? `<span class="n">${fmtNum(n)}</span>` : ""}</button>`).join("")}</div>

    <div class="panel" data-panel="overview" hidden><div class="stack"><div class="stack" id="analysisBox">${analysisHtml(a)}</div>

      ${false ? `<div class="card card-pad"><div class="card-title">İlgi alanları</div><div class="chips">
        ${(p.verification?.interests?.length ? p.verification.interests.filter((x) => cleanInterest(x.value)).slice(0, 16).map((x) => `<span class="chip" title="${esc(x.sources.join(", "))}">${esc(cleanInterest(x.value))}${x.sources.length > 1 ? `<sup>✓${x.sources.length}</sup>` : ""}</span>`)
          : p.interests.filter(cleanInterest).map((x) => `<span class="chip">${esc(cleanInterest(x))}</span>`)).join("")}</div></div>` : ""}
      ${(r.industry || []).length ? `<div class="card card-pad"><div class="card-title">${icon("building")}Sanayi iş birlikleri<span class="spacer"></span>
        <button class="btn sm" data-tabgo="collab" type="button">Kanıtları gör</button></div><div class="chips">${r.industry.map((x) =>
          `<span class="chip ${x.official ? "teal" : ""}">${x.official ? "✓ " : ""}${esc(x.name)}</span>`).join("")}</div></div>` : ""}
      ${techTrace(r)}
      <p class="faint"><span id="profileSummary">${esc(r.summary || "")}</span> · ${r.elapsed ?? "?"} sn · ${esc(r.llm || "")}${y.updated ? ` · YÖK son güncelleme ${esc(y.updated)}` : ""}</p>
    </div></div>

    <div class="panel active" data-panel="pubs">
      ${r.scopus_report?.note ? `<p class="muted">${esc(r.scopus_report.note)}</p>` : ""}
      ${scopusBlocked ? `<div class="notice"><div><b>${esc(scopusWarning)}</b>
        <p>Mevcut yayınlar korundu. <a class="link" href="https://www.scopus.com/authid/detail.uri?authorId=${scopusAuthor}" target="_blank" rel="noopener">Scopus profilini aç ↗</a></p>
        </div></div>`
        : scopusWarning ? `<p class="muted">${esc(scopusWarning)}</p>` : ""}<div class="publication-actions"><div class="pub-scan-state" id="profileWosState" role="status"></div>${sourcePicker("profileSourcesPicker", PROFILE_SOURCES, r.refresh_preferences?.sources, true)}</div><div id="profilePublications"></div></div>

    <div class="panel" data-panel="interests">${(p.site?.bio || p.bio) ? `<div class="card card-pad" style="margin-bottom:18px"><div class="card-title">${icon("user")}Özgeçmiş<span class="spacer"></span>${safeUrl(p.site?.url) ? `<a class="source-link" href="${esc(safeUrl(p.site.url))}" target="_blank" rel="noopener">${icon("external")}Kurum sayfası</a>` : ""}</div>
        ${String(p.site?.bio || p.bio).split(/(?<=[.!?])\s+(?=Araştırma alanları|Research interests)/i).map((part) => `<p class="bio-text">${esc(part)}</p>`).join("")}
        ${(p.site?.interests || []).length ? `<div class="chips" style="margin-top:10px">${p.site.interests.map((x) => `<span class="chip">${esc(x)}</span>`).join("")}</div>` : ""}${p.site?.office ? `<p class="faint" style="margin:10px 0 0">Ofis: ${esc(p.site.office)}</p>` : ""}</div>` : ""}<div class="extra-info-grid"><section class="card card-pad"><h3>Dergi çeyreği</h3><p class="extra-info-value" id="profileQuartiles">${quartileDistribution(r, qCounts)}</p><p class="faint">SJR sınıflaması, yayın yılına göre derginin en iyi alanı.</p></section><section class="card card-pad"><h3>Kaynak dağılımı</h3><p class="extra-info-value" id="profileSources">${esc(sourceDistribution(r))}</p></section></div><div id="personRank" style="margin-top:18px"></div><div class="extra-info-grid" id="yokStatsBox" style="margin-top:18px"></div>${extraYokHtml(y, sec, r.publications || [])}${siteInfoHtml(p)}</div>
    <div class="panel" data-panel="news"><div class="card card-pad" id="profileNewsBox"></div></div>
    <div class="panel" data-panel="career">${careerLadder(y.career, p.title)}${ownThesesHtml(y, r.updated || r.created || r.finished_at)}<div class="grid-2">
      <div class="card card-pad"><div class="card-title">${icon("briefcase")}Akademik görevler</div>${timeline(y.career, "career")}</div>
      <div class="card card-pad"><div class="card-title">${icon("cap")}Öğrenim</div>${timeline(y.education, "teal")}</div>
      <div class="card card-pad"><div class="card-title">${icon("award")}İdari görevler</div>${sectionView(sec.admin, "gold")}</div>
      <div class="card card-pad"><div class="card-title">${icon("building")}Üniversite dışı deneyim</div>${sectionView(sec.experience)}</div>
    </div><div class="card card-pad" style="margin-top:16px"><div class="card-title">${icon("book")}Editörlük ve hakemlik<span class="spacer"></span>${sec.service ? `<span class="count">${sec.service.length}</span>` : ""}<span class="badge yok">YÖK</span></div>
      ${sec.service ? sectionView(sec.service) : `<p class="faint" style="margin:0">Bu kayıtlar henüz alınmadı. <b>Yenile → Akademik geçmiş</b> ile gelir.</p>`}</div>${!y.career ? `<div class="notice warn" style="margin-top:16px">${icon("info")}<div>Bu profil YÖK ayrıntıları eklenmeden önce hazırlanmış. Güncel bilgiler için profili yeniden oluşturun.</div></div>` : ""}</div>

    <div class="panel" data-panel="courses">${profileCourses(sec.courses)}</div>
    <div class="panel" data-panel="theses"><div class="stack">
      <div><button class="btn sm ghost" type="button" data-panel-back="pubs">${icon("arrow")}Yayınlara dön</button></div>
      <div class="card card-pad t-jury-bar"><div><b>Jüri öner</b><p class="muted" style="margin:2px 0 0">Bir tez seç; konusunda yayın yapan kurum içi ve kurum dışı öğretim üyelerini önerelim.</p></div><button class="btn primary" type="button" data-jury>${icon("users")}Jüri öner</button></div>
      ${tez.own?.length ? `<div class="card card-pad"><div class="card-title">${icon("cap")}Kendi tezleri<span class="spacer"></span><span class="badge tez">Tez Merkezi</span></div>${thesisList(tez.own, false)}</div>` : ""}
      ${tez.advised?.length ? `<div class="card card-pad"><div class="card-title">${icon("users")}Danışmanlık yaptığı tezler<span class="spacer"></span><span class="count">${tez.advised.length}</span><span class="badge tez">Tez Merkezi</span></div>${thesisList(tez.advised, true)}</div>`
        : `<div class="card card-pad"><div class="card-title">${icon("users")}Yönetilen tezler<span class="spacer"></span><span class="badge yok">YÖK</span></div>${sectionView(sec.theses)}</div>`}
    </div></div>
    <div class="panel" data-panel="more"><div class="stack">
      <div class="card card-pad" data-projects-card><div class="card-title">${icon("briefcase")}Projeler<span class="spacer"></span><span class="count">${(sec.projects || []).length + trProjects.length}</span></div>
        ${projectRows(sec.projects || [], trProjects, r.industry) || `<p class="faint" style="margin:0">YÖK'te ve TR Dizin'de proje kaydı yok. Eski profillerde projeler okunamamış olabilir; <b>Yenile → Projeler</b> ile tekrar alınır.</p>`}</div>
      ${["memberships", "art"].filter((k) => (sec[k] || []).length).length ? `<div class="grid-2">${[["memberships", "Üyelikler", "users"], ["art", "Sanatsal faaliyetler", "sparkle"]].filter(([k]) => (sec[k] || []).length).map(([k, l, ic]) => `<div class="card card-pad"><div class="card-title">${icon(ic)}${l}<span class="spacer"></span><span class="count">${sec[k].length}</span><span class="badge yok">YÖK</span></div>${sectionView(sec[k])}</div>`).join("")}</div>` : ""}
    </div></div>

    <div class="panel" data-panel="collab"><div class="stack">${r.job_id ? `<div class="card card-pad"><div class="card-title">${icon("users")}Yeni proje ortağı<span class="spacer"></span><a class="btn sm primary" href="#/ortak?job=${encodeURIComponent(r.job_id)}">${icon("search")}Ortak bul</a></div><p class="muted" style="margin:0">Aynı konuda çalışan ama henüz ortak yayını olmayan akademisyenleri bulur, proje ekibi kurar.</p></div>` : ""}<div id="industryBox">${industryHtml(r.industry)}</div>${(y.collaborators || []).length ? collabCardsHtml(y.collaborators, r.publications || [])
      : `<div class="card">${emptyState("users", "İş birliği bilgisi yok", "YÖK'te birlikte çalıştığı kişi kaydı bulunamadı ya da profil eski sürümle hazırlandı.")}</div>`}</div></div>

    <div class="panel" data-panel="patents"><div class="stack">${(sec.patents || []).length ? `<div class="card card-pad" data-yok-patents><div class="card-title">${icon("file")}Patentler<span class="spacer"></span><span class="count">${sec.patents.length}</span><span class="badge yok">YÖK</span></div>
        <div class="proj-list">${sec.patents.map((x, i) => `<button type="button" class="proj-row" data-yok-patent="${i}"><span class="proj-src yok">YÖK</span><span class="chips">${(x.labels || []).map((l) => `<span class="chip">${esc(l)}</span>`).join("")}</span><b>${esc(x.title)}</b><small>${esc(x.extra || "")}</small></button>`).join("")}</div></div>` : ""}
      <div class="card card-pad" id="patentsBox">${r.patents ? personPatentsHtml(r.patents) : ""}</div>${otherPatentsHtml(r, sec.patents || [])}</div></div>

    <div class="panel" data-panel="score"><div id="scoreBox" class="t-score" data-job-id="${esc(r.job_id || "")}"></div></div>`);

  mountSlider($("#phSlider"));
  const photoButton = $("#phPhoto");
  photoButton.onclick = () => photoPop(photoButton, links);
  if (r.job_id) {
    loadPortraits(photoButton, r.job_id);
  }
  // Yayın kaynaklarından (OpenAlex, Crossref…) gelen bir kayıt aslında patentse (türü patent ya da başlığı YÖK/EPO patentleriyle
  // aynı) yayın listesinde değil, Patentler sekmesinde gösterilir; aynı iş iki yerde görünmez.
  const patentKeys = () => new Set([...(sec.patents || []).map((x) => x.title), ...[...(r.patents?.items || []), ...(r.patents?.possible || [])].flatMap((x) => [x.title, x.title_en])].filter(Boolean).map(fold));
  const pubList = () => { const keys = patentKeys(); return r.publications.filter((x) => !/patent/.test(fold(`${x.type || ""} ${x.venue || ""}`)) && !keys.has(fold(x.title || ""))); };
  $('.tab[data-tab="news"]', root)?.addEventListener("click", () => loadNews($("#profileNewsBox"), `/api/jobs/${encodeURIComponent(r.job_id)}/news`, "Üniversitenin sitesi"), { once: true });
  const publicationTable = mountPublicationTable($("#profilePublications"), "pub", "pubs", pubList(), "year", { rowId: "pubs", sourceFor: pubSrc, extra: { label: "Tezler", count: nTheses + (tez.own || []).length, panel: "theses" } });
  if (p.name) tfCard($('[data-panel="more"] .stack'), { person: p.name, institution: p.institution || "" }, "Bu akademisyenin üniversitesinden, takım listesinde ya da danışman olarak adının geçtiği Teknofest takımları. Satıra tıklayınca takım ayrıntısı açılır.");
  const drawPubs = () => publicationTable.update(pubList());
  S.redrawPubs = drawPubs;
  mountSetAside($("#profilePublications"), r, drawPubs);

  $("#refreshProfileBtn").onclick = () => refreshProfileModal(r);
  $("#followPubsBtn").onclick = async (e) => {
    const btn = e.currentTarget, aid = srcMeta.openalex?.id || "";
    if (!p.orcid && !aid) { toast("Bu profilde ORCID ya da OpenAlex kimliği yok; yayınları güvenilir biçimde takip edilemez."); return; }
    btn.disabled = true;
    try {
      const res = await post("/api/follows", { name: p.name, title: p.title || "", institution: p.institution || "", orcid: p.orcid || "", author_id: aid });
      toast(`${icon("book")} ${esc(p.name)} takipte; ${res.known} mevcut yayın kaydedildi. Yeni yayınlar WhatsApp'tan bildirilecek.`);
      btn.innerHTML = `${icon("book")}Takipte`;
    } catch (err) { toast(esc(err.message || "Takibe alınamadı.")); btn.disabled = false; }
  };
  loadYokStats(r.job_id);
  loadPersonRank(r.job_id);
  bindProjectModals(r);
  bindSourcePicker($("#profileSourcesPicker"), (sources) => runProfileRefresh(r, ["publications"], sources));
  $("#favPersonBtn").onclick = async () => {
    const btn = $("#favPersonBtn");
    try {
      if (favPerson(key)) { await api(`/api/favorites/people/${encodeURIComponent(key)}`, { method: "DELETE" }); toast("Favorilerden çıkarıldı."); }
      else {
        await post("/api/favorites/people", { item: { name: p.name, title: p.title, institution: p.institution, department: p.department,
          photo: y.photo, email: y.email, chat_id: r.chat_id, job_id: r.job_id, papers: r.unique_count } });
        toast(`${icon("star")} Favori akademisyenlere eklendi.`);
      }
      await loadFav();
      const on = !!favPerson(key);
      btn.className = `btn ${on ? "" : "primary"}`; btn.innerHTML = `${icon("star")}${on ? "Favorilerde" : "Favorilere ekle"}`;
    } catch (e) { toast(esc(e.message)); }
  };
  // eski profiller ya da değişen eşleştirme kuralı: kayıtlı veriden yeniden hesaplanır (dış istek yok)
  if (!r.industry || r.industry_v !== INDUSTRY_V) refreshIndustry(true);
  loadWos(r, drawPubs);
  if (r.refresh_report?.warnings?.length) {
    const reportKey = `${r.job_id}:${r.refresh_report.at}`;
    const warnings = r.refresh_report.warnings.filter(w => w !== scopusWarning);
    if (warnings.length && !refreshNotices.has(reportKey)) { refreshNotices.add(reportKey); toast(esc(warnings.join(" ")), 9000); }
  }
  void root;
}

// Sanayi iş birlikleri: YÖK deneyim/proje/patent, TR Dizin projeleri ve ortak yazar kurumlarından,
// Sanayi ve Teknoloji Bakanlığı Ar-Ge / Tasarım Merkezi listesiyle eşleştirilerek çıkarılır.
function industryHtml(list) {
  const head = `<div class="card-title">${icon("building")}Sanayi ve Ar-Ge iş birlikleri</div>`;
  if (!list) return `<div class="card card-pad">${head}<div class="loading-line"><span class="spinner"></span>Hesaplanıyor…</div></div>`;
  if (!list.length) return `<div class="card card-pad">${head}<p class="muted" style="margin:0">Yayın, YÖK deneyimi, proje ve patent kayıtlarında firma izi bulunamadı.
    Gizli sözleşmeler ve yayına dönüşmeyen işler bu kaynaklarda görünmez.</p></div>`;
  return `<div class="card card-pad">${head}
    <p class="muted" style="margin:0 0 6px">✓ işaretli firmalar Sanayi ve Teknoloji Bakanlığı Ar-Ge / Tasarım Merkezi listesinde kayıtlı.</p>
    ${list.map((x) => `<div class="thesis"><b>${esc(x.name)}</b>
      <div class="chips">${x.official ? `<span class="chip teal">✓ ${esc(x.kinds.join(" · ") || "Ar-Ge Merkezi")}</span>` : `<span class="chip">Listede yok</span>`}
        ${x.cities.slice(0, 3).map((c) => `<span class="chip">${esc(c)}</span>`).join("")}
        ${x.sectors.slice(0, 2).map((c) => `<span class="chip blue">${esc(c)}</span>`).join("")}
        ${x.centers > 1 ? `<span class="chip">${x.centers} merkez</span>` : ""}</div>
      ${x.evidence.map((e) => `<div class="variants"><b style="display:inline;font-size:inherit">${esc(e.type)}:</b> ${esc(e.text)}
        ${e.pub ? `<span class="cite" data-pub="${esc(e.pub)}">${esc(e.pub)}</span>` : ""}${e.org && e.org !== x.name ? ` <span class="faint">(${esc(e.org)})</span>` : ""}</div>`).join("")}</div>`).join("")}</div>`;
}

const INDUSTRY_V = 2;  // app/industry.py VERSION

// Akademisyenin TÜBİTAK (ARDEB) projeleri; özetinde iş birliği yapılan resmi Ar-Ge firması geçiyorsa işaretlenir.
function tubitakHtml(projects, industry) {
  const firmsOf = (title) => (industry || []).filter((e) => e.evidence.some((v) => v.type === "TÜBİTAK projesi" && v.text.includes(title)));
  return `<div class="card-title">${icon("briefcase")}TÜBİTAK projeleri<span class="spacer"></span><span class="count">${projects.length}</span><span class="badge trdizin">TR Dizin</span></div>
    ${projects.map((x) => `<div class="thesis"><b>${esc(x.title)}</b><div class="chips"><span class="chip">${esc(x.year || "")}</span>${x.role ? `<span class="chip blue">${esc(x.role)}</span>` : ""}${x.group ? `<span class="chip">${esc(x.group)}</span>` : ""}${x.number ? `<span class="chip">No ${esc(x.number)}</span>` : ""}
      ${firmsOf(x.title).map((f) => `<span class="chip teal">${icon("building")}${esc(f.name)}</span>`).join("")}
      <a class="chip" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">TR Dizin ${icon("external")}</a></div>
      ${x.abstract ? `<details><summary>Proje özeti</summary><div class="abs">${esc(x.abstract)}</div></details>` : ""}</div>`).join("")}`;
}

// Proje penceresi (tam ekran): ekip, bütçe, konu/özet, tarihler, destek türü. Kaynak YÖK ya da TR Dizin (TÜBİTAK).
const PROJECT_LABELS = { projeAdi: "Proje adı", projeTuruAd: "Proje türü", projeDurumuAd: "Durum", butcesi: "Bütçe", paraBirimi: "Para birimi",
  baslangicTarihi: "Başlangıç", bitisTarihi: "Bitiş", bitisyil: "Bitiş yılı", ekip: "Ekip", projeKonusu: "Konu", konu: "Konu", ozet: "Özet",
  projeOzeti: "Özet", destekleyenKurum: "Destekleyen kurum", kurumAdi: "Kurum", projeNo: "Proje no", projedekiGoreviAd: "Görevi", firmaPayi: "Firma payı", toplamABKatkisi: "Toplam AB katkısı", toplamMaliyet: "Toplam maliyet",
  turkiyedenOrtaklar: "Türkiye'den ortaklar", ortaklar: "Ortaklar", anahtarKelimeler: "Anahtar kelimeler", kurulus: "Kuruluş" };
const projectLabel = (k) => PROJECT_LABELS[k] || k.replace(/([a-zçğıöşü])([A-ZÇĞİÖŞÜ])/g, "$1 $2").replace(/^./, (c) => c.toLocaleUpperCase("tr-TR"));
// Projeler listesi: YÖK ve TR Dizin (TÜBİTAK) kayıtları tek listede, tam satır; kaynağı kartın köşesinde.
function projectRows(yok, tubitak, industry) {
  const firmsOf = (title) => (industry || []).filter((e) => e.evidence.some((v) => v.type === "TÜBİTAK projesi" && v.text.includes(title)));
  const a = yok.map((x, i) => `<button type="button" class="proj-row" data-project="yok:${i}"><span class="proj-src yok">YÖK</span>
      <span class="chips">${(x.labels || []).map((l) => `<span class="chip">${esc(l)}</span>`).join("")}</span><b>${esc(x.title)}</b>
      ${x.detail ? `<span class="proj-sub">${esc(String(x.detail).replace(/(\d+(?:[.,]\d+)?\s*[A-Z]{3}) \d+ · /, "$1 · "))}</span>` : ""}${x.extra ? `<small>${esc(x.extra)}</small>` : ""}</button>`);
  const b = tubitak.map((x, i) => `<button type="button" class="proj-row" data-project="tubitak:${i}"><span class="proj-src tubitak">TÜBİTAK</span>
      <span class="chips">${x.group ? `<span class="chip">${esc(x.group)}</span>` : ""}${x.role ? `<span class="chip blue">${esc(x.role)}</span>` : ""}${x.number ? `<span class="chip">No ${esc(x.number)}</span>` : ""}${firmsOf(x.title).map((f) => `<span class="chip teal">${esc(f.name)}</span>`).join("")}</span>
      <b>${esc(x.title)}</b>${x.year ? `<small>${esc(String(x.year))}</small>` : ""}</button>`);
  return a.length + b.length ? `<div class="proj-list">${a.join("")}${b.join("")}</div>` : "";
}
// Sekmeli kayıt penceresi (tam ekran): tabs = [[başlık, html], …]; boş sekmeler gösterilmez.
function openRecordModal(source, title, chips, tabs) {
  const shown = tabs.filter(([, html]) => html);
  openModal(`<div class="project-modal"><div class="pm-head"><span class="proj-src ${source === "YÖK" ? "yok" : "tubitak"}">${esc(source)}</span>${chips.filter(Boolean).map((l) => `<span class="chip">${esc(l)}</span>`).join("")}</div>
    <h2>${esc(title)}</h2>
    <div class="pm-tabs" role="tablist">${shown.map(([label], i) => `<button type="button" role="tab" data-pm-tab="${i}" class="${i ? "" : "on"}">${esc(label)}</button>`).join("")}</div>
    ${shown.map(([, html], i) => `<div class="pm-pane ${i ? "" : "on"}" data-pm-pane="${i}">${html}</div>`).join("")}</div>`);
  const box = $(".modal-box"); box.classList.add("modal-full");
  $$("[data-pm-tab]", box).forEach((b) => b.onclick = () => {
    $$("[data-pm-tab]", box).forEach((x) => x.classList.toggle("on", x === b));
    $$("[data-pm-pane]", box).forEach((x) => x.classList.toggle("on", x.dataset.pmPane === b.dataset.pmTab));
  });
}
const pmRows = (rows) => { const html = rows.filter(([, v]) => v).map(([k, v, cls]) => `<div class="pm-row"><small>${esc(k)}</small><span class="${cls || ""}">${esc(String(v))}</span></div>`).join(""); return html ? `<div class="pm-table">${html}</div>` : ""; };
const pmPeople = (people, ic = "user") => people.length ? `<div class="pm-people">${people.map((m) => `<button type="button" class="pm-person" data-person-name="${esc(m.name)}" title="Akademisyeni aç">${icon(ic)}<span><b>${esc(m.name)}</b>${m.unit ? `<small>${esc(m.unit)}</small>` : ""}</span>${m.role ? `<i class="pm-role ${/Yürütücü|Yönetici|Koordinatör/.test(m.role) ? "lead" : ""}">${esc(m.role)}</i>` : ""}</button>`).join("")}</div>` : "";
const pmDate = (s) => { const m = String(s || "").match(/(\d{2})\.(\d{2})\.(\d{4})/); if (m) return new Date(+m[3], +m[2] - 1, +m[1]); const y = String(s || "").match(/\b(?:19|20)\d{2}\b/); return y ? new Date(+y[0], 0, 1) : null; };
// Proje özeti: süre çubuğu (başlangıç → bitiş, geçen süre dolu), ardından tür / durum / bütçe / ekip kutuları.
function pmOverview(d) {
  const a = pmDate(d.start), b = pmDate(d.end), now = new Date();
  let span = "";
  if (a && b && b > a) {
    const months = Math.max(1, Math.round((b - a) / 2629800000)), done = /tamam|bitti|sonuç/i.test(d.status || "") || b <= now;
    const pct = done ? 100 : Math.max(4, Math.min(100, Math.round((now - a) / (b - a) * 100)));
    const len = months >= 12 ? `${Math.floor(months / 12)} yıl${months % 12 ? ` ${months % 12} ay` : ""}` : `${months} ay`;
    span = `<div class="pm-span"><div class="pm-span-ends"><span><small>Başlangıç</small><b>${esc(d.start)}</b></span><em>${len}</em><span><small>Bitiş</small><b>${esc(d.end)}</b></span></div>
      <div class="pm-span-bar ${done ? "done" : ""}"><i style="--p:${pct}%"></i></div></div>`;
  }
  const facts = [["Tür", d.type], ["Durum", d.status, /tamam|bitti|sonuç/i.test(d.status || "") ? "ok" : /devam|yürü/i.test(d.status || "") ? "live" : ""], ["Bütçe", d.budget, "money"], ["Ekip", d.team?.length ? `${d.team.length} kişi` : ""]]
    .filter(([, v]) => v).map(([k, v, cls]) => `<div class="pm-fact ${cls || ""}"><small>${k}</small><b>${esc(String(v))}</b></div>`).join("");
  return span + (facts ? `<div class="pm-fact-grid">${facts}</div>` : "") + pmRows([...(span ? [] : [["Başlangıç tarihi", d.start], ["Bitiş tarihi", d.end]]), ...(d.more || [])]);
}
const pmText = (text) => text ? `<div class="pm-text">${esc(text)}</div>` : "";
function openProjectModal(x, source) {
  const f = x.fields || {};
  const budgetOf = (v) => { const t = String(v || "").trim(); const n = Number(t.replace(/[^\d.,]/g, "").replace(",", ".")); return !t || t === "0" ? "" : Number.isFinite(n) && n > 0 ? `${n.toLocaleString("tr-TR")} ${(t.match(/[A-Z]{3}/) || [""])[0] || "TRY"}`.trim() : t; };
  const listTeam = (text) => String(text || "").split(/,\s*/).map((m) => m.trim()).filter((m) => m && !/^\+\d+$/.test(m)).map((m) => { const k = m.match(/^(.*?)\s*\(([^)]*)\)\s*$/); return k ? { name: k[1], role: k[2] } : { name: m, role: "" }; });
  const draw = (d) => openRecordModal(source, d.title || x.title, [d.type, d.status].filter(Boolean), [
    ["Genel bilgiler", pmOverview(d)
      + (d.url ? `<a class="btn sm" style="margin-top:12px" href="${esc(d.url)}" target="_blank" rel="noopener">${icon("external")}${source === "CORDIS" ? "CORDIS kaydı" : "TR Dizin kaydı"}</a>` : "")],
    [`Proje ekibi${d.team?.length ? ` (${d.team.length})` : ""}`, pmPeople(d.team || [])],
    [d.subjectLabel || "Konu", pmText(d.subject) || (d.loading ? `<div class="loading-line"><span class="spinner"></span>YÖK'ten okunuyor…</div>` : "")],
    ...(d.extraTabs || []),
  ]);
  if (source === "YÖK") {
    const dates = String(x.extra || "").split(" · ");
    const base = { title: x.title, type: (x.labels || [])[0] || "", status: (x.labels || [])[1] || "", start: dates[0] || "", end: dates[1] || "",
      budget: budgetOf(f.butcesi || (String(x.detail || "").match(/^[\d.,]+\s*[A-Z]{3}/) || [""])[0]), team: listTeam(f.ekip || String(x.detail || "").split(" · ").slice(1).join(" · ")), subject: "", loading: true };
    draw(base);
    const jid = S.result?.job_id, opened = $(".project-modal");
    if (!jid) return;
    // Konu ve tam ekip YÖK'ün proje ayrıntısından (tek istek, kayıt başına saklanır).
    api(`/api/jobs/${encodeURIComponent(jid)}/yok-record?${new URLSearchParams({ kind: "project", title: x.title })}`, { quiet: true })
      .then((d) => { if (opened?.isConnected) draw({ ...base, ...d, budget: budgetOf(d.budget) || base.budget, team: d.team?.length ? d.team : base.team, loading: false }); })
      .catch(() => { if (opened?.isConnected) draw({ ...base, loading: false, subject: "" }); });
    return;
  }
  // TÜBİTAK (TR Dizin), TEYDEB ve CORDIS kayıtları: veri kayıtla birlikte gelir.
  const more = Object.entries(f).filter(([k, v]) => v && !["ekip", "butcesi"].includes(k)).map(([k, v]) => [projectLabel(k), v]);
  draw({ title: x.title, type: (x.labels || [])[0] || x.group || "", status: (x.labels || [])[1] || "", start: x.extra || String(x.year || ""), end: "", budget: f.toplamABKatkisi || "",
    team: f.ekip ? listTeam(f.ekip) : x.role ? [{ name: S.result?.profile?.name || "", role: x.role }].filter((m) => m.name) : [], subject: x.abstract || "", subjectLabel: "Özet",
    more: [["Proje no", x.number], ...more], url: safeUrl(x.url) });
}
// YÖK patent kaydı: genel bilgiler, başvuru ve buluş sahipleri, buluş özeti (özet ve sınıf YÖK'ün patent ayrıntısından).
function openYokPatent(x) {
  const people = (text) => String(text || "").split(",").map((n) => ({ name: n.trim() })).filter((m) => m.name);
  const [applicants, inventors] = String(x.detail || "").split(" · ");
  const [number, year] = String(x.extra || "").split(" · ");
  const draw = (d) => openRecordModal("YÖK", d.title, [d.type, d.category].filter(Boolean), [
    ["Genel bilgiler", pmRows([["Başlık", d.title], ["Patent no", d.number], ["Yıl", d.year], ["Dosya türü", d.type], ["Kategori", d.category], ["Patent sınıfı", d.classes]])],
    ["Başvuru sahipleri", (d.applicants.length ? `<h4 class="pm-sub">Başvuru sahibi</h4>${pmPeople(d.applicants, "building")}` : "") + (d.inventors.length ? `<h4 class="pm-sub">Buluş sahipleri</h4>${pmPeople(d.inventors)}` : "")],
    ["Buluş özeti", pmText(d.abstract) || (d.loading ? `<div class="loading-line"><span class="spinner"></span>YÖK'ten okunuyor…</div>` : "")],
  ]);
  const base = { title: x.title, number: number || "", year: year || "", type: (x.labels || []).at(-1) || "", category: (x.labels || [])[0] || "", classes: "", applicants: people(applicants), inventors: people(inventors), abstract: "", loading: true };
  draw(base);
  const jid = S.result?.job_id, opened = $(".project-modal");
  if (!jid) return;
  api(`/api/jobs/${encodeURIComponent(jid)}/yok-record?${new URLSearchParams({ kind: "patent", title: x.title })}`, { quiet: true })
    .then((d) => { if (opened?.isConnected) draw({ ...base, ...d, applicants: (d.applicants || []).map((n) => ({ name: n })), inventors: (d.inventors || []).map((n) => ({ name: n })), loading: false }); })
    .catch(() => { if (opened?.isConnected) draw({ ...base, loading: false }); });
}
function bindProjectModals(r) {
  const y = r.profile?.yok || {}, yok = y.sections?.projects || [], tub = y.tr_projects || [], patents = y.sections?.patents || [];
  $$("[data-project]").forEach((row) => row.onclick = () => { const [kind, i] = row.dataset.project.split(":"); const x = (kind === "yok" ? yok : tub)[+i]; if (x) openProjectModal(x, kind === "yok" ? "YÖK" : "TÜBİTAK"); });
  $$("[data-yok-patent]").forEach((row) => row.onclick = () => { const x = patents[+row.dataset.yokPatent]; if (x) openYokPatent(x); });
}

// Patentler (EPO Open Patent Services). Anahtar (.env EPO_KEY/EPO_SECRET) yoksa sekme hiç görünmez.
const patentCount = (d) => (d?.items?.length || 0) + (d?.possible?.length || 0);
const UNI_RX = /[üu]n[iı]versit|university/i;
const PAT = [];  // modalda açılacak patentler (data-patent dizini)
function patentRow(x) {
  PAT.push(x);
  return `<div class="thesis patent-sheet"><b><a href="#" data-patent="${PAT.length - 1}" title="Özgün belgeyi aç">${esc(x.title)}</a></b>${x.title_en ? `<div class="faint">${esc(x.title_en)}</div>` : ""}
    <div class="chips"><span class="chip">${esc(x.year || "?")}</span>
      ${x.applicants.map((a) => `<span class="chip ${UNI_RX.test(a) ? "blue" : "teal"}">${icon(UNI_RX.test(a) ? "cap" : "building")}${esc(a)}</span>`).join("")}
      ${(x.academics || []).map((a) => `<span class="chip gold">${icon("user")}${esc(a)}</span>`).join("")}
      ${safeUrl(x.url) ? `<a class="chip" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${esc(x.numbers[0])} ${icon("external")}</a>` : ""}</div>
    <div class="faint" style="margin-top:6px">Buluş sahipleri: ${esc(x.inventors.join(", ") || "—")}${x.numbers.length > 1 ? ` · diğer yayınları: ${esc(x.numbers.slice(1).join(", "))}` : ""}</div>
    ${x.abstract || hasFulltext(x) ? `<details class="pat-text" data-pnums="${esc(x.numbers.join("|"))}"><summary>${hasFulltext(x) ? "Özet ve açıklama" : "Özet"}</summary>
      ${x.abstract ? `<div class="abs">${esc(x.abstract)}</div>` : ""}${hasFulltext(x) ? `<div class="pat-desc"></div>` : ""}</details>` : ""}</div>`;
}
// Patent modalı: künye, özet ve özgün belgenin taranmış sayfaları (EPO; sayfalar kaydırdıkça yüklenir).
async function openPatent(x) {
  openModal(`<div class="pat-modal"><header class="pat-header"><h2>${esc(x.title)}</h2>${x.title_en ? `<div class="faint">${esc(x.title_en)}</div>` : ""}
    <div class="chips"><span class="chip">${esc(x.year || "?")}</span>${x.numbers.map(n => `<span class="chip">${esc(n)}</span>`).join("")}
    ${safeUrl(x.url) ? `<a class="chip" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">Espacenet ${icon("external")}</a>` : ""}</div>
    <details class="pat-metadata"><summary>Özet ve başvuru bilgileri</summary><p>${esc(x.applicants.join(" · "))}</p><p>Buluş sahipleri: ${esc(x.inventors.join(", ") || "—")}</p>${x.abstract ? `<div class="abs">${esc(x.abstract)}</div>` : ""}</details></header>
    <div id="patPages"><div class="loading-line"><span class="spinner"></span>Belge EPO'dan alınıyor…</div></div></div>`);
  const box = $("#patPages");
  let d;
  try { d = await api(`/api/patents/document?${x.numbers.map(n => `n=${encodeURIComponent(n)}`).join("&")}`); }
  catch (error) { d = { pages: 0, error: error.message }; }
  if (!box.isConnected || $("#modal").hidden) return;
  if (!d.pages) { box.innerHTML = `<p class="faint">${esc(d.error || "Bu patentin taranmış belgesi EPO'da yok.")}</p>`; return; }
  box.innerHTML = `<div class="pat-toolbar"><button class="btn sm" data-pat-prev aria-label="Önceki sayfa">←</button><label>Sayfa <select class="select" data-pat-page aria-label="Belge sayfası">${Array.from({ length: d.pages }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join("")}</select> / ${d.pages}</label><button class="btn sm" data-pat-next aria-label="Sonraki sayfa">→</button><span class="spacer"></span><button class="btn sm" data-pat-minus aria-label="Uzaklaştır">−</button><output>100%</output><button class="btn sm" data-pat-plus aria-label="Yakınlaştır">+</button><button class="btn sm" data-pat-reset>Sayfayı sığdır</button></div><div class="pat-viewport" tabindex="0" aria-label="Patent belgesi; büyüttükten sonra sürükleyerek gezinin"><div class="pat-canvas"><img class="pat-document-image" draggable="false" alt=""><p class="pat-image-error" hidden>Sayfa yüklenemedi. Başka sayfa seçip tekrar deneyebilirsiniz.</p></div></div>`;
  const viewport = $(".pat-viewport", box), picture = $(".pat-document-image", box), selector = $("[data-pat-page]", box);
  let current = 1, zoom = 1, drag = null;
  const fit = () => {
    if (!box.isConnected || !picture.naturalWidth) return;
    const ratio = picture.naturalWidth / picture.naturalHeight;
    const width = Math.max(1, Math.min(viewport.clientWidth - 28, (viewport.clientHeight - 28) * ratio));
    picture.style.width = `${Math.round(width * zoom)}px`;
    $("output", box).textContent = `${Math.round(zoom * 100)}%`;
  };
  const zoomTo = value => {
    const old = zoom; zoom = Math.max(.5, Math.min(4, value));
    const x = viewport.scrollLeft + viewport.clientWidth / 2, y = viewport.scrollTop + viewport.clientHeight / 2;
    fit(); viewport.scrollLeft = x * zoom / old - viewport.clientWidth / 2; viewport.scrollTop = y * zoom / old - viewport.clientHeight / 2;
  };
  const go = value => {
    current = Math.max(1, Math.min(d.pages, Number(value))); selector.value = String(current);
    $("[data-pat-prev]", box).disabled = current === 1; $("[data-pat-next]", box).disabled = current === d.pages;
    picture.hidden = false; $(".pat-image-error", box).hidden = true;
    picture.alt = `Patent belgesi, sayfa ${current}`;
    picture.src = `/api/patents/page/${encodeURIComponent(d.source)}/${current}.png`;
    viewport.scrollTop = 0; viewport.scrollLeft = 0;
  };
  picture.onload = fit;
  picture.onerror = () => { picture.hidden = true; $(".pat-image-error", box).hidden = false; };
  selector.onchange = () => go(selector.value);
  $("[data-pat-prev]", box).onclick = () => go(current - 1);
  $("[data-pat-next]", box).onclick = () => go(current + 1);
  $("[data-pat-minus]", box).onclick = () => zoomTo(zoom - .25);
  $("[data-pat-plus]", box).onclick = () => zoomTo(zoom + .25);
  $("[data-pat-reset]", box).onclick = () => { zoom = 1; fit(); viewport.scrollTop = 0; viewport.scrollLeft = 0; };
  viewport.addEventListener("wheel", event => { if (event.ctrlKey || event.metaKey) { event.preventDefault(); zoomTo(zoom * Math.exp(-event.deltaY * .003)); } }, { passive: false });
  const endDrag = () => {
    if (!drag) return;
    const old = drag; drag = null; old.events.abort(); viewport.classList.remove("panning");
    if (viewport.hasPointerCapture(old.id)) viewport.releasePointerCapture(old.id);
  };
  viewport.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.isPrimary === false) return;
    endDrag();
    const events = new AbortController(), options = { signal: events.signal };
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop, events };
    viewport.setPointerCapture(event.pointerId); viewport.classList.add("panning");
    window.addEventListener("pointermove", move => {
      if (!drag || move.pointerId !== drag.id) return;
      if (!viewport.isConnected || (move.pointerType === "mouse" && move.buttons === 0)) { endDrag(); return; }
      move.preventDefault(); viewport.scrollLeft = drag.left - (move.clientX - drag.x); viewport.scrollTop = drag.top - (move.clientY - drag.y);
    }, { ...options, passive: false });
    window.addEventListener("pointerup", endDrag, options); window.addEventListener("pointercancel", endDrag, options); window.addEventListener("blur", endDrag, options);
    document.addEventListener("visibilitychange", () => { if (document.hidden) endDrag(); }, options);
  });
  viewport.addEventListener("lostpointercapture", endDrag);
  const resize = new ResizeObserver(() => { if (!box.isConnected) { resize.disconnect(); endDrag(); } else fit(); }); resize.observe(viewport);
  go(1); hydrateIcons(box);
}

// Açıklama (tam metin) yalnız EP/WO yayınlarında var; detay açılınca istenir, sunucuda süresiz saklanır.
const hasFulltext = (x) => x.numbers.some((n) => /^(EP|WO)/.test(n));
document.addEventListener("toggle", async (e) => {
  const det = e.target;
  if (!det.matches?.("details.pat-text") || !det.open || det.dataset.loaded) return;
  const box = $(".pat-desc", det);
  if (!box) return;
  det.dataset.loaded = "1";
  box.innerHTML = `<div class="loading-line"><span class="spinner"></span>Açıklama EPO'dan alınıyor…</div>`;
  try {
    const q = det.dataset.pnums.split("|").map((n) => `n=${encodeURIComponent(n)}`).join("&");
    const d = await api(`/api/patents/description?${q}`);
    const text = d.text.length > 12000 ? `${d.text.slice(0, 12000)}…` : d.text;
    box.innerHTML = d.text ? `<div class="group-title" style="margin-top:12px">Açıklama · ${esc(d.source)}${d.lang && d.lang !== "tr" ? ` (${esc(d.lang.toUpperCase())})` : ""}</div><div class="abs">${esc(text)}</div>
      ${d.text.length > 12000 ? `<div class="faint" style="margin-top:6px">Metnin devamı Espacenet'te.</div>` : ""}`
      : `<div class="faint" style="margin-top:10px">Bu patentin açıklama metni EPO'da yok.</div>`;
  } catch (err) { delete det.dataset.loaded; box.innerHTML = `<div class="faint" style="margin-top:10px">${esc(err.message)}</div>`; }
}, true);
// Patents and design registrations that publication sources (mostly Scholar) list and neither YÖK nor EPO has: they are
// kept out of the publication list, so without this card they would be shown nowhere.
function otherPatentsHtml(r, yokPatents) {
  const parts = (title) => String(title || "").replace(/^\s*(patent|tasar[ıi]m tesc[iİ]l[iİ])\s*:\s*/i, "").split(/[()]/).map((s) => fold(s).trim()).filter((s) => s.length >= 8);
  const known = [...yokPatents, ...(r.patents?.items || []), ...(r.patents?.possible || [])].flatMap((x) => [...parts(x.title), ...parts(x.title_en)]);
  const rows = (r.publications || []).filter((x) => /patent/.test(fold(`${x.type || ""} ${x.venue || ""}`))
    && !parts(x.title).some((a) => known.some((b) => a.includes(b) || b.includes(a))));
  if (!rows.length) return "";
  return `<div class="card card-pad"><div class="card-title">${icon("file")}Diğer patent ve tasarım tescilleri<span class="spacer"></span><span class="count">${rows.length}</span></div>
    <p class="muted" style="margin:0 0 6px">YÖK ve EPO listesinde bulunmayan, yayın kaynaklarında görünen kayıtlar.</p>
    ${rows.map((x) => `<div class="thesis"><b>${/^https?:/.test(x.url || "") ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)}</b><div class="faint">${esc([x.year, (x.authors || []).join(", "), x.venue].filter(Boolean).join(" · "))}</div></div>`).join("")}</div>`;
}
function personPatentsHtml(d) {
  return `<div class="card-title">${icon("file")}Patentler<span class="spacer"></span><span class="count">${d.items.length}</span><span class="badge">EPO</span></div>
    <p class="muted" style="margin:0 0 6px">Buluş sahibi olarak geçtiği patentler (Espacenet; TR, EP ve WO yayınları). Aynı buluşun farklı ülkelerdeki yayınları tek satırdadır.</p>
    ${d.items.map(patentRow).join("") || (d.possible.length ? "" : `<p class="faint" style="margin:0">Patent bulunamadı.</p>`)}
    ${d.possible.length ? `<details ${d.items.length ? "" : "open"} style="margin-top:10px"><summary class="faint" style="cursor:pointer">${d.possible.length} olası eşleşme: adı tutuyor ama başvuru sahibi kendi kurumu değil (aynı adlı başka biri olabilir)</summary>
      ${d.possible.map(patentRow).join("")}</details>` : ""}`;
}
async function loadFirmPatents(fid, refresh) {
  let d;
  try { d = await api(`/api/firms/${encodeURIComponent(fid)}/patents${refresh ? "?refresh=1" : ""}`); } catch { return; }
  const box = $("#firmPatentsBox"), tab = $(`.tab[data-tab="patents"]`);
  if (!d.enabled || !box || !tab || !location.hash.startsWith(`#/firma/${fid}`)) return;
  tab.hidden = !d.items.length && !d.error;
  $("#patentsN").textContent = fmtNum(d.items.length);
  box.innerHTML = `<div class="card-title">${icon("file")}Patentler<span class="spacer"></span><span class="count">${d.items.length}</span><span class="badge">EPO</span></div>
    <p class="muted" style="margin:0 0 6px">Firmanın başvuru sahibi olduğu patentler (Espacenet; TR, EP ve WO). Mavi: ortak başvuru sahibi üniversite · sarı: buluş sahipleri arasında bu sayfadaki akademisyen.</p>
    ${d.error ? `<div class="notice warn">${icon("info")}<div>${esc(d.error)}.</div></div>` : ""}
    ${d.total > 200 ? `<p class="faint" style="margin:0 0 6px">EPO'da ${fmtNum(d.total)} yayın var; ilk 200 yayın gösteriliyor.</p>` : ""}
    ${d.items.map(patentRow).join("")}`;
  hydrateIcons(box);
}

async function refreshIndustry(quiet) {
  const r = S.result, box = $("#industryBox");
  if (!r || !box) return;
  box.innerHTML = industryHtml(null); hydrateIcons(box);
  try {
    const d = await post(`/api/jobs/${r.job_id}/industry`, {});
    if (S.result !== r) return;
    r.industry = d.industry; r.industry_v = d.industry_v;
    if (!quiet) toast(`${icon("building")} ${d.industry.length} firma bulundu (${fmtNum(d.centers.count || 0)} resmi merkez içinde).`);
  } catch (e) { if (!quiet) toast(esc(e.message)); }
  const now = $("#industryBox");
  if (now && S.result === r) { now.innerHTML = industryHtml(r.industry || []); hydrateIcons(now); }
  const tb = $("#tubitakBox");
  if (tb && S.result === r) { tb.innerHTML = tubitakHtml(r.profile.yok?.tr_projects || [], r.industry); hydrateIcons(tb); }
}

// Yapay zekâ analizi isteğe bağlıdır: profil hemen açılır, analiz düğmeyle üretilir.
function analysisHtml(a) {
  if (a.mode === "unavailable") return "";
  if (a.mode === "pending") {
    return `<div class="card card-pad"><div class="card-title">${icon("sparkle")}Araştırma analizi</div>
      <p class="muted" style="margin:0 0 14px">Yayınlardan araştırma alanları, yöntemler ve yıllara göre odak değişimi çıkarılır.
        Her iddia yayın kimlikleriyle kanıtlanır. Yaklaşık 10 saniye sürer.</p>
      <button class="btn primary" data-analyze type="button">${icon("sparkle")}Yapay zekâ ile analiz et</button></div>`;
  }
  return `<div class="card card-pad"><div class="card-title">${icon("sparkle")}Araştırma özeti<span class="spacer"></span>
      <span class="chip ${a.mode === "mock" ? "gold" : "blue"}">${a.mode === "mock" ? "Kural tabanlı analiz" : "Yapay zekâ · " + esc(a.model || "")}</span>
      <button class="icon-btn" data-analyze type="button" title="Yeniden analiz et">${icon("refresh")}</button></div>
      ${a.summary ? `<p class="summary-text">${esc(a.summary)}</p>` : ""}
      <div class="chips" style="margin-bottom:14px">${(a.areas || []).map((x) => `<span class="chip blue">${esc(x.label)}</span>`).join("")}</div>
      ${claims(a.areas)}</div>
    <div class="grid-2">
      <div class="card card-pad"><div class="card-title">Yöntemler</div>${claims(a.methods)}</div>
      <div class="card card-pad"><div class="card-title">Yıllara göre odak</div>${claims(a.timeline, true)}</div>
    </div>`;
}

async function runAnalysis() {
  const box = $("#analysisBox"), r = S.result;
  if (!box || !r || S.analyzing) return;
  S.analyzing = true;
  box.innerHTML = `<div class="card card-pad"><div class="card-title">${icon("sparkle")}Araştırma analizi</div>
    <div class="loading-line"><span class="spinner"></span>Yapay zekâ ${fmtNum(r.unique_count)} yayını inceliyor, iddialar kanıtlarla doğrulanıyor…</div>${skeleton(3)}</div>`;
  hydrateIcons(box);
  try {
    const a = await post(`/api/jobs/${r.job_id}/analyze`, {});
    if (S.result !== r) return;
    r.analysis = a;
    box.innerHTML = analysisHtml(a); hydrateIcons(box);
    toast(`${icon("sparkle")} Analiz hazır.`);
  } catch (e) {
    box.innerHTML = analysisHtml(r.analysis); hydrateIcons(box);
    toast(esc(e.message));
  } finally { S.analyzing = false; }
}

function thesisList(items, advised) {
  return items.map((x) => `<div class="thesis"><b>${esc(x.title)}</b>${x.alt_title ? `<div class="alt">${esc(x.alt_title)}</div>` : ""}
    <div class="chips"><span class="chip">${esc(x.year)}</span><span class="chip ${x.type === "Doktora" ? "gold" : "blue"}">${esc(x.type)}</span>
      ${advised ? `<span class="chip">${icon("user")}${esc(x.author)}</span>` : ""}<span class="chip">${esc(x.university)}</span>
      ${safeUrl(x.pdf) ? `<button class="chip teal" type="button" data-pdf="${esc(safeUrl(x.pdf))}" data-title="${esc(x.title)}">${icon("book")}PDF oku</button>` : ""}</div>
    ${x.abstract_tr ? `<details><summary>Türkçe özet</summary><div class="abs">${esc(x.abstract_tr)}</div></details>` : ""}
    ${x.abstract_en ? `<details><summary>English abstract</summary><div class="abs">${esc(x.abstract_en)}</div></details>` : ""}
    ${!x.abstract_tr && !x.abstract_en && x.kayitno && x.tezno ? `<details data-tez="${esc(x.kayitno)}|${esc(x.tezno)}"><summary>Özet ve danışman</summary><div class="abs faint">Açınca Tez Merkezi'nden okunur.</div></details>` : ""}</div>`).join("");
}
// Tez özeti yalnız kullanıcı açınca okunur (profil toplanırken çekilmez).
document.addEventListener("toggle", async (e) => {
  const el = e.target;
  if (!el.matches?.("details[data-tez]") || !el.open || el.dataset.loaded) return;
  el.dataset.loaded = "1";
  const box = $(".abs", el), [kayitno, tezno] = el.dataset.tez.split("|");
  box.innerHTML = `<span class="spinner"></span> Tez Merkezi'nden okunuyor…`;
  try {
    const d = await api(`/api/tez/detail?kayitno=${encodeURIComponent(kayitno)}&tezno=${encodeURIComponent(tezno)}`, { quiet: true });
    box.classList.remove("faint");
    box.innerHTML = [d.advisor && `<p><b>Danışman:</b> ${esc(d.advisor)}</p>`, d.abstract_tr && `<p>${esc(d.abstract_tr)}</p>`, d.abstract_en && `<p class="faint">${esc(d.abstract_en)}</p>`].filter(Boolean).join("") || "Bu tez için özet kaydı yok.";
  } catch (err) { el.dataset.loaded = ""; box.textContent = `Okunamadı (${err.message || "bağlantı hatası"}); kapatıp yeniden açarak tekrar deneyebilirsin.`; }
}, true);

function techTrace(r) {
  const rec = r.recon || {}, rcp = rec.recipe || {}, lines = [];
  if (rec.rea) lines.push(`<b>REA keşfi</b>: ${rec.rea.requests} istek · ${rec.rea.api_calls.length} XHR/fetch · içerik: <b>${esc(rec.content_origin || "?")}</b>`);
  if (rec.hidden_api) lines.push(`<b>Gizli API</b>: ${esc(rec.hidden_api.method)} ${esc(rec.hidden_api.url)}`);
  if (rcp.detail) lines.push(`<b>Detay butonu</b>: ${rcp.detail.replayed ? `<span class="ev-ok">tarif tarayıcısız oynatıldı (${rcp.detail.elapsed} sn)</span>` : `REA öğrendi → ${esc(rcp.detail.method)} ${esc(rcp.detail.url)}`}`);
  if (rec.yok_rea) lines.push(`<b>YÖK araması</b>: ${rec.yok_rea.replayed ? `<span class="ev-ok">REA tarifi tekrar oynatıldı (${rec.yok_rea.elapsed} sn)</span>` : `REA formu çözdü → ${esc(rec.yok_rea.method)} ${esc(rec.yok_rea.url)}`}`);
  if (rcp.start_page?.known) lines.push(`<b>Değişiklik algılama</b>: yapı benzerliği %${Math.round(rcp.start_page.similarity * 100)} → ${rcp.start_page.drift ? '<span class="ev-drift">değişmiş, REA yeniden öğrendi</span>' : '<span class="ev-ok">değişmemiş</span>'}`);
  if (rcp.replay) lines.push(`<b>Tarif tekrarı</b>: ${rcp.replay.ok ? `<span class="ev-ok">✓ ${esc(rcp.replay.url)} · ${rcp.replay.elapsed} sn</span>` : `<span class="ev-drift">✗ ${esc(rcp.replay.error)}</span>`}`);
  if (rcp.card) lines.push(`<b>Scrapling adaptive</b>: ${rcp.card === "relocated" ? '<span class="ev-drift">kart benzerlikle yeniden bulundu</span>' : '<span class="ev-ok">aynı seçici</span>'}`);
  if (rec.crawl?.pages) lines.push(`<b>Tarama</b>: ${rec.crawl.pages} sayfa → ${esc(rec.crawl.found_at || "bulunamadı")}`);
  (rec.walls || []).forEach((w) => lines.push(`<b>Duvar</b>: ${esc(w.url)} (${esc(w.reason)}) → aşıldı`));
  return lines.length ? `<details class="card card-pad tech-card"><summary>${icon("settings")}Teknik iz · REA + Scrapling</summary><div class="recon">${lines.map((l) => `<div>${l}</div>`).join("")}</div></details>` : "";
}

// Birlikte çalışılan kişiler: en çok ortak yayını olan başta. Fotoğraf YÖK listesinde gelmez; kişi daha önce
// incelendiyse onun profil fotoğrafı kullanılır, yoksa baş harfler kalır. Kurum logosu fotoğrafın köşesinde durur.
function collabShared(c, pubs) {
  const f = fold(c.name), last = f.split(" ").pop();
  return pubs.filter((pub) => (pub.authors || []).some((a) => fold(a).includes(last) && fold(a)[0] === f[0])).length;
}
function collabCardsHtml(list, pubs) {
  const rows = list.map((c, i) => ({ c, i, shared: collabShared(c, pubs), chat: chatByName(c.name) })).sort((a, b) => b.shared - a.shared || a.i - b.i);
  const top = Math.max(1, ...rows.map((x) => x.shared));
  return `<div class="card co-3d" data-co3d></div><div class="co-list">${rows.map(({ c, i, shared, chat }, k) => `
    <button type="button" class="co-row" data-collab="${i}" style="--i:${Math.min(k, 20)};--w:${Math.round((shared / top) * 100)}%">
      <span class="co-face">${avatar(c.name, c.photo || (chat ? profilePhoto(chat) : c.yok_id ? `/api/yok-photo/${encodeURIComponent(c.yok_id)}` : ""), "av co-av")}${c.institution ? organizationLogo("universities", orgId(c.institution), c.institution, "co-badge") : ""}</span>
      <span class="co-main"><b>${esc(c.name)}</b><span>${esc([c.title, c.institution].filter(Boolean).join(", "))}</span>${c.unit ? `<small>${esc(c.unit)}</small>` : ""}</span>
      <span class="co-side">${shared ? `<b>${fmtNum(shared)}</b><small>ortak yayın</small>` : `<small>YÖK kaydı</small>`}${chat ? `<em>profili hazır</em>` : ""}</span>
    </button>`).join("")}</div>`;
}
// =================================================================== KONU ARAMASI
function topicProgress(wos) {
  if (wos?.status === "skipped") return "";
  if (!wos) return "";
  const count = wos.total == null ? `${fmtNum(wos.checked || 0)} kayıt incelendi` : `${fmtNum(wos.total)} kayıttan ${fmtNum(wos.checked || 0)} kayıt incelendi`;
  const state = { pending: "WoS sırası bekleniyor", running: "WoS taranıyor", done: "WoS taraması tamamlandı", partial: "WoS kısmi sonuç", blocked: "WoS erişimi sağlanamadı", error: "WoS taraması tamamlanamadı" }[wos.status] || "WoS";
  const reason = { record_limit: `Tarama ilk ${wos.limit || 20} kayıtla sınırlı.`, time_budget: "Tarama süresi doldu.", queue_timeout: "Tarama sırası için bekleme süresi doldu.", results_not_fully_loaded: "WoS sonuçlarının bir bölümü yüklenemedi.", access_unavailable: "Diğer kaynaklardan alınan yayınlar gösteriliyor." }[wos.reason] || "";
  return `${["pending", "running"].includes(wos.status) ? '<span class="spinner"></span>' : ""}${esc(state)} · ${esc(count)}${reason ? ` · ${esc(reason)}` : ""}`;
}
// =================================================================== KONULAR: raflar, okuma köşesi, PDF okuyucu
const RECENT_PAPERS_KEY = "academic-recent-papers";
function readRecentPapers() {
  try { const v = JSON.parse(localStorage.getItem(RECENT_PAPERS_KEY) || "[]"); return Array.isArray(v) ? v.filter((x) => x && typeof x.title === "string" && x.title) : []; } catch { return []; }
}
function rememberPaper(p) {
  if (!p?.title) return;
  const keep = { title: p.title, year: p.year || "", venue: p.venue || "", doi: p.doi || "", url: p.url || "", authors: (p.authors || []).slice(0, 6),
    source: p.source || "", sources: p.sources || [], citations: p.citations ?? null, id: p.id || "", at: Date.now() };
  const list = [keep, ...readRecentPapers().filter((x) => fold(x.title) !== fold(p.title))].slice(0, 24);
  try { localStorage.setItem(RECENT_PAPERS_KEY, JSON.stringify(list)); } catch { /* tarayıcı depolaması kapalı olabilir */ }
}
// Kitaplık: dört raflı, ayaklı bir dolap. Kitaplar sırtı dışarıda duran gerçek 3B kutulardır (sırt, kapak, arka
// kapak, sayfa yüzü). Üzerine gelince raftan çekilir; tıklanınca dolaptan çıkıp kapağını göstererek ortaya gelir ve
// modal kitabın kapağından büyüyerek açılır. Kapanınca modal raftaki boş yerine geri küçülür, kitap yerine döner.
const TOME_COLORS = ["#1f3a5f", "#6b2232", "#2f4f3e", "#3b3f47", "#7a5a2b", "#2b5d6b", "#4f3a66", "#8a3b2a", "#24414d", "#5c4a3a"];
const tomeSeed = (text) => { let h = 0; for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const SHELF = { papers: [], topics: [], trending: [], reading: [] };
const SHELF_META = {
  papers: ["clock", "Son okuduklarım", "Açtığın makaleler; tıkla, kaldığın yerden oku."],
  topics: ["search", "Son konularım", "Araştırdığın konular; tıkla, konunun öne çıkan yayınları açılsın."],
  trending: ["flame", "Türkiye gündemi", "Türkiye adresli yayınlarda son 12 ayda en hızlı büyüyen konular (OpenAlex)."],
  reading: ["book", "Okuma köşesi", "Alan seç: Türkiye'den, açık erişimli, son iki yılın en çok atıf alan yayınları."],
};

// Kitap dolaptan çıkar: önce raftan çekilir, sonra dönerek kapağını gösterir ve ekranın ortasına gelir
async function pullTome(tome) {
  if (calmMotion() || !tome.isConnected) return null;
  const r = tome.getBoundingClientRect(), row = tome.closest(".bc-row");
  const fly = document.createElement("div");
  fly.className = "tome-fly";
  fly.dataset.band = tome.dataset.band;
  fly.innerHTML = tome.innerHTML;
  fly.style.cssText = `${tome.style.cssText};--sh:${row?.clientHeight || r.height}px;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
  document.body.appendChild(fly);
  tome.classList.add("opening");
  $(".bc-tip")?.setAttribute("hidden", "");
  const scale = Math.min(2.8, Math.max(1.4, innerHeight * .44 / r.height));
  const dx = innerWidth / 2 - (r.left + r.width / 2), dy = innerHeight / 2 - (r.top + r.height / 2);
  const ease = "cubic-bezier(.3,.7,.2,1)", duration = 680;
  const move = fly.animate([{ transform: "none" }, { transform: "translate3d(0, -12px, 0) scale(1.05)", offset: .28 }, { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})` }], { duration, easing: ease, fill: "forwards" });
  $(".tome-3d", fly).animate([{ transform: "translateZ(calc(var(--d) / -2))" }, { transform: "translateZ(calc(var(--d) / -2 + 70px)) rotateY(-22deg)", offset: .28 },
    { transform: "translateZ(calc(var(--t) / -2)) rotateY(-90deg)" }], { duration, easing: ease, fill: "forwards" });
  await move.finished.catch(() => {});
  return fly;
}
async function fromShelf(tome, open) {
  const fly = await pullTome(tome);
  try { open(); } catch (err) { console.error(err); }
  if (!fly) return;
  tome.classList.remove("opening");
  fly.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, delay: 140, fill: "forwards" }).finished.then(() => fly.remove(), () => fly.remove());
}
function swapModal() {

}
function readingItemHtml(x) {
  const id = reg({ title: x.title, year: x.year, venue: x.venue, doi: x.doi, url: x.url, authors: x.authors, citations: x.citations, source: "openalex", sources: ["openalex"] }, {});
  return `<article class="read-item"><div><b class="read-title" data-open="${id}">${esc(x.title)}</b>
      <p>${esc(x.authors.join(", "))}${x.institutions.length ? ` · <span class="faint">${esc(x.institutions.join(", "))}</span>` : ""}</p>
      <div class="chips"><span class="chip">${esc(x.year || "")}</span>${x.venue ? `<span class="chip">${esc(x.venue)}</span>` : ""}<span class="chip teal">${fmtNum(x.citations)} atıf</span>${x.topic ? `<span class="chip blue">${esc(x.topic)}</span>` : ""}</div></div>
    <div class="read-actions">${x.pdf || x.doi ? `<button class="btn sm primary" type="button" data-pdf="${esc(safeUrl(x.pdf) || "")}" data-doi="${esc(x.doi)}" data-title="${esc(x.title)}">${icon("book")}Oku</button>` : ""}
      ${safeUrl(x.url) ? `<a class="btn sm" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${icon("external")}Kaynak</a>` : ""}</div></article>`;
}
function readingModalHtml(ic, title, sub, foot = "") {
  return `<div class="reading-modal"><header class="reading-head"><span class="reading-ic">${icon(ic)}</span><div><h2>${esc(title)}</h2><p class="muted">${sub}</p></div></header>
    <div class="reading-list"><div class="loading-line"><span class="spinner"></span>Kitap açılıyor…</div></div>${foot}</div>`;
}
async function fillReadingList(url, emptyTitle, note = (d) => "") {
  const list = $(".reading-list");
  try {
    const d = await api(url, { quiet: true });
    if (!list?.isConnected) return null;
    list.innerHTML = (note(d) ? `<p class="notice">${icon("info")}<span>${esc(note(d))}</span></p>` : "")
      + (d.items.map(readingItemHtml).join("") || emptyState("book", emptyTitle, "Konu bulucuda bütün kaynaklarda aramayı dene."));
    hydrateIcons(list);
    if (!calmMotion()) $$(".read-item", list).slice(0, 10).forEach((el, i) => el.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 340, delay: 160 + i * 45, easing: EASE, fill: "backwards" }));
    return d;
  } catch (e) { if (list?.isConnected) list.innerHTML = `<p class="notice warn">${esc(e.message)}</p>`; return null; }
}
async function openReadingShelf(cat, label, where = "TR") {
  const place = where === "world" ? "Dünya genelinden" : `${where === "TR" ? "Türkiye" : new Intl.DisplayNames(["tr"], { type: "region" }).of(where)} adresli`;
  openModal(readingModalHtml("book", label || "Okuma köşesi", `${place}, açık erişimli, son iki yılın en çok atıf alan yayınları · OpenAlex`));
  const d = await fillReadingList(`/api/reading/${encodeURIComponent(cat)}?where=${where}`, "Bu rafta yayın yok");
  if (d?.icon && $(".reading-ic")) $(".reading-ic").innerHTML = icon(d.icon);
}
// Konu kitabı: konu bulucuya gitmeden konunun öne çıkan yayınları modalda listelenir
async function openTopicShelf(t) {
  const sub = t.trend ? `Son 12 ayda ${fmtNum(t.trend.count)} yayın (geçen yıl ${fmtNum(t.trend.prev)}, +%${t.trend.growth})${t.name && t.name !== t.label ? ` · ${esc(t.name)}` : ""} · OpenAlex`
    : "Konunun en çok atıf alan güncel yayınları · OpenAlex";
  openModal(readingModalHtml(t.trend ? "flame" : "search", t.label, sub,
    `<footer class="reading-foot"><span class="muted">Daha geniş tarama için Crossref, TR Dizin, OpenAIRE ve diğer kaynaklar da aranabilir.</span><button class="btn" type="button" data-finder="${esc(t.q || t.label)}">${icon("search")}Bütün kaynaklarda ara</button></footer>`));
  await fillReadingList(t.id ? `/api/topic-works?id=${encodeURIComponent(t.id)}&where=${t.where || "TR"}` : `/api/topic-works?q=${encodeURIComponent(t.q)}`, "Bu konuda yayın bulunamadı",
    (d) => d.scope === "world" ? "Türkiye adresli yayın az olduğu için dünya genelinden en çok atıf alanlar gösteriliyor." : "");
}
// Raf levhası: o raftaki bütün kitaplar
function openShelfAll(id) {
  const [ic, title] = SHELF_META[id], items = SHELF[id] || [];
  const row = (i, main, sub, extra = "") => `<button class="sa-item" type="button" data-sa="${id}" data-i="${i}"><span class="sa-spine" style="--c:${TOME_COLORS[tomeSeed(main) % TOME_COLORS.length]}"></span><span class="sa-text"><b>${esc(main)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</span>${extra}</button>`;
  const max = Math.max(1, ...items.map((t) => t.count || 0));
  const body = {
    papers: () => items.map((p, i) => row(i, p.title, [p.year, p.venue, (p.authors || []).slice(0, 2).join(", ")].filter(Boolean).join(" · "))),
    topics: () => items.map((t, i) => row(i, t.name, new Date(t.at).toLocaleDateString("tr-TR"))),
    trending: () => items.map((t, i) => row(i, t.name_tr || t.name, `${fmtNum(t.count)} yayın · geçen yıl ${fmtNum(t.prev)}`, `<span class="sa-bar"><i style="width:${Math.round((t.count || 0) / max * 100)}%"></i></span><em class="sa-growth">+%${t.growth}</em>`)),
    reading: () => items.map((c, i) => row(i, c.label, "Açık erişimli, çok atıf alan yayınlar", `<span class="sa-ic">${icon(c.icon)}</span>`)),
  }[id]().join("");
  openModal(`<div class="reading-modal"><header class="reading-head"><span class="reading-ic">${icon(ic)}</span><div><h2>${esc(title)}</h2><p class="muted">${items.length} kitap · ${esc(SHELF_META[id][2])}</p></div></header>
    <div class="sa-list">${body || emptyState("book", "Bu raf boş", "")}</div></div>`);
  if (!calmMotion()) $$(".sa-item").slice(0, 14).forEach((el, i) => el.animate([{ opacity: 0, transform: "translateX(-12px)" }, { opacity: 1, transform: "none" }], { duration: 300, delay: 180 + i * 35, easing: EASE, fill: "backwards" }));
}
function openShelfItem(kind, x) {
  if (kind === "papers") openPaper(reg(x, {}));
  else if (kind === "topics") openTopicShelf({ q: x.name, label: x.name });
  else if (kind === "trending") openTopicShelf({ id: x.id, name: x.name, label: x.name_tr || x.name, trend: x });
  else if (kind === "reading") openReadingShelf(x.id, x.label);
}
document.addEventListener("click", (e) => {
  const tome = e.target.closest(".tome:not(.ghost)");
  if (tome) {
    e.preventDefault();
    const d = tome.dataset;
    const [kind, i] = d.bookPaper != null ? ["papers", d.bookPaper] : d.bookTopic != null ? ["topics", d.bookTopic] : d.bookTrend != null ? ["trending", d.bookTrend] : ["reading", null];
    const x = kind === "reading" ? SHELF.reading.find((c) => c.id === d.bookCat) : SHELF[kind][+i];
    if (x) fromShelf(tome, () => openShelfItem(kind, x));
    return;
  }
  const plate = e.target.closest("[data-shelf-all]");
  if (plate) { e.preventDefault(); openShelfAll(plate.dataset.shelfAll); return; }
  const sa = e.target.closest("[data-sa]");
  if (sa) { const x = SHELF[sa.dataset.sa]?.[+sa.dataset.i]; if (x) { openShelfItem(sa.dataset.sa, x); swapModal(); } return; }
  const finder = e.target.closest("[data-finder]");
  if (finder) { const q = finder.dataset.finder; closeModal(); location.hash = `#/ara?q=${encodeURIComponent(q)}`; return; }
  const pdfBtn = e.target.closest("[data-pdf]");
  if (pdfBtn) { e.preventDefault(); openPdfReader(pdfBtn.dataset.pdf || "", pdfBtn.dataset.doi || "", pdfBtn.dataset.title || "PDF"); }
});
// Uygulama içi PDF okuyucu: kitap gibi soldan açılır; kapalı PDF'te açık erişim kopyası aranır
async function openPdfReader(url, doi, title) {
  const layer = document.createElement("div");
  layer.className = "pdf-layer";
  layer.innerHTML = `<div class="pdf-scrim"></div><section class="pdf-reader" role="dialog" aria-modal="true" aria-label="PDF okuyucu">
    <header><span class="pdf-ic">${icon("book")}</span><b>${esc(title)}</b><span class="spacer"></span><a class="btn sm" target="_blank" rel="noopener" data-pdf-ext hidden>${icon("external")}Yeni sekmede aç</a>
      <button class="icon-btn" type="button" data-pdf-close aria-label="Kapat">${icon("x")}</button></header>
    <div class="pdf-body"><div class="loading-line"><span class="spinner"></span>PDF açılıyor; yayıncı kapattıysa açık erişim kopyası aranıyor…</div></div></section>`;
  document.body.appendChild(layer); hydrateIcons(layer);
  const reader = $(".pdf-reader", layer), body = $(".pdf-body", layer);
  let objectUrl = "";
  const scrim = $(".pdf-scrim", layer);
  revealCard(reader, scrim);
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    dismissCard(reader, () => { if (objectUrl) URL.revokeObjectURL(objectUrl); layer.remove(); }, scrim);
  };
  // Esc yalnız okuyucuyu kapatır; arkadaki modal açık kalır
  const onKey = (e) => { if (e.key === "Escape") { e.stopImmediatePropagation(); e.preventDefault(); close(); } };
  document.addEventListener("keydown", onKey, true);
  layer.addEventListener("click", (e) => { if (e.target.closest("[data-pdf-close]") || e.target.classList.contains("pdf-scrim")) close(); });
  try {
    const res = await fetch(`/api/pdf?url=${encodeURIComponent(url)}&doi=${encodeURIComponent(doi)}`);
    if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || `HTTP ${res.status}`); }
    const source = res.headers.get("X-Source-Url") || url;
    objectUrl = URL.createObjectURL(await res.blob());
    if (!layer.isConnected) { URL.revokeObjectURL(objectUrl); return; }
    body.innerHTML = `<iframe class="pdf-frame" src="${objectUrl}" title="${esc(title)}"></iframe>`;
    const ext = $("[data-pdf-ext]", layer); if (safeUrl(source)) { ext.href = safeUrl(source); ext.hidden = false; }
  } catch (e) {
    if (!layer.isConnected) return;
    const landing = safeUrl(url) || (doi ? `https://doi.org/${doi}` : "");
    body.innerHTML = `<div class="pdf-fail">${icon("info")}<h3>PDF açılamadı</h3><p>${esc(e.message)}</p>${landing ? `<a class="btn primary" href="${esc(landing)}" target="_blank" rel="noopener">${icon("external")}Yayıncı sayfasına git</a>` : ""}</div>`;
    hydrateIcons(body);
  }
}
// Makale modalı: yazarlar ve kurumları tıklanabilir (profil / üniversite sayfası)
async function loadPaperAuthors(p) {
  const host = $("#mAuthors");
  if (!host || !p.doi) return;
  try {
    const d = await api(`/api/paper/authors?doi=${encodeURIComponent(p.doi)}`, { quiet: true });
    if (!host.isConnected || !d.items.length) return;
    const tr = (a) => a.institutions.some((i) => i.country === "TR") ? 0 : 1;
    const items = d.items.map((a, i) => ({ ...a, i })).sort((x, y) => tr(x) - tr(y) || x.i - y.i), more = Math.max(0, items.length - 8);
    host.innerHTML = `<div class="m-h">Yazarlar ve kurumları <small class="faint">${items.length} yazar${items.some((x) => !tr(x)) ? " · Türkiye adresliler önde" : ""}</small></div><div class="m-authors">${items.map((a, n) => {
      const c = chatByName(a.name);
      const href = c ? `#/profil/${encodeURIComponent(c.id)}` : `#/akademisyenler?q=${encodeURIComponent(a.name)}`;
      const insts = a.institutions.map((i) => i.uni_id ? `<a class="m-inst tr" href="#/universite/${esc(i.uni_id)}" data-close-modal>${organizationLogo("universities", i.uni_id, i.name, "m-inst-logo")}${esc(i.name)}</a>`
        : `<span class="m-inst">${esc(i.name)}${i.country ? ` <small>${esc(i.country)}</small>` : ""}</span>`).join("");
      return `<div class="m-author"${n >= 8 ? " hidden" : ""}><a class="m-author-name" href="${esc(href)}" data-close-modal title="${c ? "Profili aç" : "YÖK'te ara"}">${avatar(a.name, c ? profilePhoto(c) : "", "av m-av")}<span>${esc(a.name)}</span>${c ? `<i class="chip teal">profil</i>` : ""}</a>${insts ? `<div class="m-insts">${insts}</div>` : ""}</div>`; }).join("")}${more ? `<button class="link m-more" type="button">+${more} yazarın tümünü göster</button>` : ""}</div>`;
    hydrateIcons(host);
    $(".m-more", host)?.addEventListener("click", (e) => { $$(".m-author[hidden]", host).forEach((x) => { x.hidden = false; }); e.currentTarget.remove(); });
    $$("[data-close-modal]", host).forEach((a) => a.addEventListener("click", () => closeModal()));
  } catch { /* yazar bilgisi isteğe bağlı */ }
}

async function viewSearch(q, requestedSources = "") {
  let selected = requestedSources ? requestedSources.split(",").filter((key) => TOPIC_SOURCES.includes(key)) : null;
  if (!selected?.length) { try { selected = JSON.parse(localStorage.getItem("topic-sources")); } catch { /* tercih */ } }
  if (!Array.isArray(selected) || !selected.filter((key) => TOPIC_SOURCES.includes(key)).length) selected = [...TOPIC_SOURCES];
  selected = selected.filter((key) => TOPIC_SOURCES.includes(key));
  researchPage("ara", "Konu bul", q ? "OpenAlex, Crossref, Semantic Scholar, TR Dizin, OpenAIRE ve WoS kayıtları kaynaklarıyla birleştirilir." : "Konunu Türkçe ya da İngilizce yaz; yayınları kaynaklarına göre karşılaştır.",
    `${finderDesk("searchForm", { label: "Hangi konuyu arıyorsun?", area: `<input id="sInput" value="${esc(q || takeDraft())}" maxlength="300" placeholder="ör. deprem mühendisliği" autocomplete="off">`,
      fields: sourcePicker("topicSourcePicker", TOPIC_SOURCES, selected), button: `${icon("search")}Ara` })}
    <div id="sResults"></div>${q ? "" : `<div id="shelves"></div>`}`, { actions: q ? `<a class="btn sm" href="#/ara">${icon("arrow")}Yeni arama</a>` : "" });
  const search = () => {
    const value = $("#sInput").value.trim();
    if (value.length < 3) return;
    const hash = `#/ara?q=${encodeURIComponent(value)}&sources=${selected.join(",")}`;
    if (location.hash === hash) viewSearch(value, selected.join(",")); else location.hash = hash;
  };
  bindSourcePicker($("#topicSourcePicker"), (sources) => {
    selected = sources;
    try { localStorage.setItem("topic-sources", JSON.stringify(sources)); } catch { /* tercih */ }
    search();
  });
  $("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); search(); });
  const box = $("#sResults"), routeHash = location.hash;
  if (!q) { renderAgenda($("#shelves")); return; }
  box.innerHTML = `<div id="topicSources" class="src-status"></div><div id="topicProgress" class="loading-line" role="status" aria-live="polite"><span class="spinner"></span>Akademik kaynaklar taranıyor…</div><div id="topicError"></div><div id="topicTable">${scanAnim("topic", q)}</div>`;
  const active = () => box.isConnected && location.hash === routeHash;
  S.listMeta.search = { file: `arama ${q}` };
  const table = mountPublicationTable($("#topicTable"), "s", "search", [], "rel");
  let revision;
  const apply = (r) => {
    rememberVisit("topic", q, q, { sources: selected.join(",") });
    $("#topicSources").innerHTML = Object.entries(r.sources || {}).map(([source, value]) => `<span class="chip ${typeof value === "number" ? "teal" : "gold"}">${esc(SRC_TR[sourceKey(source)] || source)}: ${typeof value === "number" ? fmtNum(value) + " sonuç" : esc(value)}</span>`).join("")
      + (r.english ? `<span class="chip blue">EN: ${esc(r.english)}</span>` : "") + (r.elapsed != null ? `<span class="chip">${esc(r.elapsed)} sn</span>` : "");
    $("#topicProgress").innerHTML = topicProgress(r.wos);
    if (["pending", "running"].includes(r.wos?.status)) document.dispatchEvent(new Event("wos-work-requested"));
    const next = r.revision ?? JSON.stringify(r.papers || []);
    if (next !== revision) { revision = next; table.update(r.papers || []); }
  };
  try {
    await pollSnapshots(() => api(`/api/search?q=${encodeURIComponent(q)}&sources=${selected.join(",")}`), active, apply,
      (r) => !!r.search_id && ["pending", "running"].includes(r.wos?.status),
      (r) => api(`/api/search/${encodeURIComponent(r.search_id)}`));
  } catch (e) {
    if (!active()) return;
    $("#topicProgress").textContent = "Arama güncellenemedi; alınan sonuçlar gösteriliyor.";
    $("#topicError").innerHTML = `<div class="notice err"><div>${esc(e.message)}</div></div>`;
  }
}

// =================================================================== KÜTÜPHANEM
async function viewLibrary(tab = "papers") {
  const seq = S.routeSeq;
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Kütüphanem" }]);
  await loadFav();
  const papers = [...S.fav.papers].reverse(), people = [...S.fav.people].reverse();
  const tabs = [["papers", "Makaleler", "book"], ["people", "Akademisyenler", "users"], ["universities", "Üniversiteler", "building"], ["firms", "Firmalar", "briefcase"]];
  if (!tabs.some(([id]) => id === tab)) tab = "papers";
  S.lists.fav = papers;
  S.listMeta.fav = { file: "favori makaleler" };
  const institutions = (kind) => {
    const items = [...(S.fav[kind] || [])].reverse(), university = kind === "universities";
    return items.length ? `<div class="library-org-grid">${items.map((item) => `<article class="card library-org-card">${organizationLogo(kind, item.id, item.name)}<div><h3><a href="#/${university ? "universite" : "firma"}/${esc(item.id)}">${esc(item.name)}</a></h3><p>${esc(university ? "Fakülteler, akademisyenler ve öğrenci rehberi" : (item.sectors || []).join(" · "))}</p>${!university && item.cities?.length ? `<span class="faint">${esc(item.cities.join(", "))}</span>` : ""}</div>${organizationSaveButton(kind, item.id)}</article>`).join("")}</div>`
      : `<div class="card">${emptyState(university ? "building" : "briefcase", university ? "Üniversitelerini burada biriktir" : "İlgilendiğin firmaları kaydet", "Kurum sayfasındaki “Kaydet” düğmesiyle kütüphanene ekleyebilirsin.", `<a class="btn sm" href="#/${university ? "universiteler" : "firmalar"}">Keşfet ${icon("arrow")}</a>`)}</div>`;
  };
  setView(`<div class="section-head"><div><span class="eyebrow">KİŞİSEL ARAŞTIRMA ALANIN</span><h1>Kütüphanem</h1><p>Yayınların, akademisyenlerin, üniversitelerin ve firmaların bir arada.</p></div><div class="actions">${papers.length ? exportButtons("fav") : ""}</div></div>
    <div class="tabs library-tabs" role="tablist">${tabs.map(([id, label, ic]) => `<button class="tab ${tab === id ? "active" : ""}" data-tab="${id}" type="button">${icon(ic)}${label}<span class="n">${(S.fav[id] || []).length}</span></button>`).join("")}</div>
    <div class="panel ${tab === "papers" ? "active" : ""}" data-panel="papers"><div class="card">${papers.length ? `<div class="stagger">${papers.map((p, i) => paperCard(p, p.job_id && p.pid ? { jid: p.job_id, pid: p.pid, person: p.person } : {}, i)).join("")}</div>` : emptyState("bookmark", "İlk yayınını kaydet", "Yayınların yanındaki yıldızla araştırma kütüphaneni oluştur.", '<a class="btn sm" href="#/ara">Yayın keşfet →</a>')}</div></div>
    <div class="panel ${tab === "people" ? "active" : ""}" data-panel="people">${people.length ? `<div class="collabs stagger">${people.map((p, i) => `<div class="collab" style="--i:${i}">${avatar(p.name, p.photo || (() => { const c = (p.chat_id && S.chats.find((x) => x.id === p.chat_id)) || chatByName(p.name); return c ? profilePhoto(c) : ""; })())}<div class="c-main"><div class="c-title">${esc(p.title || "")}</div><b><a href="#/profil/${esc(p.chat_id || "")}">${esc(p.name)}</a></b><span>${esc(p.institution || "")}</span><span class="faint">${esc(p.department || "")}</span><div class="chips" style="margin-top:8px"><span class="chip">${fmtNum(p.papers)} yayın</span><button class="chip" data-unfav="${esc(p.key)}" type="button">${icon("x")}Çıkar</button></div></div></div>`).join("")}</div>` : `<div class="card">${emptyState("users", "Takip ettiğin akademisyenler", "Profil sayfasındaki “Favorilere ekle” düğmesiyle buraya kaydet.")}</div>`}</div>
    <div class="panel ${tab === "universities" ? "active" : ""}" data-panel="universities">${institutions("universities")}</div>
    <div class="panel ${tab === "firms" ? "active" : ""}" data-panel="firms">${institutions("firms")}</div>`);
}

// =================================================================== SİSTEM
async function viewSystem() {
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Ayarlar" }]);
  setView(`<div class="section-head"><div><h1>Ayarlar</h1><p>Yapay zekâ, veri kaynakları ve araştırma tercihlerinizi yönetin.</p></div></div>
    <div class="settings-stack">
      <div class="settings-label">Yapay zekâ</div>
      <div class="card card-pad ai-card" id="aiCard">${skeleton(3)}</div>
      <div class="card card-pad ai-card" id="assistantCard">${skeleton(3)}</div>
      <p class="faint" style="margin:-4px 2px 0">Sesli asistan Gemini'nin canlı ses modeliyle çalışır. Yukarıda başka bir sağlayıcı (Claude, OpenAI…) seçili olsa da sesli asistan kayıtlı Gemini anahtarını kullanır; Gemini anahtarı yoksa açılmaz.</p>
      <div class="settings-label">Veri kaynakları</div>
      <div class="settings-two"><div class="card card-pad" id="speedCard">${skeleton(2)}</div>
        <div class="card card-pad ai-card" id="searchCard">${skeleton(2)}</div></div>
      <div class="settings-two"><div class="card card-pad ai-card key-card" id="epoCard">${skeleton(2)}</div>
        <div class="card card-pad ai-card key-card" id="openalexCard">${skeleton(2)}</div></div>
      <div class="settings-label">Puan hesaplama</div>
      <div class="card card-pad" id="scoreCard">${skeleton(3)}</div>
      <div class="settings-label">Bildirimler</div>
      <div class="card card-pad ai-card" id="notifyCard">${skeleton(2)}</div>
      <div class="card card-pad ai-card key-card" id="mailCard">${skeleton(2)}</div>
      <div class="settings-label">Sistem</div>
      <div class="card card-pad"><div class="card-title">${icon("settings")}Site ve veri tarifleri</div>
          <div class="recipe-block"><b>Site tarifleri (REA)</b><p class="muted">REA sitelerin arka plandaki isteklerini öğrenir; sayfa yapısı değişince yeniden öğrenir.</p>
            <div class="actions"><button class="btn sm" type="button" data-recipes>Öğrenilen tarifler</button><button class="btn sm" type="button" data-scan>Değişiklikleri tara</button></div></div>
          <div class="recipe-block"><b>Veri tarifleri</b><p class="muted">Doğrudan okunan kaynaklar: YÖK Akademik, YÖK Atlas ve YÖK İstatistik. "Kontrol et" kaynaktan örnek kayıt alır; yanıtın biçimi değiştiyse burada görünür.</p>
            <div id="contractList" class="contract-grid">${skeleton(2)}</div></div>
          <div class="recipe-block" id="testSourceBlock"></div></div>
    </div>`);
  aiSettingsCard();
  assistantSettingsCard();
  speedSettingsCard();
  searchSettingsCard();
  epoSettingsCard();
  openalexSettingsCard();
  notifySettingsCard();
  mailSettingsCard();
  testSourceBlock();
  scoreSettingsCard();
  contractsCard();
}

// Veri tarifleri: doğrudan API ile okunan kaynakların yanıt biçimi denetimi. "Kontrol et" kaynaktan tek örnek kayıt alır;
// "Tarifi güncelle" boş kalan alanlar için yeni eşlemeyi öğrenir.
async function contractsCard() {
  const host = $("#contractList"); if (!host) return;
  let rows = [];
  try { rows = await api("/api/contracts", { quiet: true }); } catch { host.innerHTML = `<p class="faint">Veri tarifleri okunamadı.</p>`; return; }
  const STATUS = { ok: ["ok", "Çalışıyor"], changed: ["warn", "Alanlar değişti, veri okunuyor"], broken: ["bad", "Bozuk: bazı alanlar boş geliyor"], unknown: ["idle", "Henüz kontrol edilmedi"] };
  const when = (t) => t ? new Date(t * 1000).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const rowHtml = (r, extra = "") => {
    const [cls, text] = STATUS[r.status] || STATUS.unknown, names = r.outputs || {};
    const detail = [r.error && `<span class="ct-bad">${esc(r.error)}</span>`,
      r.empty?.length && `<span class="ct-bad">Boş gelen: ${esc(r.empty.map((k) => names[k] || k).join(", "))}</span>`,
      r.status === "broken" && !r.learnable && `Bu kaynakta eşleme kendiliğinden öğrenilemiyor; ayrıştırıcının güncellenmesi gerekir.`,
      r.blank?.length && `Bu örnekte boş (kişiye göre boş olabilir, sorun değil): ${esc(r.blank.map((k) => names[k] || k).join(", "))}`,
      r.removed?.length && `Kalkan alanlar: <code>${esc(r.removed.slice(0, 8).join(", "))}</code>`,
      r.added?.length && `Yeni alanlar: <code>${esc(r.added.slice(0, 8).join(", "))}</code>`,
      r.learned?.length && `<span class="ct-ok">Öğrenilen: ${esc(r.learned.map((k) => names[k] || k).join(", "))}</span>`,
      Object.keys(r.map || {}).length && `Kayıtlı eşleme: ${Object.entries(r.map).map(([k, m]) => `${esc(names[k] || k)} ← <code>${esc(m.field)}${m.split ? ` (${esc(m.split)} ile ${m.index + 1}. parça)` : ""}</code>`).join(" · ")}`,
      r.parsed && `Örnek: ${Object.entries(r.parsed).filter(([, v]) => v).slice(0, 5).map(([k, v]) => `${esc(names[k] || k)}: <b>${esc(v)}</b>`).join(" · ")}`].filter(Boolean);
    return `<div class="contract-row" data-contract="${esc(r.id)}"><span class="ct-dot ${cls}"></span><div class="ct-main"><b>${esc(r.label)}</b><small>${esc(text)}${r.checked_at ? ` · son kontrol ${esc(when(r.checked_at))}` : ""}</small>
        ${detail.length ? `<div class="ct-detail">${detail.map((d) => `<div>${d}</div>`).join("")}</div>` : ""}${extra}</div>
      <div class="ct-actions"><button class="btn sm" type="button" data-ct-check>${icon("refresh")}Kontrol et</button>${(r.status === "broken" || r.status === "changed") && r.learnable ? `<button class="btn sm primary" type="button" data-ct-relearn>${icon("sparkle")}Tarifi güncelle</button>` : ""}</div></div>`;
  };
  const draw = () => { host.innerHTML = rows.map((r) => rowHtml(r)).join("") || `<p class="faint">Tanımlı veri tarifi yok.</p>`; hydrateIcons(host); bind(); };
  const run = async (id, action) => {
    const el = $(`[data-contract="${id}"]`, host), i = rows.findIndex((r) => r.id === id);
    $$("button", el).forEach((b) => { b.disabled = true; });
    $(".ct-main small", el).textContent = action === "check" ? "Kaynaktan örnek kayıt alınıyor…" : "Yeni eşleme öğreniliyor…";
    try { rows[i] = { ...rows[i], learned: [], error: "", ...(await post(`/api/contracts/${encodeURIComponent(id)}/${action}`, {})) }; }
    catch (e) { rows[i] = { ...rows[i], error: e.message || "İstek başarısız" }; }
    draw();
  };
  const bind = () => $$("[data-contract]", host).forEach((el) => {
    $("[data-ct-check]", el).onclick = () => run(el.dataset.contract, "check");
    if (el.dataset.contract === "yok.istatistik") $("[data-ct-check]", el).title = "Rapor penceresini açıp ilk sayfayı okur (yaklaşık 6 istek, 8-10 sn)";
    const re = $("[data-ct-relearn]", el); if (re) re.onclick = () => run(el.dataset.contract, "relearn");
  });
  draw();
}
// Doçentlik ve akademik teşvik puan tablosu (app/criteria/akademik_puan.json): yalnız sayılar düzenlenir.
const SCORE_KEYS = { toplam_asgari: "Toplam asgari puan", doktora_sonrasi_asgari: "Doktora sonrası asgari", asgari: "Asgari", tavan: "Tavan", atif_basina: "Atıf başına puan",
  ders_basina: "Ders başına puan", doktora: "Doktora tezi", yuksek_lisans: "Yüksek lisans tezi", q1: "Q1", q2: "Q2", q3: "Q3", q4: "Q4", sci_noq: "SCI · çeyrek bilinmiyor", sci: "SCI/SSCI/AHCI",
  intl_other: "ESCI / Scopus / alan endeksi", intl_hakemli: "Diğer uluslararası hakemli", trdizin: "TR Dizin", ulusal_other: "Diğer ulusal hakemli", book_intl: "Uluslararası kitap",
  book_nat: "Ulusal kitap", chapter_intl: "Uluslararası kitap bölümü", chapter_nat: "Ulusal kitap bölümü", conf_intl: "Uluslararası bildiri", conf_nat: "Ulusal bildiri",
  "1": "1 yazar", "2": "2 yazar", "3": "3 yazar", "4": "4+ yazar", agirlik: "Ağırlık (100 üzerinden)", yillik_hedef: "Tam puan için yıllık ham puan", hedef_kat: "Tam puan için alan ortalamasının katı",
  atif_en_az_yayin: "Tam atıf etkisi için en az yayın", atif_yayin_tavani: "Bir yayın en çok kaç kat sayılır", ilk: "1. yazar / tek yazar", sorumlu: "Sorumlu yazar", son: "Son yazar", ikinci: "2. yazar", yurutucu: "Proje yürütücüsü", ekip: "Proje ekip üyesi", patent: "Patent", ders: "Ders" };
async function scoreSettingsCard() {
  const card = $("#scoreCard");
  let cfg = null;
  try { cfg = await api("/api/tools/score-criteria"); } catch { if (card) card.innerHTML = `<p class="muted">Puan tablosu okunamadı.</p>`; return; }
  if (!card?.isConnected) return;
  let tab = "performans";
  const input = (path, value) => `<label class="sc-field"><span>${esc(SCORE_KEYS[path.at(-1)] || path.at(-1))}</span><input type="number" step="any" min="0" value="${esc(String(value))}" data-sc-path="${esc(path.join("."))}"></label>`;
  const numbers = (obj, path) => Object.entries(obj).filter(([, v]) => typeof v === "number").map(([k, v]) => input([...path, k], v)).join("");
  const block = (title, obj, path) => {
    const own = numbers(obj, path), sub = Object.entries(obj).filter(([, v]) => v && typeof v === "object").map(([k, v]) => numbers(v, [...path, k])).join("");
    return own || sub ? `<section class="sc-block"><h4>${esc(title)}</h4><div class="sc-fields">${own}${sub}</div></section>` : "";
  };
  const draw = (message = "") => {
    const root = cfg[tab] || {};
    const general = tab === "docentlik" ? block("Genel eşikler", Object.fromEntries(Object.entries(root).filter(([, v]) => typeof v === "number")), [tab]) + block("Yazar payı (yazar sayısına göre katsayı)", cfg.yazar_payi || {}, ["yazar_payi"])
      : tab === "performans" ? block("Genel", { atif_en_az_yayin: root.atif_en_az_yayin, atif_yayin_tavani: root.atif_yayin_tavani }, [tab]) + block("Yazar sırası (pay; diğer yazarlar 1 / yazar sayısı alır)", root.yazar_sirasi || {}, [tab, "yazar_sirasi"])
      : block("Genel eşikler", Object.fromEntries(Object.entries(root).filter(([, v]) => typeof v === "number")), [tab]) + block("Çeyrek katsayıları", root.q_katsayi || {}, [tab, "q_katsayi"]);
    card.innerHTML = `<div class="card-title">${icon("award")}Puan sistemi tablosu<span class="spacer"></span>
        <div class="t-seg" role="tablist"><button type="button" data-sc-tab="performans" aria-selected="${tab === "performans"}">Performans</button><button type="button" data-sc-tab="docentlik" aria-selected="${tab === "docentlik"}">Doçentlik</button><button type="button" data-sc-tab="tesvik" aria-selected="${tab === "tesvik"}">Akademik teşvik</button></div></div>
      <p class="muted" style="margin:0 0 14px">Profillerdeki puan hesabı bu tabloyu kullanır. ${tab === "performans" ? "Ağırlıklar ve puanlar öneridir; üniversitenin yönergesine göre değiştir." : cfg.dogrulandi ? "" : "Tablo taslaktır; kendi temel alanının resmî ÜAK / teşvik tablosuna göre düzelt."}</p>
      <div class="sc-grid">${general}${Object.entries(root.kalemler || {}).map(([k, v]) => block(v.ad || k, v, [tab, "kalemler", k])).join("")}</div>
      <div class="actions" style="margin-top:14px"><button class="btn primary sm" type="button" data-sc-save>Kaydet</button><span class="muted" data-sc-status role="status">${esc(message)}</span></div>`;
    hydrateIcons(card);
    $$("[data-sc-tab]", card).forEach((b) => b.onclick = () => { collect(); tab = b.dataset.scTab; draw(); });
    $("[data-sc-save]", card).onclick = async () => {
      collect();
      $("[data-sc-status]", card).textContent = "Kaydediliyor…";
      try { cfg = await post("/api/tools/score-criteria", cfg); draw("Kaydedildi; açık profillerde puan sekmesi yeniden açılınca güncellenir."); }
      catch (e) { $("[data-sc-status]", card).textContent = e.message || "Kaydedilemedi."; }
    };
  };
  const collect = () => $$("[data-sc-path]", card).forEach((el) => {
    const value = Number(el.value);
    if (!Number.isFinite(value) || value < 0) return;
    const keys = el.dataset.scPath.split(".");
    let node = cfg;
    keys.slice(0, -1).forEach((k) => { node = node?.[k]; });
    if (node && typeof node[keys.at(-1)] === "number") node[keys.at(-1)] = value;
  });
  draw();
}

// Arama servisleri: Serper.dev ve Google Custom Search anahtarları. Anahtarlar sunucudan geri gelmez (yalnız kayıtlı mı).
// Sesli araştırma asistanı (Konu bul / Danışman bul): adı, sesi, tonu, hitabı ve ek talimatı.
async function assistantSettingsCard() {
  const card = $("#assistantCard");
  let cfg = null;
  try { cfg = await api("/api/settings/assistant"); } catch { if (card) card.innerHTML = `<p class="muted">Asistan ayarları okunamadı.</p>`; return; }
  if (!card?.isConnected) return;
  const TONE = { samimi: "Samimi", resmi: "Resmî", "neşeli": "Neşeli", sakin: "Sakin" };
  const group = (g, label) => `<optgroup label="${label}">${cfg.voices.filter((v) => v.gender === g).map((v) => `<option value="${esc(v.id)}" ${v.id === cfg.voice ? "selected" : ""}>${esc(v.label)} · ${esc(v.style)}</option>`).join("")}</optgroup>`;
  card.innerHTML = `<div class="card-title">${icon("sparkle")}Sesli asistan</div>
    <p class="muted" style="margin:0 0 12px">Asistan düğmesinde, Konu bul ve Danışman bul sayfalarında seninle konuşan asistan. Sesli sohbet Gemini Live ile çalışır; ${cfg.ready ? "Gemini anahtarın kayıtlı." : "<b>Gemini anahtarı gerekir</b> (yukarıdaki Yapay zekâ bölümü)."}</p>
    <form class="ai-form" autocomplete="off">
      <div class="field"><label for="vaName">Adı</label><div class="input"><input id="vaName" maxlength="40" value="${esc(cfg.name)}"></div></div>
      <div class="field"><label for="vaVoice">Sesi</label><select class="select" id="vaVoice">${group("kadın", "Kadın sesleri")}${group("erkek", "Erkek sesleri")}</select></div>
      <div class="field"><label for="vaTone">Konuşma tonu</label><select class="select" id="vaTone">${cfg.tones.map((t) => `<option value="${esc(t)}" ${t === cfg.tone ? "selected" : ""}>${esc(TONE[t] || t)}</option>`).join("")}</select></div>
      <div class="field"><label for="vaAddress">Hitap</label><select class="select" id="vaAddress"><option value="sen" ${cfg.address === "sen" ? "selected" : ""}>Sen</option><option value="siz" ${cfg.address === "siz" ? "selected" : ""}>Siz</option></select></div>
      <div class="field" style="grid-column:1/-1"><label for="vaExtra">Ek talimat <small>isteğe bağlı</small></label><div class="input"><input id="vaExtra" maxlength="600" value="${esc(cfg.extra)}" placeholder="ör. Cevaplarında yöntemleri de kısaca açıkla."></div></div>
    </form>
    <div class="actions"><button class="btn primary sm" type="button" data-va-save>Kaydet</button>
      <button class="btn sm va-preview" type="button" data-va-preview ${cfg.ready ? "" : "disabled"}>${icon("play")}Sesi dene</button></div>
    <p class="muted ai-note" data-va-status role="status"></p>`;
  hydrateIcons(card);
  let player = null;
  $("[data-va-preview]", card).onclick = async (e) => {
    const btn = e.currentTarget, status = $("[data-va-status]", card);
    if (player && !player.paused) { player.pause(); btn.classList.remove("playing"); return; }
    btn.disabled = true; status.textContent = `${$("#vaVoice").selectedOptions[0]?.textContent.split(" · ")[0] || "Ses"} hazırlanıyor…`;
    try {
      const r = await fetch("/api/settings/assistant/preview", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: $("#vaName").value, voice: $("#vaVoice").value, tone: $("#vaTone").value }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Ses örneği alınamadı (${r.status}).`);
      if (player) URL.revokeObjectURL(player.src);
      player = new Audio(URL.createObjectURL(await r.blob()));
      player.onended = () => btn.classList.remove("playing");
      btn.classList.add("playing"); status.textContent = "Çalıyor · kaydetmeden önce farklı ses ve tonları deneyebilirsin.";
      await player.play();
    } catch (err) { status.textContent = err.message || "Ses örneği alınamadı."; }
    finally { btn.disabled = false; }
  };
  $("[data-va-save]", card).onclick = async () => {
    const status = $("[data-va-status]", card);
    status.textContent = "Kaydediliyor…";
    try {
      cfg = { ...cfg, ...await post("/api/settings/assistant", { name: $("#vaName").value, voice: $("#vaVoice").value, tone: $("#vaTone").value, address: $("#vaAddress").value, extra: $("#vaExtra").value }) };
      status.textContent = "Kaydedildi; yeni görüşmelerde geçerli.";
    } catch (e) { status.textContent = e.message || "Kaydedilemedi."; }
  };
}

// Canlı test kaynağı (akademik-iz-poc-test): jüri gösterimi için YÖK ve OpenAlex benzeri test API'si.
async function testSourceBlock() {
  const box = $("#testSourceBlock");
  let cfg = null;
  try { cfg = await api("/api/settings/test-source"); } catch { if (box) box.innerHTML = ""; return; }
  if (!box?.isConnected) return;
  const draw = (message = "") => {
    box.innerHTML = `<b>Canlı test kaynağı</b><p class="muted">Jüri gösterimi için YÖK Akademik ve OpenAlex'i taklit eden test API'si (Hogwarts Üniversitesi · Bahadır Arslan).
        Adres girilince Veri tarifleri'ne test kaynağı eklenir ve test akademisyeni yayın takibine alınır: test projesinde
        <code>python app.py eski</code> sonrası "Kontrol et" farkı bulur, <code>python app.py openalex "…"</code> sonrası bir dakika içinde WhatsApp'tan yeni yayın bildirimi gelir.</p>
      <form class="nt-add ts-form" autocomplete="off"><div class="input"><input id="tsUrl" inputmode="url" placeholder="https://akademik-iz-poc-test.onrender.com" value="${esc(cfg.url || "")}"></div>
        <button class="btn sm" type="submit">Kaydet</button></form>
      ${cfg.enabled ? `<div class="actions"><button class="btn sm" type="button" data-ts-learn>${icon("sparkle")}Test sitesini REA'ya öğret</button>
        <a class="btn sm" href="${esc(cfg.url)}" target="_blank" rel="noopener">${icon("external")}Test panelini aç</a></div>` : ""}
      <p class="muted ai-note" data-ts-status role="status">${esc(message)}</p>`;
    hydrateIcons(box);
    const status = (t) => { $("[data-ts-status]", box).textContent = t; };
    $(".ts-form", box).onsubmit = async (e) => {
      e.preventDefault();
      try { cfg = await post("/api/settings/test-source", { url: $("#tsUrl").value.trim() }); draw(cfg.enabled ? "Kaydedildi; Veri tarifleri'ne test kaynağı eklendi." : "Test kaynağı kapatıldı."); contractsCard(); }
      catch (err) { status(err.message || "Kaydedilemedi."); }
    };
    $("[data-ts-learn]", box)?.addEventListener("click", async (e) => {
      const btn = e.currentTarget; btn.disabled = true; status("Hogwarts kadro sayfası okunuyor (Render uykudaysa ~1 dakika)…");
      try {
        const r = await post("/api/test-source/learn-site", {});
        status(`Öğretildi: ${r.domain} · ${r.elements} yapı öğesi${r.person_on_page ? " · Bahadır Arslan sayfada bulundu" : ""}. Sayfa yapısı değişince "Değişiklikleri tara" farkı bulur.`);
      } catch (err) { status(err.message || "Öğretilemedi."); }
      finally { btn.disabled = false; }
    });
  };
  draw();
}

// WhatsApp bildirimi (QR ile bağlı cihaz): veri tarifi kontrolleri ve REA taramasının sonucu seçilen alıcılara gider.
async function notifySettingsCard() {
  const card = $("#notifyCard");
  let cfg = null;
  try { cfg = await api("/api/settings/notify"); } catch { if (card) card.innerHTML = `<p class="muted">Bildirim ayarları okunamadı.</p>`; return; }
  if (!card?.isConnected) return;
  let poll = null;
  const stopPoll = () => { clearTimeout(poll); poll = null; };
  const waBox = (wa) => {
    if (!wa.available) return `<p class="muted">WhatsApp bileşeni yüklenemedi${wa.why ? `: <b>${esc(wa.why)}</b>` : ""}.<br>${/libmagic/i.test(wa.why || "") ? `Paket kurulu ama sistem kütüphanesi eksik. Terminalde <code>brew install libmagic</code> çalıştırıp sunucuyu yeniden başlat.` : `Kurulum: <code>pip install neonize</code>, sonra sunucuyu yeniden başlat.`}</p>`;
    if (wa.state === "ready") return `<div class="nt-wa ok"><span class="nt-dot"></span><div><b>Bağlı</b><small>${esc(wa.phone || "")} · mesajlar "Kendine mesaj" sohbetine gelir</small></div>
      <button class="btn sm" type="button" data-wa-logout>Bağlantıyı kes</button></div>`;
    if (wa.state === "qr" && wa.qr) return `<div class="nt-qr"><img src="${wa.qr}" alt="WhatsApp QR kodu" width="220" height="220">
      <ol><li>Telefonda WhatsApp'ı aç</li><li><b>Ayarlar → Bağlı cihazlar → Cihaz bağla</b></li><li>Bu kodu okut (kod birkaç saniyede bir yenilenir)</li></ol></div>`;
    if (wa.state === "connecting" || wa.state === "qr") return `<div class="nt-wa"><span class="nt-dot busy"></span><div><b>Bağlanıyor…</b><small>${wa.paired ? "Kayıtlı oturum açılıyor" : "QR kodu hazırlanıyor"}</small></div></div>`;
    return `<div class="nt-wa"><span class="nt-dot off"></span><div><b>Bağlı değil</b><small>${esc(wa.error || "QR okutarak bu bilgisayarı WhatsApp'ına bağlı cihaz olarak ekle.")}</small></div>
      <button class="btn primary sm" type="button" data-wa-connect>WhatsApp'ı bağla</button></div>`;
  };
  const draw = (message = "") => {
    const wa = cfg.whatsapp || {};
    card.innerHTML = `<div class="card-title">${icon("message")}WhatsApp bildirimi</div>
      <p class="muted" style="margin:0 0 12px">Veri tarifi kontrolleri ve site taramasının sonucu WhatsApp'tan seçtiğin alıcılara gelir. Bu bilgisayar WhatsApp'ına bağlı cihaz olarak eklenir (WhatsApp Web gibi).</p>
      <div data-wa>${waBox(wa)}</div>
      <div class="nt-opts">
        <label class="check"><input type="checkbox" id="ntOnly" ${cfg.only_changes ? "checked" : ""}> Otomatik (günlük) kontrolde yalnız sorun olunca gönder <small class="faint">· butonla yapılan kontrol her zaman gönderilir</small></label>
        <label class="check"><input type="checkbox" id="ntDaily" ${cfg.daily ? "checked" : ""}> Uygulama açıkken günde bir kez veri tariflerini kontrol et</label>
      </div>
      <div class="actions"><button class="btn sm" type="button" data-nt-test ${cfg.ready ? "" : "disabled"}>Deneme mesajı gönder</button>
        <button class="btn sm" type="button" data-nt-run ${cfg.ready ? "" : "disabled"}>${icon("refresh")}Şimdi kontrol et ve gönder</button></div>
      <div class="nt-rcpt"><b>Alıcılar</b>
        <label class="check"><input type="checkbox" id="ntSelf" ${cfg.to_self ? "checked" : ""}> Kendime <small class="faint">("Kendine mesaj" sohbeti)</small></label>
        ${cfg.numbers.map((x, n) => `<div class="nt-row">${icon("user")}<span>${esc([x.title, x.name].filter(Boolean).join(" ") || x.phone)}${x.name ? ` <small class="faint">${esc(x.phone)}</small>` : ""}</span><button class="btn sm ghost" type="button" data-nt-edit-number="${n}">Düzenle</button><button class="icon-btn" type="button" data-nt-del-number="${n}" title="Kaldır" aria-label="Kaldır">${icon("x")}</button></div>`).join("")}
        ${cfg.groups.map((g, n) => `<div class="nt-row">${icon("users")}<span>${esc(g.name)} <small class="faint">grup</small></span><button class="icon-btn" type="button" data-nt-del-group="${n}" title="Kaldır" aria-label="Kaldır">${icon("x")}</button></div>`).join("")}
        ${cfg.numbers.length < cfg.max_numbers ? `<form class="nt-add" data-nt-add autocomplete="off">
          <div class="input"><input id="ntNum" inputmode="tel" placeholder="Numara · 0532 123 45 67"></div>
          <select class="select" id="ntNumTitle" aria-label="Unvan"><option value="">Unvan yok</option>${cfg.titles.map((t) => `<option>${esc(t)}</option>`).join("")}</select>
          <div class="input"><input id="ntNumName" maxlength="60" placeholder="Ad soyad (isteğe bağlı)"></div>
          <button class="btn sm" type="submit">${icon("plus")}Kişi ekle</button></form>` : `<p class="faint nt-hint">En çok ${cfg.max_numbers} numara eklenebilir.</p>`}
        ${wa.state === "ready" && cfg.groups.length < cfg.max_groups ? `<button class="btn sm" type="button" data-nt-contacts>${icon("user")}Rehberden seç</button> <button class="btn sm" type="button" data-nt-groups>${icon("users")}Grup seç</button><div data-nt-grouplist></div>` : ""}
        <p class="faint nt-hint">Mesaj kişiye unvanı ve adıyla hitap eder ("Merhaba Prof. Dr. Ayşe Yılmaz, ben Akademik İz asistanıyım.") ve "Akademik İz asistanı" imzasıyla biter; durumlar emojiyle işaretlenir (🟢 sorunsuz, 🟡 değişti, 🔴 bozuk, ⚠️ ulaşılamadı).</p>
        <div class="field nt-url"><label for="ntUrl">Uygulama adresi <small>isteğe bağlı · mesajın sonuna "Kayıt ve karşılaştırma" bağlantısı eklenir</small></label>
          <div class="input"><input id="ntUrl" inputmode="url" placeholder="https://akademik-iz.example.com" value="${esc(cfg.app_url || "")}"></div></div>
        <p class="faint nt-hint">Mesajlar senin numarandan gider. Az sayıda, seni tanıyan kişi ya da grup seç; çok kişiye gönderim numaranın engellenmesine yol açabilir.</p>
      </div>
      <p class="muted ai-note" data-nt-status role="status">${esc(message)}</p>`;
    hydrateIcons(card);
    bind();
    if (["connecting", "qr"].includes(wa.state)) watch();
  };
  const status = (text) => { $("[data-nt-status]", card).textContent = text; };
  const refresh = async (message) => { try { cfg = await api("/api/settings/notify"); } catch { /* eski görünüm kalır */ } draw(message); };
  const watch = () => {  // QR okutulana / bağlanana kadar durum izlenir
    stopPoll();
    poll = setTimeout(async () => {
      if (!card.isConnected) return stopPoll();
      let wa = null;
      try { wa = await api("/api/whatsapp/status", { quiet: true }); } catch { return watch(); }
      const prev = cfg.whatsapp || {};
      cfg.whatsapp = wa;
      if (wa.state !== prev.state) { if (wa.state === "ready") return refresh("WhatsApp bağlandı; deneme mesajı gönderebilirsin."); draw(); return; }
      if (wa.qr !== prev.qr) $("[data-wa]", card).innerHTML = waBox(wa);
      if (["connecting", "qr"].includes(wa.state)) watch();
    }, 2000);
  };
  const save = async (body, done) => {
    status("Kaydediliyor…");
    try { cfg = await post("/api/settings/notify", body); draw(done || "Kaydedildi."); }
    catch (e) { status(e.message || "Kaydedilemedi."); }
  };
  const bind = () => {
    $("[data-wa-connect]", card)?.addEventListener("click", async (e) => {
      e.currentTarget.disabled = true;
      try { cfg.whatsapp = await post("/api/whatsapp/connect", {}); draw(); } catch (err) { status(err.message || "Bağlanılamadı."); }
    });
    $("[data-wa-logout]", card)?.addEventListener("click", async () => {
      if (!confirm("WhatsApp bağlantısı kesilsin mi? Bu bilgisayar bağlı cihazlardan çıkarılır; tekrar bağlamak için QR gerekir.")) return;
      try { await post("/api/whatsapp/logout", {}); refresh("Bağlantı kesildi."); } catch (err) { status(err.message || "Kesilemedi."); }
    });
    $("#ntOnly").onchange = (e) => save({ only_changes: e.target.checked });
    $("#ntDaily").onchange = (e) => save({ daily: e.target.checked });
    $("#ntUrl").onchange = (e) => save({ app_url: e.target.value.trim() }, e.target.value.trim() ? "Uygulama adresi kaydedildi." : "Uygulama adresi kaldırıldı.");
    $("#ntSelf").onchange = (e) => save({ to_self: e.target.checked }, e.target.checked ? "Kendine gönderim açık." : "Kendine gönderim kapalı.");
    $("[data-nt-add]", card)?.addEventListener("submit", (e) => {
      e.preventDefault();
      const phone = $("#ntNum").value.trim(); if (!phone) return;
      save({ numbers: [...cfg.numbers, { phone, title: $("#ntNumTitle").value, name: $("#ntNumName").value.trim() }] }, "Kişi eklendi.");
    });
    // Kayıtlı kişiyi yerinde düzenleme: unvan ve ad (numara aynı kalır)
    $$("[data-nt-edit-number]", card).forEach((b) => { b.onclick = () => {
      const n = Number(b.dataset.ntEditNumber), x = cfg.numbers[n], row = b.closest(".nt-row");
      row.outerHTML = `<form class="nt-row nt-edit" data-nt-edit="${n}" autocomplete="off">${icon("user")}
        <select class="select" aria-label="Unvan"><option value="">Unvan yok</option>${cfg.titles.map((t) => `<option ${t === x.title ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
        <div class="input"><input maxlength="60" value="${esc(x.name || "")}" placeholder="Ad soyad"></div>
        <small class="faint">${esc(x.phone)}</small>
        <button class="btn sm primary" type="submit">Kaydet</button><button class="btn sm" type="button" data-nt-cancel>Vazgeç</button></form>`;
      const form = $(`[data-nt-edit="${n}"]`, card);
      hydrateIcons(form);
      $("input", form).focus();
      $("[data-nt-cancel]", form).onclick = () => draw();
      form.onsubmit = (e) => {
        e.preventDefault();
        const numbers = cfg.numbers.map((y, i) => (i === n ? { ...y, title: $("select", form).value, name: $("input", form).value.trim() } : y));
        save({ numbers }, "Kişi güncellendi.");
      };
    }; });
    $$("[data-nt-del-number]", card).forEach((b) => { b.onclick = () => save({ numbers: cfg.numbers.filter((_, n) => n !== Number(b.dataset.ntDelNumber)) }, "Kişi kaldırıldı."); });
    $$("[data-nt-del-group]", card).forEach((b) => { b.onclick = () => save({ groups: cfg.groups.filter((_, n) => n !== Number(b.dataset.ntDelGroup)) }, "Grup kaldırıldı."); });
    const taken = () => new Set(cfg.numbers.map((n) => String(n.phone).replace(/\D/g, "")));
    const contactBtn = (c) => `<button type="button" class="nt-group nt-contact" data-phone="${esc(c.phone)}" data-name="${esc(c.name)}"><i>${esc(c.name[0])}<img loading="lazy" alt="" src="/api/whatsapp/avatar?phone=${encodeURIComponent(c.phone)}" onerror="this.remove()"></i><span>${esc(c.name)}</span><small class="faint">${esc(c.phone)}</small></button>`;
    const bindContacts = (box) => $$(".nt-contact", box).forEach((b) => { b.onclick = () => save({ numbers: [...cfg.numbers, { phone: b.dataset.phone, name: b.dataset.name, title: "" }] }, "Kişi eklendi; unvanı Düzenle ile verebilirsin."); });
    $("[data-nt-contacts]", card)?.addEventListener("click", async () => {
      const box = $("[data-nt-grouplist]", card); box.innerHTML = `<p class="faint nt-hint">Rehber okunuyor…</p>`;
      try {
        const have = new Set(cfg.numbers.map((n) => String(n.phone).replace(/\D/g, ""))), low = (s) => s.toLocaleLowerCase("tr-TR");
        const list = (await api("/api/whatsapp/contacts")).filter((c) => !have.has(c.phone.replace(/\D/g, "")));
        box.innerHTML = list.length ? `<div class="input nt-find"><input type="search" placeholder="Rehberde ara" aria-label="Rehberde ara"></div><div class="nt-groups">${list.map(contactBtn).join("")}</div>`
          : `<p class="faint nt-hint">Rehberde eklenecek başka kişi yok.</p>`;
        const find = $("input", box);
        if (find) find.oninput = () => $$(".nt-contact", box).forEach((b) => { b.hidden = !(low(b.dataset.name).includes(low(find.value)) || b.dataset.phone.includes(find.value.trim())); });
        bindContacts(box);
      } catch (err) { box.innerHTML = `<p class="nt-hint">${esc(err.message || "Rehber okunamadı.")}</p>`; }
    });
    $("[data-nt-groups]", card)?.addEventListener("click", async (e) => {
      const box = $("[data-nt-grouplist]", card); e.currentTarget.disabled = true; box.innerHTML = `<p class="faint nt-hint">Gruplar okunuyor…</p>`;
      try {
        const chosen = new Set(cfg.groups.map((g) => g.jid));
        const list = (await api("/api/whatsapp/groups")).filter((g) => !chosen.has(g.jid));
        box.innerHTML = list.length ? `<div class="nt-groups">${list.map((g) => `<button type="button" class="nt-group" data-jid="${esc(g.jid)}" data-name="${esc(g.name)}">${icon("users")}<span>${esc(g.name)}</span><small class="faint">${g.members} üye</small></button>${(g.people || []).length ? `<details class="nt-members"><summary>Üyelerden kişi seç</summary><div class="nt-groups">${g.people.filter((p) => !taken().has(p.phone.replace(/\D/g, ""))).map(contactBtn).join("")}</div></details>` : ""}`).join("")}</div>`
          : `<p class="faint nt-hint">Üye olduğun başka grup yok.</p>`;
        hydrateIcons(box);
        $$(".nt-group", box).forEach((b) => { b.onclick = () => save({ groups: [...cfg.groups, { jid: b.dataset.jid, name: b.dataset.name }] }, "Grup eklendi."); });
        bindContacts(box);
      } catch (err) { box.innerHTML = `<p class="nt-hint">${esc(err.message || "Gruplar okunamadı.")}</p>`; }
    });
    $("[data-nt-test]", card).onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true; status("Gönderiliyor…");
      try { const r = await post("/api/settings/notify/test", {}); status(`Gönderildi: ${r.sent.join(", ")}.${r.failed.length ? ` Gönderilemedi: ${r.failed.join("; ")}` : ""}`); }
      catch (err) { status(err.message || "Gönderilemedi."); }
      finally { btn.disabled = false; }
    };
    $("[data-nt-run]", card).onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true; status("Veri tarifleri kontrol ediliyor…");
      try {
        const r = await post("/api/contracts/check-all", {});
        const bad = r.results.filter((x) => x.error || x.status === "changed" || x.status === "broken").length;
        status(`${r.results.length} tarif kontrol edildi, ${bad ? `${bad} tanesinde sorun var` : "hepsi sorunsuz"}. ${r.sent ? "WhatsApp'a gönderildi." : "WhatsApp'a gönderilemedi (bağlantı ya da alıcı yok)."}`);
        contractsCard();
      } catch (err) { status(err.message || "Kontrol başarısız."); }
      finally { btn.disabled = false; }
    };
  };
  draw();
}

// Patentler: Avrupa Patent Ofisi (EPO) Open Patent Services anahtarı. Anahtar yoksa patent sekmeleri kapalı kalır.
async function epoSettingsCard() {
  const card = $("#epoCard");
  let cfg = null;
  try { cfg = await api("/api/settings/search"); } catch { if (card) card.innerHTML = `<p class="muted">Patent ayarları okunamadı.</p>`; return; }
  if (!card?.isConnected) return;
  const draw = (message = "") => {
    card.innerHTML = `<div class="card-title">${icon("file")}Patentler (EPO)</div>
      <p class="muted" style="margin:0 0 12px">Üniversite ve firma patentleri Avrupa Patent Ofisi'nden gelir. Ücretsiz anahtar: developers.epo.org → My Apps → uygulama ekle; oradaki <b>Consumer Key</b> ve <b>Consumer Secret</b> değerlerini girin.</p>
      <form class="ai-form" autocomplete="off">
        <div class="field"><label for="epoKey">Consumer Key</label><div class="input"><input id="epoKey" type="password" autocomplete="new-password" placeholder="${cfg.epo ? "Kayıtlı; değiştirmek için yazın" : "Consumer Key"}"></div></div>
        <div class="field"><label for="epoSecret">Consumer Secret</label><div class="input"><input id="epoSecret" type="password" autocomplete="new-password" placeholder="${cfg.epo ? "Kayıtlı; değiştirmek için yazın" : "Consumer Secret"}"></div></div>
      </form>
      <div class="actions key-actions"><button class="btn primary sm" type="button" data-epo-save>Kaydet</button>
        <button class="btn sm" type="button" data-epo-test ${cfg.epo ? "" : "disabled"}>${icon("refresh")}Bağlantıyı dene</button>
        ${cfg.epo ? `<span class="spacer"></span><button class="btn sm danger" type="button" data-epo-clear>${icon("trash")}Anahtarı sil</button>` : ""}</div>
      <p class="muted ai-note" data-epo-status role="status">${esc(message || (cfg.epo ? "Anahtar kayıtlı; patent sekmeleri açık." : "Anahtar yok; patent sekmeleri kapalı."))}</p>`;
    hydrateIcons(card);
    const status = (text) => { $("[data-epo-status]", card).textContent = text; };
    const save = async (body) => {
      status("Kaydediliyor…");
      try { cfg = await post("/api/settings/search", body); draw(cfg.epo ? "Kaydedildi; patent sekmeleri açık." : "Kaydedildi."); loadEnv?.(); }
      catch (e) { status(e.message || "Kaydedilemedi."); }
    };
    $("[data-epo-save]", card).addEventListener("click", () => {
      const key = $("#epoKey").value.trim(), secret = $("#epoSecret").value.trim();
      if (!cfg.epo && (!key || !secret)) { status("Consumer Key ve Consumer Secret ikisi de gerekli."); return; }
      if (!key && !secret) { status("Değiştirmek için yeni anahtarı yazın."); return; }
      save({ epo_key: key, epo_secret: secret });
    });
    $("[data-epo-test]", card).addEventListener("click", async (e) => {
      const btn = e.currentTarget; btn.disabled = true; status("EPO'ya bağlanılıyor…");
      try { const r = await post("/api/settings/epo/test", {}); status(r.message); }
      catch (err) { status(err.message || "Denenemedi."); }
      finally { btn.disabled = false; }
    });
    $("[data-epo-clear]", card)?.addEventListener("click", () => save({ clear: ["epo_key", "epo_secret"] }));
  };
  draw();
}

// OpenAlex anahtarı: anahtarsız istekler IP başına ortak günlük bütçeyi paylaşır; anahtarla kişisel bütçe kullanılır.
async function openalexSettingsCard() {
  const card = $("#openalexCard");
  let cfg = null;
  try { cfg = await api("/api/settings/search"); } catch { if (card) card.innerHTML = `<p class="muted">OpenAlex ayarları okunamadı.</p>`; return; }
  if (!card?.isConnected) return;
  const draw = (message = "") => {
    card.innerHTML = `<div class="card-title">${icon("globe")}OpenAlex</div>
      <p class="muted" style="margin:0 0 12px">Yayınlar, atıflar ve yayın takibi OpenAlex'ten gelir. Anahtarsız istekler ortak günlük bütçeyi paylaşır; ücretsiz anahtarla kişisel bütçe kullanılır: openalex.org → hesap → <b>API key</b>.</p>
      <form class="ai-form" autocomplete="off">
        <div class="field"><label for="oaKey">API anahtarı</label><div class="input"><input id="oaKey" type="password" autocomplete="new-password" placeholder="${cfg.openalex ? "Kayıtlı; değiştirmek için yazın" : "OpenAlex API anahtarı"}"></div></div>
      </form>
      <div class="actions key-actions"><button class="btn primary sm" type="button" data-oa-save>Kaydet</button>
        <button class="btn sm" type="button" data-oa-test>${icon("refresh")}Bağlantıyı dene</button>
        ${cfg.openalex ? `<span class="spacer"></span><button class="btn sm danger" type="button" data-oa-clear>${icon("trash")}Anahtarı sil</button>` : ""}</div>
      <p class="muted ai-note" data-oa-status role="status">${esc(message || (cfg.openalex ? "Anahtar kayıtlı; kişisel günlük bütçe kullanılıyor." : "Anahtar yok; ortak günlük bütçe kullanılıyor."))}</p>`;
    hydrateIcons(card);
    const status = (text) => { $("[data-oa-status]", card).textContent = text; };
    const save = async (body, done) => {
      status("Kaydediliyor…");
      try { cfg = await post("/api/settings/search", body); draw(done); }
      catch (e) { status(e.message || "Kaydedilemedi."); }
    };
    $("[data-oa-save]", card).addEventListener("click", () => {
      const key = $("#oaKey").value.trim();
      if (!key) { status("Anahtarı yazın."); return; }
      save({ openalex_key: key }, "Kaydedildi; bütün OpenAlex isteklerinde kullanılıyor.");
    });
    $("[data-oa-test]", card).addEventListener("click", async (e) => {
      const btn = e.currentTarget; btn.disabled = true; status("OpenAlex'e bağlanılıyor…");
      try { const r = await post("/api/settings/openalex/test", {}); status(r.message); }
      catch (err) { status(err.message || "Denenemedi."); }
      finally { btn.disabled = false; }
    });
    $("[data-oa-clear]", card)?.addEventListener("click", () => save({ clear: ["openalex_key"] }, "Anahtar silindi; ortak bütçe kullanılıyor."));
  };
  draw();
}

async function searchSettingsCard() {
  const card = $("#searchCard");
  let cfg = null;
  try { cfg = await api("/api/settings/search"); } catch { if (card) card.innerHTML = `<p class="muted">Arama ayarları okunamadı.</p>`; return; }
  if (!card?.isConnected) return;
  const draw = (message = "") => {
    card.innerHTML = `<div class="card-title">${icon("search")}Arama servisleri</div>
      <p class="muted" style="margin:0 0 12px">Anahtar girilen servisler ücretsiz arama motorlarından önce kullanılır; tarayıcı açmadıkları için engellenmezler. Ders bilgi paketi doğrudan okunan kurumlar arama kullanmaz.</p>
      <form class="ai-form" id="searchForm" autocomplete="off">
        <div class="field"><label for="serperKey">Serper.dev anahtarı</label><div class="input"><input id="serperKey" type="password" autocomplete="new-password" placeholder="${cfg.serper ? "Kayıtlı; değiştirmek için yazın" : "Anahtarı yapıştırın"}"></div></div>
      </form>
      <div class="actions key-actions"><button class="btn primary sm" type="button" data-search-save>Kaydet</button>
        <button class="btn sm" type="button" data-search-test>${icon("search")}Bağlantıyı dene</button>
        ${cfg.serper ? `<span class="spacer"></span><button class="btn sm danger" type="button" data-search-clear>${icon("trash")}Anahtarı sil</button>` : ""}</div>
      <p class="muted ai-note" data-search-status role="status">${esc(message)}</p>
      <p class="faint ai-note">Anahtarlar yalnızca bu bilgisayarda saklanır. Arama sorguları (kurum alan adı ve bölüm adı) seçilen servise gönderilir.</p>`;
    hydrateIcons(card);
    const status = (text) => { $("[data-search-status]", card).textContent = text; };
    const save = async (extra = {}) => {
      status("Kaydediliyor…");
      try {
        cfg = await post("/api/settings/search", { serper_key: $("#serperKey").value, ...extra });
        draw("Kaydedildi.");
      } catch (e) { status(e.message || "Kaydedilemedi."); }
    };
    $("[data-search-save]", card).addEventListener("click", () => save());
    $("[data-search-clear]", card)?.addEventListener("click", () => save({ serper_key: "", clear: ["serper_key"] }));
    $("[data-search-test]", card).addEventListener("click", async () => {
      status("Deneniyor…");
      try {
        const r = await post("/api/settings/search/test", {});
        status(`Serper: ${r.results.serper}`);
      } catch (e) { status(e.message || "Denenemedi."); }
    });
  };
  draw();
}

// E-posta: kullanıcının kendi Gmail hesabı (uygulama şifresi). Şifre arayüze geri gelmez; uygulama kendiliğinden mail atmaz.
async function mailSettingsCard() {
  const card = $("#mailCard");
  let cfg;
  try { cfg = await api("/api/settings/mail"); } catch { if (card) card.innerHTML = `<p class="muted">E-posta ayarı okunamadı.</p>`; return; }
  if (!card?.isConnected) return;
  const draw = (message = "") => {
    card.innerHTML = `<div class="card-title">${icon("mail")}E-posta (Gmail)${cfg.configured ? `<span class="spacer"></span><span class="badge">Bağlı</span>` : ""}</div>
      <p class="muted" style="margin:0 0 12px">Tez önerisi gibi yerlerdeki mesajlar senin Gmail hesabından gider. Normal Gmail şifren çalışmaz: Google hesabı → Güvenlik → 2 adımlı doğrulama açık olmalı → <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">Uygulama şifreleri</a>'nden 16 haneli şifre al.</p>
      <form class="ai-form" id="mailForm" autocomplete="off">
        <div class="field"><label for="mailUser">Gmail adresi</label><div class="input"><input id="mailUser" type="email" value="${esc(cfg.user)}" placeholder="ornek@gmail.com"></div></div>
        <div class="field"><label for="mailName">Görünen ad</label><div class="input"><input id="mailName" maxlength="80" value="${esc(cfg.name)}" placeholder="Adın Soyadın"></div></div>
        <div class="field"><label for="mailPass">Uygulama şifresi</label><div class="input"><input id="mailPass" type="password" autocomplete="new-password" placeholder="${cfg.configured ? "Kayıtlı; değiştirmek için yazın" : "xxxx xxxx xxxx xxxx"}"></div></div>
      </form>
      <div class="actions key-actions"><button class="btn primary sm" type="button" data-mail-save>Kaydet</button>
        ${cfg.configured ? `<button class="btn sm" type="button" data-mail-test>${icon("mail")}Kendime deneme gönder</button><span class="spacer"></span><button class="btn sm danger" type="button" data-mail-clear>${icon("trash")}Kaldır</button>` : ""}</div>
      <p class="muted ai-note" data-mail-status role="status">${esc(message)}</p>
      <p class="faint ai-note">Şifre yalnız bu bilgisayarda saklanır. Gönder'e basmadan hiçbir mail gitmez; günde en çok ${cfg.daily_limit} mail.</p>`;
    hydrateIcons(card);
    const status = (text) => { $("[data-mail-status]", card).textContent = text; };
    $("[data-mail-save]", card).onclick = async () => {
      status("Kaydediliyor…");
      try { cfg = await post("/api/settings/mail", { user: $("#mailUser").value, name: $("#mailName").value, password: $("#mailPass").value }); draw("Kaydedildi. \"Kendime deneme gönder\" ile bağlantıyı dene."); }
      catch (e) { status(e.message || "Kaydedilemedi."); }
    };
    $("[data-mail-test]", card)?.addEventListener("click", async () => {
      status("Gönderiliyor…");
      try { await post("/api/settings/mail/test", {}); status(`Deneme maili ${cfg.user} adresine gönderildi.`); } catch (e) { status(e.message || "Gönderilemedi."); }
    });
    $("[data-mail-clear]", card)?.addEventListener("click", async () => {
      try { cfg = await post("/api/settings/mail", { clear: true }); draw("Gmail bağlantısı kaldırıldı."); } catch (e) { status(e.message); }
    });
  };
  draw();
}
// Tek alıcıya mail penceresi: alıcı, konu ve metin düzenlenebilir; gönderim yalnız Gönder'e basınca.
async function mailModal({ to = "", subject = "", body = "", refTitle = "", refMeta = "" }) {
  let cfg = { configured: false };
  try { cfg = await api("/api/settings/mail"); } catch { /* aşağıda uyarı */ }
  openModal(`<form id="mailSendForm"><div class="modal-heading"><span class="modal-emblem">${icon("mail")}</span><div><h2 id="mailSendTitle">Mail gönder</h2><p class="muted">${cfg.configured ? `Gönderen: ${esc(cfg.name ? `${cfg.name} <${cfg.user}>` : cfg.user)}` : "Gmail bağlı değil"}</p></div></div>
    ${cfg.configured ? "" : `<div class="notice warn">${icon("info")}<div>Önce Ayarlar → E-posta (Gmail) bölümünden adresini ve uygulama şifreni gir. <a href="#/sistem" data-close>Ayarlara git</a></div></div>`}
    <div class="field"><label for="mailTo">Kime</label><div class="input"><input id="mailTo" type="email" required value="${esc(to)}" placeholder="hoca@universite.edu.tr"></div></div>
    <div class="field"><label for="mailSubject">Konu</label><div class="input"><input id="mailSubject" required maxlength="200" value="${esc(subject)}"></div></div>
    ${refTitle ? `<div class="mail-ref"><small>İlgili çalışma (mailde kart olarak görünür)</small><b>${esc(refTitle)}</b>${refMeta ? `<span class="faint">${esc(refMeta)}</span>` : ""}</div>` : ""}
    <div class="field"><label for="mailBody">Mesaj</label><textarea id="mailBody" class="idea-msg" rows="10" required maxlength="8000">${esc(body)}</textarea></div>
    <label class="mail-cc"><input type="checkbox" id="mailCc" checked> Bana da kopya gönder</label>
    <p class="mail-status muted" role="status" data-mail-send-status></p>
    <div class="modal-footer"><button class="btn" type="button" data-close>Vazgeç</button><button class="btn primary" type="submit" ${cfg.configured ? "" : "disabled"}>${icon("mail")}Gönder</button></div></form>`);
  const form = $("#mailSendForm"), status = $("[data-mail-send-status]", form);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("button[type=submit]", form); btn.disabled = true; status.textContent = "Gönderiliyor…";
    try {
      const r = await post("/api/mail/send", { to: $("#mailTo").value.trim(), subject: $("#mailSubject").value, body: $("#mailBody").value, cc_self: $("#mailCc").checked, ref_title: refTitle, ref_meta: refMeta });
      closeModal(); toast(`Mail gönderildi: ${esc(r.to)}`);
    } catch (err) { status.textContent = err.message || "Gönderilemedi."; btn.disabled = false; }
  };
}
// YÖK istek hızı (1-5). Profil çıkarma her zaman bir üst kademeden çalışır.
async function speedSettingsCard() {
  const card = $("#speedCard");
  let cfg = null;
  try { cfg = await api("/api/settings/yok-speed"); } catch { if (card) card.innerHTML = `<p class="muted">Hız ayarı okunamadı.</p>`; return; }
  if (!card) return;
  const names = { 1: "Çok yavaş", 2: "Güvenli", 3: "Orta", 4: "Hızlı", 5: "En hızlı" };
  const info = (lv) => { const l = cfg.levels[lv]; return `${names[lv]}: dakikada en fazla ${l.per_min} istek, aralık ${l.gap} sn${lv >= 4 ? " · IP engeli riski artar" : ""}`; };
  card.innerHTML = `<div class="card-title">${icon("settings")}YÖK hızı</div>
    <p class="muted" style="margin:0 0 12px">yok.gov.tr'ye giden tüm isteklerin hızı. Profil çıkarma bir üst kademeden çalışır. Engel yerseniz kademeyi düşürün.</p>
    <div class="actions" style="align-items:center;gap:12px"><input type="range" min="1" max="5" step="1" value="${cfg.level}" data-speed style="flex:1;max-width:260px" aria-label="YÖK hızı">
      <b data-speed-val>${cfg.level}</b></div>
    <p class="muted" data-speed-info style="margin:10px 0 0">${esc(info(cfg.level))}</p>`;
  const range = card.querySelector("[data-speed]");
  range.addEventListener("input", () => { card.querySelector("[data-speed-val]").textContent = range.value; card.querySelector("[data-speed-info]").textContent = info(range.value); });
  range.addEventListener("change", async () => {
    try { cfg = await post("/api/settings/yok-speed", { level: Number(range.value) }); toast(`YÖK hızı: ${cfg.level}`); }
    catch { card.querySelector("[data-speed-info]").textContent = "Kaydedilemedi."; }
  });
}

// YÖK Akademik'in hazır istatistikleri: Web of Science yıllık yayın/atıf ve yayın türleri. Profil hazır olduktan sonra
// ayrıca istenir; YÖK yanıt vermezse ya da kayıt yoksa kutu hiç görünmez.
async function loadYokStats(jobId) {
  const box = $("#yokStatsBox");
  if (!box || !jobId) return;
  let d = null;
  try { d = await api(`/api/jobs/${encodeURIComponent(jobId)}/yok-stats`, { quiet: true }); } catch { d = null; }
  const fill = (id, html) => { const el = document.getElementById(id); if (el) { el.innerHTML = html; hydrateIcons(el); } };
  fill("yokMetricsBox", yokMetricsHtml(d || {}, S.result?.profile?.yok || {}));
  fill("yokSdgBox", yokSdgHtml(d || {}));
  if (d?.area || d?.field || d?.keywords?.length) fill("yokAreaBox", yokAreaHtml(d));
  if (!box.isConnected || !d || (!d.wos_yearly?.length && !d.types?.length)) return;
  const years = (d.wos_yearly || []).slice().sort((a, b) => a.year - b.year);
  const pubs = years.reduce((s, x) => s + x.pubs, 0), cites = years.reduce((s, x) => s + x.cites, 0);
  const maxC = Math.max(1, ...years.map((x) => x.cites)), maxP = Math.max(1, ...years.map((x) => x.pubs));
  const bars = years.map((x) => `<div class="ys-col" title="${x.year}: ${fmtNum(x.pubs)} yayın, ${fmtNum(x.cites)} atıf">
      <div class="ys-bars"><i class="ys-cite" style="height:${Math.round((x.cites / maxC) * 100)}%"></i><i class="ys-pub" style="height:${Math.round((x.pubs / maxP) * 100)}%"></i></div>
      <span>${String(x.year).slice(2)}</span></div>`).join("");
  const types = (d.types || []).filter((t) => t.national + t.international > 0).map((t) =>
    `<tr><td>${esc(tTitle(t.name))}</td><td>${fmtNum(t.national)}</td><td>${fmtNum(t.international)}</td><td><b>${fmtNum(t.national + t.international)}</b></td></tr>`).join("");
  // Ekstra bilgi sekmesinde iki kart: Web of Science (yıllara göre yayın/atıf) ve yayın türleri.
  box.innerHTML = `<section class="card card-pad yok-stats"><h3>Web of Science <small class="faint" style="font-weight:400">· YÖK Akademik</small></h3>
      ${years.length ? `<div class="ys-head"><div><b>${fmtNum(pubs)}</b><span>yayın</span></div><div><b>${fmtNum(cites)}</b><span>atıf</span></div>
        <div class="ys-legend"><span><i class="ys-pub"></i>yayın</span><span><i class="ys-cite"></i>atıf</span></div></div>
      <div class="ys-chart">${bars}</div>` : `<p class="faint">YÖK Akademik'te bu kişi için Web of Science istatistiği yok.</p>`}</section>
    <section class="card card-pad yok-stats"><h3>Yayın türleri <small class="faint" style="font-weight:400">· YÖK Akademik</small></h3>
      ${types ? `<table class="ys-table"><thead><tr><th>Tür</th><th>Ulusal</th><th>Uluslararası</th><th>Toplam</th></tr></thead><tbody>${types}</tbody></table>` : `<p class="faint">YÖK Akademik'te yayın türü kaydı yok.</p>`}</section>`;
}
// Approximate rank among researchers in Turkey (OpenAlex): same field and the two main topics.
async function loadPersonRank(jobId, refresh = false) {
  const box = $("#personRank");
  if (!box || !jobId) return;
  if (!refresh) box.innerHTML = `<section class="card card-pad"><h3>Türkiye'deki yeri</h3><div class="loading-line"><span class="spinner"></span>Aynı alandaki araştırmacılarla karşılaştırılıyor…</div></section>`;
  let r;
  try { r = await api(`/api/jobs/${encodeURIComponent(jobId)}/rank${refresh ? "?refresh=1" : ""}`, { quiet: true }); }
  catch (e) { if (refresh) throw e; r = { rows: [], error: e.message }; }
  if (!box.isConnected) return;
  const share = (rank, total) => { const v = (100 * rank) / total; return `ilk %${v < 1 ? "1" : Math.ceil(v)}`; };
  const cell = (rank, total) => `<b>${fmtNum(rank)}.</b> <small class="faint">${share(rank, total)}</small>`;
  box.innerHTML = `<section class="card card-pad"><h3>Türkiye'deki yeri <small class="faint" style="font-weight:400">· yaklaşık</small></h3>
    ${r.checked_at ? freshChip(r.checked_at, "personRank", "OpenAlex") : ""}${r.error ? `<p class="notice">${esc(r.error)}</p>` : ""}
    ${r.rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Alan / konu</th><th>h-indekse göre</th><th>Atıfa göre</th><th>Araştırmacı</th></tr></thead><tbody>${r.rows.map((x) => `<tr><td><small class="faint">${esc(x.kind)}</small><br><b>${esc(x.tr || x.label)}</b></td><td>${cell(x.h_rank, x.total)}</td><td>${cell(x.cites_rank, x.total)}</td><td>${fmtNum(x.total)}</td></tr>`).join("")}</tbody></table></div>
      <p class="faint">Son kurumu Türkiye'de olan araştırmacılar arasında. Kişinin h-indeksi ${fmtNum(r.h_index)}, atıfı ${fmtNum(r.citations)} alındı; eşleşme: ${esc(r.matched_by || "")}. Aynı adlı kişiler ve eski kurum kayıtları yüzünden sıra birkaç basamak kayabilir. <a class="source-link" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${icon("external")}OpenAlex kaydı</a></p>` : ""}</section>`;
  hydrateIcons(box);
  if (refresh && r.error) throw new Error(r.error);
}
const tTitle = (s) => (s || "").toLocaleLowerCase("tr-TR").replace(/(^|\s)\S/g, (c) => c.toLocaleUpperCase("tr-TR"));

// Yapay zekâ sağlayıcısı. Anahtar sunucuda kalır; arayüze yalnızca "kayıtlı mı" bilgisi gelir.
async function aiSettingsCard() {
  const card = $("#aiCard");
  let cfg;
  try { cfg = await api("/api/settings/ai"); } catch { if (card) card.innerHTML = `<p class="muted">Ayarlar okunamadı.</p>`; return; }
  if (!card?.isConnected) return;
  const NOTES = {
    gemini: "Google AI Studio anahtarı.",
    openai: "platform.openai.com anahtarı. ChatGPT Plus üyeliği API anahtarı yerine geçmez.",
    anthropic: "console.anthropic.com anahtarı.",
    custom: "OpenAI uyumlu her sunucu olur (Ollama, LM Studio, vLLM…). Anahtar gerekmiyorsa boş bırakın.",
  };
  card.innerHTML = `<div class="card-title">${icon("settings")}Yapay zekâ</div>
    <form class="ai-form" id="aiForm" autocomplete="off">
      <div class="field"><label for="aiProvider">Sağlayıcı</label><select class="select" id="aiProvider">
        ${Object.entries(cfg.providers).map(([k, p]) => `<option value="${k}" ${k === cfg.provider ? "selected" : ""}>${esc(p.label)}</option>`).join("")}</select></div>
      <div class="field" id="aiUrlField"><label for="aiUrl">API adresi</label><div class="input"><input id="aiUrl" placeholder="http://localhost:11434/v1"></div></div>
      <div class="field"><label for="aiKey">API anahtarı</label><div class="input"><input id="aiKey" type="password" autocomplete="new-password"></div></div>
      <div class="field"><label for="aiModel">Model</label><div class="input"><input id="aiModel" list="aiModels"></div><datalist id="aiModels"></datalist></div>
    </form>
    <p class="muted ai-note" id="aiNote"></p>
    <div class="actions"><button class="btn primary sm" type="button" id="aiSave">Kaydet ve kullan</button>
      <button class="btn sm" type="button" id="aiList">Bağlantıyı dene</button>
      <button class="btn sm" type="button" id="aiClear">Anahtarı sil</button></div>
    <p class="muted ai-note" id="aiStatus" role="status"></p>
    <p class="faint ai-note">Anahtar yalnızca bu bilgisayarda saklanır. Taranan sayfa metinleri, yayın bilgileri ve sohbet soruları seçtiğiniz sağlayıcıya gönderilir.</p>`;
  const fill = () => {
    const name = $("#aiProvider").value, p = cfg.providers[name];
    $("#aiUrl").value = p.base_url || "";
    $("#aiUrl").placeholder = name === "custom" ? "http://localhost:11434/v1" : "Sağlayıcının API adresi";
    $("#aiModel").value = p.model || "";
    $("#aiKey").value = "";
    $("#aiKey").placeholder = p.has_key ? "Kayıtlı; değiştirmek için yazın" : "Anahtarı yapıştırın";
    $("#aiClear").hidden = !p.has_key;
    $("#aiModels").innerHTML = "";
    $("#aiNote").textContent = NOTES[name];
    $("#aiStatus").textContent = "";
  };
  const values = (extra = {}) => ({ provider: $("#aiProvider").value, key: $("#aiKey").value, base_url: $("#aiUrl").value,
    model: $("#aiModel").value, ...extra });
  const status = (text) => { $("#aiStatus").textContent = text; };
  const save = async (extra) => {
    status("Kaydediliyor ve bağlanılıyor…");
    try {
      const r = await post("/api/settings/ai", values(extra));
      cfg = r;
      const label = r.label;
      fill();
      status(r.ready ? `Kullanımda: ${label}` : label);
      loadEnv();
    } catch (e) { status(e.message || "Kaydedilemedi."); }
  };
  fill();
  $("#aiProvider").addEventListener("change", fill);
  $("#aiList").addEventListener("click", async () => {
    status("Bağlanılıyor…");
    try {
      const r = await post("/api/settings/ai/models", values());
      if (!r.ok) return status(r.error);
      $("#aiModels").innerHTML = r.models.map((m) => `<option value="${esc(m)}">`).join("");
      status(r.models.length ? `Bağlantı başarılı. ${r.models.length} model bulundu; Model kutusundan seçebilirsiniz.` : "Bağlantı başarılı; sunucu model listesi vermedi, model adını yazın.");
    } catch (e) { status(e.message || "Bağlanılamadı."); }
  });
  $("#aiSave").addEventListener("click", () => save({}));
  $("#aiClear").addEventListener("click", () => save({ key: "", clear_key: true }));
}

// =================================================================== FİRMALAR
// Sanayi ve Teknoloji Bakanlığı Ar-Ge / Tasarım Merkezi listesindeki firmalar ve onlarla çalışan akademisyenler.
// ------------------------------------------------------------ firma künyesi (önizleme modalı + Genel bakış sekmesi)
function firmMoney(r) {
  if (!r) return "";
  if (r.text) return r.text;
  const v = r.value, unit = r.currency || "";
  const s = v >= 1e9 ? `${(v / 1e9).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} milyar` : v >= 1e6 ? `${(v / 1e6).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} milyon` : fmtNum(v);
  return `${s} ${unit}${r.year ? ` (${r.year})` : ""}`.trim();
}
function firmFactsHtml(f, { compact = false } = {}) {
  const id = f.identity || {}, l = f.local || {}, li = f.linkedin || {};
  const stat = (v, label, extra = "") => `<div><b>${v == null || v === "" ? "—" : typeof v === "number" ? count(v) : esc(v)}</b><span>${esc(label)}${extra}</span></div>`;
  const row = (ic, label, value) => value ? `<div class="uf-row"><span class="uf-ic">${icon(ic)}</span><div><small>${esc(label)}</small><p>${value}</p></div></div>` : "";
  const link = (url, text) => safeUrl(url) ? `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${esc(text)} ${icon("external")}</a>` : "";
  const website = id.website || l.website || "";
  const site = website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const line = [id.founded && `Kuruluş ${id.founded}`, id.hq || l.cities?.join(", "), l.sectors?.[0]].filter(Boolean);
  const bars = (items = []) => items.map((x) => `<div class="ff-bar"><span>${esc(x.name)}</span><b>${fmtNum(x.count)}</b></div>`).join("");
  const sourceLinks = (f.source_links || []).filter((x) => safeUrl(x.url));
  const coords = Array.isArray(id.coords) && id.coords.length === 2 ? id.coords.map(Number) : null;
  const map = coords && coords.every(Number.isFinite) && Math.abs(coords[0]) <= 90 && Math.abs(coords[1]) <= 180
    ? `<div class="ff-map"><geo-map data-lat="${coords[0]}" data-lon="${coords[1]}" data-name="${esc(l.name || "Firma")}"></geo-map><a href="https://www.openstreetmap.org/?mlat=${coords[0]}&mlon=${coords[1]}#map=17/${coords[0]}/${coords[1]}" target="_blank" rel="noopener">Haritayı OpenStreetMap'te aç ${icon("external")}</a></div>` : "";
  const meter = (items = [], tone = "") => { const max = Math.max(1, ...items.map((x) => x.count)); return `<div class="li-meter">${items.map((x, i) => `<div class="li-row" style="--i:${i}"><span class="li-name">${esc(x.name)}</span><b>${fmtNum(x.count)}</b><span class="li-track"><i class="${tone}" style="--w:${Math.max(6, Math.round(x.count / max * 100))}%"></i></span></div>`).join("")}</div>`; };
  const liUrl = safeUrl(li.company_url || li.company_search_url);
  const linkedinHtml = (li.profile_sample || li.job_areas?.length || li.schools?.length || li.company_search_url) ? `<section class="li-box">
    <header class="li-head"><span class="li-logo">in</span><div><b>LinkedIn görünümü</b><small>Herkese açık ilanlar ve profil örneklemi</small></div><span class="spacer"></span>
      ${liUrl ? `<a class="btn sm" href="${esc(liUrl)}" target="_blank" rel="noopener">${li.company_url ? "Şirket sayfası" : "LinkedIn'de bul"} ${icon("external")}</a>` : ""}</header>
    <div class="li-grid">
      ${li.job_areas?.length ? `<div class="li-card"><div class="li-card-head">${icon("briefcase")}<b>${esc(li.job_areas_source || "LinkedIn ilanları")}</b><span class="li-total">${fmtNum(li.job_areas.reduce((a, x) => a + x.count, 0))}</span></div>${meter(li.job_areas)}<p class="li-note">İş alanına göre açık ilan sayısı.</p></div>` : ""}
      ${li.schools?.length ? `<div class="li-card"><div class="li-card-head">${icon("cap")}<b>Çalışanların okulları</b><span class="li-total">${fmtNum(li.profile_sample)} profil</span></div>${meter(li.schools, "alt")}<p class="li-note">${fmtNum(li.profile_sample)} indekslenmiş herkese açık profilden; tüm çalışanları temsil etmez.</p></div>`
        : li.profile_sample ? `<div class="li-card li-empty">${icon("cap")}<p>${fmtNum(li.profile_sample)} herkese açık profilde mezun olunan okul bilgisi bulunamadı.</p></div>` : ""}
      ${!li.profile_sample && !li.job_areas?.length && !li.schools?.length ? `<div class="li-card li-empty">${icon("info")}<p>Herkese açık arama sonuçlarında şu an profil veya ilan verisi yok. LinkedIn'de doğrudan aratabilirsin.</p></div>` : ""}
    </div></section>` : "";
  return `${line.length ? `<p class="uf-line ff-line">${line.map(esc).join(" · ")}</p>` : ""}
    <div class="uf-stats">${stat(id.employees?.value, "çalışan", id.employees?.year ? ` · ${esc(id.employees.year)}` : "")}${stat(id.founded || null, "kuruluş")}
      ${stat(l.academics || null, "akademisyen")}${stat(l.papers || null, "ortak yayın")}${stat(l.universities || null, "üniversite")}${stat(l.centers || null, "Ar-Ge / tasarım merkezi")}</div>
    ${id.revenue ? `<div class="ff-revenue"><small>Ciro / gelir</small><b>${esc(firmMoney(id.revenue))}</b></div>` : ""}
    <div class="ff-rows">
      ${row("briefcase", "Sektör", esc([id.industry, ...(l.sectors || [])].filter(Boolean).filter((v, i, a) => a.findIndex((x) => fold(x) === fold(v)) === i).join(" · ")))}
      ${l.areas?.length ? row("layers", "Çalışma alanları", l.areas.map((a) => `<span class="chip">${esc(a)}</span>`).join(" ")) : ""}
      ${row("map", "Merkez", esc(id.hq || ""))}
      ${row("map", "Adres", esc(id.address || ""))}
      ${row("globe", "Şehirler", esc((l.cities || []).join(", ")))}
      ${compact ? "" : row("user", "Kilit kişiler", esc(id.people || ""))}
      ${compact ? "" : row("user", "Kurucu", esc(id.founder || ""))}
      ${compact ? "" : row("bookmark", "Sahibi / ortaklık", esc(id.owner || ""))}
      ${compact ? "" : row("grid", "Ürünler", esc(id.products || ""))}
      ${row("external", "Bağlantılar", [link(website, site), link(id.wikipedia, "Vikipedi")].filter(Boolean).join(" · "))}
    </div>
    ${id.description ? `<p class="ff-description">${esc(id.description)}</p>` : ""}
    ${linkedinHtml}${compact ? map : `<div data-firm-loc></div>`}
    ${sourceLinks.length ? `<details class="ff-sources"><summary>Kaynak bağlantıları (${sourceLinks.length})</summary><div>${sourceLinks.map((x) => `<a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${esc(x.label || x.url)} ${icon("external")}</a>`).join("")}</div></details>` : ""}
    ${!Object.keys(id).length ? `<p class="uf-empty">Bu firma için Vikipedi/Wikidata künyesi bulunamadı; katalog ve yayın/iş birliği kayıtları yine görüntülenebilir.</p>` : ""}
    <p class="uf-src">Kaynak: ${esc([...new Set([...(f.sources || []), ...(l.sources || []), ...(l.centers ? ["Sanayi ve Teknoloji Bakanlığı Ar-Ge listesi"] : []), ...(l.papers ? ["OpenAlex / TR Dizin"] : [])])].join(" · ") || "Henüz kaynak kaydı yok")}</p>`;
}
function openFirmPeek(card, id, name) {
  const html = `<div class="peek-cover uni">${organizationLogo("firms", id, name, "peek-logo xl")}</div>
    <div class="peek-head center"><div class="peek-id"><h3>${esc(name)}</h3></div></div>
    <div class="uf-host ff-host"><div class="uf-stats">${["çalışan", "kuruluş", "akademisyen", "ortak yayın", "üniversite", "merkez"].map((l) => `<div><b class="sk-num"></b><span>${l}</span></div>`).join("")}</div>
      <div class="loading-line"><span class="spinner"></span>Firma künyesi derleniyor…</div></div>
    <div class="peek-actions"><button class="btn primary peek-go" type="button" data-peek-go="#/firma/${esc(id)}">Firma detayı ${icon("arrow")}</button></div>`;
  openPeek(card, { kind: "university", name, html, load: async (peek) => {
    const host = $(".ff-host", peek);
    try {
      const f = await api(`/api/firms/${encodeURIComponent(id)}/facts`, { quiet: true });
      if (!peek.isConnected) return;
      host.innerHTML = firmFactsHtml(f, { compact: true }); hydrateIcons(host);
      if (!calmMotion()) host.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
      animateCounts(host);
    } catch (e) { if (peek.isConnected) host.innerHTML = `<p class="uf-empty">Künye alınamadı: ${esc(e.message)}</p>`; }
  } });
}
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const b = e.target.closest(".firm-bubble[href^='#/firma/']");
  if (!b) return;
  e.preventDefault();
  openFirmPeek(b, b.getAttribute("href").slice(8), $(".bubble-name", b)?.textContent || b.title.split(" · ")[0]);
});
async function renderFirmOverview(fid, name, refresh = false) {
  const host = $("#firmOverview"); if (!host) return;
  if (!$(".overview-facts", host)) {
    host.insertAdjacentHTML("beforeend", `<section class="card card-pad"><div class="section-head"><h2>Firma künyesi</h2><button class="btn sm" data-firm-refresh-facts type="button">${icon("refresh")}Eksik bilgileri yenile</button></div><div class="overview-facts"></div></section>`);
    hydrateIcons(host);
    $("[data-firm-refresh-facts]", host).onclick = () => renderFirmOverview(fid, name, true);
  }
  const box = $(".overview-facts", host), button = $("[data-firm-refresh-facts]", host);
  button.disabled = true; box.innerHTML = '<div class="loading-line"><span class="spinner"></span>Firma künyesi alınıyor…</div>';
  try {
    const f = await api(`/api/firms/${encodeURIComponent(fid)}/facts${refresh ? "?refresh=1" : ""}`, { quiet: true });
    if (!box.isConnected) return;
    box.innerHTML = firmFactsHtml(f); hydrateIcons(box); animateCounts(box);
    mountFirmLocation($("[data-firm-loc]", box), fid, f);
  } catch (e) { box.innerHTML = `<p class="notice warn">${esc(e.message)}</p>`; }
  finally { button.disabled = false; }
}

// Firma konumu (Genel bakış): üniversite kampüsü gibi Harita / 3B görünüm. Konum künyedeki koordinattan, yoksa
// OpenStreetMap'te firmanın adını taşıyan ofis/fabrika kaydından; bulunamazsa kutu gösterilmez.
async function mountFirmLocation(host, fid, f) {
  if (!host) return;
  host.innerHTML = `<div class="loading-line" style="padding:12px 0"><span class="spinner"></span>Firmanın konumları aranıyor…</div>`;
  let loc = null;
  try { loc = (await api(`/api/firms/${encodeURIComponent(fid)}/location`, { quiet: true })).location; } catch { loc = null; }
  if (!host.isConnected) return;
  if (!loc) { host.innerHTML = ""; return; }
  const name = f?.local?.name || loc.name || "Firma";
  const places = (loc.places && loc.places.length ? loc.places : [{ lat: loc.lat, lon: loc.lon, name: loc.name || name, address: loc.address || "", head: true }]);
  const route = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`;
  const osm = `https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lon}#map=17/${loc.lat}/${loc.lon}`;
  const city = (p) => (p.address || "").split(",").map((x) => x.trim()).filter((x) => x && !/^\d/.test(x) && !/türkiye|turkey/i.test(x)).slice(-2, -1)[0] || "";
  host.innerHTML = `<div class="sv-group firm-loc"><div class="sv-group-head"><b>Konumlar</b><span>${fmtNum(places.length)} yer · ${esc(loc.source || "OpenStreetMap")}</span></div>
    <div class="campus-view"><geo-map></geo-map></div>
    <div class="firm-places">${places.map((p, i) => `<button type="button" class="firm-place${i ? "" : " on"}" data-firm-place="${i}" style="--i:${Math.min(i, 12)}">
        <span class="firm-place-n">${i + 1}</span><span class="firm-place-main"><b>${esc(p.name)}</b><small>${esc([p.head ? "Merkez" : "", city(p)].filter(Boolean).join(" · ") || "Konum")}</small></span></button>`).join("")}</div>
    <div class="campus-foot"><a class="btn sm primary" href="${esc(route(places[0]))}" target="_blank" rel="noopener" data-firm-route>${icon("map")}Yol tarifi al</a>
      <a class="sv-src" href="${esc(osm)}" target="_blank" rel="noopener">${icon("external")}Haritayı OpenStreetMap'te aç</a></div></div>`;
  hydrateIcons(host);
  const map = $("geo-map", host), onFocus = (i) => {
    $$("[data-firm-place]", host).forEach((b) => b.classList.toggle("on", +b.dataset.firmPlace === i));
    const r = $("[data-firm-route]", host); if (r && places[i]) r.href = route(places[i]);
  };
  map.setup({ name, places: places.map((p) => ({ ...p, note: [p.head ? "Merkez" : "", city(p)].filter(Boolean).join(", ") })), onFocus,
    nearby: async (p) => (await api(`/api/geo/firms?lat=${p.lat}&lon=${p.lon}&skip=${encodeURIComponent(fid)}`)).firms.map((x) => ({ ...x, href: `#/firma/${encodeURIComponent(x.id)}` })) });
  $$("[data-firm-place]", host).forEach((b) => b.onclick = () => map.go(+b.dataset.firmPlace));
}
// Hafif karo haritası (OpenStreetMap karoları; inmezse anahtarsız Esri sokak haritası): kesirli yakınlaşma, sürükle/tekerlek, işaretler ve noktalar arası uçuş
// (uzaklaşıp yaklaşarak). Kütüphane gerekmez; karolar inmezse düz zemin üstünde işaretler yine görünür.
function flatMap(host, places, onFocus) {
  host.innerHTML = `<canvas></canvas><div class="firm-map-label" hidden></div><div class="firm-map-zoom"><button type="button" data-z="1" aria-label="Yakınlaş">+</button><button type="button" data-z="-1" aria-label="Uzaklaş">−</button><button type="button" data-z="0" aria-label="Hepsini göster">⤢</button></div><div class="firm-map-attr">© OpenStreetMap katkıcıları</div>`;
  const canvas = $("canvas", host), ctx = canvas.getContext("2d"), label = $(".firm-map-label", host);
  const dark = document.documentElement.dataset.theme === "dark" || document.body.classList.contains("dark");
  const tiles = new Map(), calm = calmMotion();
  const wx = (lon) => (lon + 180) / 360, wy = (lat) => { const s = Math.sin(lat * Math.PI / 180); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const pts = places.map((p) => ({ ...p, x: wx(p.lon), y: wy(p.lat) }));
  let W = 0, H = 0, dpr = 1, view = { x: pts[0].x, y: pts[0].y, z: 15 }, anim = null, raf = 0, sel = 0, touring = null, drag = null;
  const fit = () => {
    if (pts.length === 1) return { x: pts[0].x, y: pts[0].y, z: 15.5 };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const span = Math.max((Math.max(...xs) - Math.min(...xs)) / Math.max(1, W - 120), (Math.max(...ys) - Math.min(...ys)) / Math.max(1, H - 120), 1e-9);
    return { x: cx, y: cy, z: Math.max(3, Math.min(15.5, Math.log2(1 / (span * 256)))) };
  };
  const tile = (z, x, y) => {
    const n = 2 ** z; if (y < 0 || y >= n) return null; x = ((x % n) + n) % n;
    const key = `${z}/${x}/${y}`; let t = tiles.get(key);
    if (!t) {
      // Tuvalden piksel okunmadığı için CORS gerekmez. OSM karosu inmezse (ağ/engel) aynı karo Esri'den istenir.
      t = new Image(); t.onload = kick;
      t.onerror = () => { if (!t.dataset.alt) { t.dataset.alt = "1"; t.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`; } };
      t.src = `https://tile.openstreetmap.org/${key}.png`; tiles.set(key, t); if (tiles.size > 400) tiles.delete(tiles.keys().next().value);
    }
    return t.complete && t.naturalWidth ? t : null;
  };
  const toScreen = (p, v = view) => { const k = 256 * 2 ** v.z; return [(p.x - v.x) * k + W / 2, (p.y - v.y) * k + H / 2]; };
  const draw = (now) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = dark ? "#1a2230" : "#e8edf2"; ctx.fillRect(0, 0, W, H);
    ctx.filter = dark ? "invert(1) hue-rotate(180deg) brightness(.85) contrast(.9)" : "none";
    const z = Math.max(0, Math.min(19, Math.floor(view.z))), size = 256 * 2 ** (view.z - z), n = 2 ** z;
    const cx = view.x * n, cy = view.y * n, x0 = Math.floor(cx - W / 2 / size), x1 = Math.floor(cx + W / 2 / size), y0 = Math.floor(cy - H / 2 / size), y1 = Math.floor(cy + H / 2 / size);
    for (let tx = x0; tx <= x1; tx += 1) for (let ty = y0; ty <= y1; ty += 1) {
      const sx = (tx - cx) * size + W / 2, sy = (ty - cy) * size + H / 2;
      let img = tile(z, tx, ty);
      if (img) { ctx.drawImage(img, sx, sy, size + .5, size + .5); continue; }
      // Karo henüz inmedi: bir üst katmandaki karonun ilgili çeyreği büyütülerek çizilir (boş kare görünmesin).
      for (let up = 1; up <= 4 && z - up >= 0; up += 1) {
        const p = tile(z - up, tx >> up, ty >> up); if (!p) continue;
        const part = (p.naturalWidth || 256) / 2 ** up, ox = (tx - ((tx >> up) << up)) * part, oy = (ty - ((ty >> up) << up)) * part;
        ctx.drawImage(p, ox, oy, part, part, sx, sy, size + .5, size + .5); break;
      }
    }
    ctx.filter = "none";
    // İşaretler: seçili olan büyük, nabız halkalı; diğerleri numaralı küçük iğne.
    pts.forEach((p, i) => {
      const [x, y] = toScreen(p), on = i === sel;
      if (x < -40 || y < -40 || x > W + 40 || y > H + 40) return;
      if (on && !calm) { const t = (now / 1400) % 1; ctx.beginPath(); ctx.arc(x, y, 10 + t * 26, 0, Math.PI * 2); ctx.fillStyle = `rgba(232, 89, 12, ${.35 * (1 - t)})`; ctx.fill(); }
      const r = on ? 13 : 10;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y - r - 6, r, Math.PI * .78, Math.PI * .22); ctx.closePath();
      ctx.fillStyle = on ? "#e8590c" : dark ? "#2dd4bf" : "#0f766e"; ctx.shadowColor = "rgba(0,0,0,.3)"; ctx.shadowBlur = 6; ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = "#fff"; ctx.font = `700 ${on ? 12 : 11}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(i + 1), x, y - r - 6);
    });
    const p = pts[sel];
    if (p) { const [x, y] = toScreen(p); label.hidden = false; label.innerHTML = `<b>${esc(p.name)}</b>${p.address ? `<small>${esc(p.address.split(",").slice(1, 4).join(",").trim())}</small>` : ""}`;
      label.style.transform = `translate(-50%, -100%) translate(${x}px, ${y - 42}px)`; label.style.opacity = x > 0 && x < W && y > 0 && y < H ? "1" : "0"; }
  };
  const ease = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const frame = (now) => {
    raf = 0;
    if (!host.isConnected) { touring = null; return; }
    if (anim) {
      const t = Math.min(1, (now - anim.at) / anim.ms), k = ease(t);
      view = { x: anim.a.x + (anim.b.x - anim.a.x) * k, y: anim.a.y + (anim.b.y - anim.a.y) * k, z: anim.a.z + (anim.b.z - anim.a.z) * k - anim.bump * Math.sin(Math.PI * t) };
      if (t >= 1) { const done = anim.done; anim = null; done?.(); }
    }
    draw(now);
    if (!host.hidden && (anim || !calm || drag)) raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  // Uçuş: iki nokta uzaksa önce uzaklaşır, sonra yaklaşır (yolculuk hissi); süre uzaklıkla artar.
  const flyTo = (b, done) => {
    const a = { ...view }, k = 256 * 2 ** Math.min(a.z, b.z), dist = Math.hypot((b.x - a.x) * k, (b.y - a.y) * k);
    const bump = Math.max(0, Math.min(6, Math.log2(Math.max(1, dist / Math.max(W, 1))) + .8));
    if (calm) { view = b; done?.(); kick(); return; }
    anim = { a, b, bump, at: performance.now(), ms: 900 + Math.min(1800, bump * 320), done }; kick();
  };
  const go = (i, done) => { sel = Math.max(0, Math.min(pts.length - 1, i)); onFocus?.(sel); flyTo({ x: pts[sel].x, y: pts[sel].y, z: 16 }, done); };
  const stopTour = () => { if (touring) { clearTimeout(touring.timer); const end = touring.end; touring = null; end?.(); } };
  const size = () => { const r = host.getBoundingClientRect(); W = r.width; H = r.height || 380; dpr = Math.min(devicePixelRatio || 1, 2); canvas.width = W * dpr; canvas.height = H * dpr; kick(); };
  canvas.onpointerdown = (e) => { stopTour(); anim = null; drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }; canvas.setPointerCapture(e.pointerId); kick(); };
  canvas.onpointermove = (e) => { if (!drag) return; const k = 256 * 2 ** view.z; view.x -= (e.clientX - drag.x) / k; view.y -= (e.clientY - drag.y) / k; drag.x = e.clientX; drag.y = e.clientY; kick(); };
  canvas.onpointerup = (e) => {
    const click = drag && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5; drag = null;
    if (!click) return;
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const hit = pts.findIndex((p) => { const [x, y] = toScreen(p); return Math.hypot(mx - x, my - (y - 18)) < 18; });
    if (hit >= 0) go(hit);
  };
  canvas.onwheel = (e) => {
    e.preventDefault(); stopTour(); anim = null;
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left - W / 2, my = e.clientY - r.top - H / 2, k0 = 256 * 2 ** view.z;
    const z = Math.max(3, Math.min(18.5, view.z - Math.sign(e.deltaY) * .35)), k1 = 256 * 2 ** z;
    view = { x: view.x + mx / k0 - mx / k1, y: view.y + my / k0 - my / k1, z }; kick();
  };
  canvas.ondblclick = (e) => { e.preventDefault(); flyTo({ ...view, z: Math.min(18.5, view.z + 1) }); };
  $$("[data-z]", host).forEach((b) => b.onclick = () => { stopTour(); const d = +b.dataset.z; flyTo(d ? { ...view, z: Math.max(3, Math.min(18.5, view.z + d)) } : fit()); });
  new ResizeObserver(size).observe(host);
  size();
  // Açılış: önce bütün yerler görünür, sonra ana konuma uçar.
  view = fit(); if (!calm) { const start = { ...view }; view = { ...start, z: Math.max(3, start.z - 2.5) }; flyTo(start, () => setTimeout(() => go(0), pts.length > 1 ? 700 : 0)); } else go(0);
  host._kick = kick;
  return {
    go: (i) => { stopTour(); go(i); },
    touring: () => !!touring,
    stop: stopTour,
    tour(end) {
      stopTour(); touring = { end, i: 0, timer: 0 };
      const next = () => { if (!touring) return; const i = touring.i; if (i >= pts.length) { touring.i = 0; flyTo(fit(), () => stopTour()); return; }
        touring.i += 1; go(i, () => { if (touring) touring.timer = setTimeout(next, 1800); }); };
      next();
    },
  };
}
async function viewFirms(q = "", sector = "", city = "", area = "") {
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Firmalar" }]);
  const root = setView(`<header class="firms-header">
    <div class="firms-title"><h1>Firmalar</h1><span id="firmCount" role="status"></span></div>
    <div class="firms-filters">
      <label class="input">${icon("search")}<input type="search" id="firmQ" aria-label="Firma ara" placeholder="Firma adıyla ara" value="${esc(q)}"></label>
      <select class="select" id="firmSector" aria-label="Sektör"><option value="">Tüm sektörler</option></select>
      <select class="select" id="firmCity" aria-label="İl"><option value="">Tüm iller</option></select>
      <select class="select" id="firmArea" aria-label="Çalışma alanı" hidden><option value="">Tüm çalışma alanları</option></select>
    </div></header>
    <div id="fBody">${skeleton(4)}</div>`, "firm-directory");
  const host = $("#fBody",root), query = $("#firmQ",root), selects = $$(".firms-filters select",root);
  let timer, version = 0, category = "";
  const categoryNames = {ssb:"SSB",turkiye:"Türkiye",eu:"AB",global:"Küresel"};
  const draw = d => {
    const records = category ? d.items.filter(x => x.catalog_types.includes(category)) : d.items;
    $("#firmCount",root).textContent = d.count > d.items.length ? `${records.length} / ${fmtNum(d.count)} firma` : `${fmtNum(records.length)} firma`;
    const groups = [["","Hepsi"],...Object.entries(categoryNames)];
    host.innerHTML = `<div class="firm-tools"><div class="firm-groups" role="group" aria-label="Firma kataloğu">
      ${groups.map(([key,label]) => {
        const n = key ? d.items.filter(x => x.catalog_types.includes(key)).length : d.items.length;
        return n || key === category ? `<button type="button" data-catalog="${key}" aria-pressed="${key===category}">${label} <span>${n}</span></button>` : "";
      }).join("")}</div></div>
      ${records.length ? `<div class="watch-body firm-watch"><div class="watch-grid">${records.map(x => {
        const group = category || Object.keys(categoryNames).find(k => x.catalog_types.includes(k));
        return `<a class="bubble firm-bubble" data-group="${group || ""}" href="#/firma/${esc(x.id)}" draggable="false" aria-label="${esc([x.name,...x.countries,...x.sectors].join(", "))}">
          ${organizationLogo("firms", x.id, x.name, "bubble-logo")}<span class="bubble-name">${esc(x.name)}</span>
          <span class="firm-country-tag">${categoryNames[group] || esc(x.countries[0] || "")}</span></a>`;
      }).join("")}</div></div>
      <div class="firm-hint">Sürükleyerek gezin · Tekerlekle yakınlaştırın · Önizlemek için firmayı seçin</div>`
      : emptyState("search","Firma bulunamadı","Aramayı ya da filtreleri değiştirin.")}`;
    const body = $(".firm-watch",host);
    if (body) mountWatch(body);
    $$("[data-catalog]",host).forEach(btn => btn.onclick = () => {
      if (category === btn.dataset.catalog) return;
      category = btn.dataset.catalog;
      draw(d);
      $('[aria-pressed="true"]',host)?.focus({preventScroll:true});
    });
  };
  const load = async () => {
    if (!root.isConnected) return;
    const id = ++version;
    const values = selects.map((sel,i) => sel.options.length > 1 ? sel.value : [sector,city,area][i]);
    const qs = new URLSearchParams({q:query.value.trim(),sector:values[0],city:values[1],area:values[2]});
    history.replaceState(null,"",`#/firmalar?${qs}`);
    let d;
    try { d = await api(`/api/firms?${qs}`); }
    catch (e) { if (id===version && root.isConnected) host.textContent=e.message; return; }
    if (!root.isConnected || id!==version) return;
    if (!d.available) { host.innerHTML = emptyState("briefcase","Firma kataloğu yüklenemedi","Katalog verisine ulaşılamadı."); return; }
    [d.sectors,d.cities,d.areas || []].forEach((entries,i) => {
      const sel = selects[i];
      if (!entries.length || sel.options.length>1) return;
      for (const entry of entries) {
        const value = i===2 ? entry.name : entry;
        sel.add(new Option(i===2 ? `${entry.name} (${entry.count})` : value,value,false,value===values[i]));
      }
      sel.hidden = false;
    });
    draw(d);
  };
  query.oninput = () => { ++version; clearTimeout(timer); timer=setTimeout(load,200); };
  selects.forEach(sel => sel.onchange = () => {clearTimeout(timer); load();});
  load();
}

async function viewFirm(fid, refresh = false, supplied = null) {
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Firmalar", href: "#/firmalar" }, { label: "…" }]);
  if (!supplied) setView(`<div id="firmHead">${skeleton(1)}</div><div class="card card-pad"><div class="loading-line"><span class="spinner"></span>
    OpenAlex ve TR Dizin'de firmayla ortak yayınlar taranıyor, profiller kontrol ediliyor…</div>${skeleton(3)}</div>`);
  let d;
  const seq = S.routeSeq;
  try { d = supplied || await api(`/api/firms/${encodeURIComponent(fid)}?quick=1${refresh ? "&refresh=1" : ""}`); if (seq !== S.routeSeq) return; }
  catch (e) { setView(`<div class="card">${emptyState("briefcase", "Firma açılamadı", esc(e.message))}</div>`); return; }
  const f = d.firm;
  rememberVisit("firm", fid, f.name);
  setCrumbs([{ label: "Ana sayfa", href: "#/" }, { label: "Firmalar", href: "#/firmalar" }, { label: f.name }]);
  const people = d.academics;
  const paperRow = (x) => `<div class="variants">${safeUrl(x.url) ? `<a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)}
    · ${esc(x.year || "?")} · ${esc(x.source)}${x.role ? ` · ${esc(x.role)}` : ""}${x.firm_people?.length ? ` · <span class="faint">firmadan: ${esc(x.firm_people.join(", "))}</span>` : ""}
    ${x.quote ? `<div class="faint" style="font-style:italic;margin-top:2px">“${esc(x.quote)}”</div>` : ""}</div>`;
  setView(`<section class="card identity-hero identity-org" data-org-brand>
      <div class="identity-cover" aria-hidden="true"></div>
      <div class="identity-main">
        <div class="identity-avatar">${organizationLogo("firms", f.id, f.name, "hero-logo")}</div>
        <div class="identity-info"><h1>${esc(f.name)}</h1><div class="meta"><span>${esc(f.sectors.join(", "))}</span><span>${esc(f.cities.join(", "))}</span></div>
          <div class="chips" style="margin-top:10px">${f.kinds.map((k) => `<span class="chip teal">✓ ${esc(k)}</span>`).join("")}</div></div>
        <div class="kebab"><button class="icon-btn kebab-btn" type="button" aria-label="Seçenekler">${icon("dots")}</button><div class="kebab-menu" hidden>${organizationSaveButton("firms", fid)}<button class="btn" id="firmRefresh" type="button">${icon("refresh")}Yeniden tara</button></div></div>
      </div><div class="identity-details">
      ${f.areas?.tags?.length ? `<div class="m-h" style="margin:14px 0 6px">Çalışma alanları</div><div class="chips">${f.areas.tags.map((t) => `<a class="chip blue" href="#/firmalar?area=${encodeURIComponent(t.name)}">${esc(t.name)}<sup>${t.count}</sup></a>`).join("")}</div>
        ${f.areas.topics?.length ? `<div class="chips" style="margin-top:6px">${f.areas.topics.map((t) => `<span class="chip">${esc(t.name)}<sup>${t.count}</sup></span>`).join("")}</div>` : ""}
        <p class="faint" style="margin:6px 0 0;font-size:12.5px">Firmanın ${fmtNum(f.areas.papers)} yayınının OpenAlex konularından; yayın dışı çalışmaları kapsamaz.</p>` : ""}
      <details style="margin-top:10px"><summary class="faint" style="cursor:pointer">${f.centers.length} kayıtlı merkez</summary>
        <ul style="margin:8px 0 0;padding-left:18px">${f.centers.map((c) => `<li class="faint">${esc(c)}</li>`).join("")}</ul></details></div></section>
    ${d.pending ? `<div class="loading-line" data-firm-background><span class="spinner"></span>Kayıtlı bilgiler gösteriliyor; ortak yayınlar arka planda güncelleniyor…</div>` : ""}
    ${d.errors.map((e) => `<div class="notice warn" style="margin-bottom:14px">${icon("info")}<div>${esc(e)}. Sonuç eksik olabilir; yeniden tara düğmesiyle tekrar deneyebilirsiniz.</div></div>`).join("")}
    <div class="stat-row"><div class="stat"><b>${fmtNum(people.length)}</b><span>akademisyen</span></div>
      <div class="stat"><b>${fmtNum(d.papers)}</b><span>ortak yayın ve proje</span></div>
      <div class="stat src"><b>${Object.entries(d.by_source).map(([k, v]) => `${esc(k)} ${v}`).join(" · ") || "—"}</b><span>kaynak · ${esc(d.updated)}</span></div></div>
    <div class="tabs" role="tablist"><button class="tab active" data-tab="overview" type="button">Genel bakış</button><button class="tab" data-tab="people" type="button">Akademisyenler<span class="n">${fmtNum(people.length)}</span></button>
      <button class="tab" data-tab="tubitak" type="button">Projeler<span class="n" id="tubitakN">${fmtNum(d.ardeb.length)}</span></button>
      <button class="tab" data-tab="jobs" type="button">İlanlar<span class="n" id="jobsN">…</span></button>
      <button class="tab" data-tab="news" type="button">Haberler</button>
      <button class="tab" data-tab="patents" type="button" hidden>Patentler<span class="n" id="patentsN">0</span></button></div>
    <div class="panel active" data-panel="overview" id="firmOverview"></div>
    <div class="panel" data-panel="patents"><div class="card card-pad" id="firmPatentsBox"></div></div>
    <div class="panel" data-panel="news"><div class="card card-pad" id="firmNewsBox"></div></div>
    <div class="panel" data-panel="jobs"><div class="card card-pad" id="firmJobsBox"><div class="card-title">${icon("briefcase")}Açık ilanlar</div>
      <div class="loading-line"><span class="spinner"></span>LinkedIn'deki açık ilanlar ve açıklamalar alınıyor…</div></div></div>
    <div class="panel" data-panel="tubitak"><div class="stack">
      <div class="card card-pad" id="firmWebBox"><div class="card-title">${icon("search")}İnternette öne çıkan projeler</div>
        <div class="loading-line"><span class="spinner"></span>Firmanın bilinen projeleri aranıyor…</div></div>
      <div class="card card-pad" id="cordisBox"><div class="card-title">${icon("globe")}AB projeleri</div>
        <div class="loading-line"><span class="spinner"></span>CORDIS'ten firmanın katıldığı AB projeleri alınıyor…</div></div>
      <div class="card card-pad" id="teydebBox"><div class="card-title">${icon("briefcase")}TÜBİTAK TEYDEB projeleri</div>
        <div class="loading-line"><span class="spinner"></span>PRODİS'ten firmanın tamamlanmış sanayi Ar-Ge projeleri alınıyor (site yavaş, ~30 sn)…</div></div>
      <div class="card card-pad"><div class="card-title">${icon("cap")}TÜBİTAK ARDEB projeleri<span class="spacer"></span><span class="count">${d.ardeb.length}</span><span class="badge trdizin">TR Dizin</span></div>
        <p class="muted" style="margin:0 0 6px">Üniversitelerin yürüttüğü, özetinde firmanın iş birliği ifadesiyle (paydaş, ortak, birlikte…) geçtiği projeler.</p>
        ${d.ardeb.map((x, i) => `<div class="thesis clickable" data-firm-project="ardeb:${i}"><b>${esc(x.title)}</b><div class="chips"><span class="chip">${esc(x.year || "")}</span>${x.group ? `<span class="chip">${esc(x.group)}</span>` : ""}${x.number ? `<span class="chip">No ${esc(x.number)}</span>` : ""}
          ${x.team.map((m) => `<button type="button" class="chip ${m.role === "Yürütücü" ? "blue" : ""}" data-person-name="${esc(m.name)}" title="Akademisyeni aç">${icon("user")}${esc(m.name)} · ${esc(m.role)}</button>`).join("")}
          ${safeUrl(x.url) ? `<a class="chip" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">TR Dizin ${icon("external")}</a>` : ""}</div>
          <div class="faint" style="font-style:italic;margin-top:6px">“${esc(x.quote)}”</div></div>`).join("") || `<p class="faint" style="margin:0">Özetinde bu firmanın iş birliği olarak geçtiği ARDEB projesi bulunamadı.</p>`}</div>
    </div></div>
    <div class="panel" data-panel="people">
    ${people.length ? `<div class="toolbar"><div class="input">${icon("search")}<input id="firmPeopleQ" placeholder="Akademisyen ya da üniversite ara"></div></div>
      <div class="firm-person-grid" id="firmPeople">${people.map((p, i) => { const c = p.chat_id && S.chats.find((x) => x.id === p.chat_id);
        return `<button type="button" class="firm-person-card" data-peek-person="${i}" data-fold="${esc(fold(p.name + " " + p.institution))}"><span class="firm-person-uni">${p.institution ? organizationLogo("universities", orgId(p.institution), p.institution, "firm-person-logo") : ""}<span>${esc(p.institution || "Kurum belirtilmemiş")}</span></span>${avatar(p.name, c ? profilePhoto(c) : p.photo || "", "av fb-av")}<span class="fb-name">${esc(p.name)}</span><span class="fb-sub">${esc(p.title || "")}${p.title ? " · " : ""}${c ? `${fmtNum(c.papers)} yayın` : `${p.papers.length} ortak yayın`}</span></button>`; }).join("")}</div>`
      : `<div class="card">${emptyState("users", d.pending ? "Akademisyenler alınıyor…" : "Akademisyen bulunamadı",
        d.pending ? "Firma bilgilerini inceleyebilirsiniz; yayın kaynakları hazır olduğunda kartlar burada görünecek." : "Açık kaynaklarda bu firmayla ortak yayını olan akademisyen yok ya da firma yayınlarda farklı adla geçiyor. Gizli sözleşmeler ve yayına dönüşmeyen işler görünmez.")}</div>`}</div>`);
  S.firmPeople = people;
  S.firmProjects = { ardeb: d.ardeb || [], teydeb: S.firmProjects?.fid === fid ? S.firmProjects.teydeb : [], cordis: S.firmProjects?.fid === fid ? S.firmProjects.cordis : [], fid };
  renderFirmOverview(fid, f.name);
  typeText($(".identity-org h1"), f.name);
  $("#firmRefresh").onclick = () => viewFirm(fid, true);
  if (!d.pending) {
    const projectsTab = $('.tab[data-tab="tubitak"]'), patentsTab = $('.tab[data-tab="patents"]');
    projectsTab?.addEventListener("click", () => { loadTeydeb(fid, refresh, d.ardeb.length); loadCordis(fid, refresh); loadFirmWeb(fid, refresh); }, { once: true });
    $('.tab[data-tab="jobs"]')?.addEventListener("click", () => loadFirmJobs(fid), { once: true });
    $('.tab[data-tab="news"]')?.addEventListener("click", () => loadNews($("#firmNewsBox"), `/api/firms/${encodeURIComponent(fid)}/news`, "Firmanın kendi sitesi"), { once: true });
    if (patentsTab) { patentsTab.hidden = false; patentsTab.addEventListener("click", () => loadFirmPatents(fid, refresh), { once: true }); }
  }
  else {
    api(`/api/firms/${encodeURIComponent(fid)}${refresh ? "?refresh=1" : ""}`, { quiet: true }).then(full => {
      if (S.routeSeq !== seq || !location.hash.startsWith(`#/firma/${fid}`)) return;
      const scroll = view().scrollTop, activeTab = $(".tab.active")?.dataset.tab;
      viewFirm(fid, false, full).then(() => { if (S.routeSeq !== seq) return; const tab = $(`.tab[data-tab="${activeTab}"]`); if (tab && !tab.hidden) switchTab(tab); view().scrollTop = scroll; });
    }).catch(error => { const status = $("[data-firm-background]"); if (status && S.routeSeq === seq) status.textContent = `Güncelleme tamamlanamadı: ${error.message}. Yeniden tara ile tekrar deneyebilirsiniz.`; });
  }
  const pq = $("#firmPeopleQ");
  if (pq) pq.oninput = () => { const q = fold(pq.value); $$("#firmPeople > [data-fold]").forEach((n) => { n.hidden = !!q && !n.dataset.fold.includes(q); }); };
}

// Firmanın TEYDEB projeleri ayrı istekle gelir (PRODİS yavaş); sayfa beklemeden açılır.
async function loadTeydeb(fid, refresh, nArdeb) {
  let t;
  try { t = await api(`/api/firms/${encodeURIComponent(fid)}/teydeb${refresh ? "?refresh=1" : ""}`); } catch (e) { t = { projects: [], error: e.message }; }
  const box = $("#teydebBox");
  if (!box || !location.hash.startsWith(`#/firma/${fid}`)) return;
  if (S.firmProjects?.fid === fid) S.firmProjects.teydeb = t.projects;
  $("#tubitakN").textContent = fmtNum(nArdeb + t.projects.length + (S.firmProjects?.cordis?.length || 0));
  box.innerHTML = `<div class="card-title">${icon("briefcase")}TÜBİTAK TEYDEB projeleri<span class="spacer"></span><span class="count">${t.projects.length}</span><span class="badge">PRODİS</span></div>
    <p class="muted" style="margin:0 0 6px">Firmanın tamamlanmış sanayi Ar-Ge projeleri (TÜBİTAK Açık Bilim). Bu kayıtlarda proje ekibi ve üniversite ortağı yer almaz.</p>
    ${t.error ? `<div class="notice warn">${icon("info")}<div>${esc(t.error)}. Sonra tekrar deneyin.</div></div>` : ""}
    ${t.projects.map((x, i) => `<div class="thesis clickable" data-firm-project="teydeb:${i}"><b>${esc(x.title)}</b><div class="chips"><span class="chip">${esc(x.start || "")} – ${esc(x.end || "")}</span>
        ${x.field ? `<span class="chip blue">${esc(x.field)}</span>` : ""}${x.rd_sector ? `<span class="chip">${esc(x.rd_sector)}</span>` : ""}</div>
      ${x.keywords.length ? `<div class="chips" style="margin-top:6px">${x.keywords.slice(0, 10).map((k) => `<span class="chip teal">${esc(k)}</span>`).join("")}</div>` : ""}
      ${x.summary ? `<details><summary>Proje özeti</summary><div class="abs">${esc(x.summary)}${x.aim ? `\n\nAmaç: ${esc(x.aim)}` : ""}</div></details>` : ""}</div>`).join("")
      || (t.error ? "" : `<p class="faint" style="margin:0">PRODİS'te bu firma adıyla tamamlanmış proje bulunamadı.</p>`)}`;
  hydrateIcons(box);
}

// Firmanın bilinen projeleri: arama motoru sonuçları (başlık, kısa açıklama, kaynak). Yayına ve resmî proje
// kayıtlarına girmeyen ürün/proje haberlerini gösterir.
async function loadFirmWeb(fid, refresh) {
  let t;
  try { t = await api(`/api/firms/${encodeURIComponent(fid)}/web-projects${refresh ? "?refresh=1" : ""}`, { quiet: true }); } catch (e) { t = { items: [], error: e.message }; }
  const box = $("#firmWebBox");
  if (!box || !location.hash.startsWith(`#/firma/${fid}`)) return;
  box.innerHTML = `<div class="card-title">${icon("search")}İnternette öne çıkan projeler<span class="spacer"></span><span class="count">${t.items.length}</span><span class="badge">Web araması</span></div>
    <p class="muted" style="margin:0 0 10px">Arama motorundan: firmanın kamuoyunda bilinen proje ve ürünleri. Resmî kayıt değildir; kaynağı açıp doğrulayın.</p>
    ${t.items.length ? `<div class="sv-web">${t.items.map((x) => `<a class="sv-web-card" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener"><span class="sv-web-host">${icon("globe")}${esc(hostPath(safeUrl(x.url)).split("/")[0])}</span><b>${esc(x.title)}</b>${x.snippet ? `<p>${esc(x.snippet)}</p>` : ""}</a>`).join("")}</div>`
      : `<p class="faint" style="margin:0">${esc(t.error || "Arama sonucu yok (arama servisi anahtarı Ayarlar'da tanımlı olmalı).")}</p>`}`;
  hydrateIcons(box);
}
// News of a firm, a university or an academic: headline, date and publisher only; the story opens on its own site.
async function loadNews(box, url, ownLabel, refresh = false) {
  if (!box) return;
  const head = `<div class="card-title">${icon("news")}Haberler</div>`;
  if (!refresh) box.innerHTML = `${head}<div class="loading-line"><span class="spinner"></span>Haberler toplanıyor, ilk açılışta bir dakikayı bulabilir…</div>`;
  let d;
  try { d = await api(`${url}${refresh ? "?refresh=1" : ""}`, { quiet: true }); }
  catch (e) {
    if (refresh) throw e;
    if (box.isConnected) {
      box.innerHTML = `${head}<div class="notice warn">${icon("info")}<div>${esc(e.message)}</div></div><p style="margin:10px 0 0"><button type="button" class="btn" data-news-retry>${icon("refresh")}Tekrar dene</button></p>`;
      $("[data-news-retry]", box).onclick = () => loadNews(box, url, ownLabel);
    }
    return;
  }
  if (!box.isConnected) return;
  FRESH_ACT.news = () => loadNews(box, url, ownLabel, true);
  const groups = [["own", ownLabel], ["tr", "Türkiye basını"], ["world", "Dünya basını"]];
  const failed = groups.filter(([k]) => (d.errors || []).includes(k));
  const kept = groups.some(([k]) => k === box.dataset.group) ? box.dataset.group : "";
  const current = kept || (groups.find(([k]) => (d[k] || []).length) || groups[0])[0];
  const day = (v) => v ? new Date(`${v}T12:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "—";
  box.innerHTML = `${head}
    <div style="margin:0 0 12px">${freshChip(d.checked_at, "news")}</div>
    ${failed.length ? `<div class="notice warn">${icon("info")}<div>${esc(failed.map(([, l]) => l).join(", "))} şu anda alınamadı${failed.some(([k]) => (d[k] || []).length) ? "; kayıtlı haberler gösteriliyor" : ""}. Yenile ile tekrar deneyin.</div></div>` : ""}
    <div class="chips news-groups">${groups.map(([k, l]) => `<button type="button" class="chip${k === current ? " blue" : ""}" data-news-group="${k}" aria-pressed="${k === current}">${esc(l)}<sup>${failed.some(([f]) => f === k) && !(d[k] || []).length ? "—" : (d[k] || []).length}</sup></button>`).join("")}</div>
    ${groups.map(([k]) => `<div class="news-list" data-news-list="${k}" ${k === current ? "" : "hidden"}>${(d[k] || []).map((x, i) => !safeUrl(x.url) ? "" :
      `<button type="button" class="news-row" data-news-open="${k}:${i}"><b>${esc(x.title)}</b><span><time>${esc(day(x.date))}</time><em>${esc(x.source || "")}</em></span>${icon("chevron")}</button>`).join("")
      || `<p class="faint" style="margin:0">${failed.some(([f]) => f === k) ? "Bu kaynak okunamadı." : "Bu bölümde haber bulunamadı."}</p>`}</div>`).join("")}`;
  box.querySelectorAll("[data-news-group]").forEach((b) => b.onclick = () => {
    box.dataset.group = b.dataset.newsGroup;
    box.querySelectorAll("[data-news-group]").forEach((c) => { c.classList.toggle("blue", c === b); c.setAttribute("aria-pressed", String(c === b)); });
    box.querySelectorAll("[data-news-list]").forEach((l) => { l.hidden = l.dataset.newsList !== b.dataset.newsGroup; });
  });
  box.querySelectorAll("[data-news-open]").forEach((b) => b.onclick = () => {
    const [k, i] = b.dataset.newsOpen.split(":");
    openNewsModal(d[k][+i], groups.find(([g]) => g === k)[1], day);
  });
  hydrateIcons(box);
}
// Story dialog: opens at once with the headline; the publisher's picture and short summary follow.
async function openNewsModal(x, group, day) {
  const url = safeUrl(x.url);
  openModal(`<article class="news-modal" aria-busy="true"><figure class="news-cover" hidden></figure>
    <div class="modal-heading"><span class="modal-emblem">${icon("news")}</span><div><h2 id="newsModalTitle">${esc(x.title)}</h2>
      <p class="muted" data-news-meta>${[x.source, day(x.date)].filter((v) => v && v !== "—").map(esc).join(" · ")}</p></div></div>
    <div class="chips" style="margin-bottom:14px"><span class="chip blue">${esc(group)}</span></div>
    <div class="news-summary"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>
    <div class="modal-footer"><button class="btn" type="button" data-close>Kapat</button><a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener">${icon("external")}Haberin tamamını oku</a></div></article>`);
  const root = $("#modalBody .news-modal");
  let p = null;
  try { p = await api(`/api/news/preview?url=${encodeURIComponent(x.url)}`, { quiet: true }); } catch { /* the headline and the link stay usable */ }
  if (!root?.isConnected) return;
  root.removeAttribute("aria-busy");
  $(".news-summary", root).innerHTML = p?.summary ? `<p>${esc(p.summary)}</p><small>Özet: ${esc(x.source || "haberin sitesi")}</small>`
    : `<p class="faint">${p?.read ? "Bu haber için kısa özet verilmemiş." : "Haberin sayfası buradan okunamadı."} Tamamını kendi sitesinde okuyabilirsiniz.</p>`;
  const when = x.date || p?.date;
  $("[data-news-meta]", root).textContent = [x.source, when && day(when), p?.author].filter(Boolean).join(" · ");
  const image = safeUrl(p?.image);
  if (image) {
    const cover = $(".news-cover", root), img = new Image();
    img.alt = ""; img.referrerPolicy = "no-referrer";
    img.onload = () => { if (img.naturalWidth < 200 || !root.isConnected) return; cover.append(img); cover.hidden = false; uiMotion(cover, [{ opacity: 0 }, { opacity: 1 }]); };
    img.src = image;
  }
}
// Firmanın LinkedIn üzerinde yayımlanan açık iş ilanları ve tam açıklamaları.
async function loadFirmJobs(fid, refresh = false) {
  let t;
  try { t = await api(`/api/firms/${encodeURIComponent(fid)}/jobs${refresh ? "?refresh=1" : ""}`, { quiet: true }); } catch (e) { if (refresh) throw e; t = { items: [], error: e.message }; }
  const box = $("#firmJobsBox");
  if (!box || !location.hash.startsWith(`#/firma/${fid}`)) return;
  const n = $("#jobsN"); if (n) n.textContent = fmtNum(t.items.length);
  FRESH_ACT.firmJobs = () => loadFirmJobs(fid, true);
  const kinds = [...new Set(t.items.map((x) => x.kind))];
  const date = (v) => v ? new Date(v).toLocaleDateString("tr-TR") : "";
  const career = safeUrl(t.career_url);
  box.innerHTML = `<div class="card-title">${icon("briefcase")}Açık ilanlar<span class="spacer"></span><span class="count">${t.items.length}</span>${(t.sources || []).map((s) => `<span class="badge">${esc(s)}</span>`).join("")}</div>
    <div style="margin:0 0 10px">${freshChip(t.checked_at, "firmJobs")}</div>
    ${t.error ? `<div class="notice warn">${icon("info")}<div>${esc(t.error)}. Yenile ile tekrar deneyin.</div></div>` : ""}
    ${kinds.length > 1 ? `<div class="chips job-filter" style="margin-bottom:10px"><button type="button" class="chip blue" data-jobkind="">Tümü<sup>${t.items.length}</sup></button>${kinds.map((k) => `<button type="button" class="chip" data-jobkind="${esc(k)}">${esc(k)}<sup>${t.items.filter((x) => x.kind === k).length}</sup></button>`).join("")}</div>` : ""}
    <div class="job-grid">${t.items.map((x, i) => {
      const url = safeUrl(x.url), kindTone = x.kind === "Staj" ? "teal" : x.kind === "Burs" ? "gold" : "blue";
      const crit = Object.entries(x.criteria || {}).slice(0, 2);
      return `<article class="job-card" data-kind="${esc(x.kind)}" data-job="${i}" tabindex="0" role="button" aria-label="${esc(x.title)} ilanının ayrıntıları">
        <div class="job-card-top"><span class="chip ${kindTone}">${esc(x.kind)}</span>${x.posted ? `<span class="job-date">${esc(date(x.posted))}</span>` : ""}</div>
        <h3 class="job-card-title">${esc(x.title)}</h3>
        <div class="job-card-meta">${x.company ? `<span>${icon("building")}${esc(x.company)}</span>` : ""}${x.location ? `<span>${icon("map")}${esc(x.location)}</span>` : ""}</div>
        ${crit.length ? `<dl class="job-card-crit">${crit.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>` : ""}
        <div class="job-card-foot">${x.description ? `<button class="btn sm" type="button" data-job-open="${i}">${icon("file")}Açıklamayı oku</button>${x.description.trim().length >= 60 ? `<button class="btn sm primary" type="button" data-job-cv="${i}">${icon("cv")}CV'mi karşılaştır</button>` : ""}` : "<span></span>"}
          ${url ? `<a class="btn sm ghost" href="${esc(url)}" target="_blank" rel="noopener" data-job-link>${esc(x.source || "İlan")}${icon("external")}</a>` : ""}</div></article>`;
    }).join("")}</div>
    ${t.items.length ? "" : `<p class="faint" style="margin:0">LinkedIn'de şu anda açık ilan bulunamadı.</p>`}
    ${career ? `<p style="margin:10px 0 0"><a class="btn" href="${esc(career)}" target="_blank" rel="noopener">${icon("external")}LinkedIn'de tüm ilanlar</a></p>` : ""}
    <p class="faint" style="margin:8px 0 0;font-size:12.5px">İlan kaynağı LinkedIn. İlan açıklaması ve varsa kıdem, istihdam türü, sektör gibi kriterler tam metin olarak gösterilir.</p>`;
  box.querySelectorAll("[data-jobkind]").forEach((b) => b.onclick = () => {
    box.querySelectorAll("[data-jobkind]").forEach((c) => c.classList.toggle("blue", c === b));
    box.querySelectorAll(".job-grid [data-kind]").forEach((r) => { r.hidden = !!b.dataset.jobkind && r.dataset.kind !== b.dataset.jobkind; });
  });
  const open = (card) => { const x = t.items[+card.dataset.job]; if (x) openJobModal(x); };
  box.querySelectorAll(".job-card").forEach((card) => {
    card.onclick = (e) => {
      if (e.target.closest("[data-job-link]")) return;
      if (e.target.closest("[data-job-cv]")) openCvMatch(t.items[+card.dataset.job]); else open(card);
    };
    card.onkeydown = (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === card) { e.preventDefault(); open(card); } };
  });
  hydrateIcons(box);
}
// İlan ayrıntısı: başlık, firma/konum/tarih, kriterler ve açıklamanın tamamı; başvuru ilanın kendi sayfasında.
function openJobModal(x) {
  const url = safeUrl(x.url), date = x.posted ? new Date(x.posted).toLocaleDateString("tr-TR") : "";
  const kindTone = x.kind === "Staj" ? "teal" : x.kind === "Burs" ? "gold" : "blue";
  const crit = Object.entries(x.criteria || {});
  openModal(`<div class="job-modal"><div class="modal-heading"><span class="modal-emblem">${icon("briefcase")}</span><div><h2 id="jobModalTitle">${esc(x.title)}</h2>
      <p class="muted">${[x.company, x.location, date && `Yayın ${date}`].filter(Boolean).map(esc).join(" · ")}</p></div></div>
    <div class="chips" style="margin-bottom:14px"><span class="chip ${kindTone}">${esc(x.kind)}</span>${x.source ? `<span class="chip">${esc(x.source)}</span>` : ""}</div>
    ${crit.length ? `<dl class="job-modal-crit">${crit.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>` : ""}
    <div class="job-modal-desc">${x.description ? esc(x.description) : `<span class="faint">Bu ilanın açıklaması alınamadı.</span>`}</div>
    <div class="modal-footer"><button class="btn" type="button" data-close>Kapat</button>${(x.description || "").trim().length >= 60 ? `<button class="btn" type="button" data-job-cv>${icon("cv")}CV'mi karşılaştır</button>` : ""}${url ? `<a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener">${icon("external")}${esc(x.source || "İlan")} sayfasında aç</a>` : ""}</div></div>`);
  const cv = $(".modal-box [data-job-cv]");
  if (cv) cv.onclick = () => openCvMatch(x);
  $(".modal-box").setAttribute("aria-labelledby", "jobModalTitle");
}
// AB projeleri (CORDIS açık verisi): firmanın koordinatör ya da katılımcı olduğu projeler.
async function loadCordis(fid, refresh) {
  let t;
  try { t = await api(`/api/firms/${encodeURIComponent(fid)}/cordis${refresh ? "?refresh=1" : ""}`, { quiet: true }); } catch (e) { t = { projects: [], error: e.message }; }
  const box = $("#cordisBox");
  if (!box || !location.hash.startsWith(`#/firma/${fid}`)) return;
  if (S.firmProjects?.fid === fid) S.firmProjects.cordis = t.projects;
  const n = $("#tubitakN"); if (n) n.textContent = fmtNum((S.firmProjects?.ardeb?.length || 0) + (S.firmProjects?.teydeb?.length || 0) + t.projects.length);
  const eur = (v) => v ? `${Number(v).toLocaleString("tr-TR")} €` : "";
  box.innerHTML = `<div class="card-title">${icon("globe")}AB projeleri<span class="spacer"></span><span class="count">${t.projects.length}</span><span class="badge">CORDIS</span></div>
    <p class="muted" style="margin:0 0 6px">Firmanın koordinatör ya da katılımcı olduğu Avrupa Birliği çerçeve programı projeleri (Horizon Europe, H2020, FP7).</p>
    ${t.error ? `<div class="notice warn">${icon("info")}<div>${esc(t.error)}. Sonra tekrar deneyin.</div></div>` : ""}
    ${t.projects.map((x, i) => `<div class="thesis clickable" data-firm-project="cordis:${i}"><b>${esc(x.acronym ? `${x.acronym} · ` : "")}${esc(x.title)}</b><div class="chips"><span class="chip">${esc(x.start.slice(0, 4))} – ${esc(x.end.slice(0, 4))}</span>
        <span class="chip ${x.role === "Koordinatör" ? "blue" : ""}">${esc(x.role)}</span>${x.firm_grant ? `<span class="chip gold">Firma payı ${eur(x.firm_grant)}</span>` : ""}
        ${x.turkish.slice(0, 4).map((u) => `<span class="chip teal">${icon(UNI_RX.test(u) ? "cap" : "building")}${esc(tTitle(u))}</span>`).join("")}</div></div>`).join("")
      || (t.error ? "" : `<p class="faint" style="margin:0">CORDIS'te bu firmanın katıldığı AB projesi bulunamadı.</p>`)}`;
  hydrateIcons(box);
}
// Firma sayfasında proje penceresi: ARDEB (ekip + özetteki iş birliği cümlesi), TEYDEB (özet, amaç, anahtar kelimeler), CORDIS (bütçe, ortaklar).
function openFirmProject(kind, x) {
  if (kind === "ardeb") {
    openProjectModal({ title: x.title, labels: [x.group, "TÜBİTAK ARDEB"].filter(Boolean), extra: String(x.year || ""), abstract: x.quote ? `“${x.quote}”` : "", url: x.url,
      fields: { ekip: x.team.map((m) => `${m.name} (${m.role})`).join(", "), projeNo: x.number || "" } }, "TÜBİTAK");
  } else if (kind === "teydeb") {
    openProjectModal({ title: x.title, labels: [x.field, x.rd_sector, "TÜBİTAK TEYDEB"].filter(Boolean), extra: [x.start, x.end].filter(Boolean).join(" – "),
      abstract: [x.summary, x.aim && `Amaç: ${x.aim}`].filter(Boolean).join("\n\n"), fields: { anahtarKelimeler: (x.keywords || []).join(", "), kurulus: x.firm || "" } }, "TEYDEB");
  } else {
    const eur = (v) => v ? `${Number(v).toLocaleString("tr-TR")} €` : "";
    openProjectModal({ title: `${x.acronym ? `${x.acronym} · ` : ""}${x.title}`, labels: [x.role, x.status].filter(Boolean), extra: [x.start, x.end].filter(Boolean).join(" – "), abstract: x.objective, url: x.url,
      detail: eur(x.total_grant) ? `${eur(x.total_grant)} AB katkısı` : "",
      fields: { firmaPayi: eur(x.firm_grant), toplamABKatkisi: eur(x.total_grant), toplamMaliyet: eur(x.total_cost), turkiyedenOrtaklar: x.turkish.map(tTitle).join(", "),
        ortaklar: x.partners.slice(0, 30).map((o) => `${o.name}${o.country ? ` (${o.country})` : ""}`).join(", ") } }, "CORDIS");
  }
}
document.addEventListener("click", (e) => {
  // Proje ekibindeki / yayındaki akademisyen: firma sayfasında kişi penceresi, başka yerde akademisyen araması.
  const who = e.target.closest("[data-person-name]");
  if (who) {
    e.preventDefault(); e.stopPropagation();
    const name = who.dataset.personName.replace(/\s*\([^)]*\)\s*$/, "").trim(), key = nameKey(name);
    const p = (S.firmPeople || []).find((x) => nameKey(x.name) === key);
    if (p && location.hash.startsWith("#/firma/")) { openFirmPerson(p, p.chat_id ? S.chats.find((c) => c.id === p.chat_id) : null); return; }
    const c = chatByName(name);
    closeModal();
    location.hash = c ? `#/profil/${c.id}` : `#/akademisyenler?q=${encodeURIComponent(name)}`;
    return;
  }
  const row = e.target.closest("[data-firm-project]");
  if (row && !e.target.closest("a, summary, details, button")) {
    const [kind, i] = row.dataset.firmProject.split(":"), x = S.firmProjects?.[kind]?.[+i];
    if (x) openFirmProject(kind, x);
  }
}, true);

// =================================================================== site araçları
async function showRecipes() {
  const rows = await api("/api/recipes").catch(() => []);
  openModal(`<h2>Öğrenilen site tarifleri</h2><p class="muted">REA'nın keşfettiği gizli istekler; Scrapling bunları tarayıcısız tekrar oynatır.</p>
    <div class="stack" style="margin-top:16px">${rows.length ? rows.map((st) => `<div class="card card-pad"><div class="card-title">${icon("globe")}${esc(st.domain)}</div>
      ${Object.entries(st.replay).map(([k, r]) => `<div class="recon"><b>${esc(k)}</b>: ${esc(r.method)} ${esc(r.url)}<br>öğrenildi ${esc(r.learned_at)} · <span class="ev-ok">${r.hits} başarılı tekrar</span> · ${r.failures} kırılma</div>`).join("") || '<div class="faint">Tekrar oynatılabilir istek yok (sunucu HTML site).</div>'}
      <div class="recon">${st.pages.length} sayfa parmak izi · ${Object.keys(st.people).length} kişi hafızada</div>
      <div class="recon">${st.events.slice(-6).map((e) => `<div class="${/drift|fail/.test(e.kind) ? "ev-drift" : ""}">${esc(e.at)} · ${esc(e.kind)} · ${esc(e.detail)}</div>`).join("")}</div></div>`).join("")
      : emptyState("settings", "Henüz tarif yok", "Bir profil çıkarıldığında REA'nın öğrendikleri burada görünür.")}</div>`);
}
async function scanChanges() {
  openModal(`<h2>Değişiklik taraması</h2><div class="loading-line"><span class="spinner"></span>Bilinen sayfalar yoklanıyor; yapı değişen olursa REA yeniden öğrenecek…</div>`);
  const rows = await api("/api/recipes/check", { method: "POST" }).catch(() => []);
  openModal(`<h2>Değişiklik taraması</h2>${rows.length ? `<div class="tbl-wrap" style="margin-top:14px"><table class="tbl"><thead><tr><th>Sayfa</th><th>Benzerlik</th><th>Durum</th></tr></thead><tbody>${rows.map((r) =>
    `<tr><td style="word-break:break-all">${esc(r.url)}</td><td>${r.similarity != null ? Math.round(r.similarity * 100) + "%" : "—"}</td><td>${r.error ? `<span class="vb conflict">${esc(r.error)}</span>` : r.drift ? `<span class="vb conflict">Değişmiş${r.relearned ? " · REA yeniden öğrendi" : ""}</span>` : `<span class="vb ok">✓ değişmemiş</span>`}</td></tr>`).join("")}</tbody></table></div>`
    : emptyState("settings", "Öğrenilmiş site yok", "Önce bir profil çıkarın.")}`);
}

// =================================================================== yönlendirme ve olaylar
function route() {
  S.routeSeq = (S.routeSeq || 0) + 1;
  wosProfileWatch?.stop();
  const [path, qs] = (location.hash || "#/").slice(1).split("?");
  const params = new URLSearchParams(qs || "");
  const parts = path.split("/").filter(Boolean);
  closeDrawer();
  if (parts[0] === "favori-makaleler" || parts[0] === "favori-akademisyenler") {
    location.replace(`#/kutuphane?tab=${parts[0] === "favori-makaleler" ? "papers" : "people"}`); return undefined;
  }
  setNav({ akademisyenler: "akademisyenler", profil: "akademisyenler", is: "akademisyenler", universiteler: "universiteler", universite: "universiteler", kurum: "universiteler",
    firmalar: "firmalar", firma: "firmalar", ara: "ara", kutuphane: "kutuphane", sistem: "sistem", danisman: "ara", ortak: "ara", karsilastir: "karsilastir", hakem: "ara", literatur: "ara", "tez-kontrol": "tez-kontrol" }[parts[0]] || (parts.length ? "" : "home"));
  switch (parts[0]) {
    case "ara": return viewSearch(params.get("q") || "", params.get("sources") || "");
    case "kurum": return viewDirectory(params.get("u") || "");
    case "profil": return viewProfile(parts[1]);
    case "is": return viewJob(parts[1]);
    case "akademisyenler": return viewPeople(params.get("q") || "");
    case "kutuphane": return viewLibrary(params.get("tab") || "papers");
    case "sistem": return viewSystem();
    case "universiteler": return viewUnis();
    case "universite": return viewUni(parts[1]);
    case "firmalar": return viewFirms(params.get("q") || "", params.get("sector") || "", params.get("city") || "", params.get("area") || "");
    case "firma": return viewFirm(parts[1]);
    case "puan": location.replace(parts[1] ? `#/profil/${parts[1]}` : "#/akademisyenler"); return undefined;
    case "danisman": return viewAdvisor(params);
    case "ortak": return viewPartners(params);
    case "karsilastir": return viewCompare(params);
    case "hakem": return viewReviewer(params);
    case "literatur": return viewLiterature(params);
    case "tez-kontrol": return viewThesis(params);
    default: return viewHome();
  }
}

document.addEventListener("click", async (e) => {
  const t = e.target;
  $$(".source-picker[open]").forEach((el) => { if (!el.contains(t)) el.open = false; });
  const saveOrg = t.closest("[data-save-org]");
  if (saveOrg) { e.preventDefault(); toggleOrganization(saveOrg); return; }
  const open = t.closest("[data-open]");
  if (open) { e.preventDefault(); openPaper(open.dataset.open); return; }
  const pat = t.closest("[data-patent]");
  if (pat) { e.preventDefault(); openPatent(PAT[+pat.dataset.patent]); return; }
  const star = t.closest("[data-star]");
  if (star) { toggleStar(star); return; }
  const del = t.closest("[data-delchat]");
  if (del) {
    e.stopPropagation();
    if (!confirm("Bu arama ve profil sonucu kalıcı olarak silinsin mi?")) return;
    await api(`/api/chats/${del.dataset.delchat}`, { method: "DELETE" }).catch(() => {});
    if (del.dataset.delchat === S.chatId) { S.result = null; S.chatId = null; }
    await loadChats();
    const row = del.closest(".person-row");
    if (row && !calmMotion()) { await row.animate([{ opacity: 1 }, { opacity: 0, transform: "translateX(16px)" }], { duration: 200, easing: EASE }).finished; }
    route(); return;
  }
  const unfav = t.closest("[data-unfav]");
  if (unfav) {
    e.stopPropagation();
    await api(`/api/favorites/people/${encodeURIComponent(unfav.dataset.unfav)}`, { method: "DELETE" }).catch(() => {});
    await loadFav(); viewLibrary("people"); return;
  }
  const chat = t.closest("[data-chat]");
  if (chat && chat.dataset.chat) { location.hash = `#/profil/${chat.dataset.chat}`; return; }
  const np = t.closest("[data-newperson]");
  if (np) { location.hash = `#/akademisyenler?q=${encodeURIComponent(np.dataset.newperson)}`; return; }
  const cand = t.closest("[data-candidate]");
  if (cand) { startFromYok(S.candidates[+cand.dataset.candidate]); return; }
  const byUrl = t.closest("[data-byurl]");
  if (byUrl) { newPersonModal("", byUrl.dataset.byurl || ""); return; }
  if (t.closest("[data-recipes]")) { showRecipes(); return; }
  if (t.closest("[data-scan]")) { scanChanges(); return; }
  if (t.closest("[data-clearall]")) {
    if (!confirm("Tüm profil sonuçları silinsin mi? Favoriler korunur.")) return;
    await api("/api/chats", { method: "DELETE" }).catch(() => {});
    S.result = null; S.chatId = null; await loadChats(); route(); return;
  }
  if (!t.closest("#omni") && $("#omniPop")) $("#omniPop").hidden = true;
  const org = t.closest("[data-org]");
  if (org) { location.hash = `#/kurum?u=${encodeURIComponent(org.dataset.org)}`; return; }
  const tab = t.closest("[data-tab]");
  if (tab) {
    switchTab(tab);
    return;
  }
  const tabgo = t.closest("[data-tabgo]");
  if (tabgo) { $(`.tab[data-tab="${tabgo.dataset.tabgo}"]`)?.click(); ($(".detail-layout") || $(".tabs"))?.scrollIntoView({ behavior: "smooth" }); return; }
  if (t.closest("[data-analyze]")) { runAnalysis(); return; }
  if (t.closest("[data-industry]")) { refreshIndustry(false); return; }
  const cite = t.closest("[data-pub]");
  if (cite) {
    $(`.tab[data-tab="pubs"]`)?.click();
    $("#profilePublications")?.publicationTable?.reveal(cite.dataset.pub);
    const row = document.getElementById(`pub-${cite.dataset.pub}`);
    if (row) { row.scrollIntoView({ behavior: "smooth", block: "center" }); row.classList.add("flash"); setTimeout(() => row.classList.remove("flash"), 1600); }
    return;
  }
  const exp = t.closest("[data-export]");
  if (exp) {
    exportModal(exp.dataset.export);
    return;
  }
  const yp = t.closest("[data-yokpapers]");
  if (yp) { e.stopPropagation(); openYokPapers(+yp.dataset.yokpapers); return; }
  const up = t.closest("[data-unitpapers]");
  if (up) { e.stopPropagation(); openUnitPapers(up.dataset.unitpapers, +up.dataset.i); return; }
  if (t.closest("[data-facstaff]")) { const d = S.dir; selectDept(-1, d.data.items[d.fac].url); return; }
  const staffRefresh = t.closest("[data-staff-refresh]");
  if (staffRefresh) { const entry = S.staffRegistry.get(staffRefresh.dataset.staffRefresh); if (entry?.onRefresh) { staffRefresh.disabled = true; entry.onRefresh(entry.person); } return; }
  const staffOpen = t.closest("[data-staff-open]");
  if (staffOpen) { openStaffProfile(staffOpen.dataset.staffOpen); return; }
  const prof = t.closest("[data-profile]");
  if (prof) {
    const d = S.dir, person = d.staff.items[+prof.dataset.profile];
    startJob(d.staff.page || person.url, person.name); return;
  }
  const unit = t.closest(".unit");
  if (unit) {
    ({ fac: selectFaculty, dep: selectDept, yfac: selectYokFaculty, ydep: selectYokDept })[unit.dataset.unit](+unit.dataset.i);
    return;
  }
  if (t.closest("[data-close]") || t.id === "modal" || t.closest("#modalClose")) { closeModal(); return; }
  if (t.closest("#drawerClose")) { closeDrawer(); return; }
});

document.addEventListener("input", (e) => {
  const f = e.target.dataset?.filter;
  if (!f) return;
  const q = fold(e.target.value);
  $$(`#${f} [data-q]`).forEach((el) => { el.style.display = !q || el.dataset.q.includes(q) ? "" : "none"; });
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Tab" && !$("#modal").hidden && !wosVerification?.isOpen()) {
    const focusable = $$("button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], summary, textarea:not([disabled])", $(".modal-box")).filter((el) => el.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1);
    if (first && e.shiftKey && (document.activeElement === first || !$(".modal-box").contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (first && !e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  if (e.key !== "Escape") return;
  if (wosVerification?.isOpen()) { e.preventDefault(); wosVerification.hide(); return; }
  const filter = $(".dt-filter-popover:popover-open");
  if (filter) {
    e.preventDefault(); filter.hidePopover();
    $(`[popovertarget="${filter.id}"].dt-filter-toggle`)?.focus({ preventScroll: true });
    return;
  }
  const picker = $(".source-picker[open]");
  if (picker) { picker.open = false; $("summary", picker).focus(); return; }
  closeModal(); closeDrawer();
  if ($("#app").classList.contains("menu-open")) { $("#app").classList.remove("menu-open"); syncSidebar(); $("#menuBtn").focus(); }
});
$("#menuBtn").addEventListener("click", toggleSidebar);
$("#scrim").addEventListener("click", () => { $("#app").classList.remove("menu-open"); syncSidebar(); });
$("#themeBtn").addEventListener("click", toggleTheme);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => { if (!storedTheme()) applyTheme(e.matches ? "dark" : "light"); });
let lastRouteHash = location.hash;
// Sidebar order: decides which way the box turns between menu pages.
const NAV_ORDER = ["", "akademisyenler", "universiteler", "firmalar", "ara", "danisman", "hakem", "ortak", "literatur", "tez-kontrol", "karsilastir", "kutuphane", "sistem"];
const routeInfo = (hash) => {
  const parts = (hash || "#/").slice(1).split("?")[0].split("/").filter(Boolean);
  return { key: parts[0] || "", path: parts.join("/"), detail: ["profil", "is", "universite", "kurum", "firma"].includes(parts[0]) };
};
window.addEventListener("hashchange", () => {
  const a = routeInfo(lastRouteHash), b = routeInfo(location.hash), root = document.documentElement;
  lastRouteHash = location.hash;
  if (a.path === b.path && b.key === "universite" && syncUniversityFromHash()) return;
  if (isResearchTool(a.key) && isResearchTool(b.key)) { route(); return; } // the same page with another tool
  if (!document.startViewTransition || calmMotion() || root.classList.contains("page-vt") || a.path === b.path) { route(); return; }
  // Menu to menu turns like a box; list to detail moves in depth and reverses on the way back (CSS: tx-box, tx-perspective).
  const kind = !a.detail && !b.detail ? "tx-box" : "tx-perspective";
  const back = kind === "tx-box" ? NAV_ORDER.indexOf(b.key) < NAV_ORDER.indexOf(a.key) : a.detail && !b.detail;
  const cls = ["page-vt", kind, ...(back ? ["tx-back"] : [])];
  root.classList.add(...cls);
  const vt = document.startViewTransition(() => { route(); });
  vt.ready.catch(() => {}); // skipped transitions (hidden tab) still change the page
  vt.finished.catch(() => {}).finally(() => root.classList.remove(...cls));
});

(async () => {
  hydrateIcons();
  wosVerification = createWosVerification();
  setupSidebar();
  showWelcome();
  const legacy = new URLSearchParams(location.search).get("chat");
  if (legacy) { history.replaceState(null, "", `/#/profil/${legacy}`); }
  loadEnv();
  applyTheme(document.documentElement.dataset.theme);
  await Promise.all([loadFav(), loadChats()]);
  route();

})();

async function renderUniversityOverview(refresh = false, patentsToo = false) {
  const host = $("#universityOverview"), d = S.uni;
  if (!host || !d || (host.dataset.ready && !refresh)) return;
  host.dataset.ready = "1";
  if (!$(".overview-facts", host)) {
    // Yenileme seçenekleri sayfanın dişli menüsündedir (renderUni).
    host.innerHTML = `<section class="card card-pad"><div class="section-head"><h2>Üniversite künyesi</h2><span class="faint" data-refresh-facts></span></div><div class="overview-facts"></div></section>`;
  }
  const box = $(".overview-facts", host), button = $("[data-refresh-facts]", host);
  button.textContent = refresh ? "Yenileniyor…" : "";
  box.innerHTML = '<div class="loading-line"><span class="spinner"></span>Üniversite bilgileri alınıyor…</div>';
  try {
    const f = await api(`/api/universities/${encodeURIComponent(d.id)}/facts${refresh ? "?refresh=1" : ""}`, { quiet: true });
    if (!host.isConnected || S.uni !== d) return;
    box.innerHTML = uniFactsHtml(f, S.chats.filter(c => orgId(c.institution || "") === d.id));
    const figures = $("#uFigures"), stats = $(".uf-stats", box);
    if (figures && stats) {
      figures.replaceChildren(...stats.children);
      figures.dataset.loaded = "1";
      stats.remove();
    }
    const tabs = $$("[data-uf-tab]", box), panes = $$(".uf-pane", box);
    tabs.forEach((tab, i) => tab.onclick = () => {
      const old = tabs.find(t => t.classList.contains("on"));
      tabs.forEach(t => t.classList.toggle("on", t === tab));
      panes.forEach((p, j) => p.classList.toggle("on", i === j));
      revealSection(tab, old, panes[i]);
    });
    $(".uf-ink", box)?.remove(); hydrateIcons(host);
    loadUniPatents(d, patentsToo);
    loadUniExtra(d, patentsToo);
    if (!f.academics || (refresh && !f.academics.titles?.length)) {
      try {
        // "Yenile"ye basıldıysa unvan dağılımı da YÖK'ten sayılır (unvan başına küçük bir istek).
        const ac = await api(`/api/universities/${encodeURIComponent(d.id)}/staff-counts${refresh ? "?refresh=1" : ""}`, { quiet: true });
        if (!box.isConnected) return;
        const stat = $("[data-uf-staff-stat]", figures || box), block = $("[data-uf-staff]", box);
        if (stat) stat.innerHTML = `<b>${count(ac.total)}</b><span>akademisyen</span>`;
        if (block) block.innerHTML = uniStaffBlock(ac);
      } catch { const stat = $("[data-uf-staff-stat]", figures || box); if (stat) stat.innerHTML = '<b>—</b><span>akademisyen</span>'; }
    }
  } catch (e) { box.innerHTML = `<p class="notice warn">${esc(e.message)}</p>`; }
  finally { button.textContent = ""; }
}
// Aday danışmanı: programa son yerleşen adayın netleri (YÖK Atlas, program tıklanınca tek istek; oturumda saklanır).
const ADAY_NETS = new Map();
async function loadAdayNets(row, code) {
  const box = row?.querySelector("[data-aday-nets]");
  if (!box || !code) return;
  let d = ADAY_NETS.get(code);
  if (!d) {
    try { d = await api(`/api/atlas/nets/${encodeURIComponent(code)}`, { quiet: true }); ADAY_NETS.set(code, d); }
    catch { if (box.isConnected) box.innerHTML = `<div class="aday-yrs-h">Son yerleşen adayın netleri</div><p class="faint">Net bilgisi şu an alınamadı.</p>`; return; }
  }
  if (!box.isConnected) return;
  const years = (d.years || []).filter((y) => y.tests?.length);
  if (!years.length) { box.innerHTML = `<div class="aday-yrs-h">Son yerleşen adayın netleri</div><p class="faint">Bu program için net bilgisi yayımlanmamış.</p>`; return; }
  const names = [...new Set(years.flatMap((y) => y.tests.map((t) => t.name)))];
  const n = (v, digits = 2) => v == null ? "—" : Number(v).toLocaleString("tr-TR", { maximumFractionDigits: digits });
  box.innerHTML = `<div class="aday-yrs-h">Son yerleşen adayın netleri <small>(yıllara göre)</small></div><div class="tbl-wrap"><table class="aday-quota"><thead><tr><th>Yıl</th><th>Taban puan</th><th>OBP</th>${names.map((x) => `<th>${esc(x.replace(/^(TYT|AYT|YDT) /, "$1\u00a0"))}</th>`).join("")}</tr></thead>
    <tbody>${years.map((y) => `<tr><td><b>${esc(String(y.year || ""))}</b></td><td>${n(y.score, 2)}</td><td>${n(y.obp, 1)}</td>${names.map((name) => `<td>${n(y.tests.find((t) => t.name === name)?.net)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
// Üniversitede "Neyi yenileyelim?" penceresi (akademisyen profilindekiyle aynı düzen): yalnız seçilenler yenilenir.
const UNI_REFRESH = [["facts", "Künye ve sayılar", "Rektör, şehir, kuruluş; öğrenci, bölüm ve araştırma sayıları", "layers"],
  ["staff", "Kadro ve öğrenci dağılımı", "YÖK Akademik'ten unvan ve temel alan; YÖK İstatistik'ten öğrenci", "users"],
  ["patents", "Patentler", "Üniversitenin başvuru sahibi olduğu patentler (EPO)", "file"],
  ["quality", "Sıralama, kriter ve göstergeler", "URAP sırası, atama kriterleri belgesi, YÖKAK göstergeleri", "layers"],
  ["atlas", "Aday danışmanı", "YÖK Atlas programları, taban puan ve kontenjanlar", "grid"],
  ["news", "Haberler", "Üniversitenin sitesi, Türkiye ve dünya basını", "news"]];
function refreshUniversityModal(d) {
  openModal(`<form id="uniRefreshForm"><div class="modal-heading"><span class="modal-emblem">${icon("refresh")}</span><div><h2>Neyi yenileyelim?</h2><p class="muted">${esc(d.data.name)} · Yalnız seçtiğin bilgiler yeniden alınır.</p></div></div>
    <div class="pick-all"><button class="link" type="button" data-pick-all="what">Tümünü seç</button></div>
    <div class="refresh-grid">${UNI_REFRESH.map(([id, title, desc, ic]) => `<label class="refresh-choice"><input type="checkbox" name="what" value="${id}" ${id === "facts" ? "checked" : ""}><span class="choice-icon">${icon(ic)}</span><span><b>${title}</b><small>${desc}</small></span></label>`).join("")}</div>
    <p class="refresh-note">Kadro dağılımı YÖK Akademik'e birkaç küçük istek atar; öğrenci tablosu kayıtlıysa yeniden okunmaz.</p>
    <div class="modal-footer"><button class="btn" type="button" data-close>Vazgeç</button><button class="btn primary" type="submit">${icon("refresh")}Seçilenleri yenile</button></div></form>`);
  $("#uniRefreshForm [data-close]").onclick = closeModal;
  {
    const form = $("#uniRefreshForm"), b = $("[data-pick-all]", form), boxes = () => $$('[name="what"]', form);
    const label = () => { b.textContent = boxes().every((x) => x.checked) ? "Seçimi kaldır" : "Tümünü seç"; };
    b.onclick = () => { const all = boxes().every((x) => x.checked); boxes().forEach((x) => { x.checked = !all; }); label(); };
    form.onchange = label; label();
  }
  $("#uniRefreshForm").onsubmit = async (e) => {
    e.preventDefault();
    const what = new Set($$('#uniRefreshForm input[name="what"]:checked').map((x) => x.value));
    closeModal();
    if (!what.size) return;
    if (what.has("atlas")) { d.atlas = null; api(`/api/universities/${encodeURIComponent(d.id)}/atlas?refresh=1`, { quiet: true }).then((a) => { d.atlas = a; if (S.uni === d && d.audience === "candidate") renderCandidateView(); }).catch(() => {}); }
    if (what.has("patents")) { d.patents = null; if (d.audience === "overview") renderUniPatents(true); else api(`/api/universities/${encodeURIComponent(d.id)}/patents?refresh=1`, { quiet: true }).catch(() => {}); }
    if (what.has("news")) {
      const box = $("#uniNews > .card"), url = `/api/universities/${encodeURIComponent(d.id)}/news`;
      if ($("#uniNews")?.dataset.loaded) loadNews(box, url, "Üniversitenin sitesi", true).catch((err) => toast(esc(err.message)));
      else api(`${url}?refresh=1`, { quiet: true }).catch(() => {});
    }
    if (what.has("quality")) {
      if (d.audience !== "overview") setUniversityAudience("overview");
      [renderUniUrap, renderUniCriteria, renderUniQuality].forEach((run) => run(true).catch(() => {}));  // a failure is written on its card
    }
    if (what.has("facts") || what.has("staff")) {
      setUniversityAudience("overview");
      if (what.has("facts")) await renderUniversityOverview(true); else await renderUniversityOverview();
      if (what.has("staff")) loadUniExtra(d, true);
    }
    toast(`${icon("refresh")} Seçilen bilgiler yenileniyor.`);
  };
}
// Loader shared by the ranking, criteria and indicator cards: the answer stays in S.uni until Refresh.
async function uniCard(hostId, key, path, wait, refresh, draw) {
  const host = $(hostId), d = S.uni;
  if (!host || !d) return;
  if (!d[key] || refresh) {
    host.innerHTML = `<div class="card card-pad" style="margin-top:16px"><div class="loading-line"><span class="spinner"></span>${esc(wait)}</div></div>`;
    try { d[key] = await api(`/api/universities/${encodeURIComponent(d.id)}/${path}${refresh ? "?refresh=1" : ""}`, { quiet: true }); }
    catch (e) { d[key] = { failed: true, error: e.message }; }
    if (S.uni !== d || !host.isConnected) return;
  }
  const html = d[key].failed ? `<p class="notice">${esc(d[key].error)}</p>` : draw(d[key]);
  host.innerHTML = html ? `<div class="card card-pad" style="margin-top:16px">${html}</div>` : "";
  hydrateIcons(host);
  const error = d[key].error;
  if (d[key].failed) d[key] = null;  // asked again on the next visit
  if (refresh && error) throw new Error(error);
}
const scoreBar = (value, max) => `<span class="score-bar" aria-hidden="true"><i style="width:${max ? Math.round((100 * value) / max) : 0}%"></i></span>`;
const dec = (v, n = 1) => Number(v).toLocaleString("tr-TR", { maximumFractionDigits: n });
function renderUniUrap(refresh = false) {
  return uniCard("#uniUrap", "urap", "urap", "URAP sıralaması okunuyor…", refresh, (r) => {
    const x = r.row;
    return `<div class="card-title">${icon("layers")}URAP Türkiye sıralaması<span class="spacer"></span><span class="badge">URAP ${esc(r.edition || "")}</span></div>
      ${freshChip(r.checked_at, "uniUrap", "URAP")}${r.error ? `<p class="notice">${esc(r.error)}</p>` : ""}
      ${x ? `<div class="kpis"><div class="kpi"><b>${fmtNum(x.rank)}.</b><span>${fmtNum(r.total)} üniversite içinde</span></div><div class="kpi"><b>${fmtNum(x.city_rank)}.</b><span>${esc(x.city)} ilindeki ${fmtNum(x.city_total)} üniversite içinde</span></div><div class="kpi"><b>${dec(x.score, 2)}</b><span>toplam puan</span></div></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Gösterge</th><th>Puan</th><th>En yükseğe göre</th><th>Sırası</th></tr></thead><tbody>${x.parts.map((p) => `<tr><td>${esc(p.label)}</td><td>${dec(p.score, 2)}</td><td>${scoreBar(p.score, p.best)}</td><td><b>${fmtNum(p.rank)}.</b></td></tr>`).join("")}</tbody></table></div>`
        : `<p class="muted cv-none">Bu üniversite URAP ${esc(r.edition || "")} genel listesinde bulunamadı.</p>`}
      <footer class="tf-src"><a class="source-link" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${icon("external")}URAP raporu (PDF)</a><span class="faint">Kaynak: URAP Araştırma Laboratuvarı, ODTÜ. Gösterge sıraları ve il sırası bu tablodan hesaplandı.</span></footer>`;
  });
}
// YÖK monitoring report: only the first 20 of each indicator are published, so the rest is "not in the list", not 0.
function renderUniYok() {
  const host = $("#uniYok");
  if (host) host.onclick = (e) => {
    const b = e.target.closest("[data-yok-list]"); if (!b) return;
    const list = b.closest("tr").nextElementSibling;
    const opening = b.getAttribute("aria-expanded") !== "true";
    const panel = $(".yok-expand",list);
    const from = panel.offsetHeight;
    list.hidden = false;
    b.setAttribute("aria-expanded", String(opening));
    foldMotion.get(panel)?.cancel();
    resizeFold(panel,from,opening ? panel.offsetHeight : 0,()=>{ list.hidden = !opening; },opening);
  };
  return uniCard("#uniYok", "yokReport", "yok-report", "YÖK İzleme Raporu okunuyor…", false, (r) => {
    const groups = r.groups.filter((g) => g.rows.length), own = S.uni.id;
    const list = (x) => `<ol class="yok-list">${x.list.map((u) => `<li${u.id === own ? ' class="own"' : ""}><b>${fmtNum(u.rank)}.</b><a href="#/universite/${encodeURIComponent(u.id)}">${esc(u.name)}</a><span>${esc(u.value)}</span></li>`).join("")}</ol>`;
    return `<div class="card-title">${icon("award")}YÖK İzleme ve Değerlendirme Raporu<span class="spacer"></span><span class="badge">${esc(r.edition)}</span></div>
      ${r.count ? `<div class="kpis"><div class="kpi"><b>${fmtNum(r.count)}</b><span>göstergede ilk ${r.top} içinde (${fmtNum(r.total)} gösterge)</span></div><div class="kpi"><b>${fmtNum(r.top10)}</b><span>göstergede ilk 10 içinde</span></div><div class="kpi"><b>${fmtNum(r.top3)}</b><span>göstergede ilk 3 içinde</span></div></div>
        ${groups.map((g) => `<details class="crit" open><summary><b>${esc(g.label)}</b> <span class="count">${g.rows.length}</span></summary><div class="tbl-wrap"><table class="tbl yok-tbl"><thead><tr><th>Gösterge</th><th>Değer</th><th>Sıra</th><th>Sayfa</th></tr></thead><tbody>${g.rows.map((x) => `<tr><td><button class="link" type="button" data-yok-list aria-expanded="false" title="İlk ${r.top} üniversiteyi göster">${esc(x.title)}</button></td><td>${esc(x.value)}</td><td><b class="yok-rank">${fmtNum(x.rank)}.</b></td><td class="faint">${fmtNum(x.page)}</td></tr><tr hidden><td colspan="4" class="yok-cell"><div class="yok-expand">${list(x)}</div></td></tr>`).join("")}</tbody></table></div></details>`).join("")}
        <p class="faint">Göstergeye tıklayınca ilk ${r.top} üniversite açılır. Eşit değerdeki üniversiteler aynı sırayı alır.</p>`
        : `<p class="muted cv-none">Bu üniversite rapordaki ${fmtNum(r.total)} göstergenin hiçbirinde ilk ${r.top} içinde değil.</p>`}
      <p class="faint">Rapor her göstergede yalnız ilk ${r.top} üniversiteyi yayımlıyor; listede olmayan üniversitenin değeri raporda yok.</p>
      <footer class="tf-src"><a class="source-link" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${icon("external")}Rapor (PDF)</a><span class="faint">Kaynak: Yükseköğretim Kurulu, Üniversite İzleme ve Değerlendirme Genel Raporu ${esc(r.edition)}. Sayfa numaraları raporda basılı olanlardır.</span></footer>`;
  });
}
const CRITERIA_TITLES = [["dr", "Dr. Öğr. Üyesi"], ["doc", "Doçent"], ["prof", "Profesör"]];
function renderUniCriteria(refresh = false) {
  return uniCard("#uniCriteria", "criteria", "appointment", "Üniversitenin atama kriterleri belgesi okunuyor…", refresh, (r) => {
    if (!r.listed) return "";  // only the listed universities have a document address
    const groups = CRITERIA_TITLES.filter(([k]) => r.titles?.[k]?.length);
    return `<div class="card-title">${icon("file")}Atama ve yükseltme kriterleri<span class="spacer"></span><span class="badge">Üniversite belgesi</span></div>
      ${r.url ? freshChip(r.checked_at, "uniCriteria", "Üniversite sitesi") : ""}${r.error ? `<p class="notice">${esc(r.error)}</p>` : ""}
      ${groups.map(([k, label]) => `<details class="crit"${k === groups[0][0] ? " open" : ""}><summary><b>${label}</b> <span class="count">${r.titles[k].length}</span></summary><ul>${r.titles[k].map((x) => `<li>${esc(x.text)}${x.quote !== x.text ? `<small class="faint">Belgede: “${esc(x.quote)}”</small>` : ""}</li>`).join("")}</ul></details>`).join("")}
      ${groups.length ? `<p class="faint">Maddeler belgeden yapay zekâ ile çıkarıldı; altındaki cümle belgede birebir geçer. Liste eksik olabilir, başvurudan önce belgenin kendisini okuyun.</p>` : ""}${r.note ? `<p class="faint">${esc(r.note)}</p>` : ""}
      ${r.url ? `<footer class="tf-src"><a class="source-link" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${icon("external")}${esc(r.title || "Belge")}</a>${r.page ? `<a class="source-link" href="${esc(safeUrl(r.page))}" target="_blank" rel="noopener">${icon("external")}Üniversitenin sayfası</a>` : ""}</footer>` : ""}`;
  });
}
const SDG_TR = ["Yoksulluğa son", "Açlığa son", "Sağlık ve kaliteli yaşam", "Nitelikli eğitim", "Toplumsal cinsiyet eşitliği", "Temiz su ve sanitasyon", "Erişilebilir ve temiz enerji", "İnsana yakışır iş ve ekonomik büyüme", "Sanayi, yenilikçilik ve altyapı",
  "Eşitsizliklerin azaltılması", "Sürdürülebilir şehirler ve topluluklar", "Sorumlu üretim ve tüketim", "İklim eylemi", "Sudaki yaşam", "Karasal yaşam", "Barış, adalet ve güçlü kurumlar", "Amaçlar için ortaklıklar"];
function countryTr(name) {
  countryTr.map ||= (() => {
    const m = new Map(), en = new Intl.DisplayNames(["en"], { type: "region" }), tr = new Intl.DisplayNames(["tr"], { type: "region" });
    for (let i = 65; i < 91; i++) for (let j = 65; j < 91; j++) { const c = String.fromCharCode(i, j), n = en.of(c); if (n !== c) m.set(n, tr.of(c)); }
    return m;
  })();
  return countryTr.map.get(name) || name;
}
function renderUniQuality(refresh = false) {
  return uniCard("#uniQuality", "quality", "quality", "YÖKAK göstergeleri hesaplanıyor…", refresh, (r) => {
    const o = r.research;
    const table = (head, rows) => rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((c, i) => `<td>${i ? (typeof c === "number" ? fmtNum(c) : esc(c)) : `<b>${esc(String(c))}</b>`}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : `<p class="muted">Kayıt yok.</p>`;
    const part = (code, title, body, note = "") => `<details class="crit"><summary><span class="chip">${code}</span> <b>${title}</b></summary>${body}${note ? `<p class="faint">${note}</p>` : ""}</details>`;
    const pct = (a, b) => b ? `%${dec((100 * a) / b)}` : "—";
    const sum = (i) => (o?.years || []).reduce((t, y) => t + y[i], 0), works = sum(1), span = o ? `${o.years[0][0]}–${o.years.at(-1)[0]}` : "";
    const missing = `<p class="muted">${r.error ? "Araştırma verisi şu an alınamadı." : "OpenAlex'te bu üniversite adına kayıt bulunamadı."}</p>`;
    return `<div class="card-title">${icon("grid")}YÖKAK göstergeleri<span class="spacer"></span><span class="badge">Açık verilerden</span></div>
      ${freshChip(r.checked_at, "uniQuality", "OpenAlex")}${r.error ? `<p class="notice">${esc(r.error)}</p>` : ""}
      <p class="muted" style="margin:0 0 10px">Kurum iç değerlendirme raporuna destek tabloları; resmî YÖKAK verisi değildir. Son 5 tam yılın yayınları, tüm üniversite.</p>
      ${part("A.5.3", "Uluslararasılaşma performansı", o ? table(["Yıl", "Yayın", "Yurt dışı ortaklı", "Oran"], o.years.map((y) => [y[0], y[1], y[2], pct(y[2], y[1])])) + table(["Ortak ülke", "Yayın"], o.countries.map(([n, c]) => [countryTr(n), c])) : missing)}
      ${part("C.2.2", "Ortak yayın yapılan kurumlar", o ? table(["Kurum", "Ortak yayın"], o.partners) : missing, span)}
      ${part("C.3.1", "Araştırma performansı", o ? table(["Yıl", "Yayın", "En çok atıf alan %10'da", "Oran"], o.years.map((y) => [y[0], y[1], y[3], pct(y[3], y[1])])) : missing, o ? `${span} yayınlarının ${pct(o.open, works)} kadarı açık erişim. %10 dilimi aynı alan, yıl ve türdeki yayınlara göredir.` : "")}
      ${part("D.2.1", "Toplumsal katkı: Sürdürülebilir Kalkınma Amaçları", o ? table(["Amaç", "Yayın"], o.sdg.map(([i, n]) => [`${i}. ${SDG_TR[i - 1] || ""}`, n])) : missing, `${span} · Bir yayın birden çok amaca girebilir; sınıflamayı OpenAlex yapar.`)}`;
  });
}
// Üniversitenin AB projeleri (CORDIS): Genel bakışın altında, patentlerden sonra.
async function renderUniProjects(refresh = false) {
  const host = $("#uniProjects"), d = S.uni;
  if (!host || !d) return;
  if (!d.projects || refresh) {
    host.innerHTML = `<div class="card card-pad" style="margin-top:16px"><div class="loading-line"><span class="spinner"></span>CORDIS'ten üniversitenin AB projeleri alınıyor…</div></div>`;
    try { d.projects = await api(`/api/universities/${encodeURIComponent(d.id)}/projects${refresh ? "?refresh=1" : ""}`, { quiet: true }); }
    catch (e) { d.projects = { projects: [], error: e.message }; }
    if (S.uni !== d || !host.isConnected) return;
  }
  const r = d.projects, money = (v) => v ? `${fmtNum(v)} €` : "";
  host.innerHTML = `<div class="card card-pad" style="margin-top:16px"><div class="card-title">${icon("briefcase")}AB projeleri<span class="spacer"></span><span class="count">${r.projects.length}</span><span class="badge">CORDIS</span></div>
    ${freshChip(r.checked_at, "uniProjects", "CORDIS")}
    <p class="muted" style="margin:0 0 10px">Üniversitenin katılımcı ya da koordinatör olduğu Avrupa Birliği projeleri (Horizon, FP7 ve benzeri). TÜBİTAK projeleri kurum bazında açık bir listede yayımlanmadığı için burada yoktur; akademisyen profillerinde görünür.</p>
    ${r.projects.length ? `<div class="proj-list">${r.projects.map((x) => `<div class="proj-row"><span class="chips"><span class="chip blue">${esc(x.role)}</span><span class="chip">${esc(x.start.slice(0, 4))} – ${esc(x.end.slice(0, 4))}</span>${x.grant ? `<span class="chip gold">${money(x.grant)}</span>` : ""}<span class="chip">${fmtNum(x.partners)} ortak</span></span>
        <b>${esc(x.acronym ? `${x.acronym} · ` : "")}${esc(x.title)}</b>
        <footer class="tf-src"><a class="source-link" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${icon("external")}CORDIS kaydı</a><span class="faint">alındı: ${esc(r.fetched || "")}</span></footer></div>`).join("")}</div>`
      : `<p class="muted cv-none">${esc(r.error || "CORDIS'te bu üniversite adına kayıtlı AB projesi bulunamadı.")}</p>`}</div>`;
  hydrateIcons(host);
}
// Üniversitenin Patentler sekmesi: başvuru sahibi olduğu patentler (EPO), aranabilir liste.
async function renderUniPatents(refresh = false) {
  const host = $("#uniPatents"), d = S.uni;
  if (!host || !d) return;
  if (!d.patents || refresh) {
    host.innerHTML = `<div class="card card-pad"><div class="loading-line"><span class="spinner"></span>EPO'dan üniversitenin patentleri alınıyor…</div>${skeleton(3)}</div>`;
    try { d.patents = await api(`/api/universities/${encodeURIComponent(d.id)}/patents${refresh ? "?refresh=1" : ""}`, { quiet: true }); }
    catch (e) { d.patents = { enabled: true, items: [], error: e.message }; }
    if (S.uni !== d || !host.isConnected) return;
  }
  const r = d.patents, n = $("#uniPatentsN"); if (n) n.textContent = r.items?.length ? fmtNum(r.items.length) : "";
  host.innerHTML = !r.enabled ? `<div class="card">${emptyState("file", "Patent araması kapalı", "EPO anahtarı tanımlı değil (Ayarlar → Durum).")}</div>`
    : `<div class="card card-pad"><div class="card-title">${icon("file")}Patentler<span class="spacer"></span><span class="count">${r.items.length}</span><span class="badge">EPO</span></div>
      ${freshChip(r.checked_at, "uniPatents", "EPO")}
      <p class="muted" style="margin:0 0 10px">Üniversitenin başvuru sahibi olduğu patentler (Espacenet; TR, EP ve WO yayınları). Aynı buluşun farklı ülkelerdeki yayınları tek satırdadır.</p>
      ${r.items.length ? `<div class="toolbar"><div class="input">${icon("search")}<input id="uniPatQ" placeholder="Başlık ya da buluş sahibi ara"></div></div><div id="uniPatList">${r.items.map((x) => `<div data-fold="${esc(fold(`${x.title} ${x.title_en || ""} ${(x.inventors || []).join(" ")}`))}">${patentRow(x)}</div>`).join("")}</div>`
        : `<p class="faint" style="margin:0">${esc(r.error || "Üniversitenin başvuru sahibi olduğu patent bulunamadı.")}</p>`}</div>`;
  hydrateIcons(host);
  const q = $("#uniPatQ"); if (q) q.oninput = () => { const v = fold(q.value); $$("#uniPatList > [data-fold]").forEach((n2) => { n2.hidden = !!v && !n2.dataset.fold.includes(v); }); };
}
// Üniversitenin başvuru sahibi olduğu patentler (EPO): genel bakışın "Araştırma" sekmesinde, varsa.
async function loadUniPatents(d, refresh = false) {
  const slot = () => $("[data-uf-patents]");
  if (!slot()) return;
  slot().innerHTML = `<div class="peek-h">Patentler</div><div class="loading-line"><span class="spinner"></span>EPO kayıtları okunuyor…</div>`;
  try {
    const r = await api(`/api/universities/${encodeURIComponent(d.id)}/patents${refresh ? "?refresh=1" : ""}`, { quiet: true });
    const el = slot();
    if (!el || S.uni !== d) return;
    if (!r.enabled) { el.innerHTML = ""; return; }
    el.innerHTML = r.items.length ? `<div class="peek-h">Patentler · ${fmtNum(r.items.length)} buluş</div>${r.items.slice(0, 8).map(patentRow).join("")}${r.items.length > 8 ? `<details><summary class="faint" style="cursor:pointer">${r.items.length - 8} patent daha</summary>${r.items.slice(8).map(patentRow).join("")}</details>` : ""}<p class="uf-src">Kaynak: EPO Open Patent Services (başvuru sahibi üniversite)</p>`
      : `<div class="peek-h">Patentler</div><p class="uf-empty">${esc(r.error || "Üniversitenin başvuru sahibi olduğu patent bulunamadı.")}</p>`;
    hydrateIcons(el);
  } catch (e) { const el = slot(); if (el) el.innerHTML = `<div class="peek-h">Patentler</div><p class="uf-empty">${esc(e.message)}</p>`; }
}
async function openFirmPerson(person, chat) {
  let papers = person.papers || [];
  if (chat) {
    openModal(`<div data-firm-loading="${esc(chat.id)}"><h2>${esc(person.name)}</h2><p>Yayınlar alınıyor…</p></div>`);
    const loading = $("[data-firm-loading]");
    try {
      const data = await api(`/api/chats/${encodeURIComponent(chat.id)}`, { quiet: true });
      if (!loading?.isConnected || $("#modal").hidden) return;
      if (data.result?.publications?.length) papers = data.result.publications;
    } catch { if (!loading?.isConnected || $("#modal").hidden) return; }
  }
  openModal(`<div class="firm-publications"><div><h2>${esc(person.name)}</h2><p class="muted">${esc(person.institution || "")} · ${papers.length} ${chat ? "yayın" : "ortak yayın"}</p><div class="firm-publication-list">${papers.map((p, i) => `<button class="firm-publication" type="button" data-firm-paper="${i}"><span>${esc(p.year || "")}</span><b>${esc(p.title)}</b>${icon("chevron")}</button>`).join("") || "Ortak yayın kaydı bulunamadı."}</div>${chat ? `<a class="btn sm" href="#/profil/${esc(chat.id)}" data-firm-profile>Tüm profil yayınları</a>` : ""}</div><aside class="firm-paper-detail" hidden></aside></div>`);
  const root = $(".firm-publications"), detail = $(".firm-paper-detail", root);
  $("[data-firm-profile]", root)?.addEventListener("click", closeModal);
  $$("[data-firm-paper]", root).forEach(button => button.onclick = async () => {
    const p = papers[+button.dataset.firmPaper];
    root.classList.add("expanded"); detail.hidden = false;
    uiMotion(detail, [{opacity:0,transform:"translateX(16px)"},{opacity:1,transform:"none"}]);
    $$("[data-firm-paper]", root).forEach(b => b.classList.toggle("selected", b === button));
    detail.innerHTML = `<h3>${esc(p.title)}</h3><p class="muted">${esc(p.year || "")} · ${esc(p.source || "")}</p><h4>Özet</h4><div class="abs">${esc(p.abstract || p.summary || p.quote || "Kaynak kaydında özet bulunmuyor.")}</div>${safeUrl(p.url) ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(safeUrl(p.url))}">Kaynağı aç ${icon("external")}</a>` : ""}`;
    hydrateIcons(detail);
    S.paperRequest?.abort();
    if (p.abstract || p.summary) return;
    const controller = new AbortController(); S.paperRequest = controller;
    const abs = $(".abs", detail); abs.textContent = "Yayın özeti kaynaktan alınıyor…";
    const timer = setTimeout(() => controller.abort(), 90000);
    let found = false;
    try {
      const response = await fetch("/api/paper", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paper: p }), signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await readSse(response, message => {
        if (!detail.isConnected || S.paperRequest !== controller) return false;
        if (message.meta?.abstract) { found = true; abs.textContent = message.meta.abstract; }
      });
      if (!found && S.paperRequest === controller) abs.textContent = "Kaynaklarda bu yayının özeti bulunamadı.";
    } catch (e) { if (detail.isConnected && S.paperRequest === controller) abs.textContent = "Özet şu anda alınamadı. Kaynak bağlantısından inceleyebilirsiniz."; }
    finally { clearTimeout(timer); if (S.paperRequest === controller) S.paperRequest = null; }
  });
}

// Ders izlencesi: değerlendirme yüzdeleri, haftalık konular, iş yükü, öğrenme çıktıları
const SYL_COLORS = ["#2563eb", "#14b8a6", "#f59e0b", "#a855f7", "#ef4444", "#64748b", "#0ea5e9", "#84cc16"];
function syllabusHtml(sy) {
  const info = sy.info?.length ? `<div class="syl-info">${sy.info.map((x) => `<span><small>${esc(x.label.replace(/^Dersin\s+/i, ""))}</small><b>${esc(x.value)}</b></span>`).join("")}</div>` : "";
  const total = (sy.assessment || []).reduce((a, x) => a + x.percent, 0) || 100;
  const assess = sy.assessment?.length ? `<section class="syl-block"><h4>Değerlendirme</h4>
    <div class="syl-bar" role="img" aria-label="${esc(sy.assessment.map((x) => `${x.name} yüzde ${x.percent}`).join(", "))}">${sy.assessment.map((x, i) => `<i style="--w:${x.percent / total * 100}%;--c:${SYL_COLORS[i % SYL_COLORS.length]}" title="${esc(x.name)} %${x.percent}"></i>`).join("")}</div>
    <ul class="syl-legend">${sy.assessment.map((x, i) => `<li><span style="--c:${SYL_COLORS[i % SYL_COLORS.length]}"></span>${esc(x.name)}${x.count && x.count !== "1" ? ` <small>×${esc(x.count)}</small>` : ""}<b>%${x.percent}</b></li>`).join("")}</ul></section>` : "";
  const wl = sy.workload || {};
  const work = wl.hours || wl.items?.length ? `<section class="syl-block"><h4>İş yükü</h4><p class="syl-work"><b>${esc(wl.hours || "—")}</b> saat${wl.ects ? ` · <b>${esc(wl.ects)}</b> AKTS` : ""}</p>
    ${wl.items?.length ? `<ul class="syl-work-items">${wl.items.map((x) => `<li><span>${esc(x.name)}</span><b>${esc(x.hours)} sa</b></li>`).join("")}</ul>` : ""}</section>` : "";
  const weeks = sy.weeks?.length ? `<section class="syl-block syl-wide"><h4>Haftalık konular <small>${sy.weeks.length} hafta</small></h4>
    <ol class="syl-weeks">${sy.weeks.map((w) => `<li class="${/vize|final|sınav|midterm|exam/.test(w.topic.toLocaleLowerCase("tr")) ? "exam" : ""}"><span>${esc(w.week)}</span><p>${esc(w.topic)}${w.prep ? `<small>Hazırlık: ${esc(w.prep)}</small>` : ""}</p></li>`).join("")}</ol></section>` : "";
  const outs = sy.outcomes?.length ? `<section class="syl-block syl-wide"><h4>Öğrenme çıktıları</h4><ul class="syl-outcomes">${sy.outcomes.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></section>` : "";
  return `<div class="syllabus">${info}<div class="syl-grid">${assess}${work}${weeks}${outs}</div></div>`;
}
// Program profili (OIBS): mezun iş alanları, profil, üst kademe, derece, amaçlar
// Program kartları ayrı ayrı istenir; her biri verisi gelince kendi yerine dışarıdan sıçrayarak oturur.
const PROGRAM_CARDS = [["profile", "Program profili"], ["further", "Üst kademeye geçiş"], ["degree", "Kazanılan derece"], ["goals", "Amaç ve hedefler"]];
async function loadProgramProfile(box, d) {
  const host = $("[data-program-url]", box);
  if (!host || host.dataset.loaded) return;
  host.dataset.loaded = "1";
  const url = host.dataset.programUrl;
  host.innerHTML = `<div class="prog-head">${icon("cap")}<div><h4>Program profili</h4><p>Bölüm seçerken: mezunlar nerede çalışıyor, program ne kazandırıyor?</p></div></div>
    <div class="prog-secs">${PROGRAM_CARDS.map(([key], i) => `<section class="prog-sec ${key}${i === 0 ? " lead" : ""} prog-wait" data-prog-key="${key}"><div class="sk-line"></div><div class="sk-line short"></div></section>`).join("")}</div>`;
  hydrateIcons(host);
  let got = 0;
  await Promise.all(PROGRAM_CARDS.map(async ([key], i) => {
    const slot = $(`[data-prog-key="${key}"]`, host);
    try {
      const p = await api(`/api/universities/${encodeURIComponent(d.id)}/student/program?url=${encodeURIComponent(url)}&key=${key}`, { quiet: true });
      const s = p.sections?.[0];
      if (!slot?.isConnected) return;
      if (!s) { slot.remove(); return; }
      got += 1;
      slot.classList.remove("prog-wait");
      slot.innerHTML = `<h5>${esc(s.heading)}</h5>${`<p class="${s.text.length > 420 ? "clamp" : ""}">${esc(s.text)}</p>${s.text.length > 420 ? '<button class="link" type="button" data-prog-more>Devamını göster</button>' : ""}`}
        <a class="source-link" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${icon("external")}Kaynak</a>`;
      hydrateIcons(slot);
      const more = $("[data-prog-more]", slot);
      if (more) more.onclick = () => { const t = more.previousElementSibling; softenChange(slot,()=>t.classList.toggle("clamp")); more.textContent = t.classList.contains("clamp") ? "Devamını göster" : "Daralt"; };
      uiMotion(slot,[{opacity:.3,transform:"translateY(5px)"},{opacity:1,transform:"none"}],280);
    } catch { slot?.remove(); }
  }));
  if (!got && host.isConnected) host.hidden = true;
}
// Veri geldikçe yerine yerleşme: öğe pencerenin dışından, izleyicinin önünden (z ekseni) gelir; derinleşip küçülerek
// kendi yerine yavaşça konur. Uçuşu, öğenin bütün pencerenin üstündeki sabit katmanda duran kopyası yapar (hiçbir kutu
// uçuşu kırpmaz); gerçek öğe yerinde bekler ve iniş anında görünür. side: 1 sağdan, -1 soldan, 0 üstten/önden.
// İniş bitince çözülen bir Promise döner. Hareket azaltılmışsa ya da öğe görünür alanda değilse yalnız belirir.
let flightLayer = null;
function flyIn(el, side = 1) {
  if (!el?.isConnected) return Promise.resolve();
  const fade = () => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 }).finished.catch(() => {});
  if (calmMotion()) return fade();
  const rect = el.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
  if (!rect.width || !rect.height || rect.bottom < 0 || rect.top > vh) return fade();
  if (!flightLayer?.isConnected) {
    flightLayer = document.createElement("div");
    flightLayer.className = "flight-layer";
    flightLayer.setAttribute("aria-hidden", "true");
    document.body.append(flightLayer);
  }
  const ghost = el.cloneNode(true), look = getComputedStyle(el), pad = document.createElement("div");
  ghost.removeAttribute("id");
  ghost.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  ghost.inert = true;
  ghost.classList.add("flight-ghost");
  pad.className = "flight-pad";
  const place = { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, borderRadius: look.borderRadius };
  // Kopya katmanda durduğu için üst öğelerinden miras kalan yazı biçimi elle taşınır; zemini saydamsa kart zemini verilir.
  Object.assign(ghost.style, place, { font: look.font, color: look.color, letterSpacing: look.letterSpacing, textAlign: look.textAlign });
  if (/^(?:rgba\(0, 0, 0, 0\)|transparent)$/.test(look.backgroundColor)) ghost.style.background = "var(--surface)";
  Object.assign(pad.style, place);
  flightLayer.append(pad, ghost);
  // Katmanın bakış noktası pencerenin ortası (yukarıdan %40). z0 kadar öndeki kopya s kat büyük görünür; görünen
  // merkezi bakış noktası + (merkez + öteleme − bakış noktası) × s olur. Başlangıçta kopyanın tamamı pencere dışındadır.
  const depth = 1200, z0 = 640, s = depth / (depth - z0), ox = vw / 2, oy = vh * 0.4;
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  const x0 = side > 0 ? (vw + 60 + rect.width * s / 2 - ox) / s + ox - cx : side < 0 ? (-60 - rect.width * s / 2 - ox) / s + ox - cx : 0;
  const y0 = side ? -Math.min(vh * 0.16, 150) : (-60 - rect.height * s / 2 - oy) / s + oy - cy;
  const turn = side * -38, tilt = side ? 12 : -26, roll = side * 5;
  const pose = (k, z) => `translate3d(${x0 * k}px, ${y0 * k}px, ${z}px) rotateX(${tilt * k}deg) rotateY(${turn * k}deg) rotateZ(${roll * k}deg)`;
  el.style.visibility = "hidden";
  // Zamanlama: uzun, yumuşak bir yaklaşma (uçuşun büyük kısmı görünür), yerine hafifçe bastırma, sonra oturma.
  const timing = { duration: 1500, easing: "linear", fill: "both" };
  pad.animate([{ opacity: 0 }, { opacity: .7, offset: .25 }, { opacity: .7, offset: .82 }, { opacity: 0 }], timing);
  const flight = ghost.animate([
    { opacity: 0, filter: "blur(6px)", transform: pose(1, z0), boxShadow: "0 60px 90px -30px rgba(15, 23, 42, .45)", easing: "cubic-bezier(.4, 0, .2, 1)" },
    { opacity: 1, offset: .12 },
    { filter: "blur(.6px)", transform: pose(.1, z0 * .08), offset: .7, easing: "ease-out" },
    { filter: "blur(0px)", transform: pose(0, -20), boxShadow: "0 10px 24px -14px rgba(15, 23, 42, .3)", offset: .9, easing: "ease-in-out" },
    { opacity: 1, filter: "blur(0px)", transform: pose(0, 0), boxShadow: "0 0 0 0 rgba(15, 23, 42, 0)" }], timing);
  const land = () => { ghost.remove(); pad.remove(); el.style.visibility = ""; };
  return flight.finished.then(land, land);
}

function bindCourseDetails(root, d) {
  $$("[data-course-url]", root).forEach(course => {
    if (course.dataset.courseBound) return;
    course.dataset.courseBound = "1";
    course.addEventListener("toggle", async () => {
      if (!course.open || course.dataset.loaded) return;
      course.dataset.loaded = "pending";
      const target = $(".course-description", course);
      target.innerHTML = '<div class="loading-line"><span class="spinner"></span>Ders içeriği alınıyor…</div>';
      try {
        const content = await api(`/api/universities/${encodeURIComponent(d.id)}/student/preview?url=${encodeURIComponent(course.dataset.courseUrl)}`, { quiet: true });
        if (!course.isConnected) return;
        const sy = content.syllabus && Object.keys(content.syllabus).length ? content.syllabus : null;
        const parts = (content.course_content || []).filter(part => !sy || !/haftal|weekly|öğrenme çıktı|ogrenme cikti|learning outcome/i.test(part.heading));
        const before = target.offsetHeight;
        target.innerHTML = (sy ? syllabusHtml(sy) : "") + (parts.length ? parts.map(part => `<section><h4>${esc(part.heading)}</h4><p>${esc(part.text)}</p></section>`).join("") : sy ? "" : linkPreviewBody(content));
        if (sy && !calmMotion()) $$(".syl-bar i", target).forEach((el, i) => el.animate([{ transform: "scaleX(0)" }, { transform: "none" }], { duration: 520, delay: i * 90, easing: EASE, fill: "backwards" }));
        target.insertAdjacentHTML("beforeend", `<a class="source-link" target="_blank" rel="noopener" href="${esc(safeUrl(course.dataset.courseUrl))}">Dersin kaynak sayfası ${icon("external")}</a>`);
        course.dataset.loaded = "done"; hydrateIcons(target);
        if (course.open) {
          resizeFold(target,before,target.offsetHeight);
          uiMotion(target,[{opacity:.2,transform:"translateY(6px)"},{opacity:1,transform:"none"}],320);
        }
      } catch (e) { delete course.dataset.loaded; target.innerHTML = `<p class="notice warn">${esc(e.message)} · Dersi kapatıp yeniden açarak tekrar deneyebilirsin.</p>`; }
    });
  });
}

function readRecentVisits() {
  try { const value = JSON.parse(localStorage.getItem("academic-recent-views") || "[]"); return Array.isArray(value) ? value.filter(v => v && ["person", "firm", "topic", "university"].includes(v.kind) && typeof v.id === "string" && typeof v.name === "string" && Number.isFinite(v.at)) : []; } catch { return []; }
}
function rememberVisit(kind, id, name, extra = {}) {
  const list = [{ kind, id, name, at: Date.now(), ...extra }, ...readRecentVisits().filter(v => v.kind !== kind || v.id !== id)].slice(0, 30);
  try { localStorage.setItem("academic-recent-views", JSON.stringify(list)); } catch { /* Storage may be unavailable. */ }
}
function recentVisitHtml(entry, i) {
  if (entry.kind === "university") return `<a class="recent-entry" href="#/universite/${encodeURIComponent(entry.id)}">${organizationLogo("universities",entry.id,entry.name,"recent-logo")}<span><b>${esc(entry.name)}</b><small>Üniversite</small></span>${icon("chevron")}</a>`;
  if (entry.kind === "person") { const chat = S.chats.find(c => c.id === entry.id); return chat ? profileRow(chat, i) : ""; }
  const firm = entry.kind === "firm", href = firm ? `#/firma/${encodeURIComponent(entry.id)}` : `#/ara?q=${encodeURIComponent(entry.id)}${entry.sources ? `&sources=${encodeURIComponent(entry.sources)}` : ""}`;
  return `<a class="recent-entry" href="${esc(href)}">${firm ? organizationLogo("firms", entry.id, entry.name, "recent-logo") : `<span class="recent-topic-icon">${icon("book")}</span>`}<span><b>${esc(entry.name)}</b><small>${firm ? "Firma" : "Konu araştırması"}</small></span>${icon("chevron")}</a>`;
}
document.addEventListener("load", event => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || !img.closest(".peek-side-av")) return;
  if (img.naturalWidth && img.naturalHeight) { img.style.maxWidth = `${Math.min(128, img.naturalWidth)}px`; img.style.maxHeight = `${Math.min(156, img.naturalHeight)}px`; }
}, true);
