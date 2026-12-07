# Backend Plan: Citylyst

| | |
|---|---|
| Status | Draf v0.4. Fase 0 dan 1 selesai, Fase 2 selesai kecuali eksekusi deploy. Lihat [data-audit-surabaya.md](data-audit-surabaya.md), [fase1-model-surabaya.md](fase1-model-surabaya.md), dan [fase2-agent-validasi.md](fase2-agent-validasi.md) |
| Tanggal | 30 November 2026 |
| Lingkup | Pipeline data spasial, mesin skor, REST API, dan AI agent |
| Terkait | [PRD.md](PRD.md), [frontend-plan.md](frontend-plan.md), kontrak [`frontend/src/types/citylyst.ts`](../frontend/src/types/citylyst.ts) |

## 0. Ringkasan keputusan

| Topik | Keputusan |
|---|---|
| Arah proyek | Riset jangka panjang. Milestone lomba SLAY HACKS tetap 7 Desember 2026 |
| Wilayah | Surabaya sebagai pilot, dengan buffer ke Sidoarjo dan Gresik. Lalu Kota Malang (kota mahasiswa) dan Kabupaten Lumajang (kota kecil, pertanian, wisata). Setelah itu seluruh Jawa Timur (38 kab/kota). Nasional masih eksplorasi |
| Data | Semua prioritas data P1–P3 dikerjakan bertahap. Semua sumber gratis dan terbuka |
| Biaya | Yang dibayar hanya API AI. Google Maps Platform (Places, Places Aggregate, Places Insights) tidak dipakai |
| LLM | OpenAI sebagai penyedia utama, OpenRouter sebagai pembanding dan cadangan. Menggantikan Claude Sonnet yang masih tertulis di PRD dan README |
| Jenis usaha | Diperluas dari 9 menjadi 28 jenis, termasuk rental PS, rental mobil, dan kos-kosan |
| Penyimpanan | DuckDB + GeoParquet, tanpa server database di awal (lihat bagian 2) |

## 1. Prinsip

1. **Angka dari pipeline, kata-kata dari AI.** Semua skor, hitungan, dan perbandingan dihasilkan kode deterministik. LLM hanya merencanakan panggilan tools dan menarasikan hasil.
2. **Kontrak dulu.** Model Pydantic di backend mencerminkan `frontend/src/types/citylyst.ts` dan `schemas.ts`. Perubahan kontrak dilakukan di ketiga tempat sekaligus.
3. **Bisa diulang.** Setiap sumber data dicatat versinya, tanggal unduhnya, checksum, dan lisensinya. Catatan ini menjadi `SourceCitation` di setiap kartu.
4. **Tidak terikat satu kota.** Wilayah didefinisikan lewat file konfigurasi. Tidak ada "Surabaya" yang di-hardcode di kode.
5. **Berat di offline, ringan di online.** Fitur dan skor dihitung di pipeline. API hanya membaca artefak lalu menjalankan hitungan ringan: saringan, kecocokan pengguna, dan hitungan balik modal.
6. **Tanpa biaya selain AI.** Kalau sebuah langkah butuh layanan berbayar, cari alternatif gratis atau langkah itu ditunda.

## 2. Arsitektur

```text
Sumber terbuka (Overture, Foursquare OS, OSM, WorldPop, GHSL, Open Buildings, VIIRS, BPS, ...)
        │  unduh + catat provenance
        ▼
pipeline/  (Python: DuckDB, GeoPandas, h3, rasterio/exactextract, pandana, PySAL, statsmodels)
        │  S01 batas wilayah ... S18 ekspor
        ▼
data/processed/<region>/<versi>/*.parquet + manifest.json
        │  dimuat ke memori saat start
        ▼
app/  (FastAPI)
  ├── REST: /cities, /business-types, /cities/{id}/cells, /dossier, /methodology, ...
  └── /agent/run (SSE)
          │  tool calling
          ▼
     LLM: OpenAI (utama) ─ fallback ─ OpenRouter (model lain)
```

**Kenapa DuckDB + Parquet, bukan PostgreSQL + PostGIS.** Beban kerja Citylyst hampir seluruhnya baca saja. Semua skor dihitung di awal, dan API hanya membaca hasilnya. Ukurannya juga kecil: seluruh area terbangun Jatim kira-kira 60–150 ribu hexagon (tergantung ambang masker) × 28 jenis usaha, atau sekitar 2–4 juta baris. Itu masih cukup dimuat ke memori dengan Polars. Tanpa server database, biaya hosting turun, artefak bisa diberi versi seperti kode, dan pipeline bisa dijalankan di laptop. PostgreSQL baru ditambahkan kalau nanti ada data yang ditulis pengguna, misalnya akun, riwayat pencarian, atau umpan balik. Keputusan ini berbeda dari PRD dan README, jadi kedua dokumen itu perlu diperbarui.

## 3. Struktur repo

