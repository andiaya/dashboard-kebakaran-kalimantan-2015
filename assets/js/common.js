/* Fungsi bersama untuk halaman Cerita (index.html) dan Geoportal (geoportal.html). */
"use strict";

const DATA = "data/";
const KELAS = {0: "Tidak terpetakan", 1: "Hutan", 2: "Semak/belukar", 3: "Rumput/veg. jarang", 4: "Budidaya/perkebunan",
  5: "Lahan basah", 6: "Terbangun", 7: "Lahan terbuka", 8: "Badan air"};
const WARNA_ZONA = {0: "#b5462b", 1: "#cc4c02", 2: "#ec7014", 3: "#fe9929", 4: "#fec44f", 5: "#fee391", 99: "#9e9e9e"};
const PALET_KLUSTER = ["#1D4ED8", "#E11D48", "#059669", "#D97706", "#0F172A", "#B45309", "#047857", "#BE123C",
  "#1E3A8A", "#92400E", "#065F46", "#9F1239", "#475569", "#CA8A04", "#15803D", "#7F1D1D"];
const SERI = {utama: "#1D4ED8", kedua: "#94A3B8", ketiga: "#0F172A", negatif: "#E11D48", positif: "#059669", peringatan: "#D97706"};
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

const fmt = (v, d = 0) => (v === null || v === undefined || Number.isNaN(+v)) ? "–"
  : (+v).toLocaleString("id-ID", {minimumFractionDigits: d, maximumFractionDigits: d});
const fmtJuta = (ha) => (ha >= 1e6 ? fmt(ha / 1e6, 2) + " juta ha" : fmt(ha, 0) + " ha");
const namaTransisi = (k) => (k === null || k === undefined) ? "–" : `${KELAS[Math.floor(k / 10)] ?? "?"} → ${KELAS[k % 10] ?? "?"}`;
const namaZona = (j) => {
  if (j === undefined || j === null) return "";
  const s = String(j);
  if (s === "kluster") return "Kluster";
  if (s === "kontrol") return "Kontrol (>10 km)";
  const m = s.match(/buffer_(\d+)_(\d+)km/);
  return m ? `Buffer ${m[1]}–${m[2]} km` : s;
};
const el = (tag, attrs = {}, html = "") => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v; else if (k === "style") e.style.cssText = v; else e.setAttribute(k, v);
  }
  if (html) e.innerHTML = html;
  return e;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

/* ---------- pemuatan data (sekali per berkas) ---------- */
const _cache = {};
function muat(nama) {
  if (!_cache[nama]) {
    _cache[nama] = fetch(DATA + nama).then((r) => {
      if (!r.ok) throw new Error(`${nama}: HTTP ${r.status}`);
      // Python dapat menulis NaN/Infinity yang bukan JSON baku; ubah menjadi null agar berkas tetap terbaca
      return nama.endsWith(".json") || nama.endsWith(".geojson")
        ? r.text().then((t) => JSON.parse(t.replace(/\bNaN\b|-?\bInfinity\b/g, "null"))) : r;
    });
  }
  return _cache[nama];
}
async function muatAman(nama, cadangan = null) {
  try { return await muat(nama); } catch (e) { console.warn("Data tidak tersedia:", nama, e.message); return cadangan; }
}
function peringatanData() {
  if (location.protocol === "file:") {
    const b = el("div", {class: "banner-peringatan"},
      "Halaman dibuka langsung dari berkas, sehingga data tidak dapat dimuat. Jalankan <code>python -m http.server</code> di folder dashboard lalu buka <code>http://localhost:8000</code>.");
    document.body.prepend(b);
  }
}

/* ---------- basemap terbuka + hillshade ---------- */
/* Hillshade dihitung di browser dari AWS Terrain Tiles (format Terrarium, data terbuka: SRTM, GMTED, ETOPO1;
   https://registry.opendata.aws/terrain-tiles/). Elevasi = R*256 + G + B/256 - 32768 (m). */
