# Fase 1: Model dan API Surabaya

| | |
|---|---|
| Tanggal | 29 November 2026 |
| Wilayah | Kota Surabaya: 3.109 hexagon terbangun di inti (dari 3.458), buffer 2 km ke Sidoarjo dan Gresik |
| Jenis usaha | 9 jenis usaha lomba (`in_hackathon_scope: true`) |
| Cara mengulang | `cd backend && uv run citylyst-pipeline run --region surabaya --steps all` (~80 detik kalau data mentah sudah ada) |
| Status | Frontend berjalan dalam mode `live` tanpa badge DEV FIXTURE. Semua endpoint dan ketiga mode agent lolos validasi kontrak Zod |

## 1. Data yang masuk

| Lapisan | Sumber | Hasil di area studi |
|---|---|---|
| Penduduk per segmen | Meta HRSL 30 m (umum, 15–24, 60+, balita, perempuan, laki-laki), dikalibrasi ke BPS 2020 (COD-PS) | 2,91 juta di inti (faktor kalibrasi 1,046) |
| Bangunan | Overture Buildings (gabungan OSM, Microsoft, Google) | 984.050 bangunan; median 60 m² |
| Jalan | OSM, panjang per kelas per hexagon | 731 km arteri, 346 km kolektor, 4.986 km lingkungan |
| Kawasan industri | OSM `landuse=industrial` | 389 hexagon |
| Penarik keramaian | OSM + Overture, digabung dan dihapus duplikatnya, dibobot luas poligon | 228 kampus, 215 RS, 100 pasar, 93 mal, 94 stasiun/terminal, 1.398 kantor, 3.282 sekolah, 696 klinik. Di peta hanya 130 terbesar |
| Usaha dan substitusi | Hasil audit Fase 0 (Overture + OSM) | Lihat [data-audit-surabaya.md](data-audit-surabaya.md) |

## 2. Cara skor dihitung

- **Jangkauan:** ring H3 (500 m ≈ 1 ring, 800 m ≈ 2 ring). Penarik keramaian dihitung dalam ±1 km. Jangkauan berbasis waktu tempuh di jaringan jalan baru di Fase 3.
- **Expected (Wajar) dan Gap (Celah):** rata-rata jumlah usaha di 12 hexagon yang paling mirip dalam ciri permintaan (penduduk dan segmennya, bangunan, jalan, penarik keramaian), dengan syarat tidak bertetangga langsung. Ini definisi PRD §8, dan angkanya persis yang dijelaskan kartu "area pembanding". Aktivitas usaha lain dan substitusi tidak dipakai untuk menentukan kemiripan, karena keduanya hasil, bukan penyebab permintaan.
- **Feasibility (Kelayakan):** ranking dari model yang paling berhasil menemukan usaha tersembunyi di holdout. Untuk 8 jenis usaha, pemenangnya adalah Poisson GLM dengan penalti ridge pada semua fitur, termasuk aktivitas usaha lain dan substitusi. Untuk bengkel motor, pemenangnya kNN.
- **Kenapa Expected tidak diambil dari GLM:** GLM berekstrapolasi terlalu jauh di blok terpadat. Contohnya, GLM memperkirakan 195 warung makan "wajar" di Embong Kaliasin, padahal yang ada 103.
- **Tingkat keyakinan:** dari kepadatan usaha yang terpetakan per 1.000 penduduk dalam ±800 m, dibandingkan dengan seluruh kota. Hasilnya: 50% tinggi, 29% sedang, 21% rendah. Pola berkelompok tanpa usaha sejenis di sekitarnya selalu rendah.
- **Mode Rekomendasi (M1)** membandingkan jenis usaha dengan **porsi pasokan wajar yang belum terisi** (gap ÷ expected), bukan celah absolut. Tanpa itu, warung makan dan kafe (celah puluhan sampai ratusan) selalu mengalahkan apotek atau laundry (celah 2–10). Mode Cari Lokasi (M2) tetap memakai celah absolut, sesuai PRD.