```text
backend/
├── pyproject.toml              # dikelola uv
├── .env.example
├── configs/
│   ├── regions/                # surabaya.yaml, malang.yaml, lumajang.yaml, jatim.yaml
│   ├── business_types.yaml     # 28 jenis usaha beserta atribut dan sumbernya
│   ├── poi_mapping.yaml        # tag OSM, kategori Overture/Foursquare, kata kunci nama → jenis usaha
│   └── sources.yaml            # URL, versi, lisensi, dan tanggal setiap sumber
├── pipeline/
│   ├── cli.py                  # `uv run citylyst-pipeline run --region surabaya --steps all`
│   ├── steps/                  # s01_boundaries.py ... s18_export.py
│   ├── spatial/                # catchment, pandana, Ripley/CLQ, E2SFCA, Gi*
│   ├── models/                 # baseline, kNN peers, NegBin, MGWR, hierarchical/LightGBM
│   └── validation/             # holdout, spatial block CV, leave-one-city-out, Moran's I
├── app/
│   ├── main.py                 # FastAPI, CORS, lifespan memuat artefak
│   ├── config.py               # pydantic-settings
│   ├── schemas/                # Pydantic, cermin kontrak frontend
│   ├── api/                    # router per endpoint
│   ├── engine/                 # saringan, user fit, ranking, break-even, compare, saturated
│   ├── agent/                  # llm client, tools, orchestrator, verifier, prompts
│   └── data/                   # loader artefak + cache
├── notebooks/                  # EDA dan eksperimen spatial data mining
├── tests/
└── data/                       # raw/, interim/, processed/ (diabaikan git)
```

## 4. Stack

| Kebutuhan | Pilihan |
|---|---|
| Bahasa dan paket | Python 3.12, uv |
| API | FastAPI, uvicorn, Pydantic v2, pydantic-settings, sse-starlette |
| Data tabular dan spasial | DuckDB (ekstensi `spatial` dan `h3` dari community), Polars, GeoPandas, Shapely 2, pyogrio |
| Grid | h3-py v4 |
| Raster | rasterio, exactextract (zonal statistics per hexagon) |
| Jaringan jalan | pyrosm atau OSMnx untuk graf, pandana untuk agregasi berbasis jarak jaringan |
| Statistik spasial | PySAL: libpysal, esda (Moran's I, Gi*), pointpats (Ripley's K), mgwr, spopt |
| Model | statsmodels (Poisson, Negative Binomial), scikit-learn, LightGBM, SHAP |
| Pencocokan POI | rapidfuzz, embeddings OpenAI (opsional) |
| LLM | SDK `openai` (dipakai untuk OpenAI dan OpenRouter lewat `base_url`), tenacity untuk retry |
| Kualitas | pytest, ruff, mypy, GitHub Actions |

## 5. Wilayah dan grid

Contoh konfigurasi wilayah:

```yaml
# configs/regions/surabaya.yaml
id: surabaya
name: Kota Surabaya
bps_code: "3578"
core: [{ adm2: "3578" }]
buffer_km: 2                      # area tepi untuk menghitung kompetitor dan fitur, tidak diranking
buffer_includes: ["3515", "3525"] # Sidoarjo, Gresik
h3_resolution: 9
built_up_mask: { min_buildings: 3, min_population: 20 }
```

- **Inti dan buffer.** Hexagon di buffer ikut dihitung untuk `Existing` dan fitur, tapi diberi `in_scope=false` sehingga tidak masuk ranking. Dengan begitu, area di tepi kota tidak terlihat seperti peluang palsu.
- **Masker area terbangun.** Hanya hexagon yang punya bangunan atau penduduk yang diproses. Ini penting untuk Lumajang, yang sebagian besar wilayahnya sawah, kebun, dan hutan.
- **Wilayah awal.** Kota Surabaya (buffer Sidoarjo dan Gresik), Kota Malang (buffer Kabupaten Malang dan Kota Batu), dan Kabupaten Lumajang (seluruh kabupaten dengan masker area terbangun).
- **Batas administrasi.** COD-AB Indonesia di HDX (sumber BPS, sampai level desa, dengan kode BPS seperti `ID3578`). Wilayah dicocokkan lewat kode, bukan nama, supaya data Podes dan Kecamatan Dalam Angka bisa digabung lewat kode yang sama. geoBoundaries tidak dipakai karena tidak menyediakan level kecamatan untuk Indonesia.

## 6. Katalog sumber data

Kolom **Akses**: *unduh* = file publik. *key gratis* = perlu daftar untuk API key. *akun gratis* = perlu login untuk mengunduh. *semi-manual* = tidak ada unduhan massal resmi. *permintaan* = lewat layanan data BPS.

### 6.1 Prioritas 1

| Sumber | Menyediakan | Akses | Lisensi | Catatan |
|---|---|---|---|---|
| Overture Maps Places | POI usaha | unduh (S3, dibaca DuckDB) | CDLA Permissive 2.0 | Rilis bulanan |
| Overture Buildings | Jejak bangunan | unduh | ODbL (gabungan beberapa sumber) | Cek atribusi per sumber |
| Foursquare OS Places | POI usaha, tanggal tutup | akun gratis | Apache 2.0 | Dataset *gated* di Hugging Face (`foursquare/fsq-os-places`). Setujui ketentuannya, lalu isi `HF_TOKEN` |
| OpenStreetMap (extract Jawa dari Geofabrik) | POI, penarik keramaian, jaringan jalan, tata guna lahan | unduh | ODbL | |
| Google Open Buildings v3 | Jejak bangunan dan luasnya | unduh | CC BY 4.0 / ODbL | Tidak sama dengan Google Maps Platform, dan gratis |
| WorldPop (struktur umur dan jenis kelamin, 100 m) | Proporsi segmen penduduk | unduh | CC BY 4.0 | Pakai rilis terbaru |
| GHSL (GHS-POP, GHS-BUILT-S, GHS-SMOD) | Penduduk, area terbangun, tingkat urbanisasi | unduh | CC BY 4.0 | |
| VIIRS cahaya malam (EOG tahunan atau NASA Black Marble) | Proksi aktivitas dan daya beli | akun gratis | Terbuka, cek per produk | |
| BPS WebAPI | Penduduk per kecamatan, murid per kecamatan, pengeluaran per kapita kab/kota | key gratis | Statistik publik | |
| BPS Kecamatan Dalam Angka (PDF) | Penduduk per desa, sarana per desa | unduh PDF | Statistik publik | Butuh ekstraksi tabel dari PDF |
| PDDikti | Jumlah mahasiswa per kampus | semi-manual | Data publik | Tanpa unduhan massal. Kumpulkan untuk kampus besar dulu |
| Dapodik | Jumlah siswa per sekolah | semi-manual | Data publik | Cek ketentuan. Cadangan: total murid per kecamatan dari BPS |
| Data faskes Kemenkes + OSM | RS, puskesmas, klinik | semi-manual | Data publik / ODbL | |
| SK Gubernur Jatim tentang UMK | Upah minimum 38 kab/kota | unduh PDF | Dokumen publik | Cukup 38 baris, diketik manual |