const URL_DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const Hillshade = L.GridLayer.extend({
  options: {maxNativeZoom: 13, minZoom: 0, opacity: 1, azimut: 315, altitud: 45, attribution:
    'Hillshade: <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a> (SRTM, GMTED, ETOPO1)'},
  createTile(c, done) {
    const kanvas = document.createElement("canvas"); kanvas.width = kanvas.height = 256;
    const img = new Image(); img.crossOrigin = "anonymous";
    img.onload = () => { try { this._arsir(img, kanvas, c.z); } catch (e) { console.warn("hillshade:", e.message); } done(null, kanvas); };
    img.onerror = () => done(null, kanvas);
    img.src = L.Util.template(URL_DEM, {z: c.z, x: c.x, y: c.y});
    return kanvas;
  },
  _arsir(img, kanvas, z) {
    const ctx = kanvas.getContext("2d", {willReadFrequently: true});
    ctx.drawImage(img, 0, 0);
    const src = ctx.getImageData(0, 0, 256, 256), d = src.data, n = 256;
    const el = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) el[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
    const res = 156543.03 / Math.pow(2, z);                     // m per piksel di ekuator (Kalimantan ±5°)
    const ve = Math.min(40, Math.max(1.5, 2.2 * Math.pow(1.55, 11 - z)));  // penguatan vertikal untuk zoom rendah
    const az = (360 - this.options.azimut + 90) * Math.PI / 180, ze = (90 - this.options.altitud) * Math.PI / 180;
    const datar = Math.cos(ze);
    const E = (x, y) => el[Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x))];
    const out = ctx.createImageData(n, n), o = out.data;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (el[i] <= 0) continue;                                  // laut dan badan air: transparan
      const a = E(x - 1, y - 1), b = E(x, y - 1), c = E(x + 1, y - 1), dd = E(x - 1, y), f = E(x + 1, y),
        g = E(x - 1, y + 1), h = E(x, y + 1), k = E(x + 1, y + 1);
      const dzdx = ((c + 2 * f + k) - (a + 2 * dd + g)) / (8 * res) * ve;
      const dzdy = ((g + 2 * h + k) - (a + 2 * b + c)) / (8 * res) * ve;
      const lereng = Math.atan(Math.hypot(dzdx, dzdy)), aspek = Math.atan2(dzdy, -dzdx);
      const terang = Math.cos(ze) * Math.cos(lereng) + Math.sin(ze) * Math.sin(lereng) * Math.cos(az - aspek);
      const j = i * 4;
      if (terang < datar) { o[j] = 30; o[j + 1] = 41; o[j + 2] = 59; o[j + 3] = Math.min(200, (datar - terang) * 330); }
      else { o[j] = 255; o[j + 1] = 255; o[j + 2] = 255; o[j + 3] = Math.min(110, (terang - datar) * 260); }
    }
    ctx.putImageData(out, 0, 0);
  },
});

function siapkanPane(map) {
  if (!map.getPane("hillshade")) { map.createPane("hillshade"); map.getPane("hillshade").style.zIndex = 250; map.getPane("hillshade").style.pointerEvents = "none"; }
  if (!map.getPane("label")) { map.createPane("label"); map.getPane("label").style.zIndex = 450; map.getPane("label").style.pointerEvents = "none"; }
}
const ATR_OSM = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const ATR_EOX = 'Rendering © <a href="https://maps.eox.at">EOX</a>';
/* Semua sumber tanpa kunci API. CARTO tidak dipakai lagi karena sejak 2026 meminta kunci API. */
function petaDasar() {
  const osm = (opsi = {}) => L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 19, attribution: ATR_OSM, ...opsi});
  const labelEox = () => L.tileLayer("https://tiles.maps.eox.at/wmts/1.0.0/overlay_bright_3857/default/g/{z}/{y}/{x}.png",
    {maxZoom: 16, pane: "label", attribution: "Label " + ATR_OSM + ", " + ATR_EOX});
  return {
    "EOX Terrain Light": L.layerGroup([
      L.tileLayer("https://tiles.maps.eox.at/wmts/1.0.0/terrain-light_3857/default/g/{z}/{y}/{x}.jpg", {maxZoom: 18, maxNativeZoom: 16,
        attribution: 'Terrain Light: data ' + ATR_OSM + " and others, " + ATR_EOX}),
      labelEox()]),
    "OpenTopoMap": L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {maxZoom: 17, subdomains: "abc",
      attribution: ATR_OSM + ', SRTM | © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)'}),
    "Topografi (hillshade)": L.layerGroup([osm({className: "dasar-abu"}), new Hillshade({pane: "hillshade"})]),
    "Citra Sentinel-2 2016": L.layerGroup([
      L.tileLayer("https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg", {maxZoom: 15,
        attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless 2016</a> oleh EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016, CC BY 4.0)'}),
      labelEox()]),
    "OpenStreetMap": osm(),
  };
}
const DASAR_BAWAAN = "EOX Terrain Light";

