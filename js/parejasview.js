"use strict";
/* ===== Parejas ===== depende de: data diccionario.js (DICCIONARIO) =====
   Juego de emparejar término ↔ definición: rondas de 6 parejas del diccionario,
   por bloque, con puntos, racha, errores, tiempo y mejor marca (localStorage). */

const PAR_N = 6;                 // parejas por ronda
/* «Cómo se juega» (29-09): una línea al abrir el juego; cadena entera para que la traduzca ui/<lang>.json */
const PAR_HOWTO = { como: "Nola jokatzen den:", txt: "Sakatu termino bat eta gero bere definizioa (edo alderantziz). Sei bikote txanda bakoitzean, erlojuaren kontra: asmatu jarraian bolada egiteko." };
const PAR_EPOCAS = { int: "Sarrera", ant: "Antzinakoa", med: "Erdi Arokoa", mod: "Modernoa", ilu: "Ilustrazioa", con: "Garaikidea" };
/* (12-10) grupo de un término de HF = su época (vía gloTema, como el Diccionario); en 1.º/ESO, el tema. */
function parEpocaOf(g){
  if (g.subject !== "hf") return null;
  if (window.Itinerario && window.Itinerario.gloTema && window.Epocas && window.Epocas.epocaDeTema){
    var n = window.Itinerario.gloTema(g);
    if (typeof n === "number") return window.Epocas.epocaDeTema(n);
  }
  return ({ A: "ant", B: "medmod", C: "con" })[g.bloque] || null;
}
function parGroupOf(g){ return (g.subject === "hf" ? parEpocaOf(g) : (g.tema || "")) || ""; }
function parGroupName(b){ return PAR_EPOCAS[b] || temaVisible(b).replace(/^Pensamiento crítico · /, ""); }
function parGroupShort(b){ return PAR_EPOCAS[b] || temaVisible(b).replace(/^(Filosofía|Pensamiento crítico) · /, ""); }

const par = { block: null, pairs: [], sel: null, matched: null, errors: 0, score: 0, streak: 0, t0: 0, tick: null };

function parBox(){ return document.getElementById("parbox"); }
function parShuffle(a){ a = a.slice(); for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function parBlocksPresent(){ return [...new Set(DICCIONARIO.map(parGroupOf))].filter(b => b && parPoolOf(b).length >= PAR_N).sort(); }
function parPoolOf(b){ return DICCIONARIO.filter(g => parGroupOf(g) === b && g.t && g.def); }
function escPar(s){ return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

/* ---------- historial de rondas (localStorage) ---------- */
const PAR_HIST_KEY = "aula-parejas-hist", PAR_HIST_MAX = 12;
function parHistLoad(){ const h = store.get(PAR_HIST_KEY, []); return Array.isArray(h) ? h : []; }
function parHistPush(rec){ const h = parHistLoad(); h.unshift(rec); while (h.length > PAR_HIST_MAX) h.pop(); store.set(PAR_HIST_KEY, h); }
function parNowStr(){ const d = new Date(), p = n => String(n).padStart(2, "0"); return p(d.getDate()) + "/" + p(d.getMonth()+1) + "/" + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes()); }
function parStamp(){ const d = new Date(), p = n => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth()+1) + "-" + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()); }
function parExportHist(){
  const h = parHistLoad();
  if (!h.length){ alert("Oraindik ez dago esportatzeko txandarik historian."); return; }
  const data = { app: "aula-parejas-hist", version: 1, exportado: new Date().toISOString(), rondas: h };
  try{ const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = "parejas-rondas-" + parStamp() + ".json";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }catch(e){ alert("Ezin izan da fitxategia sortu."); }
}
function parImportHistFile(file){
  if (!file) return;
  const rd = new FileReader();
  rd.onload = function(){
    let data; try{ data = JSON.parse(rd.result); }catch(e){ alert("Fitxategia ez da JSON baliozkoa."); return; }
    const arr = Array.isArray(data) ? data : (data && Array.isArray(data.rondas) ? data.rondas : null);
    if (!arr){ alert("Fitxategiak ez du Bikoteak jokoko txandarik."); return; }
    const valid = arr.filter(r => r && typeof r === "object" && (typeof r.score === "number" || typeof r.block === "string"));
    if (!valid.length){ alert("Fitxategiak ez du txanda baliozkorik."); return; }
    const cur = parHistLoad(); const seen = {}; cur.forEach(r => { if (r && r.ts != null) seen[r.ts] = true; });
    const nuevos = valid.filter(r => r.ts == null || !seen[r.ts]);
    if (!nuevos.length){ alert("Txanda horiek ordenagailu honetan zeuden jada. Ez da bat ere gehitu."); return; }
    let merged = cur.concat(nuevos); merged.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    while (merged.length > PAR_HIST_MAX) merged.pop();
    store.set(PAR_HIST_KEY, merged);
    alert("Inportatuak: " + nuevos.length + " txanda. " + PAR_HIST_MAX + " berrienak gordetzen dira.");
    renderParStart();
  };
  rd.onerror = function(){ alert("Ezin izan da fitxategia irakurri."); };
  rd.readAsText(file);
}

