# Inventaris Data dan Faktor Eksternal

| | |
|---|---|
| Diperiksa | 29 November 2026, sebelum Fase 2 |
| Cara cek ulang | `backend/data/raw/manifest.json` mencatat setiap file mentah: URL, tanggal, ukuran, SHA-256, dan lisensi |
| Wilayah | Surabaya, Kota Malang, Kabupaten Lumajang |

Status: ✅ terkumpul · 🔄 mulai dikumpulkan, butuh waktu · 🔑 perlu akun atau key gratis dari Anda · 📝 manual atau semi-manual · ⚠️ bisa diakses, lisensi atau ketentuan perlu dicek · ⛔ tidak dipakai

## 1. Ringkasan

- **Semua data yang tidak butuh akun sudah terkumpul untuk ketiga wilayah:** 48 file mentah, 1,53 GB, masing-masing dengan URL, tanggal, SHA-256, dan lisensi di manifest. Backend menyajikan Surabaya, Malang, dan Lumajang.
- **Yang masih kurang tinggal yang membutuhkan tindakan Anda:**
  - Key OpenAI/OpenRouter (wajib untuk Fase 2).
  - Token Hugging Face untuk Foursquare (sangat disarankan, terutama untuk Lumajang).
  - Key BPS WebAPI dan akun EOG untuk cahaya malam (disarankan).
  - Pengisian manual jumlah mahasiswa dan UMK.
- **Lima perbaikan yang ditemukan selama pengecekan:**
  1. Penduduk HRSL sebelumnya dibaca langsung dari cloud tanpa disimpan. Sekarang potongannya disimpan di `data/raw/hrsl/` dan tercatat di manifest.
  2. Overture hanya menyimpan 2 rilis terakhir. Rilis Oktober 2026 sudah diarsipkan untuk ketiga wilayah, dan `overture_archive` perlu dijalankan setiap bulan.
  3. Kampus atau kawasan yang dipetakan sebagai *multipolygon relation* di OSM sebelumnya terlewat. Contohnya Universitas Brawijaya, yang tadinya berbobot 1 dan sekarang 47,9 ha. Di Malang ada 20 relation yang kini terbaca.
  4. Tingkat keyakinan dihitung ulang dengan ambang absolut yang sama untuk semua kota. Sebelumnya 31% sel Lumajang dinilai "tinggi" walaupun datanya paling tipis; sekarang 85% rendah.
  5. Penulisan manifest kini memakai file lock, supaya beberapa wilayah bisa diproses bersamaan tanpa kehilangan catatan.

## 1.1 Hasil per wilayah

| | Surabaya | Kota Malang | Kab. Lumajang |
|---|---:|---:|---:|
| Hexagon terbangun di inti | 3.109 | 1.090 | 9.319 |
| Penduduk inti (BPS 2020) | 2,91 jt | 0,88 jt | 1,05 jt |
| Tempat Overture / POI OSM | 66.703 / 10.103 | 27.287 / 6.792 | 4.863 / 948 |
| Bangunan | 984 rb | 405 rb | 559 rb |
| Jenis usaha lomba dengan data cukup (≥100 POI) | 9 dari 9 | 9 dari 9 | 2 dari 9 (kafe, warung makan) |
| Recall@25%: model vs penduduk saja | 61,4% vs 54,0% | 62,5% vs 56,6% | 85,1% vs 90,1% |
| Keyakinan tinggi / sedang / rendah | 50 / 29 / 21% | 69 / 22 / 10% | 4 / 12 / 85% |

**Lumajang adalah peringatan penting:** untuk kota kecil, POI terbuka terlalu tipis. Laundry, apotek, bakery, barbershop, dan fotokopi hanya punya 8–36 titik untuk satu juta penduduk, holdout per jenis usaha hanya berisi segelintir titik, dan jumlah penduduk saja sudah mengalahkan model. Lumajang **jangan ditampilkan sebagai rekomendasi** sebelum tiga hal ini ada: Foursquare (sumber ketiga), kalibrasi Podes, dan model gabungan multi-kota (Fase 3).

