/* IDX Lite Pro: layar kerja multi-panel bergaya terminal, di atas core.js.
   Tiap panel punya baris perintah sendiri. Kode fungsi singkat (GP, DES, FA, WEI, ...) diterjemahkan ke perintah core.js;
   perintah biasa (broker BBCA, bandar screen, ...) tetap bisa dipakai. Panel bertanda link [A] ikut berganti saham
   setiap kali sebuah kode saham diklik di panel mana pun. */
"use strict";
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const invalidate = () => store.clear();

/* ---------- kode fungsi ---------- */
const SEC_FN = {   // fungsi per saham: KODE <FUNGSI>
  GP: ["gp", "Grafik harga penuh"], TA: ["technical", "Indikator teknikal & sinyal"], DES: ["brief", "Deskripsi & ringkasan"], Q: ["quote", "Kuotasi singkat"],
  FA: ["fundamental", "Analisis fundamental"], ANR: ["analyst", "Rekomendasi & target analis"], HP: ["history", "Riwayat harga"],
  OWN: ["ownership", "Pemegang saham KSEI"], BRK: ["broker", "Broker summary"], FF: ["foreign", "Foreign flow saham"],
  BDR: ["bandar", "Bandarmology"], CN: ["stocknews", "Berita & tema saham"],
};
const MKT_FN = {   // fungsi pasar
  HOME: ["dashboard", "Ringkasan pasar"], IMAP: ["map", "Peta pasar per sektor"], WEI: ["indices", "Semua indeks & sektor"],
  MOV: ["market", "Penggerak pasar"], FFL: ["foreign", "Foreign flow pasar"], "FFL5": ["foreign --hari 5", "Foreign 5 hari"],
  "FFL20": ["foreign --hari 20", "Foreign 20 hari"], BRKR: ["brokers", "Ranking broker"], BAND: ["bandar screen", "Layar bandar"],
  TOP: ["news tema", "Tema berita & dampak sektor"], N: ["news terbaru", "Berita terbaru"], TTB: ["buy", "Time to buy"],
  ECO: ["macro", "Makro, yield, CDS, komoditas"], DVD: ["dividends", "Kalender dividen"], EQS: ["screen", "Screener"],
  HSC: ["hsc", "Saham HSC"], CALC: ["calc", "Kalkulator saham & margin"], AI: ["ai", "Laporan AI"],
};
const ALIAS = { MAP: "IMAP", HEAT: "IMAP", IDX: "WEI", SECT: "WEI", MOST: "MOV", NEWS: "N", BUY: "TTB", MAC: "ECO", WB: "ECO", SCR: "EQS", DIV: "DVD", BRIEF: "HOME" };
const CMD2FN = Object.fromEntries(Object.entries(SEC_FN).map(([k, [c]]) => [c, k]));

function translate(line) {
  const raw = line.trim().replace(/<\s*equity\s*>|\bequity\b|\.JK\b/gi, " ").replace(/\s+/g, " ").trim();
  if (!raw) return null;
  const t = raw.split(" ");
  const up = t.map((x) => x.toUpperCase());
  const fnKey = (k) => ALIAS[k] || k;
  if (up.length === 1 && MKT_FN[fnKey(up[0])]) return { cmd: MKT_FN[fnKey(up[0])][0], label: fnKey(up[0]) };
  if (up[0] === "HELP" || up[0] === "?") return { cmd: "__help", label: "HELP" };
  if (SYMBOLS.includes(up[0])) {
    const f = up[1] ? fnKey(up[1]) : "GP";
    if (SEC_FN[f]) return { cmd: `${SEC_FN[f][0]} ${up[0]} ${t.slice(2).join(" ")}`.trim(), label: `${up[0]} ${f}`, sym: up[0], fn: f };
    if (!up[1]) return { cmd: `gp ${up[0]}`, label: `${up[0]} GP`, sym: up[0], fn: "GP" };
  }
  if (up.length >= 2 && SEC_FN[fnKey(up[0])] && SYMBOLS.includes(up[1])) {   // urutan terbalik: GP BBCA
    const f = fnKey(up[0]);
    return { cmd: `${SEC_FN[f][0]} ${up[1]}`, label: `${up[1]} ${f}`, sym: up[1], fn: f };
  }
  // perintah core.js apa adanya
  const sym = SYMBOLS.includes(up[1]) ? up[1] : null;
  return { cmd: raw, label: raw.toUpperCase(), sym, fn: sym ? CMD2FN[t[0].toLowerCase()] : null };
}