/* ---------- lapisan kanvas: kotak/titik dalam jumlah besar ---------- */
const CanvasLayer = L.Layer.extend({
  initialize(opsi) { L.setOptions(this, opsi); this._data = opsi.data || null; },
  onAdd(map) {
    this._map = map;
    this._canvas = L.DomUtil.create("canvas", "leaflet-canvas-layer");
    const pane = map.getPane(this.options.pane || "overlayPane");
    pane.appendChild(this._canvas);
    this._canvas.style.pointerEvents = "none";
    map.on("moveend zoomend resize", this._reset, this);
    if (this.options.klik) map.on("click", this._klik, this);
    this._reset();
  },
  onRemove(map) {
    L.DomUtil.remove(this._canvas);
    map.off("moveend zoomend resize", this._reset, this);
    if (this.options.klik) map.off("click", this._klik, this);
  },
  setData(d) { this._data = d; if (this._map) this._reset(); },
  redraw() { if (this._map) this._reset(); },
  setOpacity(o) { this.options.opacity = o; if (this._canvas) this._canvas.style.opacity = o; },
  _reset() {
    const map = this._map, size = map.getSize(), r = window.devicePixelRatio || 1;
    const tl = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(this._canvas, tl);
    this._canvas.width = size.x * r; this._canvas.height = size.y * r;
    this._canvas.style.width = size.x + "px"; this._canvas.style.height = size.y + "px";
    this._canvas.style.opacity = this.options.opacity ?? 1;
    const ctx = this._canvas.getContext("2d");
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, size.x, size.y);
    if (this._data && this.options.gambar) this.options.gambar(ctx, map, this._data, size);
  },
  _klik(e) { if (this._data) this.options.klik(e, this._data, this._map); },
});

/* grid kepadatan titik api (titik_api_grid.json) */
function warnaKepadatan(n, maks) {
  const t = Math.min(1, Math.log1p(n) / Math.log1p(maks));
  const stops = [[255, 237, 160], [254, 178, 76], [240, 59, 32], [128, 0, 38]];
  const p = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p)), f = p - i;
  const c = stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
  return `rgba(${c[0]},${c[1]},${c[2]},${0.35 + 0.6 * t})`;
}
function lapisanGridApi(grid, opsi = {}) {
  let bulan = 0;   // 0 = semua bulan
  const nilai = (i) => (bulan ? grid.bulan[i][bulan - 1] : grid.n[i]);
  const lapis = new CanvasLayer({
    data: grid, opacity: opsi.opacity ?? 0.9,
    gambar(ctx, map, g) {
      const h = g.res / 2;
      let maks = 1;
      for (let i = 0; i < g.n.length; i++) maks = Math.max(maks, nilai(i));
      const b = map.getBounds().pad(0.05);
      for (let i = 0; i < g.n.length; i++) {
        const v = nilai(i);
        if (!v || !b.contains([g.lat[i], g.lon[i]])) continue;
        const p0 = map.latLngToContainerPoint([g.lat[i] + h, g.lon[i] - h]);
        const p1 = map.latLngToContainerPoint([g.lat[i] - h, g.lon[i] + h]);
        ctx.fillStyle = warnaKepadatan(v, bulan ? maks : Math.max(maks, 50));
        ctx.fillRect(p0.x, p0.y, Math.max(1.5, p1.x - p0.x), Math.max(1.5, p1.y - p0.y));
      }
    },
    klik(e, g, map) {
      if (!opsi.popup) return;
      const h = g.res / 2, {lat, lng} = e.latlng;
      for (let i = 0; i < g.n.length; i++) {
        if (Math.abs(g.lat[i] - lat) <= h && Math.abs(g.lon[i] - lng) <= h && nilai(i)) {
          const puncak = g.bulan[i].indexOf(Math.max(...g.bulan[i]));
          L.popup().setLatLng(e.latlng).setContent(
            `<b>Sel ${fmt(g.res, 3)}°</b><br>${fmt(g.n[i])} titik api 2015<br>Puncak: ${BULAN[puncak]}` +
            (bulan ? `<br>${BULAN[bulan - 1]}: ${fmt(nilai(i))} titik` : "") + `<br>Σ FRP: ${fmt(g.frp[i], 0)} MW`).openOn(map);
          return;
        }
      }
    },
  });
  lapis.setBulan = (b) => { bulan = b; lapis.redraw(); };
  return lapis;
}

