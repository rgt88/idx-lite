/* IDX Lite: kalkulator saham dan margin. Semua hitungan di peramban; isian disimpan di perangkat ini saja.
   Dipakai app.js, pro.js dan terminal.js lewat perintah `calc`.

   Margin (Panin Sekuritas, pans.co.id/margin-trading):
     Trading Limit = HC Stock Value + 2 x Cash         (Cash minus = utang margin)
     Rasio         = utang / HC Stock Value            (Trading Limit 0 <=> rasio 50%)
     <= 50% aman · 50-65% margin call · > 65% force sell di T+4 · >= 75% force sell tanpa pemberitahuan */
"use strict";

const RASIO = { aman: 0.5, tenggat: 0.65, langsung: 0.75 };

/* ---------- rumus (murni, tanpa tampilan) ---------- */
const Kalk = {
  limit: (hc, cash) => hc + 2 * cash,
  rasio: (hc, cash) => (cash >= 0 ? 0 : hc > 0 ? -cash / hc : Infinity),
  /* nilai beli terbesar supaya rasio sesudah beli tetap <= 50%: hc + B(1-h) + 2(cash - B(1+fee)) = 0 */
  beliAman: (tl, h, fee) => Math.max(0, tl / (1 + h + 2 * fee)),
  /* nilai jual supaya trading limit kembali 0; tiap Rp1 yang dijual menambah limit 2(1-fee) - (1-h) */
  jualPulih: (tl, h, fee) => (tl >= 0 ? 0 : -tl / (1 + h - 2 * fee)),
  topup: (tl) => (tl >= 0 ? 0 : -tl / 2),
  /* turunnya nilai saham (pecahan) sampai rasio menyentuh r */
  turunKe: (hc, cash, r) => (cash >= 0 || hc <= 0 ? null : 1 + cash / (r * hc)),
  sesudahBeli: (hc, cash, b, h, fee) => Kalk.rasio(hc + b * (1 - h), cash - b * (1 + fee)),
  untung(lot, beli, jual, fb, fs) {
    const modal = lot * 100 * beli * (1 + fb), hasil = lot * 100 * jual * (1 - fs);
    return { modal, hasil, laba: hasil - modal, persen: (hasil / modal - 1) * 100, bep: (beli * (1 + fb)) / (1 - fs) };
  },
  rata: (l1, p1, l2, p2) => (l1 * p1 + l2 * p2) / (l1 + l2),
  lotTarget: (l1, p1, p2, t) => (t > p2 && t < p1 ? Math.ceil((l1 * (p1 - t)) / (t - p2)) : null),
};

