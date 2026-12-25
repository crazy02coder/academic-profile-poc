/* Interactive map for campuses and firms: MapLibre GL with street, satellite and night views, 3D buildings, terrain,
   nearby places and in-map directions. Ported from the OSTIM AI map; layer layout and terrain approach are adapted
   from OSIRIS (github.com/simplifaisoul/osiris, MIT).

   <geo-map> mounts when it enters the page and frees its WebGL context when it leaves.
     kind="campus"                 options come from campusGeoOptions() in app.js
     data-lat data-lon data-name   a single point
     el.setup(options)             everything else; options = { name, note, places, nearby, onFocus }
   Uses $, $$, esc, icon, api, post, toast, calmMotion and flatMap from app.js. */
(() => {
  "use strict";
  const OFM = "https://tiles.openfreemap.org";
  const VIEWS = [["street", "Sokak"], ["satellite", "Uydu"], ["night", "Gece"]];
  const svg = (p, deg = 0) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g${deg ? ` transform="rotate(${deg} 12 12)"` : ""}>${p}</g></svg>`;
  const ROUTE_ICON = svg('<circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5"/>');
  const LAYERS = [["buildings", "3B bina", svg('<path d="M3 21h18M5 21V10l7-5 7 5v11M10 21v-6h4v6"/>')],
    ["terrain", "Arazi", svg('<path d="m2.5 19 6-11 4 7 2.5-4 6.5 8z"/>')],
    ["nearby", "Yakındakiler", svg('<circle cx="12" cy="12" r="2.5"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="7" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>')]];
  // [mode, label, phrase, Google travel mode, icon]
  const MODES = [["car", "Araba", "arabayla", "driving", svg('<path d="M4 16v-4l2-5.5h12l2 5.5v4"/><path d="M3 12h18v5H3z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>')],
    ["foot", "Yürüme", "yürüyerek", "walking", svg('<circle cx="13" cy="4" r="1.8"/><path d="m9 21 2.5-6.5L9.5 12l1-4.5L14 8l1.5 3 3 1"/><path d="m10.5 7.5-3.5 2V13M12 14.5l3 2 1 4.5"/>')],
    ["bike", "Bisiklet", "bisikletle", "bicycling", svg('<circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5 9 9h6l3.5 7.5M9 9l3.5 7.5L15 9M8 9h2M15 9l-.8-3H17"/>')]];
  const ANGLE = { "slight right": 45, right: 90, "sharp right": 135, uturn: 180, "sharp left": -135, left: -90, "slight left": -45 };
  const turnIcon = (t) => t === "depart" ? svg('<circle cx="12" cy="12" r="4.5"/>') : t === "arrive" ? icon("map")
    : t === "roundabout" || t === "rotary" ? svg('<path d="M19 12a7 7 0 1 1-2.5-5.4"/><path d="M17 2.5v4.4h-4.4"/>') : svg('<path d="M12 20V5M6 11l6-6 6 6"/>', ANGLE[t] || 0);
  const num = (x, digits = 0) => Number(x).toLocaleString("tr-TR", { maximumFractionDigits: digits });
  const meters = (m) => m >= 950 ? `${num(m / 1000, m < 9950 ? 1 : 0)} km` : `${num(Math.max(10, Math.round(m / 10) * 10))} m`;
  const duration = (s) => { const d = Math.max(1, Math.round(s / 60)); return d < 60 ? `${d} dk` : `${Math.floor(d / 60)} sa${d % 60 ? ` ${d % 60} dk` : ""}`; };
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const recall = (k, v) => { try { return localStorage.getItem(`geo-map-${k}`) ?? v; } catch { return v; } };
  const remember = (k, v) => { try { localStorage.setItem(`geo-map-${k}`, v); } catch { /* private mode */ } };

  let library = null;
  function loadLibrary() {
    return library ||= new Promise((resolve, reject) => {
      const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "/static/vendor/maplibre/maplibre-gl.css?v=5.24.1"; document.head.append(css);
      const js = document.createElement("script"); js.src = "/static/vendor/maplibre/maplibre-gl.js?v=5.24.1";
      js.onload = () => resolve(window.maplibregl);
      js.onerror = () => { library = null; css.remove(); js.remove(); reject(new Error("maplibre")); };
      document.head.append(js);
    });
  }
  const styleOf = (view) => view !== "satellite" ? `${OFM}/styles/${view === "night" ? "dark" : "liberty"}` : {
    version: 8, glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      // Sharp screens get tiles one level deeper; where there is no image the parent tile stays.
      satellite: { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false"], tileSize: devicePixelRatio > 1.2 ? 128 : 256, maxzoom: 19,
        attribution: "Görüntü: Esri, Maxar, Earthstar Geographics" },
      openmaptiles: { type: "vector", url: `${OFM}/planet` },
    },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": "#0a1018" } },
      { id: "satellite", type: "raster", source: "satellite", paint: { "raster-opacity": .95, "raster-saturation": -.22, "raster-contrast": .08 } },
      { id: "satellite-roads", type: "symbol", source: "openmaptiles", "source-layer": "transportation_name", minzoom: 14,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 12 },
        paint: { "text-color": "#fff", "text-halo-color": "rgba(0,0,0,.75)", "text-halo-width": 1.4 } },
    ],
  };

  function mount(host, o) {
    const places = o.places, calm = calmMotion();
    let sel = 0, view = recall("view", "satellite"), map = null, ML = null, flat = null, dead = false, styleReady = false, popup = null;
    if (!VIEWS.some((v) => v[0] === view)) view = "satellite";
    const at = (i = sel) => [places[i].lon, places[i].lat];
    const home = () => view === "satellite" ? { zoom: 17, pitch: 20, bearing: -16 } : { zoom: 15.6, pitch: 48, bearing: -16 };
    const google = (mode = "driving") => `https://www.google.com/maps/dir/?api=1&travelmode=${mode}&destination=${places[sel].lat.toFixed(6)},${places[sel].lon.toFixed(6)}`;
    // On satellite imagery 3D boxes cover the photo, so that view keeps its own choice.
    const buildings = { satellite: false, other: true }, slot = () => view === "satellite" ? "satellite" : "other";
    const on = { buildings: buildings[slot()], terrain: false, nearby: false };
    host.innerHTML = `<div class="gm">
      <div class="gm-map" role="region" aria-label="${esc(o.name)} haritası"></div><div class="gm-shade" aria-hidden="true"></div>
      <div class="gm-title"><b></b><span></span></div>
      <div class="gm-views" role="group" aria-label="Harita görünümü">${VIEWS.map(([k, label]) => `<button type="button" data-gm-view="${k}" aria-pressed="${k === view}">${label}</button>`).join("")}</div>
      <div class="gm-bar">
        <button type="button" data-gm="route" aria-expanded="false" title="Yol tarifi">${ROUTE_ICON}<span>Yol tarifi</span></button>
        <div class="gm-layers" role="group" aria-label="Harita katmanları">${LAYERS.filter(([k]) => k !== "nearby" || o.nearby).map(([k, label, ic]) => `<button type="button" data-gm-layer="${k}" aria-pressed="${on[k]}" title="${label}">${ic}<span>${label}</span></button>`).join("")}</div>
        <button type="button" data-gm="full" title="Tam ekran">${svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')}<span>Tam ekran</span></button>
      </div>
      <div class="gm-route" hidden></div></div>`;
    const root = host.firstElementChild, stage = $(".gm-map", root), panel = $(".gm-route", root);
    const title = () => { const p = places[sel]; $(".gm-title b", root).textContent = p.name || o.name; $(".gm-title span", root).textContent = p.note || o.note || ""; };
    title();

    // ---------------- nearby places ----------------
    const nearby = { at: -1, rows: null };
    const setData = (id, data) => map?.getSource(id)?.setData(data);
    const drawNearby = () => setData("gm-nearby", on.nearby && nearby.rows ? { type: "FeatureCollection", features: nearby.rows.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { name: p.name, note: p.note || "", href: p.href || "", color: p.color || "#5848d5", distance: p.distance ?? 0 } })) } : empty());
    const pressed = (button, value) => button?.setAttribute("aria-pressed", value);
    async function loadNearby(fit) {
      const place = sel, button = $('[data-gm-layer="nearby"]', root);
      if (nearby.at !== place) {
        button.disabled = true;
        try { const rows = await o.nearby(places[place]); if (dead || place !== sel) return; nearby.rows = rows; nearby.at = place; }
        catch (e) { if (dead) return; on.nearby = false; pressed(button, false); toast(esc(e.message)); }
        finally { button.disabled = false; }
      }
      drawNearby();
      if (!on.nearby || !fit) return;
      if (!nearby.rows.length) { toast("Yakında konumu bilinen başka yer yok."); return; }
      const b = new ML.LngLatBounds(at(), at());
      [...nearby.rows].sort((x, y) => x.distance - y.distance).slice(0, 30).forEach((p) => b.extend([p.lon, p.lat]));
      map.fitBounds(b, { padding: 70, maxZoom: 16, duration: calm ? 0 : 900 });
    }

    // ---------------- directions ----------------
    const trip = { source: "", start: null, query: "", found: [], mode: "car", routes: null, sel: 0, line: null, marker: null, picking: false, seq: 0, raf: 0 };
    const drawLine = (line = trip.line) => setData("gm-route", line?.length > 1 ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } } : empty());
    const drawOthers = () => setData("gm-others", { type: "FeatureCollection", features: (trip.routes || []).flatMap((r, i) => i === trip.sel ? [] : [{ type: "Feature", properties: { i }, geometry: { type: "LineString", coordinates: r.line } }]) });
    const pick = (value) => { trip.picking = value; stage.classList.toggle("picking", value); };
    function drawPanel(body = "") {
      const source = (k, label, ic) => `<button type="button" data-gm-from="${k}" aria-pressed="${trip.source === k}">${icon(ic)}${label}</button>`;
      panel.innerHTML = `<div class="gm-route-head"><b>Yol tarifi: nereden?</b><button type="button" data-gm="close" aria-label="Yol tarifini kapat">${icon("x")}</button></div>
        <div class="gm-from" role="group" aria-label="Başlangıç noktası">${source("me", "Konumum", "map")}${source("map", "Ara ya da haritadan seç", "search")}</div>
        <div class="gm-modes" role="group" aria-label="Nasıl gidilecek">${MODES.map(([k, label, , , ic]) => `<button type="button" data-gm-mode="${k}" aria-pressed="${k === trip.mode}">${ic}${label}</button>`).join("")}</div>
        ${trip.source === "map" ? `<div class="gm-search"><input type="search" data-gm-q aria-label="Başlangıç yeri ara" placeholder="Yer ya da adres ara" autocomplete="off" enterkeyhint="search" maxlength="120" value="${esc(trip.query)}"><button type="button" data-gm="search">Ara</button></div>` : ""}
        <div class="gm-route-body" role="status">${body}</div>`;
    }
    const say = (text, error = false) => `<p class="gm-note${error ? " error" : ""}">${esc(text)}</p>`;
    const wait = (text) => `<p class="gm-note"><span class="spinner"></span> ${esc(text)}</p>`;
    function clearTrip() {
      trip.seq += 1; cancelAnimationFrame(trip.raf); trip.line = null; trip.routes = null; pick(false);
      trip.marker?.remove(); trip.marker = null; drawLine(); drawOthers();
    }
    async function startFrom(point, source) {
      clearTrip(); trip.source = source; trip.start = point; const seq = trip.seq;
      const dot = document.createElement("div"); dot.className = "gm-start";
      trip.marker = new ML.Marker({ element: dot, draggable: true }).setLngLat([point.lon, point.lat]).addTo(map);
      trip.marker.on("dragend", () => { const p = trip.marker.getLngLat().wrap(); trip.query = ""; startFrom({ lat: p.lat, lon: p.lng }, "map"); });
      drawPanel(wait("Yol hesaplanıyor"));
      let r;
      try { r = await post("/api/geo/route", { start: { lat: point.lat, lon: point.lon }, end: { lat: places[sel].lat, lon: places[sel].lon }, mode: trip.mode }); }
      catch (e) {
        if (seq === trip.seq && !dead) drawPanel(`${say(e.message, true)}<a class="gm-out" href="${google(MODES.find((m) => m[0] === trip.mode)[3])}" target="_blank" rel="noopener">${icon("external")}Google ile yol tarifi al</a>`);
        return;
      }
      if (seq !== trip.seq || dead) return;
      if (r.routes[0].meters < 60) { drawPanel(say("Başlangıç ile varış aynı yerde. Başka bir başlangıç seç.")); return; }
      trip.routes = r.routes; showRoute(0);
    }
    async function searchStart() {
      const input = $("[data-gm-q]", panel), q = input.value.trim(), body = $(".gm-route-body", panel); trip.query = q;
      if (q.length < 3) { body.innerHTML = say("En az 3 harf yaz.", true); input.focus(); return; }
      clearTrip(); trip.start = null; pick(true); const seq = trip.seq; body.innerHTML = wait("Aranıyor");
      try {
        const r = await post("/api/geo/search", { q, near: { lat: places[sel].lat, lon: places[sel].lon } });
        if (seq !== trip.seq || dead) return;
        trip.found = r.places;
        body.innerHTML = r.places.length ? `<div class="gm-found">${r.places.map((p, i) => `<button type="button" data-gm-found="${i}">${icon("map")}<span><b>${esc(p.name)}</b>${p.note ? `<small>${esc(p.note)}</small>` : ""}</span></button>`).join("")}</div>` : say("Bulunamadı. İlçe adını da yaz ya da haritada başlangıç noktasına tıkla.");
      } catch (e) { if (seq === trip.seq && !dead) body.innerHTML = say(e.message, true); }
    }
    function showRoute(i, focus = false) {
      const r = trip.routes?.[i]; if (!r) return;
      cancelAnimationFrame(trip.raf); trip.sel = i; trip.line = r.line; const seq = ++trip.seq, mode = MODES.find((m) => m[0] === trip.mode);
      const extra = (x) => Math.round((x.seconds - trip.routes[0].seconds) / 60);
      const arrival = new Date(Date.now() + r.seconds * 1000).toLocaleString("tr-TR", { hour: "2-digit", minute: "2-digit", ...(r.seconds > 36000 ? { day: "numeric", month: "long" } : {}) });
      drawPanel(`<div class="gm-sum"><b>${duration(r.seconds)}</b><span>${meters(r.meters)}, ${mode[2]}</span></div>${r.via ? say(`${r.via} üzerinden`) : ""}
        ${trip.routes.length > 1 ? `<div class="gm-options" role="group" aria-label="Yol seçenekleri">${trip.routes.map((x, n) => `<button type="button" data-gm-route="${n}" aria-pressed="${n === i}"><span><b>${duration(x.seconds)}</b>${x.via ? `<small>${esc(x.via)}</small>` : ""}</span><span>${meters(x.meters)}<small>${n === 0 ? "En hızlı" : extra(x) > 0 ? `${extra(x)} dk uzun` : "Aynı süre"}</small></span></button>`).join("")}</div>` : ""}
        <p class="gm-note">Şimdi çıkarsan tahmini varış <b>${arrival}</b>.${trip.mode === "car" ? " Süreye trafik dahil değil." : ""}</p>
        <ol class="gm-steps">${r.steps.map((s, n) => `<li><button type="button" data-gm-step="${n}">${turnIcon(s.turn)}<span>${esc(s.text)}</span>${s.meters ? `<small>${meters(s.meters)}</small>` : ""}</button></li>`).join("")}</ol>
        <a class="gm-out" href="${google(mode[3])}" target="_blank" rel="noopener">${icon("external")}Google ile aç</a>`);
      drawOthers();
      if (focus) $(`[data-gm-route="${i}"]`, panel)?.focus({ preventScroll: true });
      const wide = root.clientWidth > 760;
      map.fitBounds(r.line.reduce((b, p) => b.extend(p), new ML.LngLatBounds(r.line[0], r.line[0])), { padding: wide ? { top: 90, bottom: 80, left: 50, right: 460 } : { top: 80, bottom: 70, left: 30, right: 70 }, maxZoom: 17, pitch: view === "satellite" ? 0 : 30, bearing: 0, duration: calm ? 0 : 900 });
      if (calm) { drawLine(); return; }
      const t0 = performance.now(), step = (t) => {
        if (seq !== trip.seq || dead) return;
        const k = Math.min(1, Math.max(0, (t - t0) / 1100)); drawLine(r.line.slice(0, Math.max(2, Math.ceil(r.line.length * (1 - (1 - k) ** 3)))));
        if (k < 1) trip.raf = requestAnimationFrame(step);
      };
      trip.raf = requestAnimationFrame(step);
    }
    function chooseSource(source) {
      clearTrip(); trip.source = source; trip.start = null; const seq = trip.seq;
      if (source === "map") { pick(true); trip.query = ""; drawPanel(say("Yukarıdan ara ya da haritada başlangıç noktasına tıkla.")); $("[data-gm-q]", panel)?.focus({ preventScroll: true }); return; }
      if (!navigator.geolocation) { drawPanel(say("Tarayıcın konum vermiyor. Haritadan seçebilirsin.")); return; }
      drawPanel(wait("Konum izni bekleniyor"));
      navigator.geolocation.getCurrentPosition((p) => { if (seq === trip.seq && !dead) startFrom({ lat: p.coords.latitude, lon: p.coords.longitude }, "me"); },
        () => { if (seq === trip.seq && !dead) drawPanel(say("Konumun alınamadı. Tarayıcıda izin ver ya da haritadan seç.")); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    }
    function togglePanel(open) {
      const button = $('[data-gm="route"]', root); panel.hidden = !open; button.setAttribute("aria-expanded", open);
      clearTrip(); trip.source = ""; trip.start = null;
      if (open) { drawPanel(say("Nereden yola çıkacağını seç.")); return; }
      map.easeTo({ center: at(), ...home(), duration: calm ? 0 : 900 }); button.focus({ preventScroll: true });
    }

    // ---------------- map ----------------
    const terrain = () => map.setTerrain(on.terrain ? { source: "gm-dem", exaggeration: 1.5 } : null);
    function addLayers() {
      styleReady = true;
      const layers = map.getStyle().layers, below = layers.find((l) => l.type === "symbol")?.id;
      layers.filter((l) => l.type === "fill-extrusion").forEach((l) => map.setLayoutProperty(l.id, "visibility", "none"));
      if (map.getSource("openmaptiles")) map.addLayer({ id: "gm-buildings", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 13.5, filter: ["!=", ["get", "hide_3d"], true],
        layout: { visibility: on.buildings ? "visible" : "none" },
        paint: { "fill-extrusion-color": view === "night" ? "#3b4150" : view === "satellite" ? "#e9e4da" : "#d3d7dd", "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": view === "satellite" ? .6 : .85 } }, below);
      map.addSource("gm-dem", { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], encoding: "terrarium", tileSize: 256, maxzoom: 13, attribution: "Yükseklik: Mapzen, AWS" });
      ["gm-nearby", "gm-others", "gm-route"].forEach((id) => map.addSource(id, { type: "geojson", data: empty() }));
      const line = (id, source, paint) => map.addLayer({ id, type: "line", source, layout: { "line-cap": "round", "line-join": "round" }, paint });
      line("gm-others-edge", "gm-others", { "line-color": "#0b1b24", "line-width": 8, "line-opacity": .55 });
      line("gm-others", "gm-others", { "line-color": "#b4c3cc", "line-width": 4.5 });
      line("gm-route-glow", "gm-route", { "line-color": "#22d3ee", "line-width": 22, "line-blur": 16, "line-opacity": .45 });
      line("gm-route-edge", "gm-route", { "line-color": "#0b1b24", "line-width": 10, "line-opacity": .9 });
      line("gm-route", "gm-route", { "line-color": "#22d3ee", "line-width": 6 });
      map.addLayer({ id: "gm-nearby", type: "circle", source: "gm-nearby", paint: { "circle-radius": 7, "circle-color": ["get", "color"], "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
      drawNearby(); drawLine(); drawOthers(); terrain();
    }
    function setView(next, keep = true) {
      if (next === view) return;
      view = next; if (keep) remember("view", view);
      $$("[data-gm-view]", root).forEach((b) => pressed(b, b.dataset.gmView === view));
      on.buildings = buildings[slot()]; pressed($('[data-gm-layer="buildings"]', root), on.buildings);
      styleReady = false; map.setTerrain(null); map.setStyle(styleOf(view), { diff: false }); map.setMaxZoom(view === "satellite" ? 19 : 22);
      if (view === "satellite" && !trip.line) map.easeTo({ center: at(), ...home(), duration: calm ? 0 : 900 });
    }
    function toggleLayer(key, button) {
      on[key] = !on[key]; pressed(button, on[key]);
      if (key === "buildings") {
        buildings[slot()] = on.buildings;
        if (map.getLayer("gm-buildings")) map.setLayoutProperty("gm-buildings", "visibility", on.buildings ? "visible" : "none");
        if (on.buildings) map.easeTo({ pitch: 50, zoom: Math.max(map.getZoom(), 15) });
      } else if (key === "terrain") {
        if (styleReady) terrain();
        map.easeTo(on.terrain ? { pitch: 62, zoom: Math.min(map.getZoom(), 12.6) } : { center: at(), ...home() });
      } else loadNearby(true);
    }
    const pins = [];
    function markPins() { pins.forEach((p, i) => p.classList.toggle("on", i === sel)); }
    function go(i) {
      if (dead || !places[i]) return;
      if (flat) { flat.go(i); return; }
      sel = i; title(); markPins(); popup?.remove(); o.onFocus?.(i);
      if (!map) return;
      if (on.nearby) loadNearby(false);
      if (trip.start) startFrom(trip.start, trip.source);
      else map.flyTo({ center: at(), ...home(), duration: calm ? 0 : 1600 });
    }
    function onMapClick(e) {
      if (trip.picking) { trip.query = ""; const p = e.lngLat.wrap(); startFrom({ lat: p.lat, lon: p.lng }, "map"); return; }
      const hit = (layer, pad) => map.getLayer(layer) && map.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], { layers: [layer] })[0];
      const other = hit("gm-others", 6); if (other) { showRoute(other.properties.i); return; }
      const near = hit("gm-nearby", 3); if (!near) return;
      const p = near.properties; popup?.remove();
      popup = new ML.Popup({ offset: 12, maxWidth: "280px" }).setLngLat(near.geometry.coordinates)
        .setHTML(`<b>${esc(p.name)}</b><p>${esc([p.note, `${meters(p.distance)} uzakta`].filter(Boolean).join(", "))}</p>${p.href ? `<a href="${esc(p.href)}">Firmayı aç</a>` : ""}`).addTo(map);
    }
    // No WebGL or no library: the plain canvas map takes over, directions open in Google Maps.
    function useFlat() {
      host.innerHTML = '<div class="firm-map"></div>';
      flat = flatMap(host.firstElementChild, places, (i) => { sel = i; o.onFocus?.(i); });
    }
    (async () => {
      try {
        ML = await loadLibrary();
        if (dead) return;
        map = new ML.Map({ container: stage, style: styleOf(view), center: at(), ...home(), maxPitch: 70, maxZoom: view === "satellite" ? 19 : 22, attributionControl: { compact: true }, cooperativeGestures: true,
          locale: { "CooperativeGesturesHandler.WindowsHelpText": "Yakınlaştırmak için Ctrl tuşuyla kaydır", "CooperativeGesturesHandler.MacHelpText": "Yakınlaştırmak için ⌘ tuşuyla kaydır", "CooperativeGesturesHandler.MobileHelpText": "Haritayı iki parmakla gezdir", "NavigationControl.ZoomIn": "Yakınlaştır", "NavigationControl.ZoomOut": "Uzaklaştır", "NavigationControl.ResetBearing": "Kuzeye çevir" } });
      } catch { map = null; if (!dead) useFlat(); return; }
      map.addControl(new ML.NavigationControl({ visualizePitch: true }), "bottom-right");
      places.forEach((p, i) => {
        const pin = document.createElement("button"); pin.type = "button"; pin.className = "gm-pin"; pin.title = p.name || o.name;
        pin.innerHTML = `<i></i>${places.length > 1 ? `<b>${i + 1}</b>` : ""}`;
        pin.onclick = (e) => { if (trip.picking) return; e.stopPropagation(); go(i); };
        new ML.Marker({ element: pin, anchor: "bottom" }).setLngLat(at(i)).addTo(map); pins.push(pin);
      });
      markPins();
      map.on("style.load", addLayers);
      // The street and night styles come from one server: when it fails, satellite (another source) is shown.
      map.on("error", () => { if (!dead && !styleReady && view !== "satellite") setTimeout(() => { if (!dead && !styleReady) setView("satellite", false); }); });
      map.on("click", onMapClick);
      ["gm-nearby", "gm-others"].forEach((l) => { map.on("mouseenter", l, () => { map.getCanvas().style.cursor = "pointer"; }); map.on("mouseleave", l, () => { map.getCanvas().style.cursor = ""; }); });
    })();
    root.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("[data-gm-q]")) { e.preventDefault(); e.stopPropagation(); searchStart(); } });
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || !map) return; const d = b.dataset;
      if (d.gmView) setView(d.gmView);
      else if (d.gmLayer) toggleLayer(d.gmLayer, b);
      else if (d.gmFrom) chooseSource(d.gmFrom);
      else if (d.gmFound) { const p = trip.found[+d.gmFound]; trip.query = p.name; startFrom(p, "map"); }
      else if (d.gmRoute) showRoute(+d.gmRoute, true);
      else if (d.gmStep) { const s = trip.routes?.[trip.sel]?.steps[+d.gmStep]; if (s?.point) map.easeTo({ center: s.point, zoom: 16.5 }); }
      else if (d.gmMode) { trip.mode = d.gmMode; if (trip.start) startFrom(trip.start, trip.source); else $$("[data-gm-mode]", panel).forEach((x) => pressed(x, x.dataset.gmMode === trip.mode)); }
      else if (d.gm === "search") searchStart();
      else if (d.gm === "route") togglePanel(panel.hidden);
      else if (d.gm === "close") togglePanel(false);
      else if (d.gm === "full") { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen?.().catch(() => toast("Tam ekran açılamadı.")); }
    });
    return {
      go,
      kick: () => { map?.resize(); host.firstElementChild?._kick?.(); },
      destroy: () => { dead = true; trip.seq += 1; cancelAnimationFrame(trip.raf); map?.remove(); map = null; host.replaceChildren(); },
    };
  }

  customElements.define("geo-map", class extends HTMLElement {
    connectedCallback() { this.start(); }
    disconnectedCallback() { this.view?.destroy(); this.view = null; }
    setup(options) { this.options = options; this.view?.destroy(); this.view = null; this.start(); return this; }
    start() {
      if (this.view || !this.isConnected) return;
      const d = this.dataset;
      const options = this.options || (this.getAttribute("kind") === "campus" ? campusGeoOptions() : d.lat && d.lon ? { name: d.name || "", places: [{ lat: +d.lat, lon: +d.lon, name: d.name || "" }] } : null);
      if (options?.places?.length) this.view = mount(this, options);
    }
    go(i) { this.view?.go(i); }
    _kick() { this.view?.kick(); }
  });
})();