/* gaya poligon */
const gayaKluster = (f, mode = "polos") => {
  const p = f.properties || {};
  let isi = "#b5462b";
  if (mode === "hilang" && p.pct_hilang !== undefined && p.pct_hilang !== null) isi = skalaHilang(p.pct_hilang);
  if (mode === "titik" && p.n_titik) isi = warnaKepadatan(p.n_titik, 20000);
  return {color: "#5a1d10", weight: 0.6, fillColor: isi, fillOpacity: 0.75};
};
const gayaZona = (f) => ({color: WARNA_ZONA[f.properties.zona_id] || "#999", weight: 0.4,
  fillColor: WARNA_ZONA[f.properties.zona_id] || "#999", fillOpacity: f.properties.zona_id === 99 ? 0.25 : 0.45});
const BATAS_HILANG = [0, 1, 2.5, 5, 10, 20, 40, 100];
const WARNA_HILANG = ["#ffffb2", "#fed976", "#feb24c", "#fd8d3c", "#fc4e2a", "#e31a1c", "#b10026"];
function skalaHilang(v) {
  for (let i = BATAS_HILANG.length - 2; i >= 0; i--) if (v >= BATAS_HILANG[i]) return WARNA_HILANG[i];
  return WARNA_HILANG[0];
}
function popupKluster(p) {
  return `<div class="popup"><h4>Kluster #${esc(p.klaster_id)}</h4><table>` +
    (p.peringkat ? `<tr><td>Peringkat (jumlah titik)</td><td>${fmt(p.peringkat)}</td></tr>` : "") +
    `<tr><td>Titik api 2015</td><td>${fmt(p.n_titik)}</td></tr>` +
    (p.frp_sum !== undefined ? `<tr><td>Σ FRP</td><td>${fmt(p.frp_sum, 0)} MW</td></tr>` : "") +
    (p.luas_ha !== undefined ? `<tr><td>Luas kluster</td><td>${fmt(p.luas_ha, 0)} ha</td></tr>` : "") +
    (p.hutan_awal_ha !== undefined ? `<tr><td>Hutan 2014</td><td>${fmt(p.hutan_awal_ha, 0)} ha</td></tr>` : "") +
    (p.pct_hilang !== undefined ? `<tr><td>Hutan hilang 2014–2016</td><td><b>${fmt(p.pct_hilang, 2)}%</b></td></tr>` : "") +
    (p.pct_terbakar !== undefined ? `<tr><td>Terbakar (MCD64A1)</td><td>${fmt(p.pct_terbakar, 1)}%</td></tr>` : "") +
    `</table></div>`;
}

