/* Halaman Cerita: angka dari data, peta sampul, peta sidecar, dan grafik. */
"use strict";
peringatanData();

const BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const idDesimal = (s) => String(s).replace(/(\d)\.(\d)/g, "$1,$2");

function nilaiCerita(stats, meta, kluster) {
  const P = (meta && meta.parameter) || {};
  const cari = (tabel, fn) => (stats && stats[tabel] ? stats[tabel].find(fn) : undefined);
  const zona = (per, z) => cari("zonal_pct_hutan_hilang", (r) => r.periode === per && +r.zona_id === z);
  const or = (per) => cari("uji_chi_square_odds_ratio", (r) => r.periode === per && String(r.perbandingan).startsWith("kluster"));
  const robust = (per, spes) => cari("uji_logit_cluster_robust", (r) => String(r.data).startsWith(per) && r.spesifikasi === spes && (+r.blok_m === 5000 || r.blok_m === undefined));
  const cem = (per) => cari("uji_cem_kluster_vs_kontrol", (r) => r.periode === per);
  const jarak = (per) => cari("uji_jarak_spearman_logit", (r) => r.data === `${per} penuh`);
  const ua = (k) => cari("akurasi_peta_terhadap_gold_manusia", (r) => +r.kelas_peta === k);
  const olof = (kat) => cari("luas_terkoreksi_3kategori", (r) => r.referensi === "emas manusia" && r.kelas_referensi === kat);
  const tri0 = cari("ringkasan_triangulasi_per_zona", (r) => +r.zona_id === 0);
  const konv = (z) => cari("zonal_konversi_budidaya_pct", (r) => +r.zona_id === z);
  const bulan = stats && stats.titik_api_bulanan_2015;
  const puncak = bulan ? bulan.reduce((a, b) => (b.jumlah_titik > a.jumlah_titik ? b : a)) : null;
  const sens = cari("sensitivitas_dbscan", (r) => +r.eps_m === +P.eps_m && +r.minPts === +P.minpts);
  const dbs = P.dbscan_terpilih || {};
  const kv = cari("kesepakatan_vlm_manusia", () => true);
  const nKl = angka(angkaKunci(stats, "Kluster DBSCAN")) ?? dbs.n_kluster ?? (kluster ? kluster.features.length : null);
  const v = (x, d) => (x === undefined || x === null || Number.isNaN(+x) ? null : fmt(x, d));
  return {
    n_titik: v(angka(angkaKunci(stats, "Titik api lolos")) ?? (meta && meta.n_titik), 0),
    n_kluster: v(nKl, 0), eps: v(P.eps_m, 0), minpts: v(P.minpts, 0),
    pct_noise: v(angka(angkaKunci(stats, "noise")) ?? dbs.pct_noise, 2),
    pct_top10: v(dbs.pct_titik_di_10_kluster_terbesar ?? (sens && sens.pct_titik_di_10_kluster_terbesar), 2),
    bulan_puncak: puncak ? BULAN_PANJANG[puncak.bulan - 1] : null, n_puncak: puncak ? v(puncak.jumlah_titik, 0) : null,
    luas_kluster: v((cari("ringkasan_zona", (r) => +r.zona_id === 0) || {}).luas_ha / 1e6, 2),
    pct_bakar_kluster: v(tri0 && tri0.MCD64_bagian_total_terbakar_pct, 2),
    h_kl_1416: v((zona("2014-2016", 0) || {}).pct_hilang, 3), h_b1_1416: v((zona("2014-2016", 1) || {}).pct_hilang, 3),
    h_b5_1416: v((zona("2014-2016", 5) || {}).pct_hilang, 3), h_ko_1416: v((zona("2014-2016", 99) || {}).pct_hilang, 3),
    h_kl_1620: v((zona("2016-2020", 0) || {}).pct_hilang, 3), h_b1_1620: v((zona("2016-2020", 1) || {}).pct_hilang, 3),
    h_ko_1620: v((zona("2016-2020", 99) || {}).pct_hilang, 3),
    or_kl_1416: v((or("2014-2016") || {}).odds_ratio, 2), or_kl_1620: v((or("2016-2020") || {}).odds_ratio, 2),
    konv_kl: v((konv(0) || {})["Langsung jadi budidaya (2014-2016)"], 3), konv_ko: v((konv(99) || {})["Langsung jadi budidaya (2014-2016)"], 3),
    or_km_1416: v((jarak("2014-2016") || robust("2014-2016", "jarak saja") || {}).OR_per_km, 4),
    or_km_1620: v((jarak("2016-2020") || robust("2016-2020", "jarak saja") || {}).OR_per_km, 4),
    or_inti_1416: v((robust("2014-2016", "inti") || {}).OR_per_km, 4), p_inti_1416: v(nilaiP(robust("2014-2016", "inti")), 3),
    or_inti_1620: v((robust("2016-2020", "inti") || {}).OR_per_km, 4), p_inti_1620: v(nilaiP(robust("2016-2020", "inti")), 3),
    cem_ko_1416: v((cem("2014-2016") || {}).pct_hilang_kontrol_setara, 2), cem_sel_1416: v((cem("2014-2016") || {}).selisih_pp, 2),
    cem_or_1416: v((cem("2014-2016") || {}).OR_setara, 3),
    cem_orci_1416: cem("2014-2016") ? idDesimal(cem("2014-2016").OR_CI95_boot) : null,
    cem_sel_1620: v((cem("2016-2020") || {}).selisih_pp, 2),
    cem_ci_1620: cem("2016-2020") ? idDesimal(cem("2016-2020").selisih_CI95) : null,
    ua_11: v((ua(11) || {}).UA_terhadap_emas_manusia, 3), ua_13: v((ua(13) || {}).UA_terhadap_emas_manusia, 3),
    ua_14: v((ua(14) || {}).UA_terhadap_emas_manusia, 3), ua_15: v((ua(15) || {}).UA_terhadap_emas_manusia, 3),
    olof_hilang: v((olof("hutan hilang") || {}).luas_terkoreksi_ha / 1e6, 2), olof_peta: v((olof("hutan hilang") || {}).luas_peta_ha / 1e6, 2),
    kappa_vlm: v(kv && kv.kappa_transisi, 3),
  };
}

