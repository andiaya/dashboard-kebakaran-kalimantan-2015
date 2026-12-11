"""Menyiapkan data dashboard dari keluaran notebook klaster_titik_kalimantan (colab10).

Dijalankan di Google Colab dengan Google Drive terpasang (lihat siapkan_data_dashboard.ipynb), atau secara lokal:
    python siapkan_data_dashboard.py --base "G:/My Drive/kalimantan_hotspot"

Membaca  : <base>/data_proc/*.gpkg, <base>/hasil/*.csv|png|tif, <base>/hasil/vlm_*/...
Menulis  : <base>/dashboard_data/  (GeoJSON, JSON, PNG, JPG ringan untuk web)
           <base>/dashboard_data.zip  (diunduh oleh unduh_data.py ke folder data/ dashboard)
"""
import argparse, glob, json, math, os, re, shutil, zipfile, datetime
import numpy as np
import pandas as pd
import geopandas as gpd
from PIL import Image

CRS_ANALISIS = "+proj=aea +lat_0=0 +lon_0=114 +lat_1=-2 +lat_2=5 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs"
KELAS = {0: "Tidak terpetakan", 1: "Hutan", 2: "Semak/belukar", 3: "Rumput/veg. jarang", 4: "Budidaya/perkebunan",
         5: "Lahan basah", 6: "Terbangun", 7: "Lahan terbuka", 8: "Badan air"}
# kategori raster ikhtisar (sel H5b/H5c notebook): nilai band 1 -> (nama, warna, alfa)
KATEGORI_IKHTISAR = {1: ("Hutan tetap", "#2e7d32", 110), 2: ("Hutan → rumput/veg. jarang", "#c9a227", 235),
                     3: ("Hutan → budidaya", "#e8743b", 235), 4: ("Hutan → lahan basah", "#7b3f00", 235),
                     5: ("Hutan → lainnya", "#64748b", 235)}
KELAS_HILANG = [0, 1, 2.5, 5, 10, 20, 40, 100]          # batas kelas % hutan 2014 yang hilang (sel H5c)
WARNA_HILANG = ["#ffffb2", "#fed976", "#feb24c", "#fd8d3c", "#fc4e2a", "#e31a1c", "#b10026"]
TABEL = [  # (berkas relatif terhadap hasil/, kunci di stats.json)
    ("laporan_filter_titik.csv", None), ("titik_api_bulanan_2015.csv", None), ("sensitivitas_dbscan.csv", None),
    ("sensitivitas_dbscan_ari.csv", None), ("pembanding_hdbscan.csv", None), ("atribut_kluster.csv", None),
    ("ringkasan_zona.csv", None), ("zonal_pct_hutan_hilang.csv", None), ("zonal_lintasan_pct.csv", None),
    ("zonal_konversi_budidaya_pct.csv", None), ("zonal_arah_perubahan_2014_2016.csv", None),
    ("lintasan_hutan_2014_2016_2020.csv", None), ("luas_lintasan_hutan2014.csv", None),
    ("ringkasan_triangulasi_per_zona.csv", None), ("triangulasi_hansen_per_zona_pct.csv", None),
    ("triangulasi_terbakar_per_zona.csv", None), ("uji_chi_square_odds_ratio.csv", None),
    ("uji_jarak_spearman_logit.csv", None), ("uji_logit_cluster_robust.csv", None),
    ("sensitivitas_blok_galat_baku.csv", None), ("uji_ketahanan_respons_hansen.csv", None),
    ("kesesuaian_respons_glc_hansen.csv", None), ("uji_cem_kluster_vs_kontrol.csv", None),
    ("moran_residual_logit.csv", None), ("proporsi_per_kelas_jarak_2014_2016.csv", None),
    ("proporsi_per_kelas_jarak_2016_2020.csv", None), ("confusion_matrix.csv", None), ("akurasi_per_kelas.csv", None),
    ("luas_terkoreksi_3kategori.csv", None), ("luas_terkoreksi_olofsson.csv", None),
    ("ringkasan_angka_kunci.csv", None), ("cek_kelengkapan_luas.csv", None),
    ("{VLM}/kesepakatan_vlm_manusia.csv", "kesepakatan_vlm_manusia"), ("{VLM}/wasit_hansen.csv", "wasit_hansen"),
    ("{VLM}/ablasi/ablasi_komposit.csv", "ablasi_komposit"),
    ("{VLM}/akurasi_peta_terhadap_gold_manusia.csv", "akurasi_peta_terhadap_gold_manusia"),
    ("{VLM}/akurasi_peta_terhadap_vlm_saja.csv", "akurasi_peta_terhadap_vlm_saja"),
]
GAMBAR = ["grafik_titik_bulanan", "grafik_k_distance", "grafik_pct_hilang_per_zona", "grafik_proporsi_vs_jarak",
          "grafik_triangulasi", "peta_zona_analisis", "peta_fraksi_hutan_hilang_2014_2016", "peta_transisi_2014_2016"]