/* ---------- mejores marcas: panel + exportar/importar (JSON) ---------- */
const PAR_BEST_KEY = "aula-parejas-best";
function parBestLoad(){ const m = store.get(PAR_BEST_KEY, {}); return (m && typeof m === "object") ? m : {}; }
function parExportBest(){
  const m = parBestLoad();
  if (!Object.keys(m).length){ alert("Oraindik ez duzu esportatzeko marka onenik."); return; }
  const data = { app: "aula-parejas", version: 1, exportado: new Date().toISOString(), marcas: m };
  try{ const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    const d = new Date(), p = n => String(n).padStart(2, "0");
    a.href = url; a.download = "parejas-marcas-" + d.getFullYear() + "-" + p(d.getMonth()+1) + "-" + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + ".json";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }catch(e){ alert("Ezin izan da fitxategia sortu."); }
}
function parImportBestFile(file){
  if (!file) return;
  const rd = new FileReader();
  rd.onload = function(){
    let data; try{ data = JSON.parse(rd.result); }catch(e){ alert("Fitxategia ez da JSON baliozkoa."); return; }
    const m = data && data.marcas && typeof data.marcas === "object" ? data.marcas
            : (data && typeof data === "object" && !Array.isArray(data) ? data : null);
    if (!m){ alert("Fitxategiak ez du Bikoteak jokoko markarik."); return; }
    const cur = parBestLoad(); let mejoradas = 0;
    Object.keys(m).forEach(b => { const v = Number(m[b]); if (isFinite(v) && v > (cur[b] || 0)){ cur[b] = v; mejoradas++; } });
    if (!mejoradas){ alert("Fitxategiko markek ez dituzte ordenagailu honetakoak gainditzen. Ez da ezer aldatu."); return; }
    store.set(PAR_BEST_KEY, cur);
    alert("Fitxategikoekin eguneratutako markak: " + mejoradas + ".");
    renderParStart();
  };
  rd.onerror = function(){ alert("Ezin izan da fitxategia irakurri."); };
  rd.readAsText(file);
}