## 3. Validasi holdout

20% usaha tiap jenis disembunyikan, model dilatih ulang, lalu dihitung berapa usaha tersembunyi yang jatuh di k% hexagon teratas. Diulang dengan 3 seed, lalu dirata-rata per jenis usaha.

| k (hexagon teratas) | 5% | 10% | 15% | 20% | **25%** | 30% | 40% | 50% |
|---|---|---|---|---|---|---|---|---|
| Model Citylyst | 18,8 | 32,0 | 42,8 | 53,0 | **61,1** | 68,4 | 81,6 | 90,1 |
| Kepadatan penduduk saja | 13,3 | 24,5 | 35,4 | 45,2 | **54,0** | 62,6 | 76,3 | 85,7 |
| Acak | 5 | 10 | 15 | 20 | **25** | 30 | 40 | 50 |

Recall@25% per jenis usaha:

| Jenis usaha | GLM | kNN | Penduduk saja | Dipakai |
|---|---:|---:|---:|---|
| Warung makan | **72,3** | 63,9 | 51,1 | GLM |
| Laundry | **64,4** | 51,1 | 55,6 | GLM |
| Fotokopi | **63,4** | 58,0 | 63,1 | GLM |
| Bakery | **61,7** | 55,6 | 56,2 | GLM |
| Toko kelontong | **61,7** | 54,8 | 52,3 | GLM |
| Kafe | **60,8** | 57,6 | 50,4 | GLM |
| Bengkel motor | 55,4 | **58,3** | 56,9 | kNN |
| Apotek | **56,6** | 55,8 | 55,8 | GLM |
| Barbershop | **51,0** | 46,3 | 44,2 | GLM |

**Cara membaca angka ini:**
- Model mengalahkan baseline penduduk 1,13 kali di k=25%, dan baseline acak 2,4 kali. Peningkatannya jelas untuk warung makan, kafe, laundry, dan toko kelontong. Untuk apotek, bengkel motor, dan fotokopi, model hampir tidak lebih baik dari jumlah penduduk saja.
- Angkanya sedikit optimis, karena model dipilih di holdout yang sama.
- Holdout ini acak, belum blok spasial. Validasi silang blok spasial dan split terpisah untuk pemilihan model dijadwalkan di Fase 2.
- Celah (Gap) tidak divalidasi, sesuai PRD.

## 4. API

Semua endpoint di kontrak frontend sudah ada, ditambah `GET /cities` dan `GET /health`. Agent (`POST /agent/run`) menjalankan alur yang sama dengan mock: tools deterministik dengan narasi template (`origin: "template"`). LLM baru masuk di Fase 2.

**Validasi kontrak:** `node backend/scripts/validate_contract.mjs frontend` men-transpile `frontend/src/lib/api/schemas.ts` dan memeriksa 40 respons: semua endpoint untuk 9 jenis usaha dan 6 skenario agent (M1, M1 dengan modal terlalu kecil, M1 dengan titik rumah, M2, M3, dan M3 di laut). Semuanya lolos.

## 5. Yang belum dan catatan untuk frontend

- **Belum masuk:** Foursquare (menunggu `HF_TOKEN`), kalibrasi kecamatan BPS terbaru (menunggu `BPS_API_KEY`), cahaya malam VIIRS, jumlah mahasiswa PDDikti, dan klasifikasi LLM untuk toko kelontong dan fotokopi (menunggu `OPENAI_API_KEY`).
- **Frontend, label daftar M1:** "Ranked by gap" perlu diganti, misalnya "Ranked by share of supply missing", karena urutannya sekarang berdasarkan porsi pasokan yang belum terisi.
- **Frontend, legenda peta:** masih menulis "Overture · Foursquare OS · OSM · WorldPop". Mode live memakai HRSL, dan Foursquare belum masuk.
- **Frontend, `CITY = "surabaya"`:** masih di-hardcode di `client.ts`. Backend sudah mendukung `/cities/{id}` dan `GET /cities` untuk multi-kota.
