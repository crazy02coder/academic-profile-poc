/* Akademik İz — hareket katmanı. Sayfa kodundan bağımsızdır: içerik ekrana geldikçe (DOM'a eklendikçe) çalışır.
 *
 *   • Açılış perdesi   oturumda bir kez, tüm ekranı kaplar; logo ve ad belirir, sonra perde yukarı çekilir.
 *   • Sıralı düşme     liste, kart ve tablo satırları tek tek, kısa aralıkla yerine oturur ("pıt pıt").
 *   • Derinlikten geliş üniversite kartları ekrana arkadan (z ekseninde) gelir; üstüne gelince fareye doğru eğilir.
 *   • Sayaç            sayılar sıfırdan sayarak gelir.
 *   • Işık             tıklanabilir kartlarda fareyi izleyen ışık.
 *   • Ayarlar          uzun sayfa sekmelere bölünür.
 *
 * "Hareketi azalt" sistem ayarında yalnız açılış perdesi kısa bir solma olarak kalır.
 */
(function () {
  "use strict";
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SPRING = "linear(0, .25 6%, .62 14%, .9 22%, 1.04 31%, 1.07 38%, 1.05 46%, 1.01 58%, .995 72%, 1)";
  const seen = new WeakSet(), counted = new WeakSet();

  /* ---------------------------------------------------------------- açılış perdesi */
  function splash() {
    try { if (sessionStorage.getItem("fx-splash")) return; sessionStorage.setItem("fx-splash", "1"); } catch { return; }
    const el = document.createElement("div");
    el.className = "fx-splash";
    el.innerHTML = `<div class="fx-splash-glow"></div><div class="fx-splash-mark"><img src="/static/brand-mark.svg" alt=""></div>
      <div class="fx-splash-name">${[..."Akademik İz"].map((ch, i) => `<span style="--i:${i}">${ch === " " ? "&nbsp;" : ch}</span>`).join("")}</div>
      <p class="fx-splash-line">Akademisyenler, üniversiteler ve firmalar; kaynaklarıyla tek yerde.</p><div class="fx-splash-bar"><i></i></div>`;
    document.body.appendChild(el);
    const close = () => { if (el.dataset.out) return; el.dataset.out = "1"; el.classList.add("out"); setTimeout(() => el.remove(), 620); };
    el.onclick = close; document.addEventListener("keydown", close, { once: true });
    setTimeout(close, calm ? 500 : 1900);
  }

  /* ---------------------------------------------------------------- sıralı düşme */
  // Kap → öğelerinin nasıl geleceği. "deep": derinlikten; "drop": yukarıdan düşer; "rise": aşağıdan kalkar; "side": yandan.
  const GROUPS = [
    [".uni-grid", "deep"], [".timeline", "side"], [".co-list", "rise"], [".proj-list", "rise"], [".place-list", "rise"], [".campus-btns", "rise"],
    [".kpis", "rise"], [".t-score-grid, .sc-grid, .t-cards", "rise"], [".student-term-courses", "drop"], [".section-list", "drop"], [".pat-list", "rise"],
    [".collabs", "rise"], [".home-tiles, .tile-row", "deep"], [".settings-pane.on", "rise"], [".aday-list", "drop"], [".lp-grid", "rise"],
    ["#unitStaff, .staff-list, .people-list", "rise"], ["tbody", "drop"], [".col-body", "side"],
  ];
  const FROM = {
    deep: { opacity: 0, transform: "perspective(1100px) translateZ(-320px) rotateX(24deg) scale(.82)" },
    drop: { opacity: 0, transform: "translateY(-14px) scale(.985)" },
    rise: { opacity: 0, transform: "translateY(18px) scale(.975)" },
    side: { opacity: 0, transform: "translateX(-18px)" },
  };
  function land(children, mode) {
    let k = 0;
    children.forEach((el) => {
      if (seen.has(el) || !(el instanceof HTMLElement) || el.hidden) return;
      seen.add(el);
      if (calm || k > 28) return;  // çok uzun listede ilk ekrandan sonrası beklemesin
      el.animate([FROM[mode], { opacity: 1, transform: "none" }], { duration: mode === "deep" ? 760 : 560, delay: k * (mode === "deep" ? 55 : 42), easing: SPRING, fill: "backwards" });
      k += 1;
    });
  }
  function sweep(scope) {
    if (!(scope instanceof Element)) return;
    GROUPS.forEach(([sel, mode]) => {
      const hosts = [...scope.querySelectorAll(sel)];
      if (scope.matches(sel)) hosts.push(scope);
      const up = scope.closest(sel); if (up) hosts.push(up);
      hosts.forEach((host) => land([...host.children], mode));
    });
    count(scope); tabsFor(scope);
    (scope.matches("[data-co3d]") ? [scope] : [...scope.querySelectorAll("[data-co3d]")]).forEach((el) => { if (!el.dataset.on) net3d(el); });
  }
  // Açılan bölüm (accordion): içindekiler özetin altından sırayla düşer.
  document.addEventListener("toggle", (e) => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.open || calm) return;
    [...d.children].filter((el) => el.tagName !== "SUMMARY").forEach((el, i) => {
      el.animate([{ opacity: 0, transform: "translateY(-10px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: i * 50, easing: SPRING, fill: "backwards" });
      const rows = el.querySelectorAll(":scope > *");
      if (rows.length > 1 && rows.length < 60) rows.forEach((row, k) => { if (k < 24) row.animate([FROM.drop, { opacity: 1, transform: "none" }], { duration: 480, delay: 90 + k * 38, easing: SPRING, fill: "backwards" }); });
    });
  }, true);

  /* ---------------------------------------------------------------- 3B iş birliği ağı (three.js) */
  // Ortadaki kişi ve çevresinde birlikte çalıştıkları: çok ortak yayını olan merkeze yakın durur. Sürükle: döndür; yüze tıkla: kartını aç.
  async function net3d(host) {
    host.dataset.on = "1";
    const rows = [...host.parentElement.querySelectorAll(".co-row")].slice(0, 40);
    const T = rows.length < 2 ? null : await import("/static/vendor/three.module.min.js").catch(() => null);
    if (!T || !host.isConnected) { host.remove(); return; }
    const canvas = document.createElement("canvas"), tip = document.createElement("span"); tip.hidden = true; host.append(canvas, tip);
    const r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true }); r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .1, 100), world = new T.Group(); scene.add(world); cam.position.z = 12.5;
    const iris = getComputedStyle(document.documentElement).getPropertyValue("--iris").trim() || "#4a3cf5";
    const face = (label, src, size) => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 128;
      const g = cv.getContext("2d"), tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
      const draw = (img) => {
        g.clearRect(0, 0, 128, 128); g.save(); g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fillStyle = "#eceafd"; g.fill(); g.clip();
        if (img) { const k = Math.max(128 / img.width, 128 / img.height); g.drawImage(img, 64 - img.width * k / 2, 64 - img.height * k * .42, img.width * k, img.height * k); }
        else { g.fillStyle = iris; g.font = "600 44px Inter, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(label, 64, 68); }
        g.restore(); g.lineWidth = 6; g.strokeStyle = iris; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.stroke(); tex.needsUpdate = true;
      };
      draw(null);
      if (src) { const img = new Image(); img.onload = () => draw(img); img.src = src; }
      const s = new T.Sprite(new T.SpriteMaterial({ map: tex })); s.scale.setScalar(size); return s;
    };
    const me = document.querySelector(".ph-branding h1, .view h1")?.textContent.trim() || "";
    world.add(face(me.split(/\s+/).map((w) => w[0]).slice(0, 2).join(""), document.querySelector(".ph-branding img[src*='/photo']")?.src, 2.3));
    const nodes = rows.map((row, i) => {
      const w = (parseFloat(row.style.getPropertyValue("--w")) || 0) / 100, R = 3.1 + 2.6 * (1 - w);
      const y = 1 - (2 * (i + .5)) / rows.length, q = Math.sqrt(1 - y * y), a = i * 2.39996;
      const s = face(row.querySelector(".co-av").textContent.trim().slice(0, 2), `${row.querySelector(".co-av img")?.getAttribute("src") || ""}`, 1.05 + w * .7);
      s.position.set(Math.cos(a) * q * R, y * R * .72, Math.sin(a) * q * R); s.userData = { row, name: row.querySelector(".co-main b").textContent };
      world.add(s, new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), s.position]), new T.LineBasicMaterial({ color: iris, transparent: true, opacity: .18 + w * .5 })));
      return s;
    });
    const ray = new T.Raycaster(), ptr = new T.Vector2();
    let drag = null, moved = 0, hot = null, spin = 0;
    canvas.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY }; moved = 0; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointerup = () => { drag = null; if (moved < 5 && hot) hot.userData.row.click(); };
    canvas.onpointerleave = () => { hot = null; tip.hidden = true; };
    canvas.onpointermove = (e) => {
      const b = canvas.getBoundingClientRect();
      if (drag) { world.rotation.y += (e.clientX - drag.x) * .008; world.rotation.x = Math.max(-.9, Math.min(.9, world.rotation.x + (e.clientY - drag.y) * .005)); moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y); drag = { x: e.clientX, y: e.clientY }; return; }
      ptr.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); ray.setFromCamera(ptr, cam);
      hot = ray.intersectObjects(nodes)[0]?.object || null; canvas.style.cursor = hot ? "pointer" : "grab";
      tip.hidden = !hot; if (hot) { tip.textContent = hot.userData.name; tip.style.transform = `translate(${e.clientX - b.left + 14}px, ${e.clientY - b.top - 10}px)`; }
    };
    const tick = () => {
      if (!host.isConnected) { r.dispose(); return; }
      requestAnimationFrame(tick);
      const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
      if (canvas.width !== Math.round(w * r.getPixelRatio())) { r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
      if (!drag && !hot && !calm) world.rotation.y += .0022;
      spin += .02; nodes.forEach((s, i) => { s.position.y += Math.sin(spin + i) * .0015; });
      r.render(scene, cam);
    };
    tick();
  }

  /* ---------------------------------------------------------------- sayaç */
  const COUNT = ".kpi b, .co-side b, .tab .n, .fx-count, .t-score-total b, .sc-num, .metric b, .stat b, .globe-head b, .t-item-num b, .stat-pill b";
  function count(scope) {
    if (calm) return;
    scope.querySelectorAll(COUNT).forEach((el) => {
      if (counted.has(el) || el.children.length) return;
      const raw = el.textContent.trim(), m = raw.match(/^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d+))?$/);
      counted.add(el);
      if (!m) return;
      const dec = m[2] ? m[2].length : 0, target = Number(m[1].replace(/\./g, "") + (dec ? "." + m[2] : ""));
      if (!target || target > 1e7) return;
      const fmt = (v) => v.toLocaleString("tr-TR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      const start = performance.now(), ms = Math.min(1100, 500 + Math.log10(target + 1) * 180);
      const step = (now) => {
        if (!el.isConnected) return;
        const t = Math.min(1, (now - start) / ms), e = 1 - Math.pow(1 - t, 4);
        el.textContent = t < 1 ? fmt(dec ? target * e : Math.round(target * e)) : raw;
        if (t < 1) requestAnimationFrame(step);
      };
      el.textContent = fmt(0); requestAnimationFrame(step);
    });
  }

  /* ---------------------------------------------------------------- ayarlar: sekmeler */
  function tabsFor(scope) {
    const stack = scope.matches?.(".settings-stack") ? scope : scope.querySelector?.(".settings-stack");
    if (!stack || stack.dataset.tabbed) return;
    const labels = [...stack.children].filter((el) => el.classList.contains("settings-label"));
    if (labels.length < 2) return;
    stack.dataset.tabbed = "1";
    const bar = document.createElement("div"); bar.className = "settings-tabs"; bar.setAttribute("role", "tablist");
    const panes = labels.map((label, i) => {
      const pane = document.createElement("div"); pane.className = "settings-pane"; pane.setAttribute("role", "tabpanel");
      let next = label.nextElementSibling;
      while (next && !next.classList.contains("settings-label")) { const move = next; next = next.nextElementSibling; pane.appendChild(move); }
      const tab = document.createElement("button"); tab.type = "button"; tab.setAttribute("role", "tab"); tab.textContent = label.textContent.trim(); tab.dataset.i = i;
      bar.appendChild(tab); label.remove();
      return pane;
    });
    const glider = document.createElement("i"); glider.className = "settings-glider"; bar.appendChild(glider);
    stack.prepend(bar); panes.forEach((p) => stack.appendChild(p));
    let current = -1;
    const show = (i) => {
      if (i === current) return;
      const dir = i > current ? 1 : -1; current = i;
      [...bar.querySelectorAll("button")].forEach((b, k) => { b.classList.toggle("on", k === i); b.setAttribute("aria-selected", k === i); });
      panes.forEach((p, k) => p.classList.toggle("on", k === i));
      const b = bar.children[i]; glider.style.width = b.offsetWidth + "px"; glider.style.transform = `translateX(${b.offsetLeft}px)`;
      if (!calm) panes[i].animate([{ opacity: 0, transform: `translateX(${dir * 26}px)` }, { opacity: 1, transform: "none" }], { duration: 420, easing: SPRING });
      try { sessionStorage.setItem("fx-settings-tab", String(i)); } catch { /* yok */ }
    };
    bar.onclick = (e) => { const b = e.target.closest("button"); if (b) show(+b.dataset.i); };
    let first = 0; try { first = Math.min(panes.length - 1, +sessionStorage.getItem("fx-settings-tab") || 0); } catch { /* yok */ }
    requestAnimationFrame(() => show(first));
  }

  /* ---------------------------------------------------------------- fareyi izleyen ışık ve eğilme */
  const LIT = ".uni-card, .co-row, .proj-row, .ai-idea, .campus-btn, .place-row, .person, .thesis, .kpi, .settings-pane .card, .t-score-card, .collab";
  if (!calm && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    let tilted = null;
    const TILT = ".uni-card, .entry, .co-row, .proj-row, .kpi, .t-item, .thesis.clickable, .publication-table tbody tr, .library-org-card, .pm-fact, .ai-idea, .collab";
    document.addEventListener("pointermove", (e) => {
      const el = e.target.closest?.(LIT);
      if (el) { const r = el.getBoundingClientRect(); el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`); }
      // 3B eğilme: açı CSS değişkeniyle verilir (öğenin kendi transform'u ezilmez)
      const card = e.target.closest?.(TILT);
      if (tilted && tilted !== card) { tilted.classList.remove("fx-tilt"); tilted.style.removeProperty("--rx"); tilted.style.removeProperty("--ry"); tilted = null; }
      if (card) {
        const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5, k = Math.min(1, 320 / r.width);
        card.classList.add("fx-tilt"); card.style.setProperty("--rx", `${(-y * 10 * k).toFixed(2)}deg`); card.style.setProperty("--ry", `${(x * 12 * k).toFixed(2)}deg`); tilted = card;
      }
    }, { passive: true });
  }

  /* ---------------------------------------------------------------- başlat */
  const start = () => {
    splash();
    sweep(document.body);
    new MutationObserver((list) => {
      const fresh = new Set();
      list.forEach((m) => m.addedNodes.forEach((n) => { if (n instanceof Element && !n.closest(".fx-splash")) fresh.add(n); }));
      if (fresh.size) requestAnimationFrame(() => fresh.forEach((n) => { if (n.isConnected) sweep(n); }));
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