### 6.2 Prioritas 2

| Sumber | Menyediakan | Akses | Catatan |
|---|---|---|---|
| Podes 2024 (BPS) | Jumlah pasar, toko kelontong, warung makan, dll. per desa | permintaan | Dipakai untuk kalibrasi kelengkapan POI. Cek tarif, mungkin gratis untuk riset mahasiswa. Cadangan: tabel sarana per desa di Kecamatan Dalam Angka |
| Sensus Pertanian 2023 (BPS) | Rumah tangga usaha pertanian | unduh publikasi | Untuk toko pertanian, terutama di Lumajang |
| Daftar kawasan industri (Kemenperin) + OSM `landuse=industrial` | Lokasi pabrik dan kawasan industri | unduh / semi-manual | Untuk permintaan warung makan, kos, dan laundry |
| Foursquare `date_closed` + selisih rilis bulanan Overture | Usaha yang buka dan tutup | unduh | Sinyal kelangsungan hidup usaha |
| GHS-BUILT (deret waktu) | Pertumbuhan area terbangun | unduh | Untuk mendeteksi kawasan yang sedang tumbuh |
| ESA WorldCover 10 m | Tutupan lahan (sawah, kebun) | unduh, CC BY 4.0 | Untuk toko pertanian |
| Satu Data Jatim, Open Data Surabaya, portal kab/kota | Data UMKM, pasar, fasilitas | unduh (CKAN) | Lisensinya beragam |
| OSM `tourism=*` + daftar destinasi Disbudpar | Hotel, homestay, tempat wisata | unduh / semi-manual | Untuk rental motor dan mobil, homestay, oleh-oleh |
| BPS: jumlah kendaraan bermotor per kab/kota | Kepemilikan kendaraan | key gratis / PDF | Untuk bengkel dan cuci kendaraan |

### 6.3 Prioritas 3

| Sumber | Menyediakan | Akses | Catatan |
|---|---|---|---|
| Relative Wealth Index (Meta, HDX) | Indeks kesejahteraan per grid | unduh | CC BY-NC 4.0, jadi hanya untuk riset non-komersial |
| Mapillary | Citra jalan untuk validasi jarak jauh | key gratis | Citra CC BY-SA |
| Sensus Ekonomi 2026 (BPS) | Jumlah usaha per KBLI, termasuk informal | tunggu rilis | Acuan terbaik untuk UMKM informal |
| *Small area estimation* pengeluaran | Pengeluaran per hexagon | diturunkan sendiri | Dari Susenas + kovariat grid |
| Zona Nilai Tanah BPN (BHUMI) | Proksi harga sewa | hanya penampil web | Tidak bisa diunduh massal. Hanya sampel manual untuk validasi, atau dilewati |

### 6.4 Tidak dipakai

- **Google Maps Platform:** berbayar, melarang penyimpanan konten, dan melarang tampil di peta non-Google.
- **Scraping Mamikos, Rumah123, OLX, dan sejenisnya:** melanggar ketentuan layanan masing-masing.

## 7. Jenis usaha

### 7.1 Skema konfigurasi

```yaml
- id: rental_ps
  name: Rental PlayStation / game corner
  kbli: { code: null, status: to_verify }      # diverifikasi di oss.go.id
  demand_scale: neighborhood                    # neighborhood | district | city
  catchment_m: { initial: 800, learned: null }  # diisi dari Ripley's K / cross-K
  pattern: { initial: dispersed, learned: null } # diisi dari Colocation Quotient
  drivers: [male_10_24, students_smp_sma, building_density, low_mid_income]
  anchors: [school]
  substitutes: [internet_cafe]
  revenue_model: per_customer                   # per_customer | per_unit
  capital_idr: { min: null, max: null, source: assumption }
  time_need: full_time
  risk_class: medium
  skill: null
  assets_required: []                           # owns_space | owns_car | owns_motorbike
  special_requirements: []
  poi_mapping_ref: rental_ps
```

Setiap nilai punya sumber. Nilai yang belum bersumber diberi label `assumption` dan ditampilkan apa adanya di UI.

### 7.2 Sembilan jenis usaha yang sudah ada

Laundry, apotek, kafe, warung makan, bakery, toko kelontong, barbershop, fotokopi, dan bengkel motor tetap dipakai. Pemicunya diperkaya dengan variabel baru dari bagian 6: jumlah mahasiswa dan siswa, pekerja pabrik, cahaya malam, dan kompetitor substitusi.

### 7.3 Sembilan belas jenis usaha baru

Semua angka jangkauan dan pola di bawah ini hipotesis awal. Nilainya akan diganti hasil Ripley's K dan Colocation Quotient. Kolom **Deteksi** adalah perkiraan seberapa lengkap usaha itu terpetakan di data terbuka, dan akan diukur di Fase 0.

