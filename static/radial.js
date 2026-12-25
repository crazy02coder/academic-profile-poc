/* Radial section menu for the profile, company and university pages.
 *
 * The section tabs, publication types, sorting, column filters and source picker stay in the page but are hidden.
 * One button on the corner of the main card opens a circular menu that presses those original controls, so their
 * behaviour lives in a single place. */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const still = () => calmMotion();
  const HUES = ["#d99a14", "#d9534f", "#2f7fd1", "#7a5ad0", "#9b2fae", "#2196c9", "#5f9e2f", "#2e9a63", "#c2673a", "#4a63c8"];
  const COPY = { profil: "Profil menüsü", firma: "Firma menüsü", universite: "Üniversite menüsü" };
  const KIND_ICONS = { "": "layers", article: "file", proceedings: "users", book: "book", thesis: "cap", preprint: "clock", data: "grid", other: "dots", none: "info" };
  const SORT_ICONS = { title: "book", stage: "check", year: "calendar", source: "globe", verification: "award", cites: "trend" };
  const FILTER_ICONS = { Title: "search", Stage: "check", Year: "calendar", Source: "globe", Verification: "award" };
  let menu = null, current = null, watcher = null;

  /* ------------------------------------------------------------ reading the hidden controls */
  const tabsOf = (layout) => $$(":scope > .tabs > button", layout).filter((b) => !b.hidden);
  function tabText(tab) {
    const copy = tab.cloneNode(true), n = $(".n", copy), count = n ? n.textContent.trim() : "";
    $$(".n, i, svg", copy).forEach((x) => x.remove());
    return { label: copy.textContent.trim(), count: count === "…" ? "" : count };
  }
  const glyph = (tab) => $("i[data-icon]", tab)?.dataset.icon || "layers";
  const inTheses = (layout) => Boolean($('.panel[data-panel="theses"].active', layout));
  // Publication actions only make sense while the publication panel is on screen.
  function showPubs(layout) {
    const tab = $('.tab[data-tab="pubs"]', layout);
    if (tab && !tab.classList.contains("active")) tab.click();
    if (!$('.panel[data-panel="pubs"]', layout)?.classList.contains("active")) showPanel("pubs");
  }
  const kindLabel = (b) => [...b.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();

  function sectionLevel(layout) {
    return { title: "Bölümler", items: () => tabsOf(layout).map((tab) => {
      const { label, count } = tabText(tab), pubs = tab.dataset.tab === "pubs" && $("#profilePublications .publication-table", layout);
      const active = tab.classList.contains("active") && !(pubs && inTheses(layout));
      const sub = pubs ? pubsLevel(layout) : null;
      return { icon: glyph(tab), label, note: count, active, sub, enter: Boolean(active && sub),
        run: () => { if (pubs) showPubs(layout); else tab.click(); } };
    }) };
  }
  function pubsLevel(layout) {
    return { title: "Yayınlar", items: () => {
      const host = $("#profilePublications", layout), out = [];
      const filtered = $$(".dt-filter-toggle.is-active", host).length, sort = $('th[aria-sort="ascending"], th[aria-sort="descending"]', host);
      if ($$(".pub-kinds button", host).length > 1) {
        out.push({ icon: "layers", label: "Tür", note: inTheses(layout) ? "Tezler" : kindLabel($(".pub-kinds .on", host) || $(".pub-kinds button", host)), sub: kindLevel(layout, host), enter: true });
      }
      out.push({ icon: "trend", label: "Sırala", note: sort ? sortText(sort) : "", sub: sortLevel(layout, host), enter: true });
      out.push({ icon: "filter", label: "Filtrele", note: filtered ? `${filtered} etkin` : "", active: filtered > 0, sub: filterLevel(layout, host), enter: true });
      const picker = $("#profileSourcesPicker", layout);
      if (picker) {
        out.push({ icon: "globe", label: "Kaynaklar", note: $(".source-count", picker)?.textContent || "", run: () => {
          showPubs(layout);
          // The page closes open pickers on every outside click, so open it after this click has finished.
          setTimeout(() => { picker.open = true; $(".source-menu", picker)?.scrollIntoView({ block: "nearest", behavior: still() ? "instant" : "smooth" }); $("input", picker)?.focus({ preventScroll: true }); }, 0);
        } });
      }
      return out;
    } };
  }
  const kindLevel = (layout, host) => ({ title: "Tür", items: () => $$(".pub-kinds button", host).map((b) => {
    const go = b.dataset.panelGo;
    return { icon: go ? "cap" : KIND_ICONS[b.dataset.kind] || "file", label: kindLabel(b), note: $("b", b)?.textContent || "",
      active: go ? inTheses(layout) : b.classList.contains("on") && !inTheses(layout),
      run: () => { showPubs(layout); b.click(); } };
  }) });
  const sortText = (th) => `${$(".dt-sort", th).dataset.label} ${th.getAttribute("aria-sort") === "ascending" ? "↑" : "↓"}`;
  const sortLevel = (layout, host) => ({ title: "Sırala", items: () => $$("[data-dt-sort]", host).map((b) => {
    const state = b.closest("th").getAttribute("aria-sort"), active = state !== "none";
    return { icon: SORT_ICONS[b.dataset.dtSort] || "trend", label: b.dataset.label, active, keep: true,
      note: active ? (state === "ascending" ? "↑ artan" : "↓ azalan") : "", run: () => { showPubs(layout); b.click(); } };
  }) });
  const filterLevel = (layout, host) => ({ title: "Filtrele", items: () => {
    const out = $$("[data-dt-filter]", host).map((b) => ({ icon: FILTER_ICONS[b.dataset.dtFilter] || "filter",
      label: $(".dt-sort", b.closest("th")).dataset.label, active: b.classList.contains("is-active"), note: b.classList.contains("is-active") ? "etkin" : "",
      run: () => { showPubs(layout); setTimeout(() => document.getElementById(b.getAttribute("popovertarget"))?.showPopover(), 0); } }));
    const clear = $(".dt-footer .dt-reset", host);
    if (clear && !clear.hidden) out.push({ icon: "x", label: "Temizle", note: "", keep: true, run: () => clear.click() });
    return out;
  } });

  /* ------------------------------------------------------------ drawing */
  const point = (r, deg) => { const a = deg * Math.PI / 180; return [(200 + r * Math.cos(a)).toFixed(2), (200 + r * Math.sin(a)).toFixed(2)]; };
  function slice(from, to, outer, inner) {
    const big = to - from > 180 ? 1 : 0, a = point(outer, from), b = point(outer, to), c = point(inner, to), d = point(inner, from);
    return `M${a} A${outer} ${outer} 0 ${big} 1 ${b} L${c} A${inner} ${inner} 0 ${big} 0 ${d} Z`;
  }
  function draw(direction) {
    const level = menu.stack[menu.stack.length - 1], items = level.items(), n = items.length, step = 360 / Math.max(n, 1);
    menu.items = items;
    const nested = menu.stack.length > 1;
    const ring = items.map((item, i) => {
      const mid = -90 + i * step, [x, y] = point(182, mid), kind = item.sub ? "has-sub" : item.active ? "is-active" : "";
      return `<g class="rm-arc ${kind}" ${item.sub ? `data-rm-sub="${i}"` : ""}><path d="${slice(mid - step / 2 + .7, mid + step / 2 - .7, 197, 167)}"/>${item.sub
        ? `<polyline points="-3.5,-6 3.5,0 -3.5,6" transform="translate(${x} ${y}) rotate(${mid})"/>` : ""}</g>`;
    }).join("");
    const width = Math.min(25, 2 * Math.PI * 30 / Math.max(n, 1));
    const buttons = items.map((item, i) => {
      const [x, y] = point(118, -90 + i * step);
      return `<button type="button" class="rm-item${item.active ? " is-active" : ""}" data-rm-item="${i}" ${item.active ? 'aria-current="true"' : ""} ${item.sub && item.enter ? 'aria-haspopup="true"' : ""}
        style="left:${x / 4}%;top:${y / 4}%;width:${width.toFixed(2)}%;--hue:${HUES[i % HUES.length]}">${icon(item.icon)}<span>${esc(item.label)}</span>${item.note ? `<small>${esc(item.note)}</small>` : ""}</button>`;
    }).join("");
    $(".rm-ring", menu.disc).innerHTML = ring;
    $(".rm-items", menu.disc).innerHTML = buttons;
    const hub = $(".rm-hub", menu.disc);
    hub.innerHTML = `${icon(nested ? "chevron" : "x")}`;
    hub.classList.toggle("is-back", nested);
    hub.setAttribute("aria-label", nested ? "Geri" : "Menüyü kapat");
    $(".rm-title", menu.disc).textContent = level.title;
    menu.disc.setAttribute("aria-label", level.title);
    if (direction && !still()) {
      $$(".rm-item", menu.disc).forEach((el, i) => el.animate(
        [{ opacity: 0, transform: `translate(-50%,-50%) scale(${direction > 0 ? .55 : 1.25})` }, { opacity: 1, transform: "translate(-50%,-50%) scale(1)" }],
        { duration: 260, delay: 22 * i, easing: "cubic-bezier(.2,.8,.3,1.15)", fill: "backwards" }));
      $(".rm-ring", menu.disc).animate([{ opacity: 0, transform: `rotate(${direction * -26}deg)` }, { opacity: 1, transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.76,.26,1)" });
    }
  }
  const focusItem = (i) => $$(".rm-item", menu.disc)[i]?.focus({ preventScroll: true });
  const focusCurrent = () => focusItem(Math.max(0, menu.items.findIndex((x) => x.active)));
  function enter(level) { menu.stack.push(level); draw(1); focusCurrent(); }
  function back() { if (menu.stack.length > 1) { menu.stack.pop(); draw(-1); focusCurrent(); } else close(); }
  function choose(i) {
    const item = menu.items[i]; if (!item) return;
    if (item.sub && item.enter) { enter(item.sub); return; }
    if (item.keep) { item.run(); draw(0); focusItem(Math.min(i, menu.items.length - 1)); return; }
    close(false); item.run();
  }

  /* ------------------------------------------------------------ open and close */
  function open(button) {
    if (menu) { close(); return; }
    if (!current?.layout.isConnected) return;
    const layer = document.createElement("div");
    layer.className = "rm-layer";
    layer.innerHTML = `<div class="rm-disc" role="dialog" aria-modal="true"><svg viewBox="0 0 400 400" aria-hidden="true"><g class="rm-ring"></g></svg><div class="rm-items"></div><button type="button" class="rm-hub"></button><span class="rm-title" aria-hidden="true"></span></div>`;
    layer.style.setProperty("--accent", getComputedStyle(current.layout).getPropertyValue("--rm-accent").trim() || "var(--primary)");
    document.body.append(layer);
    const disc = layer.firstElementChild, box = button.getBoundingClientRect(), half = disc.offsetWidth / 2, pad = 12;
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const x = Math.max(half + pad, Math.min(cx, innerWidth - half - pad)), y = Math.max(half + pad, Math.min(cy, innerHeight - half - pad));
    disc.style.left = `${x}px`; disc.style.top = `${y}px`;
    menu = { layer, disc, button, stack: [sectionLevel(current.layout)], items: [], from: `translate(-50%,-50%) translate(${cx - x}px,${cy - y}px) scale(.12) rotate(-50deg)` };
    draw(1);
    if (!still()) {
      disc.animate([{ opacity: 0, transform: menu.from }, { opacity: 1, transform: "translate(-50%,-50%)" }], { duration: 380, easing: "cubic-bezier(.2,.85,.3,1.08)" });
      layer.animate([{ backgroundColor: "transparent" }, {}], { duration: 220 });
    }
    button.setAttribute("aria-expanded", "true");
    focusCurrent();
    layer.addEventListener("click", (e) => {
      const arc = e.target.closest("[data-rm-sub]"), item = e.target.closest("[data-rm-item]");
      if (arc) enter(menu.items[+arc.dataset.rmSub].sub);
      else if (item) choose(+item.dataset.rmItem);
      else if (e.target.closest(".rm-hub")) back();
      else if (e.target === layer) close();
    });
    document.addEventListener("keydown", keys, true);
  }
  function close(refocus = true) {
    if (!menu) return;
    const { layer, disc, button, from } = menu;
    menu = null;
    document.removeEventListener("keydown", keys, true);
    button.setAttribute("aria-expanded", "false");
    if (refocus && button.isConnected) button.focus({ preventScroll: true });
    layer.inert = true; layer.style.pointerEvents = "none";
    if (still()) { layer.remove(); return; }
    disc.animate([{ opacity: 1, transform: "translate(-50%,-50%)" }, { opacity: 0, transform: from }], { duration: 210, easing: "cubic-bezier(.4,0,.8,.5)", fill: "forwards" });
    layer.animate([{}, { backgroundColor: "transparent" }], { duration: 210, fill: "forwards" });
    setTimeout(() => layer.remove(), 215);
  }
  function keys(e) {
    if (!menu) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === "Escape") { stop(); back(); return; }
    const stops = [...$$(".rm-item", menu.disc), $(".rm-hub", menu.disc)], at = stops.indexOf(document.activeElement);
    const next = ["ArrowRight", "ArrowDown"].includes(e.key) || e.key === "Tab" && !e.shiftKey, prev = ["ArrowLeft", "ArrowUp"].includes(e.key) || e.key === "Tab" && e.shiftKey;
    if (next || prev) { stop(); stops[(at + (next ? 1 : -1) + stops.length) % stops.length].focus({ preventScroll: true }); }
  }

  /* ------------------------------------------------------------ the button on the card corner */
  const face = (name, label, sub) => `<span class="rm-dial">${icon(name)}</span><span class="rm-text"><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>`;
  function refresh() {
    if (!current?.layout.isConnected) return;
    const { layout, button, floating } = current;
    const tab = tabsOf(layout).find((b) => b.classList.contains("active"));
    let name = "layers", label = "Menü", sub = "";
    if (tab) {
      const text = tabText(tab); name = glyph(tab); label = text.label; sub = text.count;
      if (tab.dataset.tab === "pubs") {
        const host = $("#profilePublications", layout), kind = $('.pub-kinds .on:not([data-kind=""])', host || layout);
        if (inTheses(layout)) { label = "Tezler"; sub = ""; } else if (kind) sub = kindLabel(kind);
        const filters = host ? $$(".dt-filter-toggle.is-active", host).length : 0;
        if (filters && !inTheses(layout)) sub += `${sub ? ", " : ""}${filters} filtre`;
      }
    }
    const html = face(name, label, sub);
    if (current.html === html) return;
    current.html = html;
    [button, floating].forEach((b) => { b.innerHTML = html; b.setAttribute("aria-label", `${current.title}. Açık bölüm: ${label}`); b.title = current.title; });
  }
  function makeButton(extra) {
    const b = document.createElement("button");
    b.type = "button"; b.className = `rm-btn ${extra}`;
    b.setAttribute("aria-haspopup", "dialog"); b.setAttribute("aria-expanded", "false");
    b.onclick = () => open(b);
    return b;
  }
  function detach() {
    if (!current) return;
    close(false); current.changes.disconnect(); current.floating.remove(); watcher?.disconnect(); current = null;
  }
  function attach(root) {
    detach();
    const hero = $(":scope > .identity-hero", root), layout = $(":scope > .detail-layout", root), tabs = layout && $(":scope > .tabs", layout);
    if (!hero || !tabs || !COPY[root.dataset.workspace]) return;
    layout.classList.add("rm-on"); hero.classList.add("rm-host");
    const button = makeButton("rm-corner"), floating = makeButton("rm-floating");
    floating.hidden = true;
    hero.append(button); document.body.append(floating);
    let queued = false;
    const changes = new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; refresh(); }); } });
    current = { layout, button, floating, changes, title: COPY[root.dataset.workspace], html: "" };
    floating.style.setProperty("--rm-accent", getComputedStyle(layout).getPropertyValue("--rm-accent"));
    changes.observe(tabs, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden"] });
    $$(':scope > .panel[data-panel="pubs"], :scope > .panel[data-panel="theses"]', layout).forEach((p) => changes.observe(p, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] }));
    // Once the card scrolls away, the same button stays reachable in the corner of the screen.
    watcher = new IntersectionObserver(([entry]) => {
      if (!button.isConnected) { floating.hidden = true; return; }
      floating.hidden = entry.isIntersecting || entry.boundingClientRect.top > innerHeight / 2;
    });
    watcher.observe(button);
    refresh();
  }

  const decorate = window.decorateWorkspace;
  window.decorateWorkspace = (root) => { decorate?.(root); if (root) attach(root); else detach(); };
  window.addEventListener("hashchange", () => close(false));
})();