function helpHtml() {
  const row = ([k, [, d]]) => `<tr><td class="fk">${esc(k)}</td><td>${esc(d)}</td></tr>`;
  return `<div class="phelp">
    <div><h3>Fungsi saham · <span class="muted">KODE FUNGSI ⏎, mis. BBCA GP</span></h3><table>${Object.entries(SEC_FN).map(row).join("")}</table></div>
    <div><h3>Fungsi pasar · <span class="muted">FUNGSI ⏎</span></h3><table>${Object.entries(MKT_FN).map(row).join("")}</table></div>
    <div><h3>Kendali</h3><table>
      <tr><td class="fk">Ctrl+1…6</td><td>Pindah ke panel 1–6</td></tr>
      <tr><td class="fk">\`</td><td>Ke baris perintah panel aktif</td></tr>
      <tr><td class="fk">Ctrl+↑ / ↓</td><td>Riwayat perintah panel</td></tr>
      <tr><td class="fk">Esc</td><td>Kosongkan baris / keluar dari panel penuh</td></tr>
      <tr><td class="fk">Alt+Enter</td><td>Panel aktif penuh layar / kembali</td></tr>
      <tr><td class="fk">⛓ A</td><td>Panel tertaut: ikut berganti saham saat kode diklik di panel mana pun</td></tr>
    </table><p class="muted">Perintah biasa juga bisa: <code>broker BBCA --days 5</code>, <code>bandar screen --preset akumulasi</code>, <code>screen rsi&lt;30 pe&lt;10</code>. Ketik <code>help</code> untuk daftar lengkap.</p></div>
  </div>`;
}