Aturan ini sekarang dijalankan oleh sistem, bukan hanya dicatat di sini. Export menulis `readiness` ke `city.json` dari tiga ukuran: lift terhadap penduduk ≥ 1,05, ≥ 75% jenis usaha berstatus siap, dan ≤ 40% skor berkeyakinan rendah. Region yang gagal diberi status `limited_data`. API tetap melayaninya, tetapi:
- setiap rekomendasinya membawa risiko "Limited data …";
- narasi agent diawali peringatan;
- `CITYLYST_HIDE_LIMITED_REGIONS=true` menyembunyikan region itu sepenuhnya, misalnya untuk demo publik.

## 2. Inventaris per sumber

| Sumber | Untuk | Status | Catatan |
|---|---|---|---|
| OCHA COD-AB (BPS) | Batas kab/kota, kecamatan, desa | ✅ | Seluruh Indonesia, 219 MB |
| OCHA COD-PS (BPS) | Penduduk kab/kota 2020, struktur umur | ✅ | Seluruh Indonesia |
| OSM Geofabrik Jawa | POI, jalan, penarik keramaian, industri | ✅ | 900 MB, seluruh Jawa |
| Overture Places | Usaha | ✅ | Rilis 2026-10 dan 2026-11, per wilayah |
| Overture Buildings | Bangunan | ✅ | Per wilayah |
| Meta HRSL | Penduduk per segmen umur dan jenis kelamin | ✅ | Potongan per wilayah, 6 lapisan. Data 2020, tidak diperbarui lagi oleh Meta |
| GHSL GHS-POP 2015–2030 | **Tren** penduduk | ✅ | Satu tile menutupi seluruh Jatim |
| GHSL GHS-BUILT-S 2015–2025 | **Tren** area terbangun | ✅ | Satu tile menutupi seluruh Jatim |
| ESA WorldCover | Lahan pertanian, pohon, air | ✅ | Untuk toko pertanian di Lumajang |
| Meta Relative Wealth Index | **Daya beli** | ✅ ⚠️ | CC BY-NC 4.0: hanya untuk riset non-komersial |
| Ookla Speedtest | **Prasarana digital** | ✅ ⚠️ | CC BY-NC-SA 4.0: hanya non-komersial. Kuartal 2026-Q3 |
| Foursquare OS Places | Usaha + tanggal buka/tutup, 24 rilis bulanan | 🔑 | Perlu `HF_TOKEN` (akun Hugging Face gratis) |
| BPS WebAPI | Penduduk kecamatan terbaru, Susenas, kendaraan, PDRB | 🔑 | Perlu `BPS_API_KEY` gratis. Tanpa key ditolak (sudah diuji) |
| VIIRS cahaya malam (EOG) | **Daya beli**, aktivitas malam | 🔑 | Unduhan diarahkan ke halaman login; perlu akun EOG gratis |
| OpenAI / OpenRouter | Agent LLM, klasifikasi POI | 🔑 | Satu-satunya yang berbayar |
| PDDikti | Jumlah mahasiswa per kampus | 📝 | Situs bisa dibuka, tanpa unduhan massal. Kumpulkan ±30 kampus terbesar per kota |
| Dapodik | Jumlah siswa per sekolah | 📝 | Akses otomatis ditolak (403). Cadangan: murid per kecamatan dari BPS |
| SK Gubernur UMK | **Daya beli** dan biaya karyawan | 📝 | 38 angka. Isi `labor.umk_idr` di konfigurasi wilayah |
| Podes 2024 | Kalibrasi kelengkapan POI per desa | 📝 🔑 | Lewat Silastik BPS (perlu akun, mungkin berbayar) |
| Kecamatan Dalam Angka (PDF) | Penduduk dan sarana per desa | 📝 | Bisa diunduh, perlu ekstraksi tabel |
| InaRISK BNPB | **Prasarana**: bahaya banjir | ⚠️ | Raster `inarisk/INDEKS_BAHAYA_BANJIR` bisa diekspor. Cek ketentuan pakai dulu |
| ohsome (riwayat OSM) | Tren pemetaan | ⚠️ | Bisa diakses tanpa key. Lebih mencerminkan aktivitas pemeta daripada usaha |
| Google Trends | **Tren** minat per kategori | 📝 ⚠️ | Tidak ada API resmi. Unduh CSV manual per kata kunci untuk Jatim |
| Satu Data Jatim / Open Data Surabaya | Data UMKM, pasar | 📝 | API CKAN tidak ditemukan di alamat standar; perlu dicek manual |
| WorldPop | Penduduk per tahun | ✅ bisa diakses | Belum diunduh; HRSL + GHS-POP sudah cukup |
| Mapillary | Validasi lapangan jarak jauh | 🔑 | Fase 4 |
| Google Maps / Places | Usaha | ⛔ | Berbayar dan melarang penyimpanan |
| Zona Nilai Tanah (BHUMI) | Harga sewa | ⛔ | Hanya penampil web |