/* ---------- legenda ---------- */
function legendaKotak(items) {
  return items.map(([warna, label, gaya = ""]) =>
    `<div class="leg-baris"><span class="leg-kotak" style="background:${warna};${gaya}"></span>${esc(label)}</div>`).join("");
}
const LEGENDA = {
  api: () => `<div class="leg-judul">Titik api VIIRS 2015 (per sel)</div><div class="leg-gradien"></div><div class="leg-skala"><span>sedikit</span><span>banyak</span></div>`,
  kluster: () => `<div class="leg-judul">Kluster DBSCAN</div>` + legendaKotak([["#b5462b", "Poligon kluster titik api"]]),
  zona: () => `<div class="leg-judul">Zona analisis</div>` + legendaKotak([[WARNA_ZONA[0], "Kluster"], [WARNA_ZONA[1], "Buffer 0–2 km"],
    [WARNA_ZONA[2], "Buffer 2–4 km"], [WARNA_ZONA[3], "Buffer 4–6 km"], [WARNA_ZONA[4], "Buffer 6–8 km"],
    [WARNA_ZONA[5], "Buffer 8–10 km"], [WARNA_ZONA[99], "Kontrol (>10 km)"]]),
  transisi: (meta) => `<div class="leg-judul">Transisi 2014–2016 (modus sel ~550 m)</div>` +
    legendaKotak(((meta && meta.kategori_ikhtisar) || []).map((k) => [k.warna, k.nama])),
  hilang: () => `<div class="leg-judul">% hutan 2014 yang hilang 2016</div>` +
    legendaKotak(WARNA_HILANG.map((w, i) => [w, `${fmt(BATAS_HILANG[i], 1)}–${fmt(BATAS_HILANG[i + 1], 1)}%`])),
  validasi: () => `<div class="leg-judul">Titik validasi (200)</div>` + legendaKotak([
    ["#059669", "Sesuai referensi", "border-radius:50%"], ["#E11D48", "Tidak sesuai", "border-radius:50%;background:#fff;border:2px solid #E11D48"],
    ["#94A3B8", "Tak dapat ditentukan", "border-radius:50%"]]),
};
const warnaValidasi = (t) => t.benar === true ? "#059669" : t.benar === false ? "#E11D48" : "#94A3B8";

/* ---------- grafik ---------- */
if (window.Chart) {
  Chart.defaults.font.family = "'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif";
  Chart.defaults.font.size = 12;
  Chart.defaults.color = "#475569";
  Chart.defaults.borderColor = "#E2E8F0";
  Chart.defaults.plugins.title.align = "start";
  Chart.defaults.plugins.title.font = {size: 13, weight: "600"};
  Chart.defaults.plugins.title.color = "#0F172A";
  Chart.defaults.plugins.legend.labels.boxWidth = 12;
  Chart.defaults.maintainAspectRatio = false;
}
const grafik = {};
function buatGrafik(id, cfg) {
  const c = document.getElementById(id);
  if (!c) return null;
  if (grafik[id]) grafik[id].destroy();
  grafik[id] = new Chart(c, cfg);
  return grafik[id];
}
function kosong(id, pesan = "Data belum tersedia") {
  const c = document.getElementById(id);
  if (c && c.parentElement) c.parentElement.innerHTML = `<div class="kosong">${esc(pesan)}</div>`;
}
const urutZona = (a, b) => (+a.zona_id) - (+b.zona_id);

