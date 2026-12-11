/* Geoportal: KPI, peta berlapis, tabel kluster, uji statistik, demo DBSCAN, dan validasi. */
"use strict";
peringatanData();

const $ = (id) => document.getElementById(id);
const S = {periode: "2014-2016", bulan: 0, dasar: DASAR_BAWAAN, peta: [], stats: {}, meta: {}};

/* ---------------- tabel yang dapat diurutkan ---------------- */
function TabelUrut(wadah, {kolom, ukuran = 10, klik = null, pesanKosong = "Tidak ada data yang cocok dengan filter"}) {
  let data = [], kunci = null, naik = true, hal = 0, dipilih = null;
  const tampil = (r, c) => {
    const v = c.f ? c.f(r) : r[c.k];
    if (c.html) return v ?? "–";
    if (typeof v === "number") return fmt(v, c.d ?? 0);
    return esc(v ?? "–");
  };
  function render() {
    const rows = data.slice();
    if (kunci) {
      const c = kolom.find((x) => x.k === kunci);
      const nilai = (r) => (c.urut ? c.urut(r) : r[c.k]);
      rows.sort((a, b) => {
        const x = nilai(a), y = nilai(b);
        if (x === y) return 0; if (x === null || x === undefined) return 1; if (y === null || y === undefined) return -1;
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "id", {numeric: true})) * (naik ? 1 : -1);
      });
    }
    const n = rows.length, maksHal = Math.max(0, Math.ceil(n / ukuran) - 1);
    hal = Math.min(hal, maksHal);
    const potong = rows.slice(hal * ukuran, hal * ukuran + ukuran);
    if (!n) { wadah.innerHTML = `<div class="kosong">${esc(pesanKosong)}</div>`; return; }
    wadah.innerHTML = `<div class="tabel-gulir"><table class="tabel"><thead><tr>${kolom.map((c) =>
      `<th class="urut${c.num ? " n" : ""}" data-k="${c.k}" title="Urutkan">${esc(c.label)}<span class="panah">${kunci === c.k ? (naik ? "▲" : "▼") : "↕"}</span></th>`).join("")}</tr></thead>
      <tbody>${potong.map((r, i) => `<tr class="${klik ? "klik" : ""}${dipilih !== null && r === dipilih ? " dipilih" : ""}" data-i="${i}">${kolom.map((c) =>
        `<td class="${c.num ? "n" : ""}" title="${c.html ? "" : esc(c.f ? c.f(r) : r[c.k])}">${tampil(r, c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="kaki-tabel"><span>${fmt(hal * ukuran + 1)}–${fmt(Math.min(n, (hal + 1) * ukuran))} dari ${fmt(n)}</span>
      <span><button class="tombol-kecil" data-a="sebelum" ${hal === 0 ? "disabled" : ""}>Sebelumnya</button>
      <button class="tombol-kecil" data-a="berikut" ${hal >= maksHal ? "disabled" : ""}>Berikutnya</button></span></div>`;
    wadah.querySelectorAll("th.urut").forEach((th) => th.onclick = () => {
      if (kunci === th.dataset.k) naik = !naik; else { kunci = th.dataset.k; naik = !kolom.find((c) => c.k === kunci).num; }
      render();
    });
    wadah.querySelectorAll("[data-a]").forEach((b) => b.onclick = () => { hal += b.dataset.a === "berikut" ? 1 : -1; render(); });
    if (klik) wadah.querySelectorAll("tbody tr").forEach((tr) => tr.onclick = () => { dipilih = potong[+tr.dataset.i]; render(); klik(dipilih); });
  }
  return {
    setData(d) { data = d || []; hal = 0; render(); },
    urut(k, asc) { kunci = k; naik = asc; render(); },
    pilih(r) { dipilih = r; const i = data.indexOf(r); if (i >= 0 && !kunci) hal = Math.floor(i / ukuran); render(); },
  };
}

/* ---------------- peta ---------------- */
function buatPeta(id) {
  const map = L.map(id, {preferCanvas: true, zoomControl: true});
  siapkanPane(map);
  const dasar = petaDasar();
  dasar[S.dasar].addTo(map);
  if (S.meta.bounds) map.fitBounds(S.meta.bounds); else map.setView([0.2, 114], 6);
  L.control.scale({imperial: false, position: "bottomright"}).addTo(map);
  const ent = {map, dasar, aktif: dasar[S.dasar]};
  S.peta.push(ent);
  return map;
}
function gantiDasar(nama) {
  S.dasar = nama;
  S.peta.forEach((p) => { p.map.removeLayer(p.aktif); p.aktif = p.dasar[nama]; p.aktif.addTo(p.map); });
}