**Skala lingkungan (jangkauan sekitar 300–800 m)**

| ID | Usaha | Pemicu utama | Pola awal | Deteksi | Catatan |
|---|---|---|---|---|---|
| `rental_ps` | Rental PS / game corner | Pria 10–24 tahun, siswa SMP/SMA, kampung padat, daya beli menengah ke bawah | Menyebar | Rendah | Jarang diberi tag di OSM. Andalkan kata kunci nama |
| `refill_water` | Depot air minum isi ulang | Kepadatan rumah tangga, daya beli menengah ke bawah, cakupan air PDAM yang rendah | Menyebar | Sedang | Wajib Sertifikat Laik Higiene Sanitasi dari Dinkes |
| `phone_counter` | Konter & servis HP | Umur 15–35, pasar, sekolah, jalan ramai | Berkelompok | Tinggi | |
| `beauty_salon` | Salon kecantikan / salon muslimah | Perempuan 20–50 tahun, daya beli menengah | Menyebar | Sedang | Butuh keahlian |
| `tailor` | Penjahit & vermak | Rumah tangga, sekolah (seragam), pasar | Menyebar | Rendah | |
| `vehicle_wash` | Cuci motor & mobil | Kepemilikan kendaraan, jalan utama, rumah tangga mampu | Menyebar | Sedang | Butuh lahan dan air |
| `tutoring` | Bimbel / les | Anak 6–18 tahun, daya beli menengah, dekat sekolah | Menyebar | Sedang | Butuh keahlian mengajar |
| `daycare` | Penitipan anak | Balita, orang tua bekerja (kantor, pabrik), daya beli menengah | Menyebar | Rendah | Perlu izin dari dinas pendidikan |
| `parcel_agent` | Agen ekspedisi / titip paket | Kepadatan UMKM dan penjual online, rumah tangga, mahasiswa | Menyebar | Sedang | Biasanya kemitraan dengan jasa ekspedisi |
| `pet_shop` | Pet shop & grooming | Rumah tangga mampu, cahaya malam | Menyebar | Sedang | |
| `gym` | Gym / fitness kecil | Umur 18–40, daya beli menengah ke atas, kantor | Berkelompok | Sedang | Modal sering di atas Rp100 juta |

**Skala kecamatan (jangkauan sekitar 1–3 km)**

| ID | Usaha | Pemicu utama | Pola awal | Deteksi | Catatan |
|---|---|---|---|---|---|
| `building_supply` | Toko bangunan & material | Pertumbuhan bangunan baru (GHS-BUILT), perumahan baru, akses jalan truk | Menyebar | Sedang | Modal sering di atas Rp100 juta |
| `car_workshop` | Bengkel mobil | Kepemilikan mobil, daya beli, jalan arteri | Menyebar | Sedang | Modal sering di atas Rp100 juta |
| `agri_supply` | Toko pertanian (pupuk, benih, pestisida) | Lahan sawah dan kebun (WorldCover), rumah tangga petani (ST2023) | Menyebar | Rendah | Relevan untuk Lumajang. Penjualan pupuk bersubsidi butuh status kios resmi |
| `kos` | Kos-kosan | Mahasiswa dari luar kota (PDDikti), pekerja pabrik, tenaga kesehatan di RS besar, kantor | Berkelompok | Rendah | Lihat 7.4 |

**Skala kota atau tujuan wisata**

| ID | Usaha | Pemicu utama | Pola awal | Deteksi | Catatan |
|---|---|---|---|---|---|
| `car_rental` | Rental mobil | Hotel, tempat wisata, stasiun dan bandara, musim mudik dan liburan | — | Sedang | Lihat 7.4 |
| `motorbike_rental` | Rental motor | Mahasiswa, wisatawan, stasiun | Berkelompok | Sedang | Relevan untuk Malang dan Lumajang |
| `homestay` | Homestay / guest house | Tempat wisata (Batu, Bromo, Semeru, B29), keluarga pasien di sekitar RS besar, kampus | Berkelompok | Sedang | Butuh properti |
| `souvenir` | Toko oleh-oleh | Arus wisatawan, jalan antarkota, stasiun dan terminal | Berkelompok | Sedang | Produk lokal berbeda per daerah |

### 7.4 Usaha yang tidak cocok dengan model hexagon standar

- **Rental mobil.** Pelanggan memesan lewat telepon atau online, dan mobil diantar. Lokasi usaha tidak terlalu penting. Permintaannya dimodelkan di level kota atau kecamatan, bukan hexagon. Modal satu mobil biasanya di atas Rp100 juta, jadi usaha ini kurang cocok untuk sebagian besar pengguna, kecuali yang sudah punya mobil.
- **Kos-kosan.** Membangun kos baru jauh di atas modal Rp10–100 juta. Usaha ini realistis hanya untuk pengguna yang sudah punya rumah atau ruang kosong untuk direnovasi. Pasokan kos juga jarang terpetakan di data terbuka, jadi tingkat keyakinannya rendah.
- **Model pendapatan per unit.** Kos (per kamar per bulan) dan rental (per hari) tidak cocok dengan rumus "pelanggan per hari". Rumus balik modalnya diganti menjadi **tingkat hunian yang dibutuhkan**.
- **Aset pengguna.** Profil pengguna perlu pertanyaan baru: apakah punya ruang usaha atau rumah, mobil, atau motor. Jawaban ini mengubah label kecocokan untuk kos, rental, dan cuci kendaraan.
- **Usaha rumahan yang tidak terlihat**, seperti katering rumahan, sengaja tidak dimasukkan karena hampir tidak ada di data POI.