/* ---------- GP: grafik harga penuh panel (candle, SMA20/50, volume, RSI) ---------- */
def("gp", "gp BBCA", "Grafik harga penuh: candle, SMA20/50, volume, RSI 14, dengan data OHLC di bawah kursor.", async (a, body) => {
  const sym = symArg(a);
  const s = await stock(sym);
  const rows = await prices(sym);
  need(rows && rows.length > 30, `Riwayat harga ${sym} belum cukup.`);
  need(chartReady(), "Pustaka grafik gagal dimuat.");
  const ind = indicators(rows);
  body.innerHTML = `<div class="gp">
    <div class="gp-h"><b>${esc(sym)}</b> <span class="gp-ohlc"></span>
      <span class="gp-r">${["1B", "3B", "6B", "1T", "MAX"].map((r, i) => `<button data-r="${r}" aria-pressed="${i === 3}">${r}</button>`).join("")}</span></div>
    <div class="gp-main"></div><div class="gp-sub"></div></div>`;
  const opt = (el) => LightweightCharts.createChart(el, {
    autoSize: true, layout: { background: { color: "#000" }, textColor: "#8c8577", fontFamily: "IBM Plex Mono, monospace", fontSize: 11 },
    grid: { vertLines: { color: "#141310" }, horzLines: { color: "#141310" } },
    rightPriceScale: { borderColor: "#2a2620" }, timeScale: { borderColor: "#2a2620" },
    crosshair: { mode: 0, vertLine: { color: "#ffa028", labelBackgroundColor: "#ffa028" }, horzLine: { color: "#ffa028", labelBackgroundColor: "#ffa028" } },
    localization: { locale: "id-ID", priceFormatter: (p) => nf(p, Math.abs(p) < 10 ? 2 : 0) },
  });
  const main = opt($(".gp-main", body)), sub = opt($(".gp-sub", body));
  const up = css("--up"), dn = css("--down");
  const cs = main.addCandlestickSeries({ upColor: up, downColor: dn, wickUpColor: up, wickDownColor: dn, borderVisible: false });
  cs.setData(rows.map((r) => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] })));
  const ln = (ch, color, w = 1) => ch.addLineSeries({ color, lineWidth: w, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
  ln(main, "#5fa8ff").setData(lineData(ind.t, ind.s20));
  ln(main, "#ffa028").setData(lineData(ind.t, ind.s50));
  const vol = main.addHistogramSeries({ priceScaleId: "vol", priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false });
  main.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
  vol.setData(rows.map((r) => ({ time: r[0], value: r[5], color: r[4] >= r[1] ? "rgba(34,214,122,.35)" : "rgba(255,75,66,.35)" })));
  const rs = ln(sub, "#c9a0ff", 1.5);
  rs.setData(lineData(ind.t, ind.rsi));
  [30, 70].forEach((price) => rs.createPriceLine({ price, color: "#3a3226", lineStyle: 2, lineWidth: 1, axisLabelVisible: true }));
  // kedua grafik bergerak bersama
  let syncing = false;
  const link = (x, y) => x.timeScale().subscribeVisibleLogicalRangeChange((r) => { if (syncing || !r) return; syncing = true; y.timeScale().setVisibleLogicalRange(r); syncing = false; });
  link(main, sub); link(sub, main);
  const byT = Object.fromEntries(rows.map((r, i) => [r[0], i]));
  const ohlc = $(".gp-ohlc", body);
  const show = (i) => {
    const r = rows[i], p = rows[i - 1]?.[4], ch = p ? (r[4] / p - 1) * 100 : null;
    ohlc.innerHTML = `${esc(r[0])} <i>O</i>${nf(r[1])} <i>H</i>${nf(r[2])} <i>L</i>${nf(r[3])} <i>C</i>${nf(r[4])} <span class="${cls(ch)}">${pct(ch)}</span> <i>V</i>${big(r[5])} <i>RSI</i>${nf(ind.rsi[i], 1)}`;
  };
  show(rows.length - 1);
  main.subscribeCrosshairMove((pm) => show(pm.time && byT[pm.time] != null ? byT[pm.time] : rows.length - 1));
  const setRange = (r) => {
    const n = { "1B": 22, "3B": 66, "6B": 130, "1T": 250, MAX: rows.length }[r];
    main.timeScale().setVisibleLogicalRange({ from: rows.length - n, to: rows.length + 2 });
  };
  setRange("1T");
  $(".gp-r", body).addEventListener("click", (e) => {
    const b = e.target.closest("[data-r]"); if (!b) return;
    $$(".gp-r button", body).forEach((x) => x.setAttribute("aria-pressed", x === b)); setRange(b.dataset.r);
  });
}, []);

/* ---------- layar kerja ---------- */
const WS_KEY = "idxlite.pro.ws";
const DEFAULT_WS = { layout: "6", panes: [
  { line: "IMAP", link: false }, { line: "WEI", link: false }, { line: "FFL", link: false },
  { line: "BBCA GP", link: true }, { line: "BBCA DES", link: true }, { line: "TOP", link: false },
] };
const loadWs = () => { try { const w = JSON.parse(localStorage.getItem(WS_KEY)); if (w?.panes?.length === 6) return w; } catch (e) { /* kosong */ } return structuredClone(DEFAULT_WS); };
const saveWs = () => { try { localStorage.setItem(WS_KEY, JSON.stringify(WS)); } catch (e) { /* mode privat */ } };
let WS = loadWs(), ACTIVE = 0;
const grid = $("#grid");

