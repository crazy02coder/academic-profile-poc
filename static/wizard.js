/* Akademik İz — sihirbaz motoru. Öğrenci Danışmanı ve Meslek Danışmanı aynı motoru kullanır.
 *
 * Karar ağacı VERİDİR; ekran ondan çizilir (ağaç değişince bu dosya değişmez):
 *   tree = { start: "P1", nodes: { P1: {
 *     question: "…" | (ctx) => "…",          // ekrandaki tek soru
 *     hint: "…",                             // (isteğe bağlı) soru altı açıklama
 *     options: [...] | (ctx) => [...] | null,// seçim kartları; null = veri henüz gelmedi (iskelet). Seçenek:
 *                                            //   { value, label, sub?, icon?, group?, disabled?, reason?, force? }
 *     next: "P2" | (ctx, value) => "P2",     // sonraki düğüm kuralı
 *     skip: (ctx) => value | undefined,      // (isteğe bağlı) soru sorulmadan verilen yanıt
 *     links: [{ label, value? , run? }],     // (isteğe bağlı) kartların altındaki küçük bağlantılar
 *     profile: true,                         // iz çubuğunda tek etikette birleşir ("Değiştir")
 *     chip: (ctx, value) => "…",             // (isteğe bağlı) iz çubuğu etiketi
 *     leaf: {...},                           // yaprak: soru yerine sonuç çizilir (veri eşlemesi cfg.leaf'e verilir)
 *     restart: { label, to },                // yaprakta "Başka bir konu" düğmesi
 *     default: value | (ctx) => value,       // yanıtsızken kullanılan değer (iz çubuğunda görünmez; sekme düğümü için)
 *   cfg.tabs: düğüm id'si — o düğümün seçenekleri sihirbazın üstünde hep duran sekme çubuğu olur; cfg.onTab(value) varsa
 *   sekme seçimi ona bırakılır (yoksa yalnız o düğümün yanıtıyla baştan başlanır).
 *   } } }
 *
 * Durum yalnız yanıt listesidir: [[düğüm, değer], …]. Motor adresi bilmez; her değişiklikte cfg.navigate(yanıtlar)
 * çağrılır, adres değişince dışarıdan sync(yanıtlar) gelir. Böylece tarayıcının Geri tuşu bir önceki soruya döner.
 * Adımlar ağ beklemez: seçenek verisi yoksa iskelet çizilir, veri gelince refresh() çağrılır.
 */