function isiAngka(nilai) {
  document.querySelectorAll("[data-isi]").forEach((e) => {
    const v = nilai[e.dataset.isi];
    if (v === null || v === undefined) { e.textContent = "[nilai]"; e.classList.add("belum"); e.title = "Data tidak ditemukan di folder data/"; }
    else e.textContent = v;
  });
}

/* --------- peta sidecar dengan keadaan per langkah --------- */
function petaCerita(id, legId, lapis, meta) {
  const map = L.map(id, {zoomControl: true, scrollWheelZoom: false, attributionControl: true, preferCanvas: true});
  siapkanPane(map);
  const dasar = petaDasar();
  dasar[DASAR_BAWAAN].addTo(map);
  if (meta && meta.bounds) map.fitBounds(meta.bounds); else map.setView([0.2, 114], 6);
  const aktif = new Set();
  const leg = document.getElementById(legId);
  function atur(nama, opsi = {}) {
    const ingin = new Set(opsi.lapis || []);
    for (const k of [...aktif]) if (!ingin.has(k)) { map.removeLayer(lapis[k]); aktif.delete(k); }
    for (const k of ingin) if (lapis[k] && !aktif.has(k)) { lapis[k].addTo(map); aktif.add(k); }
    if (lapis.batas && aktif.has("batas")) lapis.batas.bringToFront();
    if (opsi.bounds) map.flyToBounds(opsi.bounds, {duration: 1.2, padding: [20, 20]});
    else if (meta && meta.bounds) map.flyToBounds(meta.bounds, {duration: 1.2});
    leg.innerHTML = (opsi.legenda || []).map((l) => LEGENDA[l](meta)).join("");
    leg.style.display = (opsi.legenda || []).length ? "block" : "none";
  }
  return {map, atur};
}

function amatiLangkah(selektor, fn) {
  const obs = new IntersectionObserver((entri) => {
    entri.forEach((e) => {
      if (e.isIntersecting) {
        document.querySelectorAll(selektor).forEach((s) => s.classList.remove("aktif"));
        e.target.classList.add("aktif");
        fn(e.target.dataset.langkah);
      }
    });
  }, {rootMargin: "-45% 0px -45% 0px"});
  document.querySelectorAll(selektor).forEach((s) => obs.observe(s));
}