## 3. Faktor eksternal keberhasilan usaha

Masukan dari teman Anda: perkembangan usaha dipengaruhi faktor internal dan eksternal. Faktor internal (modal, keahlian, waktu, toleransi risiko) sudah ditangani oleh **User Fit**. Citylyst berfokus pada empat faktor eksternal berikut.

### 3.1 Pemetaan ke variabel

| Faktor eksternal | Variabel Citylyst | Sumber | Status | Dipakai di model |
|---|---|---|---|---|
| **Tren permintaan** | Pertumbuhan penduduk 2015→2025 per hexagon | GHS-POP | ✅ | Fase 2 |
| | Pertumbuhan area terbangun 2015→2025 | GHS-BUILT-S | ✅ | Fase 2 |
| | Usaha baru dan tutup per kategori per bulan | Arsip Overture, Foursquare | 🔄 🔑 | Fase 3 |
| | Proyeksi penduduk kab/kota | BPS | 🔑 | Fase 3 |
| | Minat pencarian per kategori (level provinsi) | Google Trends | 📝 | Fase 3, sebagai pengali per kategori |
| **Daya beli** | Ukuran rata-rata bangunan, porsi bangunan besar | Overture Buildings | ✅ | Sudah |
| | Relative Wealth Index | Meta | ✅ | Fase 2 |
| | Cahaya malam | VIIRS | 🔑 | Fase 2 |
| | Pengeluaran per kapita, UMK, PDRB per kapita | BPS, SK Gubernur | 🔑 📝 | Fase 3 (antar-kota) |
| **Pergeseran preferensi** | Struktur umur (porsi 15–24, 60+, balita) | HRSL, COD-PS | ✅ | Sudah (HRSL) |
| | Pergeseran format: kelontong → minimarket jaringan, warkop → kafe modern, porsi jaringan | Arsip Overture, Foursquare | 🔄 🔑 | Fase 3 |
| | Kesiapan digital (pesan online, ojol) | Ookla | ✅ | Fase 2 |
| | Minat kata kunci ("kopi susu", "frozen food", "laundry kiloan") | Google Trends | 📝 | Fase 3 |
| **Keterjangkauan & prasarana** | Panjang jalan arteri dan lingkungan | OSM | ✅ | Sudah |
| | Stasiun, terminal, pasar, mal, kampus, RS dalam 1 km | OSM + Overture | ✅ | Sudah |
| | Halte bus, parkir, ATM/bank, SPBU | OSM + Overture | ✅ data ada | Fase 2 (perlu diekstrak) |
| | Waktu tempuh lewat jaringan jalan (motor, jalan kaki) | OSM + pandana | ✅ data ada | Fase 3 |
| | Bahaya banjir | InaRISK | ⚠️ | Fase 3, setelah lisensi dicek |
| | Zonasi RDTR | GISTARU | ⛔ | Hanya tautan cek manual |