/* ---------- angka gaya Indonesia ---------- */
function uang(t) {   // "Rp1.250.000", "-1,250,000", "1250" -> angka
  const s = String(t ?? "").trim(), d = s.replace(/[^\d.,]/g, "");
  if (!/\d/.test(d)) return null;
  const neg = /^[^\d]*[-−–(]/.test(s);
  const n = /^\d{1,3}([.,]\d{3})+$/.test(d) ? d.replace(/[.,]/g, "") : d.includes(",") ? d.replace(/\./g, "").replace(",", ".") : d;
  const v = parseFloat(n);
  return isFinite(v) ? (neg ? -v : v) : null;
}
const persen = (t) => { const v = parseFloat(String(t ?? "").replace(",", ".")); return isFinite(v) ? v : null; };
const rp = (v) => (isNum(v) ? (v < 0 ? "-" : "") + "Rp" + nf(Math.abs(Math.round(v))) : "–");
const ps = (v, d = 1) => (v === Infinity ? "tak terhingga" : isNum(v) ? nf(v * 100, d) + "%" : "–");

/* ---------- simpanan di perangkat ---------- */
const KKEY = "idxlite.kalkulator";
let K = { cash: "", hc: "", pos: [], hair: {}, fb: "0,15", fs: "0,25", beli: {}, u: {}, a: {}, l: {} };
try { K = { ...K, ...JSON.parse(localStorage.getItem(KKEY) || "{}") }; } catch (e) { /* mode privat */ }
const ksave = () => { try { localStorage.setItem(KKEY, JSON.stringify(K)); } catch (e) { /* mode privat */ } };

/* haircut bawaan (%) dan alasannya; isian sendiri selalu menang */
function haircut(sym, HC) {
  if (isNum(K.hair[sym])) return [K.hair[sym], "isianmu"];
  if (HSC_SET.has(sym)) return [100, "saham HSC, cek POST"];
  if (HC?.margin_out?.includes(sym)) return [100, `keluar daftar margin ${HC.margin_period}`];
  if (isNum(HC?.haircut?.[sym])) return [HC.haircut[sym], `acuan ${HC.source_name}`];
  if (HC?.margin_in?.includes(sym)) return [100, "baru masuk daftar margin, isi haircut dari POST"];
  return [100, HC ? "tidak ada di daftar acuan" : "daftar haircut gagal dimuat"];
}

const KSTYLE = `<style>
.kalk h3 { margin: 22px 0 10px; } .kalk .field small { display: block; margin-top: 4px; font-size: 11.5px; color: var(--muted); }
.kalk .kf { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px 16px; margin: 14px 0; align-items: start; }
.kalk .field label { display: block; font-size: 12.5px; color: var(--muted); margin-bottom: 4px; }
.kalk input, .kalk textarea { width: 100%; box-sizing: border-box; padding: 9px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--fg); font: inherit; font-variant-numeric: tabular-nums; }
.kalk td input { width: 74px; padding: 5px 7px; text-align: right; }
.kalk .big { font-size: 26px; font-weight: 800; font-variant-numeric: tabular-nums; margin: 2px 0; }
.kalk .hasil { border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; margin: 12px 0; }
.kalk .kv { grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr)); } .kalk .st { font-weight: 700; } .kalk details { margin: 10px 0; } .kalk summary { cursor: pointer; }
</style>`;
const KTAB = [["margin", "Margin"], ["untung", "Untung / rugi"], ["average", "Average"], ["lot", "Lot dari modal"]];
const fld = (id, label, val, hint = "", extra = "") => `<div class="field"><label for="k-${id}">${label}</label><input id="k-${id}" data-k="${id}" value="${esc(val ?? "")}" autocomplete="off" ${extra}>${hint ? `<small>${hint}</small>` : ""}</div>`;
const NUMK = 'inputmode="decimal"', KODE = 'list="k-kode" maxlength="6" autocapitalize="characters" placeholder="mis. BBCA"';

def("calc", "calc [margin|untung|average|lot]", "Kalkulator: trading limit dan maksimal beli margin, untung/rugi setelah fee, average, dan jumlah lot dari modal.", async (a, body) => {
  const tab = KTAB.some((t) => t[0] === a.pos[0]) ? a.pos[0] : "margin";
  const HC = await getJSON("haircut.json", true);
  let PX = {};
  try { PX = Object.fromEntries((await summary()).stocks.map((s) => [s.symbol, s])); } catch (e) { /* harga diisi sendiri */ }
  body.innerHTML = `${KSTYLE}<div class="kalk"><div class="seg wrap" role="group" aria-label="Jenis kalkulator">${KTAB.map(([id, l]) =>
    `<button data-cmd="calc ${id}" aria-pressed="${id === tab}">${l}</button>`).join("")}</div>
    <datalist id="k-kode">${SYMBOLS.map((s) => `<option value="${esc(s)}">`).join("")}</datalist><div data-isi></div></div>`;
  ({ margin: kMargin, untung: kUntung, average: kAverage, lot: kLot })[tab]($("[data-isi]", body), PX, HC);
}, ["kalkulator", "margin"]);

/* pasang isian: simpan ke objek `o`, lalu hitung ulang */
function kBind(el, o, hitung, uangKeys = []) {
  el.addEventListener("input", (e) => { const k = e.target.dataset.k; if (!k) return; o[k] = e.target.value; ksave(); hitung(k); });
  el.addEventListener("focusout", (e) => { const k = e.target.dataset.k; if (!uangKeys.includes(k)) return; const v = uang(e.target.value); if (v != null) { e.target.value = o[k] = nf(v, Number.isInteger(v) ? 0 : 2); ksave(); } });
}
const fee = () => [(persen(K.fb) || 0) / 100, (persen(K.fs) || 0) / 100];
const kodeOf = (t) => String(t || "").trim().toUpperCase().replace(/\.JK$/, "");

/* ---------- margin ---------- */
function kMargin(el, PX, HC) {
  el.innerHTML = `
    <div class="kf">
      ${fld("cash", "Cash (Rp)", K.cash, "Pakai tanda minus kalau sedang berutang, mis. -50.000.000")}
      ${fld("hc", "HC Stock Value (Rp)", K.hc, "Salin dari POST. Kosongkan untuk dihitung dari portofolio di bawah.", NUMK)}
    </div>
    <div class="hasil" data-limit aria-live="polite"></div>
    <h3>Portofolio (opsional)</h3>
    <form class="kf" data-tambah>${fld("ps", "Kode saham", "", "", KODE)}${fld("pl", "Lot", "", "", NUMK)}<div class="field"><label>&nbsp;</label><button class="primary btn">Tambah</button></div></form>
    <div data-pos></div>
    <h3>Maksimal beli margin</h3>
    <div class="kf">
      ${fld("bs", "Saham yang mau dibeli", K.beli.bs, "", KODE)}
      ${fld("bp", "Harga beli (Rp)", K.beli.bp, "Kosong = harga terakhir", NUMK)}
      ${fld("bh", "Haircut (%)", K.beli.bh, "<span data-hket></span>", NUMK)}
      ${fld("fb", "Fee beli (%)", K.fb, "Sesuaikan dengan akunmu", NUMK)}
    </div>
    <div class="hasil" data-beli aria-live="polite"></div>
    <details><summary>Perbarui haircut sekaligus</summary>
      <p class="note">Tempel daftar dari POST atau KPEI, satu saham per baris: kode lalu angka persen, mis. <b>BBCA 5</b>. Tersimpan di perangkat ini dan mengalahkan angka acuan.</p>
      <textarea rows="5" data-tempel aria-label="Daftar haircut"></textarea>
      <div class="actions btns"><button class="btn" data-pakai>Simpan daftar</button><button class="btn" data-hapus>Kembali ke angka acuan</button></div><p class="note" data-info></p></details>
    <p class="note"><b>Aturan Panin:</b> rasio sampai 50% aman, 50–65% margin call, di atas 65% harus turun di T+3 atau dijual paksa di T+4, dan mulai 75% bisa dijual paksa tanpa pemberitahuan (<a href="https://pans.co.id/margin-trading" target="_blank" rel="noopener">pans.co.id</a>). Rasio = utang ÷ HC Stock Value.</p>
    <p class="note"><b>Haircut:</b> ${HC ? `${esc(HC.note)} <a href="${esc(HC.source)}" target="_blank" rel="noopener">Sumber acuan</a>, dicek ${tgl(HC.checked)}. ` : ""}Kalau hasilnya beda dengan POST, yang berlaku POST. Limit juga dibatasi plafon kredit akunmu. Hanya alat hitung, bukan saran investasi. Isian tersimpan di perangkat ini saja.</p>`;

  const total = () => K.pos.reduce((t, p) => t + p.lot * 100 * (PX[p.s]?.price || 0) * (1 - haircut(p.s, HC)[0] / 100), 0);
  const akun = () => { const m = uang(K.hc); return { cash: uang(K.cash) ?? 0, hc: m ?? total(), manual: m != null, isi: uang(K.cash) != null || m != null || K.pos.length > 0 }; };

  function posisi() {
    $("[data-pos]", el).innerHTML = K.pos.length ? table([
      { h: "Kode", f: (r) => symLink(r.s) }, { h: "Lot", n: 1, f: (r) => nf(r.lot) }, { h: "Harga", n: 1, f: (r) => nf(PX[r.s]?.price) },
      { h: "Nilai pasar", n: 1, f: (r) => nf(r.lot * 100 * (PX[r.s]?.price || 0)) },
      { h: "Haircut %", n: 1, f: (r) => `<input data-hair="${esc(r.s)}" value="${nf(haircut(r.s, HC)[0], haircut(r.s, HC)[0] % 1 ? 1 : 0)}" ${NUMK} aria-label="Haircut ${esc(r.s)}">` },
      { h: "Setelah HC", t: "Nilai setelah haircut", n: 1, f: (r) => nf(r.lot * 100 * (PX[r.s]?.price || 0) * (1 - haircut(r.s, HC)[0] / 100)) },
      { h: "", f: (r, i) => `<button class="btn" data-buang="${i}" aria-label="Hapus ${esc(r.s)}">✕</button>` },
      { h: "Dasar haircut", f: (r) => `<span class="muted">${esc(haircut(r.s, HC)[1])}</span>` }], K.pos) +
      `<p class="note">Total setelah haircut: <b>${rp(total())}</b>${uang(K.hc) != null ? ". Tidak dipakai, karena HC Stock Value di atas sudah diisi." : ""}</p>` : `<p class="note">Belum ada saham. Tambahkan kalau HC Stock Value mau dihitung otomatis.</p>`;
  }
  function limit() {
    const { cash, hc, isi } = akun(), out = $("[data-limit]", el);
    if (!isi) { out.innerHTML = `<span class="muted">Isi Cash dan HC Stock Value untuk melihat trading limit.</span>`; return; }
    const tl = Kalk.limit(hc, cash), r = Kalk.rasio(hc, cash);
    const [st, k] = r >= RASIO.langsung ? ["Bisa dijual paksa tanpa pemberitahuan", "down"] : r > RASIO.tenggat ? ["Force sell di T+4 kalau rasio tidak turun", "down"] : r > RASIO.aman ? ["Margin call", "down"] : ["Aman", "up"];
    const turun = (x) => { const t = Kalk.turunKe(hc, cash, x); return t == null ? "–" : t <= 0 ? "sudah terlewati" : `turun ${ps(t)}`; };
    out.innerHTML = `<div class="muted">Trading Limit (maksimal buy margin)</div><div class="big ${cls(tl)}">${rp(tl)}</div>
      <div class="muted">${rp(hc)} + (2 × ${rp(cash)})</div>
      ${kv([["Rasio margin", ps(r, 2)], ["Status", `<span class="st ${k}">${st}</span>`],
        ...(cash < 0 && hc > 0 ? [["Rasio 65% kalau nilai saham", turun(RASIO.tenggat)], ["Rasio 75% kalau nilai saham", turun(RASIO.langsung)]] : [])])}
      ${tl < 0 ? `<p>Limit sudah habis. Supaya rasio kembali 50%: setor <b>${rp(Math.ceil(Kalk.topup(tl)))}</b>, atau jual saham sekitar <b>${rp(Math.ceil(Kalk.jualPulih(tl, 0.05, fee()[1])))}</b> (untuk saham dengan haircut 5%).</p>` : ""}`;
  }
  function beli() {
    const out = $("[data-beli]", el), s = kodeOf(K.beli.bs), { cash, hc, isi } = akun();
    const px = uang(K.beli.bp) ?? PX[s]?.price, [hd, ket] = s ? haircut(s, HC) : [null, ""];
    const hp = persen(K.beli.bh) ?? hd;
    $("[data-hket]", el).textContent = s ? (persen(K.beli.bh) != null ? "isianmu" : `kosong = ${nf(hd, hd % 1 ? 1 : 0)}% (${ket})`) : "Kosong = angka acuan";
    if (!isi || !px || hp == null) { out.innerHTML = `<span class="muted">${isi ? (s && !px ? "Harga saham ini tidak ada, isi harga beli." : "Pilih saham yang mau dibeli.") : "Isi Cash dan HC Stock Value dulu."}</span>`; return; }
    const h = Math.min(Math.max(hp, 0), 100) / 100, [fb] = fee(), tl = Kalk.limit(hc, cash), perLot = px * 100;
    if (tl <= 0) { out.innerHTML = `<div class="muted">Maksimal beli ${esc(s)}</div><div class="big">0 lot</div><p>Trading limit sudah habis, jadi belum bisa beli lagi.</p>`; return; }
    const penuh = Math.floor(tl / (perLot * (1 + fb))), aman = Math.floor(Kalk.beliAman(tl, h, fb) / perLot + 1e-9);
    const baris = (n) => [`${nf(n)} lot`, rp(n * perLot), ps(Kalk.sesudahBeli(hc, cash, n * perLot, h, fb), 1)];
    out.innerHTML = `<div class="muted">Maksimal beli ${esc(s)} di ${rp(px)} dengan rasio tetap ≤ 50%</div><div class="big">${nf(aman)} lot</div>
      ${table([{ h: "Pilihan", k: 0 }, { h: "Lot", n: 1, k: 1 }, { h: "Nilai beli", n: 1, k: 2 }, { h: "Rasio sesudah beli", n: 1, k: 3 }], [["Rasio tetap ≤ 50%", ...baris(aman)], ["Trading limit dipakai habis", ...baris(penuh)]])}
      ${h >= 1 ? `<p><b>Haircut 100%:</b> saham ini tidak dihitung sebagai jaminan dan kemungkinan tidak bisa dibeli dengan margin. Cek daftar efek margin di POST.</p>` :
        `<p class="note">Saham yang dibeli dinilai setelah haircut ${nf(h * 100, h * 100 % 1 ? 1 : 0)}%, jadi memakai limit sampai habis langsung mendorong rasio ke atas 50%.</p>`}`;
  }
  const semua = () => { posisi(); limit(); beli(); };
  el.addEventListener("input", (e) => {
    const k = e.target.dataset.k;
    if (e.target.dataset.hair) return;
    if (k === "cash" || k === "hc" || k === "fb") K[k] = e.target.value;
    else if (k === "bs") { K.beli = { bs: e.target.value }; $("#k-bp", el).value = ""; $("#k-bh", el).value = ""; }
    else if (k === "bp" || k === "bh") K.beli[k] = e.target.value;
    else return;
    ksave(); if (k === "hc") posisi(); limit(); beli();
  });
  el.addEventListener("focusout", (e) => { const k = e.target.dataset.k; if (k !== "cash" && k !== "hc") return; const v = uang(e.target.value); if (v != null) { e.target.value = K[k] = nf(v); ksave(); } });
  el.addEventListener("change", (e) => { const s = e.target.dataset.hair; if (!s) return; const v = persen(e.target.value); if (v != null && v >= 0 && v <= 100) K.hair[s] = v; else delete K.hair[s]; ksave(); semua(); });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-buang]"), info = $("[data-info]", el);
    if (b) { K.pos.splice(+b.dataset.buang, 1); ksave(); semua(); }
    if (e.target.closest("[data-pakai]")) {
      let n = 0;
      for (const m of $("[data-tempel]", el).value.toUpperCase().matchAll(/^\W*(?:\d+\W+)?([A-Z]{4,6})\b[^\n]*?(\d+(?:[.,]\d+)?)\s*%?\s*$/gm)) { const v = persen(m[2]); if (v >= 0 && v <= 100) { K.hair[m[1]] = v; n++; } }
      ksave(); semua(); info.textContent = n ? `${n} haircut tersimpan.` : "Tidak ada baris yang terbaca. Contoh: BBCA 5";
    }
    if (e.target.closest("[data-hapus]")) { K.hair = {}; ksave(); semua(); info.textContent = "Semua haircut kembali ke angka acuan."; }
  });
  $("[data-tambah]", el).addEventListener("submit", (e) => {
    e.preventDefault();
    const s = kodeOf($("#k-ps", el).value), lot = uang($("#k-pl", el).value);
    if (!PX[s] || !(lot > 0)) { $("#k-" + (PX[s] ? "pl" : "ps"), el).focus(); return; }
    const ada = K.pos.find((p) => p.s === s);
    if (ada) ada.lot = lot; else K.pos.push({ s, lot });
    ksave(); e.target.reset(); semua(); $("#k-ps", el).focus();
  });
  semua();
}