## 8. Pipeline

Satu perintah menjalankan semua langkah untuk satu wilayah. Setiap langkah membaca output langkah sebelumnya dari `data/interim/<region>/` dan punya pemeriksaan data sendiri.

| Langkah | Isi | Pemeriksaan |
|---|---|---|
| **S01 Batas wilayah** | Ambil poligon inti, buffer, kecamatan, dan desa | Kode wilayah cocok dengan kode BPS |
| **S02 Grid** | Buat hexagon H3 res-9, terapkan masker area terbangun, beri nama area (desa/kelurahan) | Jumlah hexagon masuk akal untuk luas wilayah |
| **S03 Bangunan** | Gabungkan Open Buildings dan Overture Buildings. Hitung per hexagon: jumlah, total luas, median luas | Tidak ada hexagon terbangun tanpa bangunan |
| **S04 Penduduk** | Bagi total penduduk desa/kecamatan dari BPS ke hexagon secara *dasymetric* berdasarkan luas bangunan. Proporsi umur dan jenis kelamin dari WorldPop | Total per kecamatan sama dengan angka BPS (selisih ≤1%) |
| **S05 Ambil POI** | Overture, Foursquare, dan OSM ke satu skema | Jumlah per sumber dicatat |
| **S06 Gabung POI** | Hapus duplikat antar-sumber: jarak ≤50 m, kemiripan nama (rapidfuzz), dan kategori yang cocok. Catat sumber mana saja yang memuat setiap POI | Sampel 200 pasangan dicek manual |
| **S07 Klasifikasi POI** | Petakan ke 28 jenis usaha. Pakai aturan dulu (tag, kategori, kata kunci). Nama yang ambigu diklasifikasi LLM lewat OpenAI Batch API dengan daftar label tetap | Sampel 300 POI dicek manual. Nama POI diperlakukan sebagai data, bukan instruksi |
| **S08 Penarik keramaian** | Kampus (dengan jumlah mahasiswa), sekolah (dengan jumlah siswa), RS dan puskesmas, pasar, mal, kantor, stasiun dan terminal, kawasan industri, hotel, tempat wisata | Kampus besar punya jumlah mahasiswa |
| **S09 Jaringan jalan** | Graf jalan dari OSM. Agregasi berbasis jarak jaringan dengan pandana untuk setiap radius jangkauan. *Betweenness centrality* (sampel) dan jarak ke jalan arteri | Waktu proses dan jumlah simpul dicatat |
| **S10 Raster** | Per hexagon: cahaya malam VIIRS, kelas GHS-SMOD, proporsi tutupan lahan, perubahan area terbangun | Tidak ada nilai kosong di area terbangun |
| **S11 BPS dan konteks kota** | WebAPI dan ekstraksi PDF: pengeluaran per kapita, UMK, jumlah kendaraan, murid per kecamatan, Podes (P2) | Ekstraksi PDF dicek dengan total tabel |
| **S12 Kelengkapan data** | Skor kelengkapan POI per desa dan hexagon: perbandingan dengan Podes, kesepakatan antar-sumber, rasio POI terhadap bangunan | Dipakai untuk tingkat keyakinan |
| **S13 Fitur** | Matriks fitur per hexagon × jenis usaha, beserta kamus fitur berisi label untuk `top_factors` di UI | Tidak ada NaN, distribusi dicek |
| **S14 Pola spasial** | Per jenis usaha: Ripley's K / cross-K untuk radius jangkauan, Colocation Quotient untuk pola persaingan dan pasangan antarkategori. Simpan ke `learned_params.json` | Dibandingkan dengan hipotesis di konfigurasi |
| **S15 Model** | Perkiraan `Expected` per jenis usaha (lihat 8.1) | Validasi silang spasial |
| **S16 Skor** | Feasibility, Existing, Gap, rasio E2SFCA, klaster Gi*, kelayakan ranking, tingkat keyakinan, area pembanding, daftar jenuh | Rentang nilai masuk akal |
| **S17 Validasi** | Holdout, validasi silang spasial, leave-one-city-out, Moran's I, uji resolusi (lihat 8.2). Hasilnya ditulis ke `methodology.json` dengan status `measured` | |
| **S18 Ekspor** | Tulis artefak Parquet dan `manifest.json` (sumber, versi, checksum, lisensi) | Skema artefak dicek |

### 8.1 Model `Expected`

- **Satuan model.** Model dilatih pada jumlah usaha per hexagon, dengan fitur dari area jangkauannya. Prediksi lalu dijumlahkan di seluruh hexagon dalam jangkauan untuk menghasilkan `Expected(h,b)`. Cara ini mengurangi tumpang tindih target antar-hexagon yang bertetangga.
- **Kandidat model.** Semua dibandingkan dengan validasi silang spasial yang sama:
  1. Baseline jumlah penduduk saja (Poisson).
  2. Rata-rata area paling mirip (kNN di ruang fitur), seperti rumusan PRD saat ini.
  3. Negative Binomial GLM, karena data hitungan biasanya *overdispersed*.
  4. MGWR untuk satu kota, supaya bobot faktor bisa berbeda antar-wilayah.
  5. Model hierarkis atau LightGBM Poisson dengan kovariat level kota, untuk multi-kota dan Jatim.
- **Penjelasan.** Koefisien GLM atau nilai SHAP diubah menjadi `top_factors.weight_pct` yang ditampilkan ke pengguna.
- **Ketidakpastian.** Interval prediksi dari model ikut menentukan tingkat keyakinan.

### 8.2 Validasi