Catatan jujur: **preferensi pelanggan tidak bisa diamati langsung dari data terbuka.** Yang bisa kita ukur adalah jejaknya, misalnya kategori yang tumbuh atau menyusut dari bulan ke bulan, format jaringan yang menggantikan usaha tradisional, dan struktur umur penduduk. Ini akan ditampilkan sebagai proksi, bukan klaim.

### 3.2 Bobot faktor per kelompok usaha (hipotesis, diuji di Fase 3)

| Kelompok | Contoh | Faktor yang diperkirakan paling berpengaruh |
|---|---|---|
| **Kuliner** | Warung makan, kafe, warkop, bakery, minuman | Keramaian (kantor, kampus, transit), porsi usia muda, tren kategori, akses jalan utama |
| **UMKM ritel** | Toko kelontong, frozen food, toko bangunan, toko pertanian | Kepadatan hunian, daya beli, persaingan minimarket jaringan, pertumbuhan perumahan |
| **Jasa** | Laundry, barbershop, salon, fotokopi, bengkel, bimbel, penitipan anak | Penduduk sekitar dan segmennya (mahasiswa, balita, lansia), akses lingkungan, kesiapan digital |

Supaya bisa diuji, setiap jenis usaha perlu label kelompok, misalnya `sector: kuliner | umkm_ritel | jasa` di `configs/business_types.yaml`. File itu sedang Anda kelola, jadi labelnya belum saya tambahkan.

### 3.3 Cara memasukkannya ke model

1. **Fase 2:** fitur tren (GHS), daya beli (RWI, VIIRS kalau akun sudah ada), digital (Ookla), dan prasarana tambahan (halte, parkir, ATM) masuk matriks fitur. Holdout dan validasi blok spasial menguji apakah masing-masing benar-benar menambah akurasi. Yang tidak membantu dibuang, bukan dipertahankan karena terdengar masuk akal.
2. **Fase 3:**
   - Usaha buka/tutup dari arsip bulanan dan Foursquare menjadi target kedua, yaitu **kelangsungan usaha**, bukan hanya keberadaan.
   - Faktor dikelompokkan menjadi empat kelompok eksternal di atas, sehingga dossier bisa menampilkan skor per faktor.
3. **UI (saran):** kartu "What makes them similar" dikelompokkan per empat faktor eksternal, ditambah satu kartu kecocokan internal (User Fit) yang sudah ada.

## 4. Kebutuhan Fase 2

| Kebutuhan | Siapa | Status |
|---|---|---|
| `OPENAI_API_KEY` (dan opsional `OPENROUTER_API_KEY`) di `backend/.env` | Anda | Belum. **Wajib untuk agent LLM** |
| `HF_TOKEN` untuk Foursquare | Anda (akun gratis) | Belum. Menambah sumber ketiga dan riwayat 2 tahun |
| `BPS_API_KEY` | Anda (akun gratis) | Belum. Kalibrasi kecamatan terbaru |
| Akun EOG untuk VIIRS | Anda (akun gratis) | Belum. Opsional; RWI sudah ada sebagai pengganti sementara |
| Data Surabaya, Malang, Lumajang | Pipeline | ✅ Lengkap untuk semua sumber tanpa akun, termasuk lapisan tren, daya beli, digital, dan lahan (`context_layers`) |
| Jumlah mahasiswa per kampus | Manual (PDDikti) | Dua tabel relasional sudah siap: `configs/manual/higher_education_institutions.csv` (212 kandidat institusi) dan `campus_locations.csv` (368 lokasi). Verifikasi nama dan isi kode PT serta jumlah mahasiswa dari PDDikti. Kampus yang belum ada di peta (bukan dari OSM/Overture) boleh ditambahkan sebagai baris baru. Penjelasan field ada di [data-dictionary.md](data-dictionary.md) |
| UMK 3 wilayah | Manual (SK Gubernur) | Belum. Isi `labor.umk_idr` di `configs/regions/*.yaml` |
| Hosting backend | Keputusan Anda | Belum. Lihat backend-plan §16 |
| Arsip Overture bulanan | Pipeline (`overture_archive`) | ✅ Dimulai. Jadwalkan bulanan |
