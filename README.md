# Dashboard Kebakaran Hutan 2015 dan Perubahan Tutupan Lahan Kalimantan

Situs statis dengan dua halaman:

| Halaman | Isi |
|---|---|
| `index.html` (Cerita) | Narasi bergaya StoryMap: latar belakang, rumusan masalah, data dan metode dengan peta yang berubah saat digulir, implementasi GeoAI, hasil, kesimpulan, dan daftar pustaka. |
| `geoportal.html` (Geoportal) | Dasbor: KPI, peta berlapis, tabel kluster, uji statistik, demo DBSCAN di browser, dan penjelajah titik validasi. |

Semua angka pada kedua halaman dibaca dari folder `data/`. Folder ini tidak berisi data contoh: isi `data/` dibuat dari keluaran notebook `klaster_titik_kalimantan_colab10.ipynb` melalui langkah 1 dan 2 di bawah.

## Struktur folder

```
Dashboard/
├── index.html, geoportal.html
├── assets/css, assets/js           kode situs
├── assets/vendor                   Leaflet 1.9.4 dan Chart.js 4.4.4 (disertakan, tanpa CDN)
├── siapkan_data/
│   ├── siapkan_data_dashboard.ipynb   dijalankan di Google Colab
│   └── siapkan_data_dashboard.py      fungsi yang sama untuk dijalankan lokal
├── unduh_data.py                   mengunduh dashboard_data.zip dari Drive ke data/
└── data/                           dibuat oleh unduh_data.py
```

## 1. Menyiapkan data di Google Colab

1. Unggah `siapkan_data/siapkan_data_dashboard.ipynb` ke Google Colab.
2. Jalankan semua sel. Notebook memasang Google Drive, membaca `MyDrive/kalimantan_hotspot/`, lalu menulis `MyDrive/kalimantan_hotspot/dashboard_data.zip`.

Berkas yang dibaca (nama dari notebook pemrosesan):

| Berkas | Dipakai untuk |
|---|---|
| `data_proc/batas_kalimantan.gpkg` | batas wilayah |
| `data_proc/zona_analisis_proj.gpkg` | poligon kluster, buffer 0–10 km, kontrol |
| `data_proc/klaster_titik_2015.gpkg` | grid kepadatan titik api dan demo DBSCAN |
| `hasil/atribut_kluster.csv`, `zonal_per_kluster_2014_2016.csv`, `triangulasi_terbakar_per_kluster.csv` | atribut kluster |
| `hasil/transisi_2014_2016_ikhtisar.tif` | peta transisi dan % hutan hilang |
| `hasil/titik_validasi_isi.csv`, `hasil/vlm_*/` | titik validasi, label VLM, panel citra |
| `hasil/*.csv` lain dan `parameter_log.json` | grafik, tabel uji, dan angka pada narasi |

Berkas yang tidak ditemukan dicatat di `meta.json`, dan bagian dashboard yang membutuhkannya menampilkan "Data belum tersedia".

## 2. Mengunduh data ke folder dashboard

Pilih salah satu cara.

**Tautan berbagi Drive**

1. Di Google Drive, klik kanan `dashboard_data.zip` > Bagikan > Akses umum: **Siapa saja yang memiliki link**, lalu salin link.
2. Jalankan di folder ini:
   ```
   pip install gdown
   python unduh_data.py --url "https://drive.google.com/file/d/.../view?usp=sharing"
   ```
   Link disimpan di `drive_config.json`, sehingga pembaruan berikutnya cukup `python unduh_data.py`.

**Google Drive for desktop**

```
python unduh_data.py --dari "G:/My Drive/kalimantan_hotspot/dashboard_data.zip"
```

## 3. Menguji di komputer

```
python -m http.server 8000
```

Buka `http://localhost:8000`. Halaman tidak dapat memuat data bila dibuka langsung dengan klik ganda (`file://`).

## 4. Publikasi gratis dengan GitHub Pages

1. Buat repositori publik baru di GitHub, misalnya `dashboard-kebakaran-kalimantan`.
2. Unggah seluruh isi folder ini, termasuk `data/` (Add file > Upload files, atau `git push`).
3. Buka Settings > Pages > Build and deployment, pilih Source **Deploy from a branch**, branch **main**, folder **/ (root)**, lalu Save.
4. Situs tersedia di `https://NAMA-PENGGUNA.github.io/dashboard-kebakaran-kalimantan/` setelah satu sampai dua menit.

Untuk memperbarui data: jalankan ulang langkah 1 dan 2, lalu unggah ulang folder `data/`.

### Cara cepat dan aman: `push_github.ps1`

Buat repositori **kosong** di GitHub (tanpa README, .gitignore, atau license), lalu jalankan di folder ini:

```
powershell -ExecutionPolicy Bypass -File .\push_github.ps1 -RepoUrl https://github.com/NAMA/REPO.git
```

Skrip memeriksa folder `data/`, melengkapi `.gitignore` (antara lain `drive_config.json` dan `*.zip`), menolak berkas > 95 MB serta berkas yang berisi kunci API, token, atau kunci privat, menampilkan daftar perubahan, dan baru melakukan push setelah dijawab `y`. Skrip tidak memakai `--force` dan tidak menyimpan kata sandi; login GitHub muncul di jendela browser. Pembaruan berikutnya cukup `powershell -ExecutionPolicy Bypass -File .\push_github.ps1`.


## Basemap

| Pilihan | Sumber dan lisensi |
|---|---|
| EOX Terrain Light, bawaan | Terrain Light oleh EOX IT Services GmbH (data © OpenStreetMap contributors dan lainnya), dengan label EOX overlay |
| Topografi (hillshade) | OpenStreetMap (ODbL) yang ditampilkan abu-abu, dengan hillshade yang dihitung di browser dari AWS Terrain Tiles (SRTM, GMTED, ETOPO1; data terbuka) |
| OpenTopoMap | © OpenStreetMap, SRTM; gaya © OpenTopoMap (CC-BY-SA) |
| Citra Sentinel-2 2016 | Sentinel-2 cloudless 2016 oleh EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), CC BY 4.0; label EOX overlay (data © OpenStreetMap) |
| OpenStreetMap | © OpenStreetMap contributors (ODbL) |

Semua sumber dapat dipakai tanpa kunci API. CARTO tidak dipakai karena kini meminta kunci API. Penggunaan ringan untuk tugas kuliah sesuai dengan kebijakan penyedia tile tersebut.