- **Holdout recall@top-k%**, seperti PRD: sembunyikan 20% usaha, lalu bandingkan model dengan baseline penduduk saja dan baseline acak.
- **Validasi silang blok spasial:** blok H3 res-6, supaya data latih dan uji tidak bertetangga.
- **Leave-one-city-out:** latih di Surabaya dan Malang, uji di Lumajang, dan sebaliknya.
- **Moran's I pada residual.** Kalau residualnya berkelompok, ada variabel penting yang terlewat.
- **Uji resolusi (MAUP):** bandingkan ranking di H3 res-8 dan res-9.
- **Cek lapangan:** 30–50 hexagon sampel dihitung manual, dibantu Mapillary (P3).

## 9. Mesin skor runtime (`app/engine`)

- **Saringan:** modal, jarak dari rumah (jarak dari titik rumah ke pusat hexagon), dan zonasi (selalu `not_available` sampai ada data RDTR).
- **User fit:** port dari `userFitFor` di `frontend/src/lib/mock/engine.ts`, ditambah aturan aset pengguna. Unit test memastikan hasilnya sama dengan versi mock.
- **Ranking:** hanya hexagon dengan Feasibility di atas ambang (kuartil teratas per wilayah), diurutkan berdasarkan Gap. Aturan khusus untuk pola berkelompok tetap berlaku.
- **Balik modal:** `per_customer` memakai rumus `requiredCustomersPerDay` yang sudah ada. `per_unit` menghitung tingkat hunian yang dibutuhkan.
- **Lainnya:** `compare`, daftar jenuh, dan area pembanding dibaca dari artefak.

## 10. API

| Endpoint | Status | Isi |
|---|---|---|
| `GET /cities` | Baru | Daftar wilayah yang tersedia |
| `GET /cities/{city_id}` | Ada | `CityProfile` |
| `GET /business-types` | Ada | `BusinessType[]` |
| `GET /cities/{city_id}/anchors` | Ada | `AnchorPoint[]` |
| `GET /cities/{city_id}/cells?business=` | Ada | `CellLayerResponse` |
| `GET /cities/{city_id}/competitors?business=` | Ada | `PoiPoint[]` |
| `POST /cities/{city_id}/dossier` | Ada | `RecommendationItem \| null` |
| `GET /cities/{city_id}/methodology` | Ada | `MethodologyReport` |
| `POST /agent/run` | Ada | SSE: `step`, `result`, `error` |
| `GET /health` | Baru | Status dan versi artefak |

### 10.1 Perubahan kontrak yang dibutuhkan

Semua perubahan bersifat tambahan dan opsional, supaya frontend yang sekarang tetap berjalan:

- Frontend: `CITY` di `frontend/src/lib/api/client.ts` diganti menjadi kota yang dipilih pengguna.
- `AnchorType` ditambah: `school`, `industrial`, `hotel`, `attraction`, `puskesmas`.
- `BusinessType` ditambah: `demand_scale`, `revenue_model`.
- `UserProfile` ditambah: `assets` (`owns_space`, `owns_car`, `owns_motorbike`).
- `break_even_defaults` ditambah field opsional untuk model per unit: `unit_count`, `price_per_unit_idr`, `required_occupancy_pct`.
- `MethodologyReport` ditambah bagian opsional untuk hasil validasi silang spasial dan parameter yang dipelajari.

**Tes kontrak.** Backend menyimpan contoh respons sebagai fixture JSON. Tes frontend memvalidasinya dengan skema Zod. Kalau salah satu sisi berubah tanpa yang lain, tesnya gagal.

## 11. AI agent

### 11.1 Penyedia LLM

```python
# app/agent/llm.py (sketsa)
from openai import OpenAI

PROVIDERS = {
    "openai": lambda s: OpenAI(api_key=s.openai_api_key),
    "openrouter": lambda s: OpenAI(api_key=s.openrouter_api_key, base_url="https://openrouter.ai/api/v1"),
}
```

- **OpenAI** untuk agent utama dan pekerjaan batch di pipeline: klasifikasi POI (S07) dan embeddings untuk pencocokan nama (S06).
- **OpenRouter** untuk cadangan kalau OpenAI gagal, dan untuk evaluasi banyak model.
- **Antarmuka.** Agent memakai Chat Completions dengan tool calling, karena antarmuka ini didukung paling luas oleh model-model di OpenRouter. Output akhir memakai JSON schema kalau modelnya mendukung.
- **Pemilihan model.** Model dipilih setelah evaluasi di 11.4, tidak ditentukan sekarang. Nama model disimpan di env, tidak di kode.
- **Catatan OpenRouter.** Dukungan tool calling berbeda antar model dan provider, jadi routing hanya diarahkan ke provider yang mendukungnya. Atur juga kebijakan privasi akun supaya provider yang menyimpan atau melatih model dengan data tidak dipakai.

### 11.2 Alur satu run

1. Terima `AgentRunRequest`. Data terstruktur (mode, kota, modal, profil) langsung dipakai. `query_text` diurai model murah kalau ada.
2. LLM merencanakan dan memanggil tools PRD: `get_city_profile`, `get_demand`, `get_competitors`, `get_anchors`, `score_locations`, `get_similar_areas`, `get_saturated`, `check_permit`, `required_customers`, `compare`.
3. Setiap tool dijalankan secara deterministik, lalu dikirim sebagai `AgentStepEvent` lengkap dengan `summary`, `map_action`, dan `raw_output`.
4. Rekomendasi dan daftar yang dihindari diambil langsung dari output tools. LLM tidak bisa mengubahnya.
5. LLM menulis narasi dengan rujukan ke `step_id`.
6. **Pemeriksa angka** mengekstrak semua angka di narasi (format Indonesia dan Inggris, misalnya "1.234", "1,2 juta", "45%") lalu mencocokkannya dengan output tools. Angka yang tidak cocok masuk `flagged_numbers`. Kalau terlalu banyak, narasi dibuat ulang sekali. Kalau masih gagal, narasi diganti template deterministik (`origin: "template"`).