def bersih(o):
    """Ganti NaN/Infinity (tidak sah dalam JSON) dengan None secara rekursif."""
    if isinstance(o, float):
        return None if (math.isnan(o) or math.isinf(o)) else o
    if isinstance(o, dict):
        return {k: bersih(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [bersih(v) for v in o]
    return o


def simpan_json(obj, path, **kw):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(bersih(obj), fh, ensure_ascii=False, allow_nan=False, default=str, **kw)


def log(*a, **k):
    print(*a, flush=True, **k)


def tulis_geojson(gdf, path, presisi=5):
    """GeoJSON WGS84 dengan koordinat dibulatkan (ditulis sendiri agar tipe geometri tetap Polygon/MultiPolygon)."""
    gdf = gdf.to_crs(4326)
    for c in gdf.columns:
        if c != "geometry" and pd.api.types.is_float_dtype(gdf[c]):
            gdf[c] = gdf[c].round(3)
    fc = json.loads(gdf.to_json(drop_id=True, na="null"))

    def bulat(k):
        return [bulat(x) for x in k] if isinstance(k, list) and k and isinstance(k[0], list) else [round(v, presisi) for v in k]
    for f in fc["features"]:
        if f["geometry"]:
            f["geometry"]["coordinates"] = bulat(f["geometry"]["coordinates"])
    fc.pop("bbox", None)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(bersih(fc), fh, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    log(f"  {os.path.basename(path)}: {len(gdf)} fitur, {os.path.getsize(path) / 1e6:.2f} MB")


def hanya_poligon(geom):
    """Ambil bagian poligon saja (make_valid dapat menghasilkan GeometryCollection berisi garis/titik)."""
    import shapely
    from shapely.geometry import MultiPolygon
    bag = [p for p in shapely.get_parts(geom) if p.geom_type in ("Polygon", "MultiPolygon")]
    bag = [q for p in bag for q in (p.geoms if p.geom_type == "MultiPolygon" else [p])]
    if not bag:
        return MultiPolygon()
    return bag[0] if len(bag) == 1 else MultiPolygon(bag)


def sederhanakan(gdf, tol_m):
    g = gdf.to_crs(CRS_ANALISIS).copy()
    g["geometry"] = g.geometry.simplify(tol_m, preserve_topology=True).make_valid().apply(hanya_poligon)
    g = g[~g.geometry.is_empty]
    return g


def baca_csv(path):
    df = pd.read_csv(path)
    df.columns = [str(c).strip() for c in df.columns]
    if "Unnamed: 0" in df.columns:
        df = df.rename(columns={"Unnamed: 0": "zona_id" if "jenis" in df.columns else "baris"})
    return df


def ke_records(df):
    return json.loads(df.to_json(orient="records", force_ascii=False))


def main(base, keluar=None, maks_titik_demo=25000, buat_zip=True):
    PROC, HASIL = f"{base}/data_proc", f"{base}/hasil"
    OUT = keluar or f"{base}/dashboard_data"
    if not os.path.isdir(HASIL):
        raise SystemExit(f"Folder hasil tidak ditemukan: {HASIL}")
    vlm_dirs = sorted(glob.glob(f"{HASIL}/vlm_*"), key=os.path.getmtime)
    VLM = vlm_dirs[-1] if vlm_dirs else None
    log("BASE :", base, "\nVLM  :", VLM)
    shutil.rmtree(OUT, ignore_errors=True)
    for d in ("", "panel", "gambar"):
        os.makedirs(f"{OUT}/{d}", exist_ok=True)
    meta = {"dibuat": datetime.datetime.now().isoformat(timespec="seconds"), "sumber": base, "berkas_hilang": []}
    plog = f"{HASIL}/parameter_log.json"
    meta["parameter"] = json.load(open(plog)) if os.path.exists(plog) else {}

    # 1. batas wilayah
    log("1. Batas Kalimantan")
    p = f"{PROC}/batas_kalimantan.gpkg"
    try:
        kal = gpd.read_file(p, layer="gabungan")
    except Exception:
        kal = gpd.read_file(p)
    kal = gpd.GeoDataFrame({"nama": ["Kalimantan"]}, geometry=[kal.to_crs(CRS_ANALISIS).geometry.union_all()], crs=CRS_ANALISIS)
    kal = sederhanakan(kal, 300)
    tulis_geojson(kal, f"{OUT}/batas.geojson", 4)
    b = kal.to_crs(4326).total_bounds
    meta["bounds"] = [[round(b[1], 3), round(b[0], 3)], [round(b[3], 3), round(b[2], 3)]]

    # 2. zona analisis: kluster + buffer + kontrol
    log("2. Zona analisis")
    zp = f"{PROC}/zona_analisis_proj.gpkg" if os.path.exists(f"{PROC}/zona_analisis_proj.gpkg") else f"{PROC}/zona_analisis.gpkg"
    zona = gpd.read_file(zp)
    atr = baca_csv(f"{HASIL}/atribut_kluster.csv") if os.path.exists(f"{HASIL}/atribut_kluster.csv") else None
    pk = baca_csv(f"{HASIL}/zonal_per_kluster_2014_2016.csv") if os.path.exists(f"{HASIL}/zonal_per_kluster_2014_2016.csv") else None
    bk = baca_csv(f"{HASIL}/triangulasi_terbakar_per_kluster.csv") if os.path.exists(f"{HASIL}/triangulasi_terbakar_per_kluster.csv") else None
    kl = zona[zona.zona_id == 0][["klaster_id", "geometry"]].copy()
    kl["klaster_id"] = kl.klaster_id.astype(int)
    if atr is not None:
        kl = kl.merge(atr[[c for c in ("klaster_id", "n_titik", "frp_sum", "frp_mean", "luas_ha", "peringkat") if c in atr]],
                      on="klaster_id", how="left")
    if pk is not None:
        kl = kl.merge(pk[[c for c in ("klaster_id", "hutan_awal_ha", "hutan_hilang_ha", "pct_hilang") if c in pk]],
                      on="klaster_id", how="left")
    if bk is not None and "pct_terbakar" in bk:
        kl = kl.merge(bk[["klaster_id", "pct_terbakar"]], on="klaster_id", how="left")
    kl = gpd.GeoDataFrame(kl, geometry="geometry", crs=zona.crs).sort_values("peringkat" if "peringkat" in kl else "klaster_id")
    tulis_geojson(sederhanakan(kl, 60), f"{OUT}/kluster.geojson", 5)
    bf = zona[zona.zona_id != 0].dissolve("zona_id", as_index=False)[["zona_id", "jenis", "geometry"]]
    bf_s = pd.concat([sederhanakan(bf[bf.zona_id != 99], 200), sederhanakan(bf[bf.zona_id == 99], 600)])
    tulis_geojson(gpd.GeoDataFrame(bf_s, crs=CRS_ANALISIS), f"{OUT}/zona.geojson", 4)

    # 3. titik api: grid kepadatan bulanan
    log("3. Titik api 2015")
    pkl = f"{PROC}/klaster_titik_2015.gpkg"
    hs = gpd.read_file(pkl if os.path.exists(pkl) else f"{PROC}/hotspot_2015_proj.gpkg")
    if hs.crs is None:
        hs = hs.set_crs(CRS_ANALISIS)
    hs = hs.to_crs(CRS_ANALISIS)
    ll = hs.to_crs(4326)
    lon, lat = ll.geometry.x.values, ll.geometry.y.values
    bulan = pd.to_datetime(hs["acq_date"], errors="coerce").dt.month.fillna(0).astype(int).values
    res = 0.025
    gi, gj = np.floor(lon / res).astype(int), np.floor(lat / res).astype(int)
    g = pd.DataFrame({"i": gi, "j": gj, "b": bulan, "frp": hs["frp"].values if "frp" in hs else 0})
    tot = g.groupby(["i", "j"]).agg(n=("b", "size"), frp=("frp", "sum"))
    pb = g.groupby(["i", "j", "b"]).size().unstack(fill_value=0).reindex(columns=range(1, 13), fill_value=0)
    tot = tot.join(pb)
    grid = {"res": res, "lon": ((tot.index.get_level_values(0) + 0.5) * res).round(4).tolist(),
            "lat": ((tot.index.get_level_values(1) + 0.5) * res).round(4).tolist(), "n": tot.n.astype(int).tolist(),
            "frp": tot.frp.round(1).tolist(), "bulan": tot[list(range(1, 13))].astype(int).values.tolist()}
    simpan_json(grid, f"{OUT}/titik_api_grid.json", separators=(",", ":"))
    meta["n_titik"] = int(len(hs)); meta["grid_res"] = res
    log(f"  titik_api_grid.json: {len(tot)} sel dari {len(hs)} titik")

    # 4. jendela demo DBSCAN (titik mentah + label kluster notebook)
    log("4. Jendela demo DBSCAN")
    cid = hs["CLUSTER_ID"].fillna(0).astype(int).values if "CLUSTER_ID" in hs else np.zeros(len(hs), int)
    X, Y = hs.geometry.x.values, hs.geometry.y.values
    jendela = []
    urutan = (atr.sort_values("peringkat").klaster_id.tolist() if atr is not None and "peringkat" in atr
              else pd.Series(cid[cid > 0]).value_counts().index.tolist())
    for kid in urutan:
        if len(jendela) == 3:
            break
        m = cid == kid
        if m.sum() < 30 or any(abs(np.median(X[m]) - w["cx"]) < 60000 and abs(np.median(Y[m]) - w["cy"]) < 60000 for w in jendela):
            continue
        cx, cy = float(np.median(X[m])), float(np.median(Y[m]))
        half = 30000.0
        while True:
            sel = (np.abs(X - cx) <= half) & (np.abs(Y - cy) <= half)
            if sel.sum() <= maks_titik_demo or half <= 4000:
                break
            half *= 0.85
        idx = np.where(sel)[0]
        if len(idx) > maks_titik_demo:
            idx = idx[np.argsort(np.hypot(X[idx] - cx, Y[idx] - cy))[:maks_titik_demo]]
        x0, y0 = float(X[idx].min()), float(Y[idx].min())
        jendela.append({"cx": cx, "cy": cy, "klaster_utama": int(kid), "half_m": round(half),
                        "n": int(len(idx)), "x0": round(x0), "y0": round(y0),
                        "x": np.round(X[idx] - x0).astype(int).tolist(), "y": np.round(Y[idx] - y0).astype(int).tolist(),
                        "lon": np.round(lon[idx], 5).tolist(), "lat": np.round(lat[idx], 5).tolist(),
                        "cid": cid[idx].tolist(), "bulan": bulan[idx].tolist()})
        log(f"  jendela kluster {kid}: {len(idx)} titik, setengah sisi {half / 1000:.1f} km")
    for k, w in enumerate(jendela):
        w["nama"] = f"Area {k + 1}: sekitar kluster #{w['klaster_utama']} ({np.mean(w['lat']):.2f}°, {np.mean(w['lon']):.2f}°)"
        w.pop("cx"); w.pop("cy")
    simpan_json({"eps_notebook": meta["parameter"].get("eps_m", 1500), "minpts_notebook": meta["parameter"].get("minpts", 10),
                 "jendela": jendela}, f"{OUT}/dbscan_demo.json", separators=(",", ":"))

    # 5. raster ikhtisar 2014-2016 -> PNG transparan
    log("5. Raster ikhtisar transisi")
    tif = f"{HASIL}/transisi_2014_2016_ikhtisar.tif"
    if os.path.exists(tif):
        import rasterio
        with rasterio.open(tif) as src:
            a = src.read(); bd = src.bounds; crs = src.crs
        kat, hil, hut = a[0], a[1].astype(float), a[2].astype(float)
        rgba = np.zeros(kat.shape + (4,), np.uint8)
        for v, (_, warna, alfa) in KATEGORI_IKHTISAR.items():
            m = kat == v
            rgba[m] = [int(warna[i:i + 2], 16) for i in (1, 3, 5)] + [alfa]
        Image.fromarray(rgba, "RGBA").save(f"{OUT}/raster_transisi.png")
        rgba = np.zeros(kat.shape + (4,), np.uint8)
        ok = (a[1] != 255) & (a[2] != 255) & (hut >= 10)
        kls = np.clip(np.digitize(hil, KELAS_HILANG[1:-1]), 0, len(WARNA_HILANG) - 1)
        for k, warna in enumerate(WARNA_HILANG):
            m = ok & (kls == k) & (hil > 0)
            rgba[m] = [int(warna[i:i + 2], 16) for i in (1, 3, 5)] + [90 if k == 0 else 225]
        Image.fromarray(rgba, "RGBA").save(f"{OUT}/raster_hilang.png")
        meta["raster_bounds"] = [[bd.bottom, bd.left], [bd.top, bd.right]]
        meta["raster_crs"] = str(crs)
        meta["kategori_ikhtisar"] = [{"nilai": v, "nama": n, "warna": w} for v, (n, w, _) in KATEGORI_IKHTISAR.items()]
        meta["kelas_hilang"] = {"batas": KELAS_HILANG, "warna": WARNA_HILANG}
        log(f"  raster {kat.shape[1]}×{kat.shape[0]} piksel, {crs}")
    else:
        meta["berkas_hilang"].append("hasil/transisi_2014_2016_ikhtisar.tif")

    # 6. titik validasi + VLM + panel citra
    log("6. Titik validasi dan VLM")
    vi = baca_csv(f"{HASIL}/titik_validasi_isi.csv") if os.path.exists(f"{HASIL}/titik_validasi_isi.csv") else None
    titik = []
    if vi is not None:
        vi["pid"] = vi["id"].astype(int).map(lambda x: f"{x:03d}")
        ref = baca_csv(f"{VLM}/label_referensi_terverifikasi.csv") if VLM and os.path.exists(f"{VLM}/label_referensi_terverifikasi.csv") else None
        if ref is not None:
            ref["pid"] = ref["id"].astype(str).str.zfill(3)
            vi = vi.drop(columns=[c for c in ("kelas_ref", "sumber_ref") if c in vi]).merge(
                ref[["pid", "kelas_ref", "sumber_ref"]], on="pid", how="left")
        hz = baca_csv(f"{VLM}/hansen_per_titik.csv") if VLM and os.path.exists(f"{VLM}/hansen_per_titik.csv") else None
        if hz is not None:
            hz["pid"] = hz["id"].astype(str).str.zfill(3)
            vi = vi.merge(hz.drop(columns="id"), on="pid", how="left")
        vlm = {}
        jl = sorted(glob.glob(f"{VLM}/hasil_vlm_*.jsonl")) if VLM else []
        if jl:
            utama = [f for f in jl if re.search(r"hasil_vlm_both(_run\d+)?\.jsonl$", f)] or jl
            rows = []
            for f in utama:
                for ln in open(f, encoding="utf-8"):
                    try:
                        rows.append(json.loads(ln))
                    except Exception:
                        pass
            hv = pd.DataFrame(rows)
            if len(hv):
                hv["pid"] = hv["id"].astype(str).str.replace(".png", "", regex=False).str.zfill(3)
                for pid, g2 in hv.groupby("pid"):
                    k14 = pd.to_numeric(g2.get("kelas_2014"), errors="coerce").dropna()
                    k16 = pd.to_numeric(g2.get("kelas_2016"), errors="coerce").dropna()
                    vlm[pid] = {"v14": int(k14.mode().iloc[0]) if len(k14) else None,
                                "v16": int(k16.mode().iloc[0]) if len(k16) else None,
                                "keyakinan": int(pd.to_numeric(g2.get("keyakinan"), errors="coerce").min()) if "keyakinan" in g2 and g2["keyakinan"].notna().any() else None,
                                "berawan": bool(g2.get("berawan_atau_kosong", pd.Series([False])).fillna(False).astype(bool).any()),
                                "alasan": str(g2.sort_values("run").iloc[0].get("alasan", "")) if "run" in g2 else str(g2.iloc[0].get("alasan", "")),
                                "n_run": int(len(g2)), "model": str(g2.iloc[0].get("model", ""))}
        panel_dirs = sorted(glob.glob(f"{VLM}/panel_both*_v*")) if VLM else []
        panel_dir = panel_dirs[-1] if panel_dirs else None
        n_panel = 0
        for r in vi.itertuples():
            kref = getattr(r, "kelas_ref", None)
            kref = int(kref) if kref is not None and not pd.isna(kref) else None
            d = {"id": r.pid, "lon": round(float(r.lon), 5), "lat": round(float(r.lat), 5), "kelas_peta": int(r.kelas_peta),
                 "nama_peta": f"{KELAS.get(int(r.kelas_peta) // 10)} → {KELAS.get(int(r.kelas_peta) % 10)}",
                 "kelas_ref": kref,
                 "nama_ref": f"{KELAS.get(kref // 10)} → {KELAS.get(kref % 10)}" if kref else None,
                 "sumber_ref": (getattr(r, "sumber_ref", "") if isinstance(getattr(r, "sumber_ref", ""), str) else ""),
                 "benar": (kref == int(r.kelas_peta)) if kref else None}
            for k in ("hilang_1516", "hilang_1416", "pohon_2014"):
                v = getattr(r, k, None)
                if v is not None and not pd.isna(v):
                    d["hansen_" + k] = round(float(v), 3)
            d.update(vlm.get(r.pid, {}))
            if panel_dir and os.path.exists(f"{panel_dir}/{r.pid}.png"):
                im = Image.open(f"{panel_dir}/{r.pid}.png").convert("RGB")
                im.thumbnail((1100, 1100))
                im.save(f"{OUT}/panel/{r.pid}.jpg", quality=82, optimize=True)
                d["panel"] = f"panel/{r.pid}.jpg"; n_panel += 1
            titik.append(d)
        log(f"  {len(titik)} titik validasi, {len(vlm)} dengan label VLM, {n_panel} panel citra")
    else:
        meta["berkas_hilang"].append("hasil/titik_validasi_isi.csv")
    simpan_json(titik, f"{OUT}/validasi.json", separators=(",", ":"))
    meta["kelas"] = KELAS

    # 7. tabel statistik
    log("7. Tabel statistik")
    stats = {}
    for rel, kunci in TABEL:
        if "{VLM}" in rel and not VLM:
            meta["berkas_hilang"].append(rel); continue
        path = rel.replace("{VLM}", VLM or "") if "{VLM}" in rel else f"{HASIL}/{rel}"
        kunci = kunci or os.path.splitext(os.path.basename(rel))[0]
        if os.path.exists(path):
            stats[kunci] = ke_records(baca_csv(path))
        else:
            meta["berkas_hilang"].append(rel.replace("{VLM}", "hasil/vlm_*"))
    simpan_json(stats, f"{OUT}/stats.json", separators=(",", ":"))
    log(f"  stats.json: {len(stats)} tabel")

    # 8. gambar dari notebook
    log("8. Gambar")
    meta["gambar"] = []
    for nm in GAMBAR:
        p = f"{HASIL}/{nm}.png"
        if os.path.exists(p):
            im = Image.open(p).convert("RGB"); im.thumbnail((1800, 1800))
            im.save(f"{OUT}/gambar/{nm}.jpg", quality=85, optimize=True); meta["gambar"].append(nm)

    simpan_json(meta, f"{OUT}/meta.json", indent=1)
    if meta["berkas_hilang"]:
        log("Berkas tidak ditemukan (bagian terkait di dashboard dilewati):", *meta["berkas_hilang"], sep="\n  ")
    total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    log(f"Selesai: {OUT} ({total / 1e6:.1f} MB)")
    if buat_zip:
        zp = f"{os.path.dirname(OUT)}/dashboard_data.zip"
        with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
            for dp, _, fs in os.walk(OUT):
                for f in fs:
                    z.write(os.path.join(dp, f), os.path.relpath(os.path.join(dp, f), OUT))
        log(f"ZIP : {zp} ({os.path.getsize(zp) / 1e6:.1f} MB)")
        return zp
    return OUT


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default="/content/drive/MyDrive/kalimantan_hotspot", help="folder kalimantan_hotspot di Drive")
    ap.add_argument("--keluar", default=None, help="folder keluaran (bawaan: <base>/dashboard_data)")
    ap.add_argument("--maks-titik-demo", type=int, default=25000)
    a = ap.parse_args()
    main(a.base, a.keluar, a.maks_titik_demo)