function grafikBulanan(id, stats) {
  const t = stats && stats.titik_api_bulanan_2015;
  if (!t) return kosong(id);
  buatGrafik(id, {type: "bar", data: {labels: t.map((r) => BULAN[r.bulan - 1]),
    datasets: [{label: "Titik api", data: t.map((r) => r.jumlah_titik), backgroundColor: t.map((r) => (r.jumlah_titik === Math.max(...t.map((x) => x.jumlah_titik)) ? SERI.negatif : SERI.ketiga))}]},
    options: {plugins: {legend: {display: false}, title: {display: true, text: "Titik api per bulan, 2015"}},
      scales: {y: {title: {display: true, text: "Jumlah titik"}, ticks: {callback: (v) => fmt(v)}}}}});
}
function grafikHilangZona(id, stats, periode = null, judul = "Hutan hilang per zona") {
  const t = stats && stats.zonal_pct_hutan_hilang;
  if (!t) return kosong(id);
  const per = periode ? [periode] : [...new Set(t.map((r) => r.periode))];
  const zona = [...new Map(t.slice().sort(urutZona).map((r) => [r.zona_id, r.jenis])).entries()];
  const warnaPer = [SERI.utama, SERI.kedua];
  const ds = per.map((p, k) => ({label: p.replace("-", "–"),
    data: zona.map(([z]) => (t.find((r) => r.periode === p && r.zona_id === z) || {}).pct_hilang),
    backgroundColor: per.length === 1 ? zona.map(([z]) => (z === 0 ? SERI.negatif : z === 99 ? SERI.kedua : SERI.ketiga)) : warnaPer[k % 2]}));
  buatGrafik(id, {type: "bar", data: {labels: zona.map(([, j]) => namaZona(j)), datasets: ds},
    options: {indexAxis: "y", plugins: {legend: {display: per.length > 1}, title: {display: !!judul, text: judul},
      tooltip: {callbacks: {label: (c) => `${c.dataset.label}: ${fmt(c.raw, 2)}%`}}},
      scales: {x: {title: {display: true, text: "% hutan awal"}, ticks: {callback: (v) => fmt(v, 0)}}, y: {grid: {display: false}}}}});
}
function grafikOR(id, stats, periode = null, judul = "Rasio odds vs kontrol") {
  const t = stats && stats.uji_chi_square_odds_ratio;
  if (!t) return kosong(id);
  const per = periode ? [periode] : [...new Set(t.map((r) => r.periode))];
  const lab = [...new Set(t.map((r) => r.perbandingan))];
  const nm = (s) => s.replace(" vs kontrol", "").replace(/buffer (\d)/, (m, i) => `Buffer ${(i - 1) * 2}–${i * 2} km`).replace("kluster", "Kluster");
  buatGrafik(id, {type: "bar", data: {labels: lab.map(nm), datasets: per.map((p, k) => ({label: p.replace("-", "–"),
    backgroundColor: per.length === 1 ? lab.map((l) => (l.startsWith("kluster") ? SERI.negatif : SERI.ketiga)) : [SERI.utama, SERI.kedua][k % 2],
    data: lab.map((l) => (t.find((r) => r.periode === p && r.perbandingan === l) || {}).odds_ratio)}))},
    options: {indexAxis: "y", plugins: {legend: {display: per.length > 1}, title: {display: !!judul, text: judul},
      tooltip: {callbacks: {label: (c) => `${c.dataset.label}: OR ${fmt(c.raw, 2)}`}}},
      scales: {x: {type: "logarithmic", title: {display: true, text: "Rasio odds (log)"}, ticks: {callback: (v) => [1, 2, 5, 10, 20].includes(v) ? v : ""}},
        y: {grid: {display: false}}}}});
}
function grafikJarak(id, stats, periode = null, judul = "Hutan hilang menurut jarak") {
  const a = stats && stats.proporsi_per_kelas_jarak_2014_2016, b = stats && stats.proporsi_per_kelas_jarak_2016_2020;
  if (!a && !b) return kosong(id);
  const ref = a || b, lab = ref.map((r) => r.kelas_jarak ?? r.baris);
  const ds = [];
  [[a, "2014–2016", SERI.utama], [b, "2016–2020", SERI.kedua]].forEach(([t, nama, w]) => {
    if (!t || (periode && periode.replace("-", "–") !== nama)) return;
    ds.push({label: nama, data: t.map((r) => 100 * r.prop), borderColor: w, backgroundColor: w, tension: 0.2, pointRadius: 3, borderWidth: 2});
    ds.push({label: nama + " SK atas", data: t.map((r) => 100 * r.hi), borderColor: "transparent", pointRadius: 0, fill: false});
    ds.push({label: nama + " SK bawah", data: t.map((r) => 100 * r.lo), borderColor: "transparent", pointRadius: 0, fill: "-1", backgroundColor: w + "22"});
  });
  buatGrafik(id, {type: "line", data: {labels: lab, datasets: ds},
    options: {plugins: {legend: {labels: {filter: (i) => !i.text.includes(" SK ")}}, title: {display: !!judul, text: judul},
      tooltip: {filter: (i) => !i.dataset.label.includes(" SK "), callbacks: {label: (c) => `${c.dataset.label}: ${fmt(c.raw, 2)}%`}}},
      scales: {x: {title: {display: true, text: "Jarak ke kluster (km)"}, grid: {display: false}}, y: {title: {display: true, text: "% sampel hutan hilang"}}}}});
}
function grafikLintasan(id, stats, judul = "Lintasan hutan 2014–2020") {
  const t = stats && stats.zonal_lintasan_pct;
  if (!t) return kosong(id);
  const kat = ["Hilang permanen (2014-2016)", "Hilang lalu pulih", "Hilang baru (2016-2020)"].filter((k) => k in t[0]);
  const warna = {"Hilang permanen (2014-2016)": SERI.negatif, "Hilang lalu pulih": SERI.kedua, "Hilang baru (2016-2020)": SERI.ketiga};
  const d = t.slice().sort(urutZona);
  buatGrafik(id, {type: "bar", data: {labels: d.map((r) => namaZona(r.jenis)),
    datasets: kat.map((k) => ({label: k.replace("-", "–"), data: d.map((r) => r[k]), backgroundColor: warna[k]}))},
    options: {indexAxis: "y", plugins: {title: {display: !!judul, text: judul},
      tooltip: {callbacks: {label: (c) => `${c.dataset.label}: ${fmt(c.raw, 2)}%`}}},
      scales: {x: {stacked: true, title: {display: true, text: "% hutan 2014"}}, y: {stacked: true, grid: {display: false}}}}});
}
function grafikTriangulasi(id, stats, judul = "Tiga produk per zona") {
  const t = stats && stats.ringkasan_triangulasi_per_zona;
  if (!t) return kosong(id);
  const d = t.slice().sort(urutZona);
  const seri = [["GLC_pct_hutan_hilang_2014_2016", "GLC-FCS30D hilang 2014–2016", SERI.utama],
    ["Hansen_pct_hilang_2015_2016", "Hansen GFC hilang 2015–2016", SERI.ketiga],
    ["MCD64_pct_zona_terbakar_2015", "MCD64A1 terbakar 2015", SERI.kedua]].filter(([k]) => k in d[0]);
  buatGrafik(id, {type: "bar", data: {labels: d.map((r) => namaZona(r.jenis)),
    datasets: seri.map(([k, n, w]) => ({label: n, data: d.map((r) => r[k]), backgroundColor: w}))},
    options: {indexAxis: "y", plugins: {title: {display: !!judul, text: judul},
      tooltip: {callbacks: {label: (c) => `${c.dataset.label}: ${fmt(c.raw, 2)}%`}}},
      scales: {x: {title: {display: true, text: "% zona"}}, y: {grid: {display: false}}}}});
}
function grafikOlofsson(id, stats, judul = "Luas terkoreksi galat peta") {
  const t = stats && stats.luas_terkoreksi_3kategori;
  if (!t) return kosong(id);
  const ref = [...new Set(t.map((r) => r.referensi))];
  const kat = [...new Set(t.map((r) => r.kelas_referensi))];
  const ds = [{label: "Peta", backgroundColor: SERI.kedua,
    data: kat.map((k) => (t.find((r) => r.kelas_referensi === k) || {}).luas_peta_ha / 1e6)}];
  ref.forEach((rf, i) => ds.push({label: `Terkoreksi (${rf})`, backgroundColor: [SERI.utama, SERI.ketiga][i % 2],
    data: kat.map((k) => (t.find((r) => r.referensi === rf && r.kelas_referensi === k) || {}).luas_terkoreksi_ha / 1e6),
    ci: kat.map((k) => { const r = t.find((x) => x.referensi === rf && x.kelas_referensi === k) || {}; return [r.CI95_bawah_ha / 1e6, r.CI95_atas_ha / 1e6]; })}));
  buatGrafik(id, {type: "bar", data: {labels: kat, datasets: ds},
    options: {indexAxis: "y", plugins: {title: {display: !!judul, text: judul},
      tooltip: {callbacks: {label: (c) => {
        const ci = c.dataset.ci ? c.dataset.ci[c.dataIndex] : null;
        return `${c.dataset.label}: ${fmt(c.raw, 2)} juta ha` + (ci ? ` (SK 95% ${fmt(ci[0], 2)}–${fmt(ci[1], 2)})` : "");
      }}}}, scales: {x: {title: {display: true, text: "juta ha"}}, y: {grid: {display: false}}}}});
}
function grafikSensitivitas(id, stats, eps, minpts, judul = "Sensitivitas DBSCAN") {
  const t = stats && stats.sensitivitas_dbscan;
  if (!t) return kosong(id);
  const mp = [...new Set(t.map((r) => r.minPts))].sort((a, b) => a - b);
  const ep = [...new Set(t.map((r) => r.eps_m))].sort((a, b) => a - b);
  const w = [SERI.utama, SERI.ketiga, SERI.kedua];
  buatGrafik(id, {type: "line", data: {labels: ep.map((e) => fmt(e) + " m"),
    datasets: mp.map((m, i) => ({label: `MinPts ${m}`, data: ep.map((e) => (t.find((r) => r.eps_m === e && r.minPts === m) || {}).n_kluster),
      borderColor: w[i % 3], backgroundColor: w[i % 3], borderWidth: 2,
      pointRadius: ep.map((e) => (e === eps && m === minpts ? 6 : 2)),
      pointBackgroundColor: ep.map((e) => (e === eps && m === minpts ? SERI.negatif : w[i % 3]))}))},
    options: {plugins: {title: {display: !!judul, text: judul}},
      scales: {x: {title: {display: true, text: "ε"}, grid: {display: false}}, y: {title: {display: true, text: "Jumlah kluster"}}}}});
}