(function () {
  "use strict";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const val = (x, ...args) => (typeof x === "function" ? x(...args) : x);

  function create(host, cfg) {
    let answers = cfg.answers || [], shown = "", depth = 0, byKey = false, ticket = 0;

    // Yanıtları ağaçta yürütür: geçerli olanlar "yol" olur, ilk yanıtsız düğüm ekrandaki sorudur.
    function resolve() {
      const ctx = cfg.ctx(), given = new Map(answers), path = [];
      let id = cfg.tree.start, node;
      for (let guard = 0; guard < 40; guard += 1) {
        node = cfg.tree.nodes[id];
        ctx.answers = Object.fromEntries(path.map((p) => [p.id, p.value]));
        if (!node || (node.leaf && !(node.next && given.has(id)))) break;
        let auto = node.leaf ? undefined : node.skip?.(ctx);
        if (auto === undefined && !node.leaf && !given.has(id) && node.default !== undefined) auto = val(node.default, ctx);
        let value = auto, option = null;
        if (auto === undefined) {
          if (!given.has(id)) break;
          value = given.get(id);
          const options = node.leaf ? null : val(node.options, ctx);
          option = options?.find((o) => String(o.value) === String(value)) || val(node.links, ctx)?.find((l) => l.value !== undefined && String(l.value) === String(value));
          if (options && !option) break;  // seçenek artık yok (veri değişti ya da adres elle yazıldı): bu soruda durulur
        }
        path.push({ id, node, value, option, auto: auto !== undefined });
        id = val(node.next, ctx, value);
      }
      ctx.answers = Object.fromEntries(path.map((p) => [p.id, p.value]));
      return { ctx, path, id, node };
    }
    const kept = (path) => path.filter((p) => !p.auto).map((p) => [p.id, p.value]);
    const go = (list, viaKey = false) => { byKey = viaKey; cfg.navigate(list); };

    function trail(state) {
      const chips = [];
      state.path.forEach((p, i) => {
        if (p.auto && !p.node.profile) return;
        const label = p.node.chip ? p.node.chip(state.ctx, p.value) : p.option?.chip || p.option?.label || String(p.value);
        const last = chips[chips.length - 1];
        if (p.node.profile && last?.profile) { if (label) last.label += ` · ${label}`; return; }
        if (label) chips.push({ label, profile: !!p.node.profile, at: p.auto ? state.path.findIndex((x) => !x.auto && x.node.profile) : i });
      });
      const leafLabel = state.node?.leaf && val(state.node.label, state.ctx);
      return `<nav class="wz-trail" aria-label="Verdiğiniz yanıtlar"><ol>${chips.map((c) => `<li><button type="button" class="wz-chip" data-wz-back="${c.at}" title="Bu adıma dön">${esc(c.label)}${c.profile ? `<em>Değiştir</em>` : ""}</button></li>`).join("")}${leafLabel ? `<li aria-current="step"><span class="wz-chip here">${esc(leafLabel)}</span></li>` : ""}</ol></nav>`;
    }

    function cards(node, ctx) {
      const options = val(node.options, ctx);
      if (!options) return `<div class="wz-cards" aria-busy="true">${Array.from({ length: 4 }, () => `<div class="wz-card wz-skel"><span class="skel"></span><span class="skel"></span></div>`).join("")}</div>`;
      const card = (o) => o.disabled
        ? `<div class="wz-card off" role="group" aria-label="${esc(o.label)}"><b>${esc(o.label)}</b><small>${esc(o.reason || "Kullanılamıyor")}</small>${o.force ? `<button type="button" class="wz-force" data-wz-pick="${esc(o.value)}">${esc(o.force)}</button>` : ""}</div>`
        : `<button type="button" class="wz-card" data-wz-pick="${esc(o.value)}">${o.icon && typeof icon === "function" ? `<span class="wz-ic">${icon(o.icon)}</span>` : ""}<b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ""}</button>`;
      const live = options.filter((o) => !o.disabled), off = options.filter((o) => o.disabled);
      const groups = [...new Set(live.map((o) => o.group || ""))];
      const body = groups.length > 1 ? groups.map((g) => `<h3 class="wz-group">${esc(g)}</h3><div class="wz-cards">${live.filter((o) => (o.group || "") === g).map(card).join("")}</div>`).join("")
        : `<div class="wz-cards">${live.map(card).join("")}</div>`;
      const empty = !options.length ? `<p class="wz-note">${esc(val(node.empty, ctx) || "Seçenek bulunamadı.")}</p>` : "";
      return empty + body + (off.length ? `<h3 class="wz-group muted">${esc(val(node.offTitle, ctx) || "Şu an kullanılamayanlar")}</h3><div class="wz-cards">${off.map(card).join("")}</div>` : "");
    }

    function tabs(ctx) {
      const node = cfg.tabs && cfg.tree.nodes[cfg.tabs];
      if (!node) return "";
      const current = String(ctx.answers[cfg.tabs] ?? "");
      return `<div class="wz-tabs" role="tablist" aria-label="${esc(val(node.question, ctx) || "Konu")}">${(val(node.options, ctx) || []).map((o) => {
        const on = String(o.value) === current;
        return `<button type="button" class="wz-tab" role="tab" aria-selected="${on}" tabindex="${on ? 0 : -1}" data-wz-tab="${esc(o.value)}">${o.icon && typeof icon === "function" ? icon(o.icon) : ""}<span><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ""}</span></button>`;
      }).join("")}</div>`;
    }

    function render(animate) {
      const state = resolve(), key = `${state.id}|${JSON.stringify(kept(state.path))}`, forward = state.path.length >= depth;
      const changed = key !== shown;
      shown = key; depth = state.path.length; ticket += 1;
      const node = state.node, ctx = state.ctx;
      if (!node) { host.innerHTML = `${tabs(ctx)}${trail(state)}<p class="wz-note">Bu adım bulunamadı.</p>`; return; }
      const notice = val(cfg.notice, ctx);
      let html = tabs(ctx) + trail(state) + (notice ? `<div class="notice warn wz-notice"><div>${esc(notice)}</div></div>` : "");
      if (node.leaf) {
        const parent = state.path[state.path.length - 1];
        const siblings = (parent && val(parent.node.options, ctx) || []).filter((o) => !o.disabled && String(o.value) !== String(parent.value));
        html += `<section class="wz-step wz-leaf"><h2 class="wz-q" tabindex="-1">${esc(val(node.label, ctx) || "")}</h2><div class="wz-result" data-wz-result></div>
          <footer class="wz-foot">${siblings.length && node.siblings !== false ? `<div class="wz-sibs"><span>Aynı başlıkta:</span>${siblings.map((o) => `<button type="button" class="chip" data-wz-sib="${esc(o.value)}">${esc(o.label)}</button>`).join("")}</div>` : ""}
            ${node.restart ? `<button type="button" class="btn sm" data-wz-restart="${esc(node.restart.to)}">${esc(node.restart.label)}</button>` : ""}</footer></section>`;
      } else {
        const links = val(node.links, ctx) || [];
        html += `<section class="wz-step" role="group" aria-labelledby="wzQ"><h2 class="wz-q" id="wzQ" tabindex="-1" aria-live="polite">${esc(val(node.question, ctx))}</h2>
          ${node.hint ? `<p class="wz-hint">${esc(val(node.hint, ctx))}</p>` : ""}${cards(node, ctx)}
          ${links.length ? `<p class="wz-links">${links.map((l, i) => `<button type="button" class="link" data-wz-link="${i}">${esc(l.label)}</button>`).join("")}</p>` : ""}</section>`;
      }
      const previousHeight = host.offsetHeight;
      host.innerHTML = html;
      if (typeof hydrateIcons === "function") hydrateIcons(host);
      const step = host.querySelector(".wz-step");
      if (animate && changed && !calm()) {
        uiMotion(step,[{opacity:.12,transform:`translate3d(${forward ? 12 : -12}px,5px,0)`},
          {opacity:1,transform:"none"}],350);
      }
      if (animate && changed) host.querySelector(byKey && document.activeElement?.dataset?.wzTab === undefined && !node.leaf ? ".wz-card:not(.off)" : byKey ? '.wz-tab[aria-selected="true"]' : ".wz-q")?.focus({ preventScroll: !byKey });
      byKey = false;
      if (node.leaf) cfg.leaf({ el: host.querySelector("[data-wz-result]"), node, leaf: node.leaf, ctx, state, alive: ((mine) => () => mine === ticket && host.isConnected)(ticket),
        choose: (value) => go([...kept(state.path), [state.id, value]]) });
      cfg.onStep?.(state);
      if (animate && changed && previousHeight && !calm()) {
        foldMotion.get(host)?.cancel();
        resizeFold(host,previousHeight,host.offsetHeight);
      }
    }

    host.addEventListener("click", (e) => {
      const state = resolve(), node = state.node, base = kept(state.path), t = e.target;
      const tab = t.closest("[data-wz-tab]");
      if (tab) {
        if (tab.getAttribute("aria-selected") === "true" && kept(state.path).length <= 1) return;
        byKey = e.detail === 0;
        if (cfg.onTab) cfg.onTab(tab.dataset.wzTab); else go([[cfg.tabs, tab.dataset.wzTab]], byKey);
        return;
      }
      const pick = t.closest("[data-wz-pick]");
      if (pick && node && !node.leaf) {
        pick.classList.add("picked");  // kısa onay; ardından sonraki soru
        const next = [...base, [state.id, pick.dataset.wzPick]], viaKey = e.detail === 0;
        if (calm() || viaKey) go(next, viaKey); else setTimeout(() => go(next), 140);
        return;
      }
      const back = t.closest("[data-wz-back]");
      if (back) { go(kept(state.path.slice(0, +back.dataset.wzBack))); return; }
      const sib = t.closest("[data-wz-sib]");
      if (sib) { go([...kept(state.path.slice(0, -1)), [state.path[state.path.length - 1].id, sib.dataset.wzSib]]); return; }
      const restart = t.closest("[data-wz-restart]");
      if (restart) { const at = state.path.findIndex((p) => p.id === restart.dataset.wzRestart); go(kept(state.path.slice(0, at < 0 ? 0 : at))); return; }
      const link = t.closest("[data-wz-link]");
      if (link && node) { const l = (val(node.links, state.ctx) || [])[+link.dataset.wzLink]; if (l?.run) l.run(state.ctx); else if (l) go([...base, [state.id, l.value]]); }
    });
    host.addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea, select") || document.querySelector(".modal.open, .ask-layer")) return;
      const tabList = [...host.querySelectorAll("[data-wz-tab]")], ti = tabList.indexOf(document.activeElement);
      if (ti >= 0 && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {  // sekmeler arası ok tuşları (WAI-ARIA tabs)
        e.preventDefault();
        const next = tabList[(ti + (e.key === "ArrowRight" ? 1 : -1) + tabList.length) % tabList.length];
        next.focus(); next.click();
        return;
      }
      if (e.key === "Escape") { const p = kept(resolve().path); if (p.length) { e.preventDefault(); go(p.slice(0, -1), true); } return; }
      const list = [...host.querySelectorAll(".wz-card:not(.off)")], at = list.indexOf(document.activeElement);
      const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (move && list.length && at >= 0) { e.preventDefault(); list[(at + move + list.length) % list.length].focus(); }
    });

    render(false);
    return {
      sync(list) { answers = list || []; render(true); },
      // veri geldi: soru yeniden çizilir (kaydırma yok). Açık bir yaprak yeniden kurulmaz (süren isteği ve çizimi bozmamak için).
      refresh() { const s = resolve(); if (s.node?.leaf && `${s.id}|${JSON.stringify(kept(s.path))}` === shown) return; shown = ""; render(false); },
      answers: () => kept(resolve().path),
    };
  }
  window.Wizard = { create };
})();