function kontrolLapisan(map, daftar, legendaFn) {
  const K = L.Control.extend({
    options: {position: "topright"},
    onAdd() {
      const d = L.DomUtil.create("div", "kontrol-lapisan");
      d.innerHTML = daftar.map((x) => `<label><input type="checkbox" data-k="${x.k}" ${x.on ? "checked" : ""} ${x.lapis ? "" : "disabled"}> ${esc(x.label)}</label>`).join("") +
        `<label class="slider" style="margin-top:6px">Opasitas raster <input type="range" min="0.2" max="1" step="0.1" value="0.9" data-op style="width:80px"></label>`;
      L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
      d.querySelectorAll("input[type=checkbox]").forEach((cb) => cb.onchange = () => {
        const x = daftar.find((y) => y.k === cb.dataset.k);
        if (cb.checked) x.lapis.addTo(map); else map.removeLayer(x.lapis);
        x.on = cb.checked; urutkan(); legendaFn();
      });
      d.querySelector("[data-op]").oninput = (e) => daftar.filter((x) => x.raster && x.lapis).forEach((x) => x.lapis.setOpacity(+e.target.value));
      return d;
    },
  });
  const urutkan = () => daftar.forEach((x) => { if (x.on && x.lapis && x.lapis.bringToFront && x.depan) x.lapis.bringToFront(); });
  daftar.forEach((x) => { if (x.on && x.lapis) x.lapis.addTo(map); });
  urutkan();
  new K().addTo(map);
}
function kontrolLegenda(map) {
  const K = L.Control.extend({options: {position: "bottomleft"},
    onAdd() { const d = L.DomUtil.create("div", "legenda"); L.DomEvent.disableScrollPropagation(d); return d; }});
  const k = new K().addTo(map);
  return (html) => { k.getContainer().innerHTML = html; k.getContainer().style.display = html ? "block" : "none"; };
}

/* ---------------- KPI ---------------- */
function setKPI(id, nilai, deltaHTML) {
  const e = $(id); e.textContent = nilai ?? "–"; e.classList.remove("skeleton");
  if (deltaHTML !== undefined) $(id + "-d").innerHTML = deltaHTML || "&nbsp;";
}
const pp = (a, b) => (a === undefined || b === undefined ? null : a - b);
const tandaPP = (x, d = 2) => (x === null ? "–" : `${x >= 0 ? "+" : "−"}${fmt(Math.abs(x), d)} pp`);

function sparkline(id, nilai, sorot) {
  const c = $(id); if (!c || !nilai) return;
  const r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  c.width = w * r; c.height = h * r;
  const ctx = c.getContext("2d"); ctx.scale(r, r); ctx.clearRect(0, 0, w, h);
  const maks = Math.max(...nilai, 1), bw = w / nilai.length;
  nilai.forEach((v, i) => {
    ctx.fillStyle = sorot && i === sorot - 1 ? SERI.negatif : (sorot ? "#CBD5E1" : "#94A3B8");
    const bh = Math.max(1, (v / maks) * (h - 2)); ctx.fillRect(i * bw + 1, h - bh, bw - 2, bh);
  });
}