/* tabel HTML sederhana dari records */
function tabelHTML(rows, kolom, judul = "") {
  if (!rows || !rows.length) return `<div class="kosong">Data belum tersedia</div>`;
  kolom = kolom || Object.keys(rows[0]).map((k) => [k, k]);
  const sel = (v) => typeof v === "number" ? fmt(v, Math.abs(v) < 10 && !Number.isInteger(v) ? 3 : (Number.isInteger(v) ? 0 : 2)) : esc(v ?? "–");
  return (judul ? `<div class="tabel-judul">${esc(judul)}</div>` : "") + `<div class="tabel-gulir"><table class="tabel"><thead><tr>` +
    kolom.map(([, n]) => `<th>${esc(n)}</th>`).join("") + `</tr></thead><tbody>` +
    rows.map((r) => `<tr>${kolom.map(([k]) => `<td>${sel(r[k])}</td>`).join("")}</tr>`).join("") + `</tbody></table></div>`;
}

/* angka kunci dari ringkasan_angka_kunci.csv (dicocokkan lewat potongan teks indikator) */
function angkaKunci(stats, potongan) {
  const t = stats && stats.ringkasan_angka_kunci;
  if (!t) return null;
  const r = t.find((x) => String(x.indikator).toLowerCase().includes(potongan.toLowerCase()));
  return r ? r.nilai : null;
}
const angka = (v) => { const x = parseFloat(String(v).replace(",", ".")); return Number.isNaN(x) ? null : x; };
const nilaiP = (r) => (r ? r.p_robust ?? r.logit_p_robust ?? r.logit_p ?? r.p ?? null : null);
const fmtP = (p) => (p === null || p === undefined ? "–" : p < 0.0001 ? "< 0,0001" : fmt(p, p < 0.01 ? 4 : 3));