/* ---------- untung / rugi ---------- */
const kHasil = (el, html) => { $("[data-hasil]", el).innerHTML = html || `<span class="muted">Lengkapi isian di atas.</span>`; };
const FEES = () => fld("fb", "Fee beli (%)", K.fb, "Sesuaikan dengan akunmu", NUMK) + fld("fs", "Fee jual (%)", K.fs, "Termasuk pajak jual 0,1%", NUMK);
const feeKey = (o, k) => { if (k === "fb" || k === "fs") { K[k] = o[k]; delete o[k]; ksave(); } };
function kUntung(el, PX) {
  const o = K.u;
  el.innerHTML = `<div class="kf">${fld("lot", "Lot", o.lot, "", NUMK)}${fld("b", "Harga beli (Rp)", o.b, "", NUMK)}${fld("j", "Harga jual (Rp)", o.j, "", NUMK)}${FEES()}</div><div class="hasil" data-hasil aria-live="polite"></div>`;
  const hitung = (k) => {
    feeKey(o, k);
    const l = uang(o.lot), b = uang(o.b), j = uang(o.j), [fb, fs] = fee();
    if (!(l > 0 && b > 0 && j > 0)) return kHasil(el);
    const r = Kalk.untung(l, b, j, fb, fs);
    kHasil(el, `<div class="muted">${r.laba >= 0 ? "Untung" : "Rugi"} bersih setelah fee</div><div class="big ${cls(r.laba)}">${rp(r.laba)}</div><div>${pct(r.persen)} dari modal</div>
      ${kv([["Modal keluar", rp(r.modal)], ["Uang diterima", rp(r.hasil)], ["Harga impas", rp(Math.ceil(r.bep - 1e-9))]])}`);
  };
  kBind(el, o, hitung, ["b", "j"]); hitung();
}