function perbaruiKPI() {
  const st = S.stats, per = S.periode, b = S.bulan;
  const zona = (z) => (st.zonal_pct_hutan_hilang || []).find((r) => r.periode === per && +r.zona_id === z) || {};
  const bul = st.titik_api_bulanan_2015;
  const total = angka(angkaKunci(st, "Titik api lolos")) ?? S.meta.n_titik;
  const noise = angka(angkaKunci(st, "noise")) ?? ((S.meta.parameter || {}).dbscan_terpilih || {}).pct_noise;
  if (b && bul) {
    const v = (bul.find((r) => +r.bulan === b) || {}).jumlah_titik;
    const totBul = bul.reduce((a, r) => a + r.jumlah_titik, 0);
    setKPI("k-titik", fmt(v), `<b class="netral">${fmt(100 * v / totBul, 1)}%</b> dari total tahunan`);
  } else {
    setKPI("k-titik", fmt(total), noise !== undefined && noise !== null ? `<b class="netral">${fmt(100 - noise, 2)}%</b> di dalam kluster` : "");
  }
  sparkline("k-titik-s", bul ? bul.map((r) => r.jumlah_titik) : null, b);
  const kl = zona(0), b1 = zona(1), ko = zona(99);
  setKPI("k-hkl", kl.pct_hilang !== undefined ? fmt(kl.pct_hilang, 2) + "%" : "–",
    kl.pct_hilang !== undefined ? `<b class="naik">${tandaPP(pp(kl.pct_hilang, ko.pct_hilang))}</b> vs kontrol (${fmt(ko.pct_hilang, 2)}%)` : "");
  setKPI("k-hb1", b1.pct_hilang !== undefined ? fmt(b1.pct_hilang, 2) + "%" : "–",
    b1.pct_hilang !== undefined ? `<b class="naik">${tandaPP(pp(b1.pct_hilang, ko.pct_hilang))}</b> vs kontrol` : "");
  const or = (st.uji_chi_square_odds_ratio || []).find((r) => r.periode === per && String(r.perbandingan).startsWith("kluster"));
  setKPI("k-or", or ? fmt(or.odds_ratio, 2) : "–", or ? `<b class="naik">×${fmt(or.odds_ratio, 1)}</b> odds kontrol (OR = 1)` : "");
  const km = (st.uji_jarak_spearman_logit || []).find((r) => r.data === `${per} penuh`);
  setKPI("k-km", km ? fmt(km.OR_per_km, 4) : "–", km ? `<b class="turun">−${fmt(100 * (1 - km.OR_per_km), 1)}%</b> odds per km` : "");
}

