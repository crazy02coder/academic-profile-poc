// Net planner of the candidate adviser: starts from the nets of the last placed student (YÖK Atlas) and answers
// "what do I have to make up if I lose some nets?". The score is anchored to that student's real score, so only the
// difference comes from the weights. Uses api, esc, icon, openModal and ADAY_NETS of app.js.
(() => {
  // Points per net in the central score types. Checked against Atlas records (2023-2025): real slopes are about 7% lower
  // than the published tables, hence FIT. TYT scores use their own table.
  const FIT = .93, OBP = .12;
  const TESTS = {
    "TYT Türkçe": [40, 1.32, 3.3], "TYT Matematik": [40, 1.32, 3.3], "TYT Sosyal": [20, 1.36, 3.4], "TYT Fen": [20, 1.36, 3.4],
    "AYT Matematik": [40, 3], "AYT Fizik": [14, 2.85], "AYT Kimya": [13, 3.07], "AYT Biyoloji": [13, 3.07],
    "AYT Edebiyat": [24, 3], "AYT Tarih-1": [10, 2.8], "AYT Coğrafya-1": [6, 3.33], "AYT Tarih-2": [11, 2.91], "AYT Coğrafya-2": [11, 2.91],
    "AYT Felsefe grubu": [12, 3], "AYT Din kültürü": [6, 3.33], "YDT Yabancı dil": [80, 3],
  };
  const nf = (v, digits = 2, min = 0) => Number(v).toLocaleString("tr-TR", { minimumFractionDigits: min, maximumFractionDigits: digits });
  const parse = (v) => { const x = parseFloat(String(v).replace(",", ".")); return Number.isFinite(x) ? x : null; };
  const quarter = (v) => Math.round(v * 4) / 4;

  /** Ways to close a gap of `gap` points: one test each from TYT and AYT, or a mix when no single test has the room. */
  function waysUp(tests, gap) {
    const room = (t) => Math.floor(t.max - t.now), need = (t) => Math.ceil(gap / t.w - 1e-6);
    const intact = tests.filter((t) => t.now >= t.ref);          // what the user lowered is not offered back first
    for (const pool of [intact, tests]) {
      const ways = ["TYT", "AYT", "YDT"].flatMap((part) => {
        const fit = pool.filter((t) => t.part === part && need(t) <= room(t));
        if (!fit.length) return [];
        const least = Math.min(...fit.map(need));                // about equal effort: the test with the most room left
        const best = fit.filter((t) => need(t) <= least + 1).sort((a, b) => room(b) / b.max - room(a) / a.max)[0];
        return [[[best, need(best)]]];
      });
      if (ways.length) return ways.sort((a, b) => a[0][1] - b[0][1]).slice(0, 2);
      const mix = []; let left = gap;
      for (const t of [...pool].sort((a, b) => room(b) * b.w - room(a) * a.w)) {
        const k = Math.min(room(t), Math.ceil(left / t.w - 1e-6)); if (k <= 0) continue;
        mix.push([t, k]); left -= k * t.w; if (left <= 1e-6) return [mix];
      }
    }
    return [];
  }

  function draw(program, year) {
    const tyt = year.score_type === "TYT", obp0 = year.obp;
    const tests = year.tests.filter((t) => TESTS[t.name]).map((t) => { const [max, w, own] = TESTS[t.name];
      return { name: t.name, part: t.name.slice(0, 3), label: t.name.slice(4), max, w: tyt ? own || w : w * FIT, ref: t.net, now: t.net }; });
    let grade = obp0 ? Math.round(obp0 / 5 * 100) / 100 : null; const grade0 = grade;
    const parts = [...new Set(tests.map((t) => t.part))], newest = program.years?.[0];
    const newer = newest?.score != null && newest.year > year.year ? ` ${newest.year} taban puanı ${nf(newest.score, 1)} oldu; o yılın netleri henüz yayımlanmadı.` : "";
    openModal(`<div class="np"><h2>Kaç net yapmalıyım?</h2><p class="np-sub">${esc(program.name)}, ${esc(program.score_type)}. ${esc(String(year.year))}'te son yerleşen adayın netleri yazılı; kendine göre değiştir.</p>
      <div class="np-top"><div class="np-score"><span>Tahmini puan</span><b data-np-score></b></div><div class="np-goal"><span>Taban puan (${esc(String(year.year))})</span><b>${nf(year.score, 1, 1)}</b></div>
        <div class="np-say" role="status" aria-live="polite"></div></div>
      <div class="np-parts">${parts.map((part) => `<section><h3>${part}<small data-np-sum="${part}"></small></h3>${tests.map((t, i) => t.part !== part ? "" : `<div class="np-row" data-np-row="${i}">
          <label for="np${i}">${esc(t.label)}<small></small></label><div class="np-step"><button type="button" data-np-add="-1" aria-label="${esc(t.name)}: 1 net azalt">−</button>
          <input id="np${i}" inputmode="decimal" autocomplete="off" aria-label="${esc(t.name)} neti, en çok ${t.max}"><button type="button" data-np-add="1" aria-label="${esc(t.name)}: 1 net artır">+</button></div><span class="np-max">/ ${t.max}</span></div>`).join("")}</section>`).join("")}</div>
      <div class="np-foot">${grade != null ? `<label>Diploma notun <input data-np-grade inputmode="decimal" autocomplete="off" value="${nf(grade)}"></label>` : ""}<button class="btn sm" type="button" data-np-reset>Başa dön</button></div>
      <p class="np-note">Puan yaklaşıktır; katsayılar her yıl sınava göre biraz değişir.${newer} Kaynak: YÖK Atlas.</p></div>`);
    const box = $("#modalBody .np"), say = $(".np-say", box), rows = $$("[data-np-row]", box);
    const paint = (typing) => {
      const score = year.score + tests.reduce((a, t) => a + (t.now - t.ref) * t.w, 0) + (grade != null ? (grade - grade0) * 5 * OBP : 0), gap = year.score - score;
      $("[data-np-score]", box).textContent = nf(score, 1, 1); box.dataset.state = gap > .05 ? "low" : gap < -.05 ? "high" : "even";
      rows.forEach((row) => { const t = tests[+row.dataset.npRow], d = t.now - t.ref, input = $("input", row), tag = $("label small", row);
        if (input !== typing) input.value = nf(t.now); tag.textContent = d ? `${d > 0 ? "+" : "−"}${nf(Math.abs(d))} net` : ""; tag.className = d < 0 ? "down" : "up";
        $("[data-np-add='-1']", row).disabled = t.now <= Math.min(0, t.ref); $("[data-np-add='1']", row).disabled = t.now >= t.max; });
      parts.forEach((part) => { $(`[data-np-sum="${part}"]`, box).textContent = `${nf(tests.filter((t) => t.part === part).reduce((a, t) => a + t.now, 0))} net`; });
      if (gap <= .05) { say.innerHTML = gap < -.05 ? `<p><b>${nf(-gap, 1)} puan öndesin.</b> Bu netler o yılın tabanını geçiyor.</p>` : "<p>Bir dersi düşür, hangi dersten kaç net çıkaracağını söyleyeyim.</p>"; return; }
      const ways = waysUp(tests, gap), lost = tests.filter((t) => t.now < t.ref);
      const why = lost.length === 1 ? `${lost[0].name} ${nf(lost[0].ref - lost[0].now)} net düştü, ` : "";
      say.innerHTML = `<p><b>${why}${nf(gap, 1)} puan eksik.</b> ${ways.length ? "Kapatmak için:" : "Kalan netlerle kapanmıyor; düşürdüğün derslere geri dön."}</p>${ways.length ? `<div class="np-ways">${ways.map((way, i) => `${i ? "<i>ya da</i>" : ""}<button type="button" data-np-way="${i}" title="Netlere ekle">${way.map(([t, k]) => `${esc(t.name)} <b>+${k}</b>`).join(", ")}</button>`).join("")}</div>` : ""}`;
      $$("[data-np-way]", say).forEach((b) => { b.onclick = () => { ways[+b.dataset.npWay].forEach(([t, k]) => { t.now = Math.min(t.max, t.now + k); }); paint(); $("[data-np-reset]", box).focus({ preventScroll: true }); }; });
    };
    rows.forEach((row) => { const t = tests[+row.dataset.npRow], low = Math.min(0, t.ref), input = $("input", row), set = (v) => { t.now = Math.max(low, Math.min(t.max, v)); };
      $$("[data-np-add]", row).forEach((b) => { b.onclick = () => { set(t.now + +b.dataset.npAdd); paint(); }; });
      input.oninput = () => { const v = parse(input.value); if (v != null) { set(quarter(v)); paint(input); } };
      input.onblur = () => paint(); input.onfocus = () => input.select();
      input.onkeydown = (e) => { const step = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (step) { e.preventDefault(); set(t.now + step); paint(); } }; });
    const g = $("[data-np-grade]", box);
    if (g) { g.oninput = () => { const v = parse(g.value); if (v != null && v >= 50 && v <= 100) { grade = v; paint(); } }; g.onblur = () => { g.value = nf(grade); }; }
    $("[data-np-reset]", box).onclick = () => { tests.forEach((t) => { t.now = t.ref; }); grade = grade0; if (g) g.value = nf(grade); paint(); };
    paint();
  }

  /** Opened by the "Kaç net?" button beside a program. */
  window.openNetPlan = async (program, button) => {
    if (button.disabled) return;
    const code = program.code; let d = ADAY_NETS.get(code); button.disabled = true; button.classList.add("busy");
    try { if (!d) { d = await api(`/api/atlas/nets/${encodeURIComponent(code)}`, { quiet: true }); ADAY_NETS.set(code, d); } }
    catch { toast("Net bilgisi şu an alınamadı. Biraz sonra yeniden dene."); return; }
    finally { button.disabled = false; button.classList.remove("busy"); }
    if (!button.isConnected) return;  // the user went to another page meanwhile
    const year = (d.years || []).find((y) => y.score != null && y.tests?.length);
    if (!year) { toast("Bu program için net bilgisi yayımlanmamış."); return; }
    button.focus({ preventScroll: true }); draw(program, year);
  };
})();
