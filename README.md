# Dashboard Kebakaran Hutan 2015 dan Perubahan Tutupan Lahan Kalimantan

Situs statis dengan dua halaman:

| Halaman | Isi |
|---|---|
| `index.html` (Cerita) | Narasi bergaya StoryMap: latar belakang, rumusan masalah, data dan metode dengan peta yang berubah saat digulir, implementasi GeoAI, hasil, kesimpulan, dan daftar pustaka. |
| `geoportal.html` (Geoportal) | Dasbor: KPI, peta berlapis, tabel kluster, uji statistik, demo DBSCAN di browser, dan penjelajah titik validasi. |

Semua angka pada kedua halaman dibaca dari folder `data/`. Folder ini tidak berisi data contoh: isi `data/` dibuat dari keluaran notebook `klaster_titik_kalimantan_colab10.ipynb` melalui langkah 1 dan 2 di bawah.

## Basemap

| Pilihan | Sumber dan lisensi |
|---|---|
| EOX Terrain Light, bawaan | Terrain Light oleh EOX IT Services GmbH (data © OpenStreetMap contributors dan lainnya), dengan label EOX overlay |
| Topografi (hillshade) | OpenStreetMap (ODbL) yang ditampilkan abu-abu, dengan hillshade yang dihitung di browser dari AWS Terrain Tiles (SRTM, GMTED, ETOPO1; data terbuka) |
| OpenTopoMap | © OpenStreetMap, SRTM; gaya © OpenTopoMap (CC-BY-SA) |
| Citra Sentinel-2 2016 | Sentinel-2 cloudless 2016 oleh EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), CC BY 4.0; label EOX overlay (data © OpenStreetMap) |
| OpenStreetMap | © OpenStreetMap contributors (ODbL) |

Semua sumber dapat dipakai tanpa kunci API. CARTO tidak dipakai karena kini meminta kunci API. Penggunaan ringan untuk tugas kuliah sesuai dengan kebijakan penyedia tile tersebut.