/* ---------- inicio ---------- */
function renderParStart(){
  const box = parBox(); if (!box) return;
  if (par.tick){ clearInterval(par.tick); par.tick = null; }
  const present = parBlocksPresent();
  if (!present.length){ box.innerHTML = '<p class="lead">Webgune honetan ez dago jolasteko hiztegirik.</p>'; return; }
  if (!present.includes(par.block)) par.block = present[0];
  const picks = present.map(b => '<button class="pbtn" data-pblock="' + b + '" aria-pressed="' + (b === par.block) + '">' + escPar(parGroupName(b)) + '</button>').join("");
  const best = parBestLoad(); const anyBest = present.some(b => best[b]);
  const bestItems = present.map(b => '<span class="par-best-item">' + escPar(parGroupShort(b)) + ' <b>' + (best[b] ? best[b] + ' puntu' : '—') + '</b></span>').join("");
  const bestPanel = '<div class="par-best">' +
    '<div class="par-best-top"><span class="par-best-h">🏅 Marka onenak</span>' +
      '<span class="par-best-io">' +
        (anyBest ? '<button class="btn2" id="parExport" title="Deskargatu zure marka onenak JSON fitxategi batean, gordetzeko edo beste ordenagailu batera eramateko">⬆️ Esportatu</button>' : '') +
        '<button class="btn2" id="parImport" title="Kargatu markak esportatutako JSON fitxategi batetik (hobeak badira bakarrik ordezkatzen dituzte zureak)">⬇️ Inportatu</button>' +
        (anyBest ? '<button class="btn2" id="parClear" title="Ezabatu nabigatzaile honetan gordetako marka onenak (ez die esportatutako fitxategiei eragiten)">🗑️ Ezabatu</button>' : '') +
      '</span>' +
      '<input type="file" id="parBestFile" accept="application/json,.json" style="display:none">' +
    '</div>' +
    '<div class="par-best-list">' + bestItems + '</div>' +
    '</div>';
  const hist = parHistLoad();
  const histPanel = hist.length ? (
    '<div class="par-hist">' +
      '<div class="par-hist-top"><span class="par-hist-h">📜 Azken txandak</span>' +
        '<span class="par-best-io">' +
          '<button class="btn2" id="parHistExport" title="Deskargatu txanden historia JSON fitxategi batean, gordetzeko edo beste ordenagailu batera eramateko">⬆️ Esportatu</button>' +
          '<button class="btn2" id="parHistImport" title="Kargatu txandak esportatutako JSON fitxategi batetik (ordenagailu honetakoei gehitzen zaizkie, ezabatu gabe)">⬇️ Inportatu</button>' +
          '<button class="btn2" id="parHistClear" title="Ezabatu nabigatzaile honetan gordetako txanden historia">🗑️ Ezabatu</button>' +
        '</span>' +
        '<input type="file" id="parHistFile" accept="application/json,.json" style="display:none"></div>' +
      '<div class="par-hist-list">' +
        hist.map(r => '<div class="par-hist-item"><span class="par-hist-badge">' + (r.emoji || "🧩") + '</span> ' +
          '<b>' + escPar((PAR_EPOCAS[r.block] || r.blockName || (r.block || "") + " blokea")) + '</b> · ' +
          '<span class="par-hist-score">' + (r.score || 0) + ' puntu</span> · ' +
          (r.pairs || PAR_N) + ' bikote · ' + (r.errors || 0) + ' akats' + ' · ' + (r.secs || 0) + ' s' +
          (r.record ? ' · 🎉 errekorra' : '') +
          '<span class="par-hist-date">' + escPar(r.date || "") + '</span></div>').join("") +
      '</div></div>'
  ) : '';
  box.innerHTML = '<div class="par-wrap">' +
    '<p class="howto"><span><b>' + PAR_HOWTO.como + '</b> ' + PAR_HOWTO.txt + '</span></p>' +
    '<div class="par-pick"><span class="flabel">' + (present.some(b => PAR_EPOCAS[b]) ? "Aroa" : "Gaia") + '</span>' + picks + '</div>' +
    '<button class="par-play" id="parPlay"><span>🧩</span><span><b>Jokatu</b> · lotu ' + PAR_N + ' termino beren definizioarekin</span></button>' +
    bestPanel + histPanel +
    '</div>';
  box.querySelectorAll("[data-pblock]").forEach(b => b.addEventListener("click", () => { par.block = b.dataset.pblock; renderParStart(); }));
  document.getElementById("parPlay").addEventListener("click", parStart);
  const pe = document.getElementById("parExport"); if (pe) pe.addEventListener("click", parExportBest);
  const pi = document.getElementById("parImport"), pf = document.getElementById("parBestFile");
  if (pi && pf){ pi.addEventListener("click", () => pf.click()); pf.addEventListener("change", () => { parImportBestFile(pf.files && pf.files[0]); pf.value = ""; }); }
  const pc = document.getElementById("parClear"); if (pc) pc.addEventListener("click", () => { if (confirm("Bikoteak jokoko zure marka onenak ezabatu nahi dituzu?")){ store.set(PAR_BEST_KEY, {}); renderParStart(); } });
  const ph = document.getElementById("parHistClear"); if (ph) ph.addEventListener("click", () => { if (confirm("Bikoteak jokoko txanden historia ezabatu nahi duzu?")){ store.set(PAR_HIST_KEY, []); renderParStart(); } });
  const he = document.getElementById("parHistExport"); if (he) he.addEventListener("click", parExportHist);
  const hi = document.getElementById("parHistImport"), hf = document.getElementById("parHistFile");
  if (hi && hf){ hi.addEventListener("click", () => hf.click()); hf.addEventListener("change", () => { parImportHistFile(hf.files && hf.files[0]); hf.value = ""; }); }
}

/* ---------- ronda ---------- */
function parStart(){
  const pool = parPoolOf(par.block);
  par.pairs = parShuffle(pool).slice(0, Math.min(PAR_N, pool.length));
  par.sel = null; par.matched = new Set(); par.errors = 0; par.score = 0; par.streak = 0; par.t0 = Date.now();
  renderParRound();
  if (par.tick) clearInterval(par.tick);
  par.tick = setInterval(parUpdateTime, 500);
}

function parElapsed(){ return Math.floor((Date.now() - par.t0) / 1000); }
function parUpdateTime(){ const el = document.getElementById("parTime"); if (el) el.textContent = parElapsed() + " s"; }

