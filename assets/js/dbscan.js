/* DBSCAN di browser, mengikuti implementasi notebook (sel B5/B6):
   titik inti = punya >= MinPts tetangga dalam radius ε (termasuk dirinya sendiri),
   kluster = komponen terhubung titik inti, titik tepi -> kluster titik inti terdekat, sisanya noise (-1).
   Koordinat dalam meter (Albers Equal Area Kalimantan), indeks grid berukuran ε. */
"use strict";

function dbscan(x, y, eps, minPts) {
  const n = x.length, eps2 = eps * eps;
  const grid = new Map();
  const kunci = (gx, gy) => gx * 100003 + gy;
  const gx = new Int32Array(n), gy = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    gx[i] = Math.floor(x[i] / eps); gy[i] = Math.floor(y[i] / eps);
    const k = kunci(gx[i], gy[i]);
    let s = grid.get(k); if (!s) { s = []; grid.set(k, s); } s.push(i);
  }
  const tetangga = (i, fn) => {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const s = grid.get(kunci(gx[i] + dx, gy[i] + dy)); if (!s) continue;
      for (const j of s) { const ex = x[i] - x[j], ey = y[i] - y[j]; const d2 = ex * ex + ey * ey; if (d2 <= eps2) fn(j, d2); }
    }
  };
  // 1. jumlah tetangga -> titik inti
  const inti = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let c = 0; tetangga(i, () => { c++; }); if (c >= minPts) inti[i] = 1; }
  // 2. union-find antartitik inti
  const induk = new Int32Array(n); for (let i = 0; i < n; i++) induk[i] = i;
  const cari = (a) => { while (induk[a] !== a) { induk[a] = induk[induk[a]]; a = induk[a]; } return a; };
  for (let i = 0; i < n; i++) if (inti[i]) tetangga(i, (j) => { if (inti[j] && j > i) { const a = cari(i), b = cari(j); if (a !== b) induk[a] = b; } });
  // 3. label: inti -> akar komponen; tepi -> inti terdekat; lainnya noise
  const label = new Int32Array(n).fill(-1), nomor = new Map();
  for (let i = 0; i < n; i++) if (inti[i]) { const r = cari(i); if (!nomor.has(r)) nomor.set(r, nomor.size); label[i] = nomor.get(r); }
  for (let i = 0; i < n; i++) if (!inti[i]) {
    let best = -1, bd = Infinity;
    tetangga(i, (j, d2) => { if (inti[j] && d2 < bd) { bd = d2; best = j; } });
    if (best >= 0) label[i] = label[best];
  }
  return {label, nKluster: nomor.size, nInti: inti.reduce((a, b) => a + b, 0)};
}

/* Adjusted Rand Index (noise diperlakukan sebagai satu kelompok, seperti sklearn pada label -1) */
function ari(a, b) {
  const n = a.length; if (n < 2) return NaN;
  const c2 = (v) => v * (v - 1) / 2;
  const sel = new Map(), ra = new Map(), rb = new Map();
  for (let i = 0; i < n; i++) {
    const k = a[i] + "|" + b[i];
    sel.set(k, (sel.get(k) || 0) + 1); ra.set(a[i], (ra.get(a[i]) || 0) + 1); rb.set(b[i], (rb.get(b[i]) || 0) + 1);
  }
  let sij = 0, sa = 0, sb = 0;
  sel.forEach((v) => { sij += c2(v); }); ra.forEach((v) => { sa += c2(v); }); rb.forEach((v) => { sb += c2(v); });
  const harap = sa * sb / c2(n), maks = (sa + sb) / 2;
  return maks === harap ? 1 : (sij - harap) / (maks - harap);
}

function ringkasLabel(label) {
  const uk = new Map(); let derau = 0;
  for (const l of label) { if (l < 0) derau++; else uk.set(l, (uk.get(l) || 0) + 1); }
  const ukuran = [...uk.values()].sort((p, q) => q - p);
  return {nKluster: uk.size, pctDerau: 100 * derau / Math.max(1, label.length), terbesar: ukuran[0] || 0,
    median: ukuran.length ? ukuran[Math.floor(ukuran.length / 2)] : 0, ukuran: uk};
}