function paneEl(i) { return grid.children[i]; }
function buildPanes() {
  grid.innerHTML = WS.panes.map((p, i) => `
    <section class="pp" data-i="${i}" tabindex="-1" aria-label="Panel ${i + 1}">
      <header class="pph">
        <span class="ppn">${i + 1}</span>
        <form class="ppf" autocomplete="off"><input class="ppi" spellcheck="false" autocapitalize="characters" enterkeyhint="go"
          aria-label="Perintah panel ${i + 1}" placeholder="KODE FUNGSI · HELP"><datalist></datalist></form>
        <span class="ppt" aria-live="polite"></span>
        <button class="pplink" title="Tautkan panel: ikut berganti saham" aria-pressed="${!!p.link}">⛓ A</button>
        <button class="ppmax" title="Penuh layar (Alt+Enter)">⤢</button>
        <button class="pprel" title="Muat ulang">↻</button>
      </header>
      <div class="ppb"></div>
    </section>`).join("");
  grid.dataset.layout = WS.layout;
  $$(".playout [data-layout]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.layout === WS.layout));
}
const HIST = WS.panes.map(() => []);

async function runIn(i, line, { record = true } = {}) {
  const pane = paneEl(i), body = $(".ppb", pane), title = $(".ppt", pane), inp = $(".ppi", pane);
  const tr = translate(line);
  if (!tr) return;
  WS.panes[i].line = tr.label === "HELP" ? "HELP" : (tr.sym && tr.fn ? `${tr.sym} ${tr.fn}` : line.trim());
  WS.panes[i].sym = tr.sym || null;
  WS.panes[i].fn = tr.fn || null;
  saveWs();
  if (record) HIST[i].unshift(line.trim());
  inp.value = "";
  inp.placeholder = WS.panes[i].line;
  title.textContent = tr.label + (tr.sym && NAMES[tr.sym] ? ` · ${NAMES[tr.sym]}` : "");
  body.innerHTML = `<p class="muted">Memuat ${esc(tr.label)}…</p>`;
  const t0 = performance.now();
  try {
    if (tr.cmd === "__help") { body.innerHTML = helpHtml(); return; }
    const [cmd, rest] = resolve(tokenize(tr.cmd));
    need(cmd, `Fungsi "${line.trim()}" tidak dikenal. Ketik HELP.`);
    const args = parseArgs(rest);
    const out = await cmd.fn(args, body, pane);
    if (typeof out === "string") body.innerHTML = out;
    if (tr.sym && FLAG_CMDS().has(cmd) && HSC_SET.has(tr.sym)) body.insertAdjacentHTML("afterbegin", hscFlag(tr.sym));
  } catch (e) {
    body.innerHTML = `<p class="err">${esc(e instanceof UserError ? e.message : "Gagal: " + e.message)}</p>`;
    if (!(e instanceof UserError)) console.error(e);
  }
  pane.dataset.ms = Math.round(performance.now() - t0);
}

function focusPane(i, toInput = false) {
  ACTIVE = Math.max(0, Math.min(WS.panes.length - 1, i));
  $$(".pp").forEach((p, j) => p.classList.toggle("on", j === ACTIVE));
  if (toInput) $(".ppi", paneEl(ACTIVE)).focus();
}

/* kode saham diklik di mana pun -> panel tertaut berganti saham (fungsinya tetap); tanpa panel tertaut -> panel aktif */
function openSymbol(sym, fromPane, fn) {
  const linked = WS.panes.map((p, i) => (p.link ? i : -1)).filter((i) => i >= 0);
  if (!linked.length) return runIn(fromPane, `${sym} ${fn || "GP"}`);
  for (const i of linked) runIn(i, `${sym} ${WS.panes[i].fn || fn || "GP"}`, { record: false });
}
const TAB_FN = { brief: "DES", ringkasan: "DES", teknikal: "GP", technical: "GP", fundamental: "FA", analis: "ANR", analyst: "ANR",
  kepemilikan: "OWN", ownership: "OWN", broker: "BRK", foreign: "FF", bandar: "BDR", berita: "CN" };

grid.addEventListener("submit", (e) => {
  e.preventDefault();
  const pane = e.target.closest(".pp"), i = +pane.dataset.i, v = $(".ppi", pane).value;
  focusPane(i);
  if (v.trim()) runIn(i, v);
});
grid.addEventListener("focusin", (e) => { const p = e.target.closest(".pp"); if (p) focusPane(+p.dataset.i); });
grid.addEventListener("click", (e) => {
  const pane = e.target.closest(".pp");
  if (!pane) return;
  const i = +pane.dataset.i;
  focusPane(i);
  if (e.target.closest(".pplink")) {
    WS.panes[i].link = !WS.panes[i].link; saveWs();
    e.target.closest(".pplink").setAttribute("aria-pressed", WS.panes[i].link);
    return;
  }
  if (e.target.closest(".ppmax")) { pane.classList.toggle("max"); grid.classList.toggle("hasmax", !!$(".pp.max")); return; }
  if (e.target.closest(".pprel")) { invalidate(); runIn(i, WS.panes[i].line, { record: false }); return; }
  const go = e.target.closest("[data-go]");
  if (go) {
    e.preventDefault();
    const m = go.dataset.go.match(/^#\/s\/([A-Z0-9]+)(?:\/(\w+))?/);
    if (m) return openSymbol(m[1], i, TAB_FN[m[2]] || null);
    const pg = go.dataset.go.replace(/^#\//, "");
    const back = { "": "HOME", foreign: "FFL", broker: "BRKR", bandar: "BAND", berita: "TOP", beli: "TTB", makro: "ECO", indeks: "WEI", peta: "IMAP", dividen: "DVD", hsc: "HSC", ai: "AI", screener: "EQS", kalkulator: "CALC" }[pg];
    if (back) return runIn(i, back);
  }
  const s = e.target.closest("a.sym");
  if (s) {
    e.preventDefault();
    const code = (s.dataset.cmd || s.textContent).trim().split(/\s+/).map((x) => x.toUpperCase()).find((x) => SYMBOLS.includes(x));
    if (code) return openSymbol(code, i, null);
  }
  const c = e.target.closest("[data-cmd]");
  if (c) { e.preventDefault(); return runIn(i, c.dataset.cmd); }
});
grid.addEventListener("keydown", (e) => {
  const inp = e.target.closest?.(".ppi");
  if (!inp) return;
  const i = +inp.closest(".pp").dataset.i;
  if (e.ctrlKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    const h = HIST[i]; if (!h.length) return;
    inp._h = Math.max(-1, Math.min(h.length - 1, (inp._h ?? -1) + (e.key === "ArrowUp" ? 1 : -1)));
    inp.value = inp._h < 0 ? "" : h[inp._h];
  } else if (e.key === "Escape") {
    if (inp.value) inp.value = ""; else { inp.blur(); $(".pp.max")?.classList.remove("max"); grid.classList.remove("hasmax"); }
  }
});
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && /^[1-6]$/.test(e.key)) { e.preventDefault(); focusPane(+e.key - 1, true); }
  else if (e.altKey && e.key === "Enter") { e.preventDefault(); const p = paneEl(ACTIVE); p.classList.toggle("max"); grid.classList.toggle("hasmax", !!$(".pp.max")); }
  else if (e.key === "`" && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); focusPane(ACTIVE, true); }
  else if (e.key === "Escape" && $(".pp.max") && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { $(".pp.max").classList.remove("max"); grid.classList.remove("hasmax"); }
});
$(".playout").addEventListener("click", (e) => {
  const b = e.target.closest("[data-layout]");
  if (b) { WS.layout = b.dataset.layout; saveWs(); grid.dataset.layout = WS.layout; $$(".playout [data-layout]").forEach((x) => x.setAttribute("aria-pressed", x === b)); return; }
  if (e.target.closest("[data-reset]")) { WS = structuredClone(DEFAULT_WS); saveWs(); start(); }
});