function renderParRound(){
  const box = parBox();
  const left = parShuffle(par.pairs.map((_, i) => i));   // orden de términos
  const right = parShuffle(par.pairs.map((_, i) => i));   // orden de definiciones
  const terms = left.map(i => '<button class="par-item par-term" data-side="t" data-pair="' + i + '">' + escPar(par.pairs[i].t) + '</button>').join("");
  const defs = right.map(i => '<button class="par-item par-def" data-side="d" data-pair="' + i + '">' + escPar(par.pairs[i].def) + '</button>').join("");
  box.innerHTML = '<div class="par-wrap">' +
    '<div class="par-hud">' +
      '<span class="stat">Bikoteak <b id="parDone">0</b> / ' + par.pairs.length + '</span>' +
      '<span class="stat">Akatsak <b id="parErr">0</b></span>' +
      '<span class="stat">⏱ <b id="parTime">0 s</b></span>' +
      '<span class="par-score" id="parScore" role="status" aria-live="polite">0 puntu</span>' +
    '</div>' +
    '<div class="par-board">' +
      '<div><div class="par-col-h">Terminoa</div><div class="par-terms">' + terms + '</div></div>' +
      '<div><div class="par-col-h">Definizioa</div><div class="par-defs">' + defs + '</div></div>' +
    '</div></div>';
  box.querySelectorAll(".par-item").forEach(el => el.addEventListener("click", () => parClick(el)));
}

function parClick(el){
  if (el.disabled || el.classList.contains("matched")) return;
  const side = el.dataset.side, pair = +el.dataset.pair;
  if (!par.sel){ par.sel = { el, side, pair }; el.classList.add("sel"); return; }
  if (par.sel.el === el){ el.classList.remove("sel"); par.sel = null; return; }   // deseleccionar
  if (par.sel.side === side){ par.sel.el.classList.remove("sel"); par.sel = { el, side, pair }; el.classList.add("sel"); return; } // cambiar de misma columna

  // hay uno de cada columna: comprobar
  const a = par.sel; a.el.classList.remove("sel");
  if (a.pair === pair){
    // acierto
    par.streak++; const gain = 100 + Math.min(par.streak - 1, 5) * 20;
    par.score += gain; par.matched.add(pair);
    [a.el, el].forEach(x => { x.classList.add("matched", "pop"); x.disabled = true; setTimeout(() => x.classList.remove("pop"), 280); });
    document.getElementById("parDone").textContent = par.matched.size;
    document.getElementById("parScore").textContent = par.score + " puntu";
    par.sel = null;
    if (par.matched.size === par.pairs.length) setTimeout(renderParResult, 420);
  } else {
    // fallo
    par.errors++; par.streak = 0;
    document.getElementById("parErr").textContent = par.errors;
    [a.el, el].forEach(x => { x.classList.add("wrong"); setTimeout(() => x.classList.remove("wrong"), 320); });
    par.sel = null;
  }
}

/* ---------- resultado ---------- */
function parRank(errors){
  if (errors === 0) return ["🏆", "Bikain, akatsik gabe!"];
  if (errors <= 2)  return ["🎓", "Oso ondo"];
  if (errors <= 5)  return ["🌱", "Ondo, jarraitu horrela"];
  return ["📚", "Hiztegia errepasatzeko garaia"];
}

function renderParResult(){
  if (par.tick){ clearInterval(par.tick); par.tick = null; }
  const secs = parElapsed();
  const timeBonus = Math.max(0, 120 - secs) * 2;
  par.score += timeBonus;
  const [emoji, rank] = parRank(par.errors);
  const key = "aula-parejas-best";
  const bestMap = store.get(key, {}); const prev = bestMap[par.block] || 0;
  const record = par.score > prev; if (record){ bestMap[par.block] = par.score; store.set(key, bestMap); }
  parHistPush({ block: par.block, blockName: parGroupName(par.block), emoji: emoji, rank: rank, score: par.score, errors: par.errors, secs: secs, pairs: par.pairs.length, record: record, date: parNowStr(), ts: Date.now() });
  parBox().innerHTML = '<div class="par-wrap"><div class="par-result">' +
    '<div class="par-badge">' + emoji + '</div>' +
    '<div class="par-rank">' + rank + '</div>' +
    '<div class="par-final">' + par.score + '</div>' +
    '<p class="par-stats">' + par.pairs.length + ' bikote · ' + par.errors + ' akats' + ' · ' + secs + ' s' +
      ' · ' + (record ? 'marka berria! 🎉' : 'markarik onena: ' + Math.max(prev, par.score) + ' puntu') + '</p>' +
    '<div class="par-actions"><button class="btn2 primary" id="parAgain">Beste txanda bat</button>' +
      '<button class="btn2" id="parHome">Aldatu blokea</button></div>' +
    '</div></div>';
  document.getElementById("parAgain").addEventListener("click", parStart);
  document.getElementById("parHome").addEventListener("click", renderParStart);
}

/* ---------- init ---------- */
function initPar(){ if (typeof DICCIONARIO === "undefined") return; renderParStart(); }
document.addEventListener("DOMContentLoaded", initPar);
(function(){ const nav = document.getElementById("tabs"); if (nav) nav.addEventListener("click", e => {
  const b = e.target.closest("button"); if (b && b.dataset.view === "parejas") renderParStart();
}); })();