(async function () {
  const [meta, stats, batas, kluster, zona, grid, validasi] = await Promise.all([
    muatAman("meta.json", {}), muatAman("stats.json", {}), muatAman("batas.geojson"), muatAman("kluster.geojson"),
    muatAman("zona.geojson"), muatAman("titik_api_grid.json"), muatAman("validasi.json", [])]);

  isiAngka(nilaiCerita(stats, meta, kluster));

  // sampul
  const sampul = L.map("peta-sampul", {zoomControl: false, attributionControl: true, dragging: false, scrollWheelZoom: false,
    doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false});
  siapkanPane(sampul);
  petaDasar()[DASAR_BAWAAN].addTo(sampul);
  if (meta.bounds) sampul.fitBounds(meta.bounds, {paddingTopLeft: [500, 0]}); else sampul.setView([0.2, 114], 6);
  if (grid) lapisanGridApi(grid, {opacity: 0.95}).addTo(sampul);

  // lapisan bersama
  const buatLapis = () => {
    const l = {};
    if (batas) l.batas = L.geoJSON(batas, {style: {color: "#0F172A", weight: 1, fill: false}, interactive: false});
    if (grid) l.api = lapisanGridApi(grid);
    if (kluster) {
      l.kluster = L.geoJSON(kluster, {style: (f) => gayaKluster(f), onEachFeature: (f, ly) => ly.bindPopup(popupKluster(f.properties))});
      l.garisKluster = L.geoJSON(kluster, {style: {color: "#0F172A", weight: 0.8, fill: false}, interactive: false});
    }
    if (zona) l.zona = L.geoJSON(zona, {style: gayaZona, interactive: false});
    if (meta.raster_bounds) {
      l.transisi = L.imageOverlay(DATA + "raster_transisi.png", meta.raster_bounds, {opacity: 0.95, className: "piksel"});
      l.hilang = L.imageOverlay(DATA + "raster_hilang.png", meta.raster_bounds, {opacity: 0.95, className: "piksel"});
    }
    if (validasi && validasi.length) l.validasi = L.layerGroup(validasi.map((t) => L.circleMarker([t.lat, t.lon], {radius: 5,
      color: warnaValidasi(t), weight: 2, fillColor: t.benar === false ? "#fff" : warnaValidasi(t), fillOpacity: 1})
      .bindPopup(`<b>Titik ${esc(t.id)}</b><br>Peta: ${esc(t.nama_peta)}<br>Referensi: ${esc(t.nama_ref || "tak dapat ditentukan")}`)));
    return l;
  };
  const klusterTerbesar = kluster && kluster.features.length
    ? L.geoJSON(kluster.features.slice().sort((a, b) => (b.properties.n_titik || 0) - (a.properties.n_titik || 0))[0]).getBounds().pad(2.5) : null;

  const m1 = petaCerita("peta-metode", "leg-metode", buatLapis(), meta);
  const KEADAAN_METODE = {
    api: {lapis: ["batas", "api"], legenda: ["api"]},
    kluster: {lapis: ["batas", "kluster"], legenda: ["kluster"], bounds: klusterTerbesar},
    zona: {lapis: ["batas", "zona", "kluster"], legenda: ["zona"]},
    transisi: {lapis: ["batas", "transisi"], legenda: ["transisi"]},
    hilang: {lapis: ["batas", "hilang", "garisKluster"], legenda: ["hilang"]},
    validasi: {lapis: ["batas", "validasi"], legenda: ["validasi"]},
  };
  m1.atur("api", KEADAAN_METODE.api);
  amatiLangkah("#metode .langkah", (k) => KEADAAN_METODE[k] && m1.atur(k, KEADAAN_METODE[k]));

  const m2 = petaCerita("peta-hasil", "leg-hasil", buatLapis(), meta);
  const KEADAAN_HASIL = {
    "h-pola": {lapis: ["batas", "api", "garisKluster"], legenda: ["api"]},
    "h-1416": {lapis: ["batas", "hilang", "garisKluster"], legenda: ["hilang"], bounds: klusterTerbesar},
    "h-1620": {lapis: ["batas", "zona", "kluster"], legenda: ["zona"], bounds: klusterTerbesar},
    "h-jarak": {lapis: ["batas", "zona", "kluster"], legenda: ["zona"]},
    "h-cem": {lapis: ["batas", "hilang", "garisKluster"], legenda: ["hilang"]},
    "h-validasi": {lapis: ["batas", "validasi"], legenda: ["validasi"]},
  };
  m2.atur("h-pola", KEADAAN_HASIL["h-pola"]);
  amatiLangkah("#hasil .langkah", (k) => KEADAAN_HASIL[k] && m2.atur(k, KEADAAN_HASIL[k]));

  // grafik
  grafikBulanan("g-cerita-bulan", stats);
  grafikSensitivitas("g-cerita-sens", stats, +(meta.parameter || {}).eps_m, +(meta.parameter || {}).minpts, "");
  grafikHilangZona("g-cerita-zona", stats, null, "Hutan hilang per zona (%)");
  grafikLintasan("g-cerita-lintasan", stats);
  grafikJarak("g-cerita-jarak", stats, null, "Hutan hilang menurut jarak");
  grafikOlofsson("g-cerita-olofsson", stats, "Luas peta dan terkoreksi (juta ha)");
})();