/* tombol fungsi di bawah: dijalankan di panel aktif */
const KEYS = [["HELP", "Bantuan"], ["HOME", "Ringkasan"], ["IMAP", "Peta"], ["WEI", "Indeks"], ["MOV", "Penggerak"], ["FFL", "Asing"],
  ["BRKR", "Broker"], ["BAND", "Bandar"], ["TTB", "Time to buy"], ["TOP", "Tema"], ["N", "Berita"], ["ECO", "Makro"], ["DVD", "Dividen"], ["AI", "Laporan AI"]];
$("#keys").innerHTML = KEYS.map(([k, l]) => `<button data-key="${k}" title="${esc(l)}"><b>${k}</b><span>${esc(l)}</span></button>`).join("");
$("#keys").addEventListener("click", (e) => { const b = e.target.closest("[data-key]"); if (b) runIn(ACTIVE, b.dataset.key); });

/* ---------- status bursa & jam ---------- */
function session(now) {
  const wib = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
  const d = wib.getDay(), m = wib.getHours() * 60 + wib.getMinutes(), fri = d === 5;
  if (d === 0 || d === 6) return ["TUTUP", "off"];
  const S = [[8 * 60 + 45, 9 * 60, "PRA-PEMBUKAAN", "pre"], [9 * 60, fri ? 11 * 60 + 30 : 12 * 60, "SESI 1", "live"],
    [fri ? 11 * 60 + 30 : 12 * 60, fri ? 14 * 60 : 13 * 60 + 30, "ISTIRAHAT", "pre"], [fri ? 14 * 60 : 13 * 60 + 30, 15 * 60 + 50, "SESI 2", "live"],
    [15 * 60 + 50, 16 * 60 + 1, "PRA-PENUTUPAN", "pre"], [16 * 60 + 1, 16 * 60 + 16, "PASCA-PENUTUPAN", "pre"]];
  for (const [a, b, l, c] of S) if (m >= a && m < b) return [l, c];
  return ["TUTUP", "off"];
}
let FRESH = "";
async function loadFresh() {
  const parts = await freshParts();
  FRESH = parts.map(([l, d, ok, why]) => `<b class="${ok ? "fok" : "fbad"}" title="${esc(why || (ok ? "terbaru" : "tertinggal"))}">${esc(l.toUpperCase())} ${d ? esc(d.slice(8, 10) + "/" + d.slice(5, 7)) : "–"}</b>`).join("");
}
function tickClock() {
  const now = new Date();
  const [st, cls] = session(now);
  const t = now.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const d = now.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", weekday: "short", day: "2-digit", month: "short" });
  $("#pstat").innerHTML = `<span class="ps-${cls}">● BEI ${st}</span><span>${esc(d)} ${t} WIB</span><span class="pfresh">${FRESH}</span>`;
}