/* ---------- average ---------- */
function kAverage(el) {
  const o = K.a;
  el.innerHTML = `<div class="kf">${fld("l1", "Lot yang dimiliki", o.l1, "", NUMK)}${fld("p1", "Harga rata-rata sekarang (Rp)", o.p1, "", NUMK)}${fld("l2", "Lot yang mau ditambah", o.l2, "", NUMK)}${fld("p2", "Harga beli baru (Rp)", o.p2, "", NUMK)}${fld("t", "Target rata-rata (Rp, opsional)", o.t, "Untuk mencari lot yang dibutuhkan", NUMK)}</div><div class="hasil" data-hasil aria-live="polite"></div>`;
  const hitung = () => {
    const [l1, p1, l2, p2, t] = ["l1", "p1", "l2", "p2", "t"].map((k) => uang(o[k]));
    if (!(l1 > 0 && p1 > 0 && p2 > 0 && (l2 > 0 || t > 0))) return kHasil(el);
    let h = "";
    if (l2 > 0) {
      const av = Kalk.rata(l1, p1, l2, p2);
      h += `<div class="muted">Harga rata-rata baru</div><div class="big">Rp${nf(av, 2)}</div>${kv([["Total lot", nf(l1 + l2)], ["Dana tambahan", rp(l2 * 100 * p2)], ["Perubahan rata-rata", pct((av / p1 - 1) * 100)], [`Posisi di harga ${rp(p2)}`, pct((p2 / av - 1) * 100)]])}`;
    }
    if (t > 0) { const n = Kalk.lotTarget(l1, p1, p2, t); h += n == null ? `<p>Target rata-rata harus di antara harga beli baru dan rata-rata sekarang.</p>` : `<p>Untuk rata-rata ${rp(t)}, tambah <b>${nf(n)} lot</b> (${rp(n * 100 * p2)}).</p>`; }
    kHasil(el, h);
  };
  kBind(el, o, hitung, ["p1", "p2", "t"]); hitung();
}

