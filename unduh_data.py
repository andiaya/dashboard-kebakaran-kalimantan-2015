"""Mengunduh data dashboard dari Google Drive ke folder data/.

Data disiapkan lebih dahulu di Google Colab dengan siapkan_data/siapkan_data_dashboard.ipynb, yang menulis
    MyDrive/kalimantan_hotspot/dashboard_data.zip

Cara 1, tautan berbagi Google Drive (perlu: pip install gdown)
    1. Di Google Drive, klik kanan dashboard_data.zip > Bagikan > Akses umum: "Siapa saja yang memiliki link".
    2. Salin link, lalu jalankan:
           python unduh_data.py --url "https://drive.google.com/file/d/XXXXXXXX/view?usp=sharing"
       Link disimpan di drive_config.json, sehingga pengunduhan berikutnya cukup: python unduh_data.py

Cara 2, Google Drive for desktop (tanpa internet tambahan)
           python unduh_data.py --dari "D:\dashboard_data.zip"
       Argumen --dari juga menerima folder dashboard_data yang belum di-zip.
"""
import argparse, json, os, re, shutil, sys, tempfile, zipfile

AKAR = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(AKAR, "data")
KONFIG = os.path.join(AKAR, "drive_config.json")
WAJIB = ["meta.json", "stats.json", "batas.geojson", "kluster.geojson", "zona.geojson", "titik_api_grid.json",
         "dbscan_demo.json", "validasi.json"]
OPSIONAL = ["raster_transisi.png", "raster_hilang.png"]


def id_dari_url(teks):
    for pola in (r"/d/([A-Za-z0-9_-]{20,})", r"[?&]id=([A-Za-z0-9_-]{20,})", r"^([A-Za-z0-9_-]{20,})$"):
        m = re.search(pola, teks.strip())
        if m:
            return m.group(1)
    raise SystemExit(f"ID berkas Google Drive tidak dikenali dari: {teks}")


def unduh_gdown(file_id, tujuan):
    try:
        import gdown
    except ImportError:
        raise SystemExit("Paket gdown belum terpasang. Jalankan: pip install gdown")
    print(f"Mengunduh berkas Drive {file_id} ...")
    hasil = gdown.download(id=file_id, output=tujuan, quiet=False)
    if not hasil or not os.path.exists(tujuan) or os.path.getsize(tujuan) < 1000:
        raise SystemExit("Unduhan gagal. Pastikan akses berkas di Drive adalah 'Siapa saja yang memiliki link'.")
    return tujuan


def pasang(sumber):
    """Menyalin isi zip atau folder dashboard_data ke data/ (isi data/ lama diganti)."""
    sementara = tempfile.mkdtemp(prefix="dashboard_data_")
    try:
        if os.path.isdir(sumber):
            shutil.copytree(sumber, sementara, dirs_exist_ok=True)
        else:
            with zipfile.ZipFile(sumber) as z:
                for n in z.namelist():                      # tolak jalur yang keluar dari folder tujuan
                    if n.startswith("/") or ".." in n.replace("\\", "/").split("/"):
                        raise SystemExit(f"Jalur tidak aman di dalam zip: {n}")
                z.extractall(sementara)
        isi = sementara
        if not os.path.exists(os.path.join(isi, "meta.json")):     # zip berisi satu folder induk
            sub = [d for d in os.listdir(isi) if os.path.isdir(os.path.join(isi, d))]
            if len(sub) == 1 and os.path.exists(os.path.join(isi, sub[0], "meta.json")):
                isi = os.path.join(isi, sub[0])
        hilang = [f for f in WAJIB if not os.path.exists(os.path.join(isi, f))]
        if "meta.json" in hilang:
            raise SystemExit("meta.json tidak ditemukan: sumber ini bukan keluaran siapkan_data_dashboard.")
        if os.path.isdir(DATA):
            shutil.rmtree(DATA)
        shutil.copytree(isi, DATA)
    finally:
        shutil.rmtree(sementara, ignore_errors=True)
    meta = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf-8"))
    total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DATA) for f in fs)
    print(f"\nData terpasang di {DATA} ({total / 1e6:.1f} MB), dibuat {meta.get('dibuat', '?')}")
    for f in WAJIB + OPSIONAL:
        print(f"  {'ada  ' if os.path.exists(os.path.join(DATA, f)) else 'HILANG'}  {f}")
    n_panel = len(os.listdir(os.path.join(DATA, "panel"))) if os.path.isdir(os.path.join(DATA, "panel")) else 0
    print(f"  panel citra validasi: {n_panel} berkas")
    if meta.get("berkas_hilang"):
        print("Keluaran notebook yang tidak ditemukan saat penyiapan (bagian terkait dilewati):")
        for b in meta["berkas_hilang"]:
            print("  -", b)
    print("\nUji lokal: python -m http.server 8000  lalu buka http://localhost:8000")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--url", help="link berbagi atau ID berkas dashboard_data.zip di Google Drive")
    g.add_argument("--dari", default=r"D:\dashboard_data.zip", help="jalur dashboard_data.zip atau folder dashboard_data (Google Drive for desktop)")
    a = ap.parse_args()
    if a.dari:
        if not os.path.exists(a.dari):
            raise SystemExit(f"Tidak ditemukan: {a.dari}")
        pasang(a.dari)
        return
    url = a.url
    if not url and os.path.exists(KONFIG):
        url = json.load(open(KONFIG, encoding="utf-8")).get("url")
    if not url:
        ap.print_help()
        sys.exit("\nBerikan --url (link Drive) atau --dari (jalur lokal).")
    fid = id_dari_url(url)
    json.dump({"url": url}, open(KONFIG, "w", encoding="utf-8"), indent=1)
    tmp = os.path.join(tempfile.gettempdir(), "dashboard_data.zip")
    pasang(unduh_gdown(fid, tmp))
    os.remove(tmp)


if __name__ == "__main__":
    main()