/* ---------- pita harga ---------- */
async function buildTape() {
  const [m, ix, q, s] = await Promise.all([getJSON("data.json", true), getJSON("idx/indices.json", true), getJSON("tv/quotes.json", true), summary().catch(() => null)]);
  const it = [];
  const add = (l, v, c, d = 2) => isNum(v) && it.push(`<span><i>${esc(l)}</i> ${nf(v, d)} <em class="${cls(c)}">${isNum(c) ? (c > 0 ? "▲" : c < 0 ? "▼" : "") + nf(Math.abs(c), 2) + "%" : ""}</em></span>`);
  if (m?.ihsg) add("IHSG", m.ihsg.value, m.ihsg.change_pct);
  for (const code of ["LQ45", "IDX30", "IDX80", "IDXHIDIV20", "JII"]) { const x = ix?.indices?.find((r) => r.code === code); if (x) add(code, x.close, x.chg); }
  if (m?.usdidr) add("USD/IDR", m.usdidr.value, m.usdidr.change_pct, 0);
  for (const k of ["coal", "cpo", "nickel", "gold", "brent", "wti", "id10y", "us10y", "dxy"]) { const x = q?.quotes?.[k]; if (x) add(x.label.replace(/ \(.*\)/, "").toUpperCase(), x.value, x.chg_pct, x.value < 20 ? 2 : 0); }
  for (const x of (ix?.indices || []).filter((r) => IDX_SECTORS[r.code])) add(IDX_SECTORS[x.code].toUpperCase(), x.close, x.chg);
  if (s) {
    const last = s.stocks.reduce((a, x) => (x.date > a ? x.date : a), "");
    for (const x of s.stocks.filter((x) => x.date === last).sort((a, b) => (b.value || 0) - (a.value || 0)).slice(0, 20)) add(x.symbol, x.price, x.change_pct, 0);
  }
  const html = it.join("");
  $("#tape").innerHTML = html + html;   // dua kali supaya berputar mulus
}

/* ---------- mulai ---------- */
async function start() {
  buildPanes();
  focusPane(0);
  await Promise.all(WS.panes.map((p, i) => runIn(i, p.line, { record: false })));
}
(async () => {
  await loadUniverse();
  const tvs = await getJSON("tv/stocks.json", true);       // nama emiten untuk judul panel
  for (const [k, v] of Object.entries(tvs?.stocks || {})) if (v.name && !NAMES[k]) NAMES[k] = v.name;
  tickClock(); setInterval(tickClock, 1000);
  await loadFresh().catch(() => {});
  setInterval(() => { invalidate(); buildTape().catch(() => {}); loadFresh().catch(() => {}); }, 5 * 60 * 1000);   // segarkan tiap 5 menit
  buildTape().catch(() => {});
  await start();
})();