/* ---------------- utama ---------------- */
(async function () {
  const [meta, stats, batas, kluster, zona, grid, validasi] = await Promise.all([
    muatAman("meta.json", {}), muatAman("stats.json", {}), muatAman("batas.geojson"), muatAman("kluster.geojson"),
    muatAman("zona.geojson"), muatAman("titik_api_grid.json"), muatAman("validasi.json", [])]);
  S.meta = meta; S.stats = stats;

  // filter global
  BULAN.forEach((b, i) => $("f-bulan").insertAdjacentHTML("beforeend", `<option value="${i + 1}">${b}</option>`));
  Object.keys(petaDasar()).forEach((n) => $("f-dasar").insertAdjacentHTML("beforeend", `<option ${n === S.dasar ? "selected" : ""}>${n}</option>`));

  // peta utama
  const map = buatPeta("peta-utama");
  const lap = {};
  if (batas) lap.batas = L.geoJSON(batas, {style: {color: "#0F172A", weight: 1, fill: false}, interactive: false});
  if (grid) lap.api = lapisanGridApi(grid, {popup: true});
  const idLapis = new Map();
  let modeSimbol = "polos";
  if (kluster) lap.kluster = L.geoJSON(kluster, {style: (f) => gayaKluster(f, modeSimbol),
    onEachFeature: (f, ly) => { ly.bindPopup(popupKluster(f.properties)); idLapis.set(+f.properties.klaster_id, ly); }});
  if (zona) lap.zona = L.geoJSON(zona, {style: gayaZona, onEachFeature: (f, ly) => ly.bindTooltip(namaZona(f.properties.jenis), {sticky: true})});
  if (meta.raster_bounds) {
    lap.transisi = L.imageOverlay(DATA + "raster_transisi.png", meta.raster_bounds, {opacity: 0.9, className: "piksel"});
    lap.hilang = L.imageOverlay(DATA + "raster_hilang.png", meta.raster_bounds, {opacity: 0.9, className: "piksel"});
  }
  if (validasi.length) lap.validasi = L.layerGroup(validasi.map((t) => L.circleMarker([t.lat, t.lon], {radius: 4, color: warnaValidasi(t), weight: 2,
    fillColor: t.benar === false ? "#fff" : warnaValidasi(t), fillOpacity: 1}).bindPopup(`<b>Titik ${esc(t.id)}</b><br>Peta: ${esc(t.nama_peta)}<br>Referensi: ${esc(t.nama_ref || "tak dapat ditentukan")}`)));
  const daftar = [
    {k: "zona", label: "Zona buffer dan kontrol", lapis: lap.zona, on: false, leg: "zona"},
    {k: "transisi", label: "Transisi 2014–2016", lapis: lap.transisi, on: false, raster: true, leg: "transisi"},
    {k: "hilang", label: "% hutan hilang 2014–2016", lapis: lap.hilang, on: false, raster: true, leg: "hilang"},
    {k: "api", label: "Titik api 2015 (grid)", lapis: lap.api, on: true, leg: "api"},
    {k: "kluster", label: "Kluster DBSCAN", lapis: lap.kluster, on: true, depan: true, leg: "kluster"},
    {k: "validasi", label: "Titik validasi", lapis: lap.validasi, on: false, leg: "validasi"},
    {k: "batas", label: "Batas Kalimantan", lapis: lap.batas, on: true, depan: true},
  ];
  const setLeg = kontrolLegenda(map);
  const perbaruiLegenda = () => setLeg(daftar.filter((x) => x.on && x.leg && x.lapis).map((x) => x.leg === "kluster" && modeSimbol === "hilang" ? LEGENDA.hilang() : LEGENDA[x.leg](meta)).join(""));
  kontrolLapisan(map, daftar, perbaruiLegenda);
  perbaruiLegenda();

  $("f-simbol").onchange = (e) => { modeSimbol = e.target.value; if (lap.kluster) lap.kluster.setStyle((f) => gayaKluster(f, modeSimbol)); perbaruiLegenda(); };
  $("b-perbesar").onclick = (e) => { const p = $("peta-utama"); p.classList.toggle("besar"); e.target.textContent = p.classList.contains("besar") ? "Perkecil" : "Perbesar"; map.invalidateSize(); };
  $("f-dasar").onchange = (e) => gantiDasar(e.target.value);
  $("f-bulan").onchange = (e) => { S.bulan = +e.target.value; if (lap.api) lap.api.setBulan(S.bulan); perbaruiKPI(); };
  $("f-periode").onchange = (e) => { S.periode = e.target.value; perbaruiPeriode(); };

  // tabel kluster
  const rowsKl = kluster ? kluster.features.map((f) => f.properties) : [];
  const tKl = TabelUrut($("tabel-kluster"), {ukuran: 8, kolom: [
    {k: "klaster_id", label: "Kluster", f: (r) => "#" + r.klaster_id, urut: (r) => +r.klaster_id},
    {k: "n_titik", label: "Titik api", num: true}, {k: "luas_ha", label: "Luas (ha)", num: true},
    {k: "hutan_awal_ha", label: "Hutan 2014 (ha)", num: true}, {k: "pct_hilang", label: "Hilang 2014–16 (%)", num: true, d: 2},
    {k: "pct_terbakar", label: "Terbakar MCD64A1 (%)", num: true, d: 1}],
    pesanKosong: kluster ? "Tidak ada kluster yang cocok dengan pencarian" : "Data kluster belum tersedia",
    klik: (r) => { const ly = idLapis.get(+r.klaster_id); if (!ly) return; if (!map.hasLayer(lap.kluster)) lap.kluster.addTo(map);
      map.flyToBounds(ly.getBounds().pad(0.6), {duration: 0.8}); setTimeout(() => ly.openPopup(), 850);
      $("peta-utama").scrollIntoView({behavior: "smooth", block: "center"}); }});
  tKl.setData(rowsKl); tKl.urut("n_titik", false);
  $("cari-kluster").oninput = (e) => { const q = e.target.value.replace("#", "").trim(); tKl.setData(q ? rowsKl.filter((r) => String(r.klaster_id).includes(q)) : rowsKl); };

  // tabel uji
  const logit = (stats.uji_logit_cluster_robust || []).filter((r) => r.blok_m === undefined || +r.blok_m === 5000);
  TabelUrut($("tabel-logit"), {ukuran: 8, kolom: [{k: "data", label: "Data"}, {k: "spesifikasi", label: "Model"},
    {k: "blok_m", label: "Blok (m)", num: true}, {k: "OR_per_km", label: "OR per km", num: true, d: 4},
    {k: "OR_CI95_robust", label: "SK 95%", f: (r) => String(r.OR_CI95_robust ?? "–").replace(/(\d)\.(\d)/g, "$1,$2")},
    {k: "p_robust", label: "p", num: true, f: (r) => fmtP(nilaiP(r)), urut: (r) => nilaiP(r)}], pesanKosong: "Data belum tersedia"}).setData(logit);
  TabelUrut($("tabel-cem"), {kolom: [{k: "periode", label: "Periode"}, {k: "pct_hilang_kluster", label: "Kluster (%)", num: true, d: 2},
    {k: "pct_hilang_kontrol_setara", label: "Kontrol setara (%)", num: true, d: 2}, {k: "selisih_pp", label: "Selisih (pp)", num: true, d: 2},
    {k: "selisih_CI95", label: "SK 95%", f: (r) => String(r.selisih_CI95 ?? "–").replace(/(\d)\.(\d)/g, "$1,$2")},
    {k: "OR_setara", label: "OR", num: true, d: 3}], pesanKosong: "Data belum tersedia"}).setData(stats.uji_cem_kluster_vs_kontrol);
  TabelUrut($("tabel-moran"), {kolom: [{k: "data", label: "Data"}, {k: "model", label: "Model"}, {k: "k_tetangga", label: "k", num: true},
    {k: "moran_I_residual", label: "Moran's I", num: true, d: 4}, {k: "p_permutasi", label: "p", num: true, d: 3}], pesanKosong: "Data belum tersedia"})
    .setData(stats.moran_residual_logit);

  function perbaruiPeriode() {
    perbaruiKPI();
    grafikHilangZona("g-zona", stats, S.periode, `Hutan hilang per zona, ${S.periode.replace("-", "–")}`);
    grafikOR("g-or", stats, S.periode, `Rasio odds vs kontrol, ${S.periode.replace("-", "–")}`);
    grafikJarak("g-jarak", stats, S.periode, `Hutan hilang menurut jarak, ${S.periode.replace("-", "–")}`);
  }
  perbaruiPeriode();
  grafikLintasan("g-lintasan", stats, "Lintasan hutan 2014–2020");
  grafikTriangulasi("g-tri", stats, "Tiga produk per zona");

  // sub-tab
  const init = {};
  function bukaTab(nama) {
    document.querySelectorAll(".sub-tab button").forEach((b) => b.classList.toggle("aktif", b.dataset.tab === nama));
    document.querySelectorAll(".isi-tab").forEach((t) => t.classList.toggle("aktif", t.id === "tab-" + nama));
    if (nama === "dbscan" && !init.dbscan) init.dbscan = siapkanDbscan();
    if (nama === "validasi" && !init.validasi) init.validasi = siapkanValidasi(validasi);
    setTimeout(() => S.peta.forEach((p) => p.map.invalidateSize()), 50);
    history.replaceState(null, "", nama === "uji" ? location.pathname : "#" + nama);
  }
  document.querySelectorAll(".sub-tab button").forEach((b) => b.onclick = () => bukaTab(b.dataset.tab));
  const hash = location.hash.replace("#", "");
  if (["dbscan", "validasi"].includes(hash)) { bukaTab(hash); setTimeout(() => document.querySelector(".sub-tab").scrollIntoView({behavior: "smooth"}), 300); }
})();