### 11.3 Keamanan dan biaya

- Nama tempat dan teks dari luar dibungkus sebagai data, dan prompt sistem menegaskan bahwa data bukan instruksi.
- Batas 8 langkah per run, ada timeout, ada anggaran token per run, dan ada rate limit per IP.
- Run yang identik di-cache berdasarkan hash permintaan + versi artefak.
- Batas pemakaian diatur di dashboard OpenAI (per project) dan OpenRouter (per key).

### 11.4 Evaluasi agent (bagian riset)

Siapkan 30–50 skenario lintas kota dan mode. Metriknya: kesetiaan angka (berapa persen angka yang cocok dengan tools), ketepatan pilihan tool, latensi, dan biaya per run. Jalankan di beberapa model lewat OpenRouter, lalu hasilnya dipakai untuk memilih model dan sebagai temuan riset.

## 12. Pengujian

- **Unit:** fungsi engine (user fit dan balik modal sama dengan versi mock), serta fungsi spasial pada grid sintetis kecil.
- **Data:** total penduduk sama dengan BPS, laju duplikasi POI, tidak ada NaN, dan tabel cakupan per sumber.
- **Kontrak:** fixture Pydantic divalidasi Zod.
- **Agent:** respons LLM direkam untuk tes, plus tes pemeriksa angka.
- **CI:** ruff, mypy, dan pytest tanpa jaringan. Tes integrasi pipeline memakai wilayah mini.

## 13. Deploy dan biaya

| Komponen | Pilihan | Biaya |
|---|---|---|
| LLM | OpenAI + OpenRouter | **Berbayar per token** (satu-satunya biaya yang direncanakan) |
| Data | Semua sumber gratis | Gratis |
| Pipeline | Dijalankan di laptop | Gratis |
| Artefak | GitHub Releases (file sampai 2 GB per aset) | Gratis |
| Frontend | Vercel Hobby | Gratis |
| Backend | Railway, atau hosting container gratis | Railway berbayar setelah trial. Hosting gratis biasanya punya *cold start*. Lihat keputusan terbuka |

**Variabel env backend:**

```env
# Wajib (berbayar)
OPENAI_API_KEY=
OPENROUTER_API_KEY=
LLM_PRIMARY=openai
LLM_PRIMARY_MODEL=
LLM_FALLBACK=openrouter
LLM_FALLBACK_MODEL=

# Runtime
CITYLYST_DATA_DIR=./data/processed
CITYLYST_ARTIFACT_VERSION=
CORS_ORIGINS=http://localhost:3000

# Khusus pipeline (gratis)
BPS_API_KEY=
EARTHDATA_TOKEN=        # opsional, untuk VIIRS Black Marble
MAPILLARY_TOKEN=        # P3
```

Semua key hanya disimpan di backend. Jangan pernah memakai awalan `NEXT_PUBLIC_`, karena Next.js mengirim variabel itu ke browser.

## 14. Roadmap

| Fase | Tanggal | Isi | Selesai kalau |
|---|---|---|---|
| **0. Fondasi dan audit data** ✅ | 29 Nov | Kerangka `backend/`, konfigurasi wilayah dan jenis usaha, unduh data Surabaya + buffer, ukur cakupan POI per kategori per sumber | Selesai. Hasilnya di [data-audit-surabaya.md](data-audit-surabaya.md). Foursquare menyusul setelah `HF_TOKEN` diisi |
| **1. Pipeline dan API Surabaya** ✅ | 29 Nov | S01–S13 dan S16 dengan data P1, baseline model (penduduk saja, kNN, Poisson GLM), holdout terukur, semua endpoint REST, agent template | Selesai. Frontend jalan dengan `live` tanpa badge DEV FIXTURE. Hasilnya di [fase1-model-surabaya.md](fase1-model-surabaya.md) |
| **2. Agent, validasi, deploy** 🟡 | 30 Nov–5 Des | Agent OpenAI + cadangan OpenRouter, pemeriksa angka, holdout dan validasi silang blok, jalankan pipeline untuk Malang dan Lumajang, deploy | Semua selesai kecuali deploy (Dockerfile dan konfigurasi Railway sudah siap). Hasilnya di [fase2-agent-validasi.md](fase2-agent-validasi.md). Selesai kalau demo bisa diakses juri |
| **Freeze lomba** | 6–7 Des | Video, screenshot, README, submit | Submit 6 Desember sebagai cadangan waktu |
| **3. Data P2 dan 28 jenis usaha** | Des 2026–Jan 2027 | Semua data P2, 19 jenis usaha baru, radius dan pola dari data (S14), E2SFCA, Gi*, MGWR, kalibrasi Podes, sinyal buka-tutup usaha, model multi-kota, leave-one-city-out, perubahan kontrak + update frontend | Model multi-kota mengalahkan baseline di validasi silang spasial |
| **4. Seluruh Jawa Timur dan P3** | Feb–Apr 2027 | 38 kab/kota, model hierarkis, RWI, *small area estimation*, validasi Mapillary dan lapangan, Sensus Ekonomi 2026 kalau sudah rilis, laporan evaluasi agent | Cakupan Jatim lengkap dengan tingkat keyakinan per daerah |
| **5. Nasional** | Setelah Fase 4 | Eksplorasi provinsi lain, tingkat keyakinan mengikuti kelengkapan data tiap daerah | Ditentukan setelah Fase 4 |