/* ---------- lot dari modal ---------- */
function kLot(el) {
  const o = K.l;
  el.innerHTML = `<div class="kf">${fld("m", "Modal (Rp)", o.m, "", NUMK)}${fld("p", "Harga beli (Rp)", o.p, "", NUMK)}${fld("s", "Stop loss (Rp, opsional)", o.s, "Harga keluar kalau salah", NUMK)}${fld("r", "Risiko maksimal (% modal)", o.r, "Dipakai kalau stop loss diisi. Kosong = 2%", NUMK)}${FEES()}</div><div class="hasil" data-hasil aria-live="polite"></div>`;
  const hitung = (k) => {
    feeKey(o, k);
    const m = uang(o.m), p = uang(o.p), s = uang(o.s), r = persen(o.r) || 2, [fb, fs] = fee();
    if (!(m > 0 && p > 0)) return kHasil(el);
    const bisa = Math.floor(m / (p * 100 * (1 + fb)) + 1e-9);
    let n = bisa, extra = [], ket = "Lot maksimal dari modal";
    if (s > 0 && s < p) {
      const rugi = 100 * (p * (1 + fb) - s * (1 - fs));
      n = Math.min(bisa, Math.floor((m * r) / 100 / rugi + 1e-9)); ket = `Lot supaya rugi tidak lebih dari ${nf(r, r % 1 ? 1 : 0)}% modal`;
      extra = [["Rugi kalau kena stop loss", rp(n * rugi)], ["Lot maksimal dari modal", nf(bisa)]];
    }
    const pakai = n * 100 * p * (1 + fb);
    kHasil(el, `<div class="muted">${ket}</div><div class="big">${nf(n)} lot</div>${kv([["Dana terpakai", rp(pakai)], ["Sisa modal", rp(m - pakai)], ...extra])}${s >= p ? "<p>Stop loss harus di bawah harga beli.</p>" : ""}`);
  };
  kBind(el, o, hitung, ["m", "p", "s"]); hitung();
}