/* ---------------- demo DBSCAN ---------------- */
async function siapkanDbscan() {
  const demo = await muatAman("dbscan_demo.json");
  const map = buatPeta("peta-dbscan");
  if (!demo || !demo.jendela || !demo.jendela.length) {
    $("g-dbscan").parentElement.innerHTML = `<div class="kosong">Data demo belum tersedia (dbscan_demo.json)</div>`; return;
  }
  const EPS0 = +demo.eps_notebook || 1500, MIN0 = +demo.minpts_notebook || 10;
  demo.jendela.forEach((w, i) => $("d-area").insertAdjacentHTML("beforeend", `<option value="${i}">${esc(w.nama)}, ${fmt(w.n)} titik</option>`));
  let w = null, label = null, labelNb = null, warnaLabel = null;
  const lapis = new CanvasLayer({data: null, gambar(ctx, m, d) {
    const pakaiNb = $("d-notebook").checked, lab = pakaiNb ? labelNb : label, warna = pakaiNb ? warnaLabel.nb : warnaLabel.demo;
    for (let i = 0; i < d.lon.length; i++) {
      const p = m.latLngToContainerPoint([d.lat[i], d.lon[i]]);
      if (lab[i] < 0) { ctx.fillStyle = "rgba(100,116,139,.55)"; ctx.fillRect(p.x - 1, p.y - 1, 2, 2); }
      else { ctx.fillStyle = warna.get(lab[i]) || "#475569"; ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, 6.283); ctx.fill(); }
    }
  }});
  lapis.addTo(map);
  const warnaUrutUkuran = (lab) => {
    const r = ringkasLabel(lab), urut = [...r.ukuran.entries()].sort((a, b) => b[1] - a[1]), m = new Map();
    urut.forEach(([l], i) => m.set(l, PALET_KLUSTER[i % PALET_KLUSTER.length]));
    return {m, r, urut};
  };
  function pilihArea(i) {
    w = demo.jendela[i];
    labelNb = Int32Array.from(w.cid, (c) => (c > 0 ? c : -1));
    map.fitBounds(L.latLngBounds(w.lat.map((la, k) => [la, w.lon[k]])), {padding: [10, 10]});
    jalankan();
  }
  function jalankan() {
    const eps = +$("d-eps").value, mp = +$("d-min").value;
    $("d-jalan").disabled = true; $("d-jalan").textContent = "Memproses…";
    setTimeout(() => {
      const t0 = performance.now();
      const hasil = dbscan(Float64Array.from(w.x), Float64Array.from(w.y), eps, mp);
      const dt = performance.now() - t0;
      label = hasil.label;
      const a = ari(label, labelNb);
      const d = warnaUrutUkuran(label), nb = warnaUrutUkuran(labelNb);
      warnaLabel = {demo: d.m, nb: nb.m};
      lapis.setData(w);
      const sama = eps === EPS0 && mp === MIN0;
      setKPI("d-k", fmt(d.r.nKluster), `<b class="netral">${d.r.nKluster - nb.r.nKluster >= 0 ? "+" : "−"}${fmt(Math.abs(d.r.nKluster - nb.r.nKluster))}</b> vs notebook (${fmt(nb.r.nKluster)})`);
      setKPI("d-n", fmt(d.r.pctDerau, 1) + "%", `<b class="netral">${tandaPP(d.r.pctDerau - nb.r.pctDerau, 1)}</b> vs notebook (${fmt(nb.r.pctDerau, 1)}%)`);
      setKPI("d-b", fmt(d.r.terbesar), `vs notebook ${fmt(nb.r.terbesar)} titik`);
      setKPI("d-ari", fmt(a, 3), `<b class="${a >= 0.9 ? "turun" : a >= 0.5 ? "netral" : "naik"}">${sama ? "parameter notebook" : `ε ${fmt(EPS0)} m, MinPts ${MIN0}`}</b>; 1 = identik`);
      setKPI("d-t", fmt(dt, 0) + " ms", `${fmt(w.n)} titik, ${fmt(hasil.nInti)} inti`);
      const top = (u) => u.slice(0, 10).map(([, v]) => v);
      const td = top(d.urut), tn = top(nb.urut), n = Math.max(td.length, tn.length);
      buatGrafik("g-dbscan", {type: "bar", data: {labels: Array.from({length: n}, (_, i) => `#${i + 1}`),
        datasets: [{label: `Demo (ε ${fmt(eps)} m, MinPts ${mp})`, data: td, backgroundColor: SERI.utama},
          {label: "Notebook", data: tn, backgroundColor: SERI.kedua}]},
        options: {indexAxis: "y", plugins: {title: {display: true, text: "Sepuluh kluster terbesar"},
          tooltip: {callbacks: {label: (c) => `${c.dataset.label}: ${fmt(c.raw)} titik`}}},
          scales: {x: {title: {display: true, text: "Jumlah titik"}}, y: {grid: {display: false}}}}});
      $("d-jalan").disabled = false; $("d-jalan").textContent = "Jalankan";
    }, 20);
  }
  const keluaran = () => { $("d-eps-o").textContent = fmt(+$("d-eps").value) + " m"; $("d-min-o").textContent = $("d-min").value; };
  $("d-eps").oninput = keluaran; $("d-min").oninput = keluaran;
  $("d-eps").onchange = jalankan; $("d-min").onchange = jalankan;
  $("d-jalan").onclick = jalankan;
  $("d-reset").onclick = () => { $("d-eps").value = EPS0; $("d-min").value = MIN0; keluaran(); jalankan(); };
  $("d-notebook").onchange = () => lapis.redraw();
  $("d-area").onchange = (e) => pilihArea(+e.target.value);
  $("d-eps").value = EPS0; $("d-min").value = MIN0; keluaran();
  pilihArea(0);
}