Untuk lomba, 9 jenis usaha yang ada tetap dipakai. Toko kelontong dan fotokopi wajib melewati klasifikasi LLM dulu, karena ketepatan aturan saja masih rendah. Ini sudah dikerjakan di langkah `classify_llm` (lihat [fase2-agent-validasi.md](fase2-agent-validasi.md) §5), tapi sampel 300 untuk pengecekan manual belum diisi. Menurut audit Fase 0, jenis usaha baru yang datanya cukup untuk ditambahkan kalau waktu tersisa adalah konter HP, cuci kendaraan, dan bimbel. Depot air isi ulang tidak bisa dipakai karena hanya ada 15 POI di Surabaya.

### 14.1 Penyimpangan dari rencana di Fase 0–1

| Rencana | Yang dikerjakan | Alasan |
|---|---|---|
| Batas wilayah dari geoBoundaries | OCHA COD-AB (BPS), dicocokkan lewat kode | geoBoundaries tidak punya level kecamatan untuk Indonesia. COD-AB punya sampai desa dengan kode BPS |
| WorldPop + total kecamatan BPS | Meta HRSL 30 m, dikalibrasi ke total kota BPS 2020 (COD-PS) | HRSL sudah *dasymetric* berbasis bangunan dan bisa dibaca per jendela tanpa API key. Kalibrasi kecamatan menyusul setelah `BPS_API_KEY` ada |
| Jangkauan pandana (waktu tempuh) | Ring H3 | Cukup untuk Fase 1. Jangkauan berbasis jaringan jalan pindah ke Fase 3 |
| Negative Binomial GLM | Poisson GLM dengan penalti ridge, dispersi NB dilaporkan | Rata-ratanya sama, fit lebih stabil. Ranking hanya butuh rata-rata |
| Expected = model terbaik | Expected dan Gap dari 12 area paling mirip (kNN), Feasibility dari model terbaik di holdout | GLM berekstrapolasi terlalu jauh di blok terpadat. kNN sesuai definisi PRD dan cocok dengan kartu area pembanding |
| M1 diurutkan berdasarkan Gap | M1 berdasarkan gap ÷ expected, M2 tetap gap absolut | Jumlah usaha antar-jenis berbeda puluhan kali lipat, jadi celah absolut tidak bisa dibandingkan lintas jenis |
| LLM merencanakan semua panggilan tool (§11.2) | Inti deterministik per mode, LLM menambah maksimal 3 tool lalu menulis narasi | Rekomendasi tetap dari kode, timeline peta tidak berubah, latensi 1–3 panggilan LLM |
| Batas 8 langkah per run (§11.3) | Batas 10 langkah | Mode M1 sudah memakai 7 langkah inti |
| Semua dependensi dalam satu grup | Dependensi pipeline di grup `pipeline` | Image API tidak perlu geopandas, rasterio, duckdb, atau sklearn |

## 15. Risiko

| Risiko | Mitigasi |
|---|---|
| Waktu sampai deadline lomba sangat sempit | Fase 1–2 hanya memakai data P1 dan model baseline. Semua yang lain masuk Fase 3 |
| POI usaha informal tidak lengkap | Gabungkan tiga sumber, kalibrasi dengan Podes, turunkan keyakinan di area yang datanya minim |
| PDDikti dan Dapodik tidak bisa diunduh massal | Mulai dari kampus besar secara manual. Cadangan: total murid per kecamatan dari BPS |
| Podes per desa ternyata berbayar | Pakai tabel sarana per desa dari Kecamatan Dalam Angka |
| Jenis usaha baru sulit dideteksi (rental PS, kos, penjahit) | Diukur di Fase 0. Kalau cakupannya buruk, tampilkan dengan keyakinan rendah atau tunda |
| Model dari Surabaya tidak cocok untuk kota kecil | Kovariat level kota, model hierarkis, dan leave-one-city-out |
| Perilaku model berbeda di OpenRouter | Evaluasi per model, routing ke provider yang mendukung tool calling, dan template sebagai cadangan |
| Biaya LLM membengkak | Cache, batas langkah, model murah untuk tugas ringan, dan batas pemakaian di dashboard |
| Hosting gratis lambat saat demo | Panaskan server sebelum demo, atau pakai Railway selama masa penjurian |

## 16. Keputusan terbuka

| # | Keputusan | Usulan |
|---|---|---|
| 1 | Hosting backend | Railway selama masa penjurian lomba (biaya kecil), lalu dievaluasi untuk riset |
| 2 | Akses Podes 2024 | Ajukan lewat layanan BPS dan tanyakan tarif untuk riset mahasiswa |
| 3 | Cara mengumpulkan data PDDikti dan Dapodik | Manual untuk kampus besar. Cek ketentuan sebelum otomatisasi |
| 4 | Model OpenAI dan OpenRouter | Ditentukan dari evaluasi di 11.4. Sementara `gpt-6-luna` (OpenAI) dan Nemotron gratis (OpenRouter). Nemotron butuh 53–75 detik, terlalu lambat untuk cadangan demo |
| 5 | Jenis usaha baru untuk lomba | Ditentukan dari audit cakupan di Fase 0 |
| 6 | Pembaruan dokumen | PRD dan README diperbarui: penyedia LLM, DuckDB, wilayah, dan jenis usaha |
| 7 | Aturan kesiapan wilayah | Lift holdout acak (sekarang) atau lift validasi silang blok. Malang turun dari ×1,10 ke ×1,02 kalau memakai CV |