/* ---------------- validasi ---------------- */
function siapkanValidasi(titik) {
  const st = S.stats, map = buatPeta("peta-validasi");
  if (!titik || !titik.length) { $("tabel-validasi").innerHTML = `<div class="kosong">Data validasi belum tersedia (validasi.json)</div>`; return; }
  const det = titik.filter((t) => t.benar !== null && t.benar !== undefined);
  const emas = det.filter((t) => t.sumber_ref === "manusia_gold");
  const pct = (a) => (a.length ? 100 * a.filter((t) => t.benar).length / a.length : null);
  setKPI("v-n", fmt(titik.length), `<b class="netral">${fmt(det.length)}</b> dapat ditentukan`);
  setKPI("v-oa", pct(det) === null ? "–" : fmt(pct(det), 1) + "%", emas.length ? `vs subset emas <b class="netral">${fmt(pct(emas), 1)}%</b> (n = ${emas.length})` : "");
  const uaE = (st.akurasi_peta_terhadap_gold_manusia || []).find((r) => +r.kelas_peta === 11);
  const uaV = (st.akurasi_peta_terhadap_vlm_saja || []).find((r) => +r.kelas_peta === 11);
  const ua11 = uaE ? uaE.UA_terhadap_emas_manusia : (pct(emas.filter((t) => t.kelas_peta === 11)) ?? NaN) / 100;
  setKPI("v-ua", fmt(ua11, 3), uaV ? `vs label VLM <b class="netral">${fmt(uaV.UA_terhadap_VLM, 3)}</b>` : "terhadap subset emas");
  const kv = (st.kesepakatan_vlm_manusia || [])[0];
  setKPI("v-k", kv ? fmt(kv.kappa_transisi, 3) : "–", kv ? `<b class="${kv.kappa_transisi >= 0.8 ? "turun" : "naik"}">${kv.kappa_transisi >= 0.8 ? "memenuhi" : "di bawah"}</b> target κ ≥ 0,80` : "");
  const ol = (st.luas_terkoreksi_3kategori || []).find((r) => r.referensi === "emas manusia" && r.kelas_referensi === "hutan hilang");
  setKPI("v-o", ol ? fmt(ol.luas_terkoreksi_ha / 1e6, 2) + " jt ha" : "–",
    ol ? `<b class="turun">−${fmt(100 * (1 - ol.luas_terkoreksi_ha / ol.luas_peta_ha), 0)}%</b> vs peta (${fmt(ol.luas_peta_ha / 1e6, 2)} jt ha)` : "");

  const pena = new Map();
  const lapis = L.layerGroup(titik.map((t) => {
    const m = L.circleMarker([t.lat, t.lon], {radius: 5, color: warnaValidasi(t), weight: 2, fillColor: t.benar === false ? "#fff" : warnaValidasi(t), fillOpacity: 1});
    m.on("click", () => { tampilDetail(t); tV.pilih(t); });
    pena.set(t, m); return m;
  })).addTo(map);
  const setLeg = kontrolLegenda(map); setLeg(LEGENDA.validasi());
  let terpilih = null;
  function tampilDetail(t) {
    if (terpilih) pena.get(terpilih).setStyle({radius: 5, weight: 2});
    terpilih = t; pena.get(t).setStyle({radius: 9, weight: 3}).bringToFront();
    map.flyTo([t.lat, t.lon], Math.max(map.getZoom(), 9), {duration: 0.6});
    const vlm = t.v14 !== undefined && t.v14 !== null ? `${KELAS[t.v14] ?? t.v14} → ${KELAS[t.v16] ?? t.v16}` : "–";
    const status = t.benar === true ? `<span class="lencana pos">Sesuai</span>` : t.benar === false ? `<span class="lencana neg">Tidak sesuai</span>` : `<span class="lencana">Tak dapat ditentukan</span>`;
    $("detail-titik").innerHTML = `<div class="kepala-panel"><h2>Titik ${esc(t.id)}</h2>${status}</div>` +
      (t.panel ? `<img src="${DATA + t.panel}" alt="Panel citra Landsat 8 titik ${esc(t.id)}" loading="lazy">` : `<div class="kosong">Panel citra tidak tersedia</div>`) +
      `<dl><dt>Koordinat</dt><dd class="num">${fmt(t.lat, 4)}, ${fmt(t.lon, 4)}</dd><dt>Kelas peta</dt><dd>${esc(t.kelas_peta)} ${esc(t.nama_peta)}</dd>
       <dt>Referensi</dt><dd>${t.kelas_ref ? esc(t.kelas_ref) + " " + esc(t.nama_ref) : "–"}</dd><dt>Sumber</dt><dd>${esc(sumberNama(t.sumber_ref))}</dd>
       <dt>VLM</dt><dd>${esc(vlm)}${t.keyakinan ? ` (keyakinan ${t.keyakinan}/5)` : ""}</dd>
       <dt>Hansen 2015–16</dt><dd>${t.hansen_hilang_1516 !== undefined ? (t.hansen_hilang_1516 >= 5 / 9 ? "hilang" : "tidak hilang") + ` (${fmt(100 * t.hansen_hilang_1516, 0)}% kotak 90 m)` : "–"}</dd></dl>` +
      (t.alasan ? `<div class="alasan">${esc(t.alasan)}</div>` : "");
  }
  const sumberNama = (s) => ({manusia_gold: "Penulis (subset emas)", manusia_tinjau: "Penulis (tinjauan)", vlm: "VLM terverifikasi",
    vlm_tanpa_verifikasi: "VLM tanpa verifikasi", tidak_dapat_ditentukan: "Tak dapat ditentukan"}[s] || s || "–");
  const tV = TabelUrut($("tabel-validasi"), {ukuran: 10, kolom: [
    {k: "id", label: "ID"}, {k: "kelas_peta", label: "Kelas peta", f: (r) => `${r.kelas_peta} ${r.nama_peta}`, urut: (r) => r.kelas_peta},
    {k: "kelas_ref", label: "Referensi", f: (r) => (r.kelas_ref ? `${r.kelas_ref} ${r.nama_ref}` : "–"), urut: (r) => r.kelas_ref},
    {k: "sumber_ref", label: "Sumber", f: (r) => sumberNama(r.sumber_ref)},
    {k: "v14", label: "VLM", f: (r) => (r.v14 !== undefined && r.v14 !== null ? `${r.v14}${r.v16}` : "–"), urut: (r) => (r.v14 ?? -1) * 10 + (r.v16 ?? 0)},
    {k: "benar", label: "Status", html: true, urut: (r) => (r.benar === true ? 2 : r.benar === false ? 1 : 0),
      f: (r) => (r.benar === true ? `<span class="lencana pos">Sesuai</span>` : r.benar === false ? `<span class="lencana neg">Tidak sesuai</span>` : `<span class="lencana">Tak dapat ditentukan</span>`)}],
    klik: (r) => tampilDetail(r)});
  [...new Set(titik.map((t) => t.kelas_peta))].sort().forEach((k) => {
    const t = titik.find((x) => x.kelas_peta === k);
    $("v-f-kelas").insertAdjacentHTML("beforeend", `<option value="${k}">${k} ${esc(t.nama_peta)}</option>`);
  });
  function saring() {
    const k = $("v-f-kelas").value, s = $("v-f-status").value, q = $("v-cari").value.trim();
    const hasil = titik.filter((t) => (!k || String(t.kelas_peta) === k) &&
      (!s || (s === "1" && t.benar === true) || (s === "0" && t.benar === false) || (s === "-" && (t.benar === null || t.benar === undefined))) &&
      (!q || String(t.id).includes(q)));
    tV.setData(hasil);
    lapis.eachLayer((m) => lapis.removeLayer(m)); hasil.forEach((t) => lapis.addLayer(pena.get(t)));
  }
  ["v-f-kelas", "v-f-status"].forEach((id) => $(id).onchange = saring); $("v-cari").oninput = saring;
  saring();
  grafikOlofsson("g-olofsson", st, "Luas peta dan terkoreksi (juta ha)");
  const kelasV = [11, 13, 14, 15].filter((k) => titik.some((t) => t.kelas_peta === k));
  const uaDari = (tabel, kol, k) => { const r = (st[tabel] || []).find((x) => +x.kelas_peta === k); return r ? r[kol] : null; };
  const uaHit = (k, sumber) => { const a = det.filter((t) => t.kelas_peta === k && (!sumber || t.sumber_ref === sumber)); return a.length ? a.filter((t) => t.benar).length / a.length : null; };
  buatGrafik("g-ua", {type: "bar", data: {labels: kelasV.map((k) => `${k} ${namaTransisi(k).replace("Hutan → ", "→ ")}`),
    datasets: [{label: "Terhadap subset emas", backgroundColor: SERI.utama, data: kelasV.map((k) => uaDari("akurasi_peta_terhadap_gold_manusia", "UA_terhadap_emas_manusia", k) ?? uaHit(k, "manusia_gold"))},
      {label: "Terhadap referensi gabungan", backgroundColor: SERI.kedua, data: kelasV.map((k) => uaHit(k))}]},
    options: {indexAxis: "y", plugins: {title: {display: true, text: "Akurasi pengguna per kelas"},
      tooltip: {callbacks: {label: (c) => `${c.dataset.label}: ${fmt(c.raw, 3)}`}}},
      scales: {x: {min: 0, max: 1, title: {display: true, text: "Akurasi pengguna"}}, y: {grid: {display: false}}}}});
}
