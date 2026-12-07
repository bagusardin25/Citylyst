# Fase 2: Agent LLM, validasi spasial, dan persiapan deploy

| | |
|---|---|
| Tanggal | 30 November 2026 |
| Wilayah | Kota Surabaya (siap), Kota Malang (siap), Kabupaten Lumajang (`limited_data`) |
| Cara mengulang | `cd backend && uv run citylyst-pipeline run --region <id> --steps classify_llm,audit,features,model,spatial_cv,export`. Klasifikasi diambil dari cache, jadi menjalankan ulang tidak memanggil LLM |
| Status | Agent memakai LLM dengan pemeriksa angka. Toko kelontong, fotokopi, dan bengkel sudah diperiksa LLM. Validasi silang blok spasial terukur untuk ketiga wilayah. Frontend bisa berganti kota. Deploy sudah disiapkan tapi ditunda sampai pengecekan lokal selesai |

## 1. Agent LLM

### 1.1 Alur satu run

| Tahap | Siapa | Isi |
|---|---|---|
| Inti | Kode deterministik (`app/agent/template.py`) | Urutan tool tetap per mode, sama seperti Fase 1. Menentukan daftar rekomendasi dan daftar yang dihindari |
| Tindak lanjut | LLM memilih, kode menjalankan | LLM boleh memanggil sampai 3 tool tambahan (`compare`, `get_demand`, `get_anchors`, `get_similar_areas`, `get_competitors`, `check_permit`, `required_customers`). Setiap panggilan tampil sebagai langkah biasa di timeline |
| Narasi | LLM | Satu paragraf 90–160 kata dengan rujukan `[S3]` ke langkah. Rujukan diubah menjadi `citations`, lalu penandanya dihapus dari teks |
| Pemeriksaan | Kode (`app/agent/verifier.py`) | Setiap angka di narasi dicocokkan dengan output tool. Kalau ada yang tidak cocok, narasi ditulis ulang sekali. Kalau setelah itu masih lebih dari 1 angka yang tidak cocok, narasi diganti template (`origin: "template"`) |

LLM tidak bisa mengubah rekomendasi, karena daftar itu sudah final sebelum LLM dipanggil. Test `test_recommendations_do_not_depend_on_the_llm` memastikan hasilnya identik dengan dan tanpa LLM.

### 1.2 Pemeriksa angka

- Membaca format Indonesia dan Inggris. "1.234" dan "1,234" masing-masing bisa berarti 1234 atau 1,234. Angka seperti ini lolos kalau salah satu tafsirannya cocok.
- Mengenali skala dan satuan: ribu/rb/k, juta/jt/M/million, miliar/B/billion, %, km, dan m.
- Pembulatan yang wajar diterima (61,14 → 61,1 atau 61; 2.912 → 2.900). Aritmetika baru tidak diterima, misalnya penjumlahan, selisih, atau konversi.
- Persen dicocokkan dengan nilai persen, proporsi (0,38 → 38%), dan rasio pertumbuhan (1,12 → 12%).
- Penanda `[S3]` dan id H3 diabaikan.

### 1.3 Penyedia dan ketahanan

| Hal | Perilaku |
|---|---|
| Urutan | OpenAI (`gpt-6-luna`) dan DeepSeek (`deepseek-flash`, sejak 5 Desember) bergantian memimpin run, lalu OpenRouter (`particle-ai/particle-1:free` sejak 30 November, sebelumnya `nvidia/nemotron-3-ultra-550b-a55b:free`, lihat §10). Nama model diambil dari env |
| Berbagi beban | `LLM_SECONDARY_SHARE` adalah porsi run yang dijawab DeepSeek lebih dulu: `0` hanya cadangan, `0.5` setiap run kedua (default), `1` semua run. Giliran dibagi rata, bukan diacak. Satu run memakai pemimpin yang sama untuk semua panggilannya, dan provider satunya baru dipakai kalau pemimpinnya gagal. DeepSeek tidak masuk rantai selama `DEEPSEEK_API_KEY` atau `LLM_SECONDARY_MODEL` kosong |
| Uji langsung DeepSeek (5 Desember) | 30 run dipimpin DeepSeek (M1, M2, M3; tiga kota; Inggris dan Indonesia): 30 narasi diterima, tidak ada angka yang ditandai, tidak ada yang jatuh ke provider lain. Rata-rata 2,4 detik per run (OpenAI sekitar 3,1 detik di 5 run pembanding). DeepSeek memanggil tool tambahan di sekitar dua pertiga run (rata-rata 1,3 per run), sedangkan OpenAI hampir tidak pernah, jadi token inputnya sekitar 10.400 per run dibanding 5.600. Dengan `share=0.5`, urutan pemimpin di log server: openai, deepseek, openai, deepseek. Key DeepSeek yang ditolak (401) membuat run dijawab OpenAI dan DeepSeek dilewati 10 menit |
| Bahasa diperiksa kode | Satu dari 24 narasi DeepSeek yang seharusnya berbahasa Inggris keluar dalam Bahasa Indonesia. Sejak itu bahasa narasi diperiksa (`prompts.text_language`, menghitung kata tugas kedua bahasa): kalau salah, model diminta menulis ulang sekali, dan kalau masih salah narasi template yang dipakai. Di 22 run setelahnya penulisan ulang tidak pernah terpicu, jadi jalur ini baru teruji lewat unit test |
| Log | Server mencetak satu baris per run: `agent llm run=… outcome=llm providers=['deepseek'] tokens=…`. Dari baris ini terlihat provider mana yang menjawab |
| DeepSeek dan tools | DeepSeek berpikir (*thinking*) secara default. Dalam mode itu percakapan dengan tools harus mengirim balik `reasoning_content`, dan kode ini tidak melakukannya, jadi `LLM_SECONDARY_REASONING_EFFORT=none` wajib dipertahankan |
| OpenAI dan tools | `gpt-6-luna` hanya menerima function tools di `/chat/completions` kalau `reasoning_effort="none"`. Nilai ini diatur lewat `LLM_PRIMARY_REASONING_EFFORT` |
| Batas waktu | 25 detik per panggilan, ditegakkan dengan `asyncio.wait_for`. Timeout SDK saja tidak cukup, karena OpenRouter dan DeepSeek menjaga koneksi lambat tetap hidup. Anggaran total LLM per run 45 detik |
| Circuit breaker | Provider yang gagal dilewati selama 60 detik. Kalau penyebabnya model atau key salah (404/401/403), dilewati 10 menit |
| Cache | Request identik pada versi artefak yang sama memakai ulang rencana tool dan narasi, tanpa memanggil LLM |
| Batas per IP | 30 run LLM per jam per IP (`AGENT_LLM_RUNS_PER_HOUR`). Setelah batas, run tetap selesai dengan narasi template |
| Bahasa | Bahasa Indonesia kalau `query_text` berbahasa Indonesia, selain itu Inggris. Bahasa ditentukan kode, bukan model. Sebelumnya model menulis Bahasa Indonesia hanya karena nama tempatnya Indonesia |
| Keamanan | Output tool dan teks pengguna dibungkus `<data>` dan dinyatakan sebagai data, bukan instruksi |

### 1.4 Uji langsung

| Skenario | Provider | Waktu LLM | Hasil |
|---|---|---:|---|
| M1 Surabaya, query Bahasa Indonesia | OpenAI | 4,0 dtk | `llm`, 0 angka tertandai, 6 rujukan |
| M2 laundry di Malang | OpenAI | 2,8 dtk | `llm`, 0 angka tertandai |
| M3 Keputih, Surabaya | OpenAI | 2,6 dtk | `llm`, 0 angka tertandai |
| M1 Lumajang (`limited_data`) | OpenAI | 2,9 dtk | `llm`, kalimat pertama menyebut data terbatas |
| M1 dan M3 dengan OpenAI dimatikan | OpenRouter | 53–75 dtk | Satu `llm`, satu kembali ke template karena kehabisan waktu |

Satu run memakai sekitar 4.000–5.200 token input dan 200–260 token output. Di uji langsung, OpenAI hampir tidak pernah memanggil tool tambahan, karena tujuh langkah inti sudah cukup untuk narasi. Model gratis di OpenRouter terlalu lambat untuk demo (lihat bagian 6).

Validasi kontrak (`node backend/scripts/validate_contract.mjs frontend http://localhost:8010`) sekarang juga mencakup `GET /cities`, Malang, dan Lumajang. Semua respons lolos skema Zod frontend, termasuk 6 narasi berstatus `llm`.

## 2. Validasi silang blok spasial

> Angka di bagian ini diukur **sebelum** klasifikasi LLM (bagian 5). Angka setelahnya, yang sekarang tampil di halaman methodology, ada di §5.3. Polanya sama: Surabaya ×1,11, Malang ×1,02, Lumajang ×1,00.

### 2.1 Cara kerja (langkah `spatial_cv`)

- Sel inti dikelompokkan ke blok H3 res-6 (sekitar 36 km²), lalu blok dibagi ke 5 fold dengan ukuran yang mirip.
- Untuk setiap fold uji, sel latih yang berada dalam ring jangkauan sel uji dibuang (*buffer*). Dengan begitu, area jangkauan sel latih tidak pernah menyentuh sel uji. POI di sel uji dihapus sebelum hitungan apa pun.
- **Pemilihan model bersarang (*nested*).** GLM atau kNN dipilih dari recall@25% di fold lain, bukan di fold uji. Ini menjawab catatan Fase 1 bahwa holdout acak memilih model di data yang sama dengan data evaluasinya.
- Skor *out-of-fold* digabung per jenis usaha, lalu dirata-rata antar-jenis (makro).
- Moran's I memakai tetangga H3 ring-1 dengan bobot baris dan 999 permutasi. Dihitung pada jumlah usaha per sel dan pada residual GLM.

### 2.2 Hasil per wilayah (recall@25%)

| Wilayah | Holdout acak: model / penduduk / lift | CV blok: model / penduduk / lift | Blok |
|---|---|---|---:|
| Surabaya | 61,6 / 54,0 / ×1,14 | 61,4 / 54,9 / **×1,12** | 20 |
| Malang | 62,2 / 56,6 / ×1,10 | 57,7 / 56,3 / **×1,02** | 10 |
| Lumajang | 86,3 / 90,1 / ×0,96 | 91,3 / 90,2 / **×1,01** | 69 |

**Cara membaca:**
- **Surabaya bertahan.** Di uji yang lebih ketat, keunggulan model atas baseline penduduk hampir sama dengan holdout acak. GLM terpilih di semua fold untuk semua jenis usaha.
- **Malang turun ke hampir setara baseline penduduk.** Bakery (40,6 vs 63,5) dan bengkel motor (41,3 vs 51,4) jauh di bawah baseline. Jenis lain masih unggul 5–10 poin. Malang hanya punya 10 blok res-6, jadi setiap fold menyembunyikan sekitar seperlima kota sekaligus.
- **Lumajang tidak informatif.** Usaha terkumpul di sedikit sel perkotaan di antara 9 ribu sel yang sebagian besar perdesaan, sehingga penduduk saja sudah menemukan 90%. Beberapa jenis usaha hanya punya 8–21 POI.

### 2.3 Per jenis usaha, Surabaya dan Malang

| Jenis usaha | Surabaya: model / penduduk | Malang: model / penduduk | Moran's I residual Surabaya (p) |
|---|---|---|---|
| Warung makan | 70,4 / 51,7 | 70,5 / 60,3 | −0,003 (0,594) |
| Fotokopi | 64,7 / 66,0 | 61,7 / 54,7 | 0,081 (0,001) |
| Bakery | 61,3 / 55,3 | 40,6 / 63,5 | 0,022 (0,023) |
| Toko kelontong | 60,3 / 52,0 | 52,0 / 43,0 | 0,007 (0,261) |
| Laundry | 59,7 / 54,3 | 58,2 / 53,6 | −0,002 (0,566) |
| Bengkel motor | 59,6 / 56,5 | 41,3 / 51,4 | 0,025 (0,014) |
| Kafe | 59,2 / 51,3 | 61,7 / 61,3 | 0,123 (0,001) |
| Apotek | 58,9 / 56,7 | 67,1 / 60,0 | 0,028 (0,011) |
| Barbershop | 58,8 / 50,6 | 66,1 / 59,1 | 0,041 (0,001) |

**Moran's I.** Jumlah usaha per sel sangat berkelompok, terutama warung makan dan kafe (I sekitar 0,45). Setelah model, residualnya turun mendekati 0 untuk sebagian besar jenis. Itu berarti fitur yang ada sudah menangkap pola ruangnya. Pengecualiannya kafe (0,123) dan fotokopi (0,081) di Surabaya: masih ada pengelompokan yang belum terjelaskan, kemungkinan koridor komersial dan kampus. Kandidat fiturnya untuk Fase 3: jangkauan berbasis jaringan jalan, jumlah mahasiswa PDDikti, dan cahaya malam VIIRS.

### 2.4 Status kesiapan

`readiness.metrics` sekarang juga memuat `spatial_cv_lift_vs_population`. Aturan status masih memakai lift holdout acak (minimal 1,05), jadi Malang tetap `ready`. Kalau aturannya diganti ke lift CV, Malang menjadi `limited_data`. Lihat keputusan terbuka di bagian 6.

## 3. Frontend

- **Pemilih kota** di bar atas, dari `GET /cities`. Kota yang datanya terbatas diberi label "limited data". Pilihan disimpan di `?city=` dan localStorage, lalu halaman dimuat ulang supaya peta, cache API, dan store mulai bersih. Mode fixture tetap Surabaya saja.
- **Kamera dan batas peta per kota.** `maxBounds` sebelumnya terkunci ke Surabaya, sehingga peta Malang terjepit ke Sidoarjo.
- **Banner** "Limited data for Lumajang" beserta alasannya dari `city.readiness`.
- **Halaman methodology:** panel baru untuk validasi silang blok spasial (kurva, tabel per jenis usaha, Moran's I) per kota. Label "Surabaya" yang di-hardcode diganti nama kota aktif.
- **Legenda peta** mode live sekarang menulis "Overture · OSM · Meta HRSL · BPS".
- Kontrak bertambah secara opsional: `CityProfile.readiness`, `CitySummary`, dan `MethodologyReport.spatial_cv`.

## 4. Deploy (siap, belum dijalankan)

| Komponen | Isi |
|---|---|
| `backend/Dockerfile` | Python 3.12 slim, hanya dependensi runtime, sekitar 310 MB venv. Dependensi pipeline dipindah ke grup `pipeline`, yang tetap terpasang lokal lewat `default-groups`. Artefak `data/processed/*/api` ikut kalau ada di build context |
| `backend/.railwayignore`, `.dockerignore` | `.env`, data mentah, dan data interim tidak pernah ikut terunggah |
| `backend/railway.json` | Builder Dockerfile, health check `/health` |
| `backend/scripts/package_artifacts.py` | Tarball artefak (11,5 MB) + SHA-256, untuk `CITYLYST_ARTIFACTS_URL` |
| Startup | Kalau folder data kosong dan `CITYLYST_ARTIFACTS_URL` diisi, artefak diunduh, checksum dicek, lalu diekstrak dengan filter aman |

Image belum dibangun di Docker lokal karena Docker Desktop tidak berjalan. Venv yang hanya berisi dependensi runtime sudah diuji: semua endpoint dan agent jalan tanpa geopandas, rasterio, duckdb, sklearn, atau statsmodels.

## 5. Klasifikasi LLM untuk label yang lemah (S07b)

Audit Fase 0 menemukan dua jenis usaha lomba yang ketepatannya rendah kalau hanya memakai aturan: toko kelontong (~50%) dan fotokopi (~10–70%). Langkah baru `classify_llm` mengirim POI tersebut ke LLM. Selain itu, ikut dikirim juga POI bengkel dan salon yang tidak bisa dipisahkan aturan (bengkel motor atau mobil, barbershop atau salon).

### 5.1 Cara kerja

| Hal | Isi |
|---|---|
| Kandidat | Semua hasil aturan `grocery` dan `print_copy`, ditambah POI ambigu `vehicle_repair` dan `hair` yang belum terpecahkan. Total 3.784 POI di tiga kota |
| Label | Daftar tetap per grup di `configs/poi_mapping.yaml` (`llm_verify`). Isinya id jenis usaha, kelas substitusi, atau `other`. Contoh untuk grup toko kelontong: toko kelontong, minimarket independen, grosir, minimarket jaringan, frozen food, kios buah, warung makan, lainnya |
| Panggilan | 40 POI per request, output JSON schema ketat dengan enum label, `gpt-6-luna` dengan `reasoning_effort=low` |
| Kebijakan | Jawaban berkeyakinan `low` tidak pernah mengubah hasil aturan. Label di luar daftar ditolak |
| Keamanan | Nama dan kategori dikirim sebagai data JSON, dan prompt menyatakan keduanya bukan instruksi. Tes memastikan nama berisi "instruksi" tidak bisa memaksakan label di luar daftar |
| Cache | `data/interim/_llm/classify_cache.jsonl`, dengan kunci versi prompt + model + daftar label + nama + kategori. Menjalankan ulang tidak memanggil LLM lagi |
| Audit | `audit/llm_classify.csv` berisi semua keputusan. `audit/llm_classify_review.csv` berisi sampel 300 dengan kolom `your_label` kosong untuk dicek manual |

Uji awal pada 160 POI Surabaya: setelan `low` dan `none` sepakat pada 146 POI. Perbedaannya, `low` lebih tepat untuk penjual frozen food dan dealer kendaraan, dengan biaya US$0,0026 per 160 POI.

### 5.2 Hasil

| Wilayah | Toko kelontong (gabungan sumber) | Fotokopi | Bengkel motor | Bengkel mobil |
|---|---|---|---|---|
| Surabaya | 969 → 364 | 614 → 234 | 517 → 539 | 186 → 317 |
| Malang | 609 → 274 | 221 → 86 (`limited`) | 218 → 230 | 63 → 102 |
| Lumajang | 101 → 46 | 21 → 8 | 46 → 47 | 9 → 10 |

Ke mana label lama pindah (Surabaya):
- **Toko kelontong:** 464 menjadi `other`, yaitu pasar, toko karpet, distributor, toko HP, dan nama orang tanpa petunjuk toko. 88 menjadi warung makan, 73 minimarket independen, 59 frozen food, dan 42 grosir. Yang terkonfirmasi toko kelontong 202. Sebanyak 184 jawaban berkeyakinan rendah tetap memakai label aturan.
- **Fotokopi:** 446 menjadi `digital_printing` (percetakan offset, banner, sablon, merchandise), 92 menjadi `other`, dan 74 terkonfirmasi fotokopi.
- **Bengkel ambigu:** 268 dealer, 222 bengkel mobil, 91 toko ban, dan 40 bengkel motor.

### 5.3 Dampak pada validasi (recall@25%, model / penduduk)

| Wilayah | Holdout acak (lift) | CV blok (lift) | Toko kelontong, CV | Fotokopi, CV |
|---|---|---|---|---|
| Surabaya | ×1,14 → ×1,10 | ×1,12 → ×1,11 | 60,3/52,0 → 59,2/53,2 | 64,7/66,0 → 67,5/68,4 |
| Malang | ×1,10 → ×1,15 | ×1,02 → ×1,02 | 52,0/43,0 → 52,5/35,0 | 61,7/54,7 → 43,0/53,2 |
| Lumajang | ×0,96 → ×0,95 | ×1,01 → ×1,00 | 92,6/86,3 → 90,5/83,3 | 85,7/95,2 → 62,5/87,5 |

**Cara membaca:**
- **Angka sebelum dan sesudah tidak benar-benar sebanding**, karena yang diuji juga berubah: sekarang model dinilai terhadap toko kelontong dan fotokopi yang sesungguhnya, bukan campuran pasar, percetakan, dan distributor. Turunnya lift holdout Surabaya (×1,14 → ×1,10) sebagian besar berasal dari baseline penduduk yang naik, bukan dari model yang turun.
- **Toko kelontong di Malang sekarang jauh lebih bisa diprediksi daripada penduduk saja** (52,5 vs 35,0 di CV blok).
- **Fotokopi di Malang jatuh** karena tinggal 79 POI di inti dan pemilihan model bersarang memilih kNN di satu fold. Status fotokopi Malang menjadi `limited`, tapi wilayah Malang tetap `ready` (8 dari 9 jenis usaha cukup data).
- **Lumajang** tetap `limited_data`, dan fotokopi di sana hanya 8 POI.

### 5.4 Biaya

| Wilayah | Request | Token input | Token output | Perkiraan biaya |
|---|---:|---:|---:|---:|
| Surabaya | 61 | 87.556 | 53.524 | US$0,036 |
| Malang | 28 | 39.667 | 24.278 | US$0,016 |
| Lumajang | 5 | 6.056 | 3.529 | US$0,002 |

Biaya dihitung dengan harga `gpt-6-luna` US$0,10 per 1 juta token input dan US$0,50 per 1 juta token output. Batch API OpenAI setengah harga, tapi hasilnya bisa baru keluar sampai 24 jam kemudian. Untuk beberapa ribu POI, selisihnya hanya sekitar 2 sen, jadi dipakai panggilan biasa. `CLASSIFY_LLM_MAX_POIS` (default 6.000) menghentikan run yang akan mengirim lebih banyak POI baru dari batas itu.

### 5.5 Yang belum

- **Belum ada sampel 300 yang dicek manual** (S07 di backend-plan). Filenya sudah siap di `processed/<wilayah>/audit/llm_classify_review.csv`. Ketepatan baru bisa diklaim setelah kolom `your_label` diisi.
- **Grup `lodging`** (kos, homestay, hotel) belum dikirim ke LLM, karena tidak termasuk jenis usaha lomba. Grup ini cukup ditambahkan di `llm_verify`.
- **POI berlabel `other` dari aturan** (sekitar 50 ribu di Surabaya) tidak diperiksa ulang. Langkah ini hanya memeriksa label yang sudah diberikan aturan.

## 6. Penyimpangan dari rencana

| Rencana | Yang dikerjakan | Alasan |
|---|---|---|
| LLM merencanakan semua panggilan tool (§11.2) | Inti deterministik, LLM hanya menambah sampai 3 tool | Rekomendasi tetap dari kode, timeline dan koreografi peta tidak berubah, dan latensi cukup 1–3 panggilan LLM |
| Batas 8 langkah per run | Batas 10 (5–7 inti + maksimal 3 tindak lanjut) | Mode M1 sudah memakai 7 langkah inti |
| Query diurai model murah | Tidak dilakukan di backend | Frontend sudah mengurai budget, area, dan jarak dari `query_text`. LLM hanya memakainya untuk konteks dan bahasa |
| Retry dengan tenacity | Retry SDK (1 kali) + fallback provider + circuit breaker | Lebih sederhana dan cukup |

## 7. Keputusan terbuka

| # | Keputusan | Usulan |
|---|---|---|
| 1 | Model cadangan OpenRouter | **Sementara selesai (§10):** `particle-ai/particle-1:free`, satu-satunya model gratis yang lolos. Akun OpenRouter belum punya kredit, jadi model berbayar (Claude Haiku 5.5, DeepSeek V4 Flash, Qwen 3.7 Flash, Gemini Flash Lite) belum bisa diuji. Isi kredit kalau ingin cadangan yang tidak bergantung pada model promo gratis |
| 2 | Aturan kesiapan dari lift holdout atau lift CV | Tetap holdout untuk lomba, tampilkan CV di methodology. Pindah ke CV di Fase 3 setelah fitur jaringan jalan masuk |
| 3 | Jalankan deploy | Ditunda sampai semua pengecekan lokal beres. Konfigurasi Railway (backend) dan Vercel (frontend) sudah siap |
| 4 | Artefak publik di GitHub Releases | `cells.parquet` memuat lapisan Relative Wealth Index (CC BY-NC) dan Ookla (CC BY-NC-SA). Kalau artefak dipublikasikan, sertakan atribusi dan lisensinya, atau lewati Releases dan unggah langsung lewat `railway up` |
| 5 | Kemas ulang artefak sebelum deploy | `backend/dist/citylyst-artifacts-202611291720.tar.gz` dibuat sebelum §8, jadi belum memuat sebaran area pembanding. API tetap jalan dengan artefak lama (field baru tidak dikirim, ranking memakai rata-rata), tapi jalankan `scripts/package_artifacts.py` lagi sebelum deploy |

## 8. Sebaran area pembanding dan ranking sesuai toleransi risiko

| | |
|---|---|
| Tanggal | 30 November 2026 |
| Cara mengulang | `uv run citylyst-pipeline run --region <id> --steps export`. Model tidak perlu dilatih ulang |

### 8.1 Masalah

`Expected` adalah rata-rata jumlah usaha di 12 area pembanding. Rata-rata saja tidak menunjukkan seberapa kuat buktinya. Celah +3 bisa berarti 11 dari 12 area pembanding memang punya lebih banyak, atau hanya satu area pembanding yang sangat ramai yang menarik rata-ratanya. Selain itu, toleransi risiko pengguna sebelumnya hanya mengubah label kecocokan dan tidak memengaruhi urutan rekomendasi.

### 8.2 Yang ditambahkan

- **S18 export:** kuartil (q25, median, q75) jumlah usaha di 12 area pembanding yang sama, ditambah `peers_with_more_supply`. Ini sebaran empiris tanpa asumsi distribusi. Angkanya diambil dari data yang sama dengan grafik area pembanding, jadi narasi dan grafik selalu cocok (`test_peer_spread_matches_the_listed_peers`).
- **Ranking:** toleransi risiko menentukan celah mana yang dipakai untuk mengurutkan. Ketiga angka tetap terpisah dan tidak pernah digabung menjadi satu skor.

| Toleransi risiko | Dasar ranking | Efek tambahan |
|---|---|---|
| Rendah | `q25 − existing` (celah ujung bawah) | Sel berkeyakinan rendah tidak dipakai |
| Sedang | `median − existing` | Satu area pembanding yang ramai tidak bisa menggelembungkan celah |
| Tinggi, atau tidak diisi | `expected − existing` (rata-rata, definisi PRD) | Sama seperti sebelumnya |

M1 tetap membandingkan antar-jenis usaha lewat porsi pasokan yang belum terisi. Pembilang dan penyebutnya sekarang diambil dari kuantil yang sama.

### 8.3 Hasil di Surabaya (M1, modal Rp50 juta)

| Risiko | Rekomendasi #1 | Celah rata-rata | Celah dasar ranking | Area pembanding yang punya lebih banyak |
|---|---|---:|---:|---:|
| Rendah | Laundry, Putat Jaya | +3,2 | +2,0 (q25) | 11 dari 12 |
| Sedang | Laundry, Pakis | +2,7 | +3,0 (median) | 8 dari 12 |
| Tidak diisi | Toko kelontong, Ketabang | +5,3 | +5,3 | 12 dari 12 |

- **Jumlah kandidat** (sel layak dengan celah > 0,25, per jenis usaha): 294–366 kalau memakai rata-rata, 232–306 kalau memakai median, dan 89–200 kalau memakai ujung bawah tanpa sel berkeyakinan rendah. Daftar untuk risiko rendah tidak pernah kosong di Surabaya. Di Lumajang, pencarian laundry dengan risiko rendah masih menghasilkan 3 lokasi.
- Kalau daftar risiko rendah kosong, hasil kosong menyarankan pengguna mengganti risiko ke Sedang.

### 8.4 Kontrak dan tampilan

- **Kontrak.** Semua tambahan bersifat opsional: `RecommendationItem.scores.peer_spread` dan `AgentRunResult.ranking`. Raw output tool juga bertambah. `score_locations` mendapat `ranking_basis`, `ranking_note`, `peers_with_more_supply`, `ranking_gap`, dan `ranking_expected`. `get_similar_areas` mendapat kuartil, `gap_vs_q25`, dan `gap_vs_median`. Mode fixture tidak berubah.
- **Validasi kontrak.** Ditambah dua skenario: M1 risiko rendah dan M2 tanpa risiko. Semuanya lolos, termasuk narasi LLM.
- **Prompt narasi** (`PROMPT_VERSION 2026-11-30.3`) meminta model menyebut "N dari 12 area mirip punya lebih banyak", dan menyebut dasar ranking kalau bukan rata-rata. Di uji langsung, narasinya menulis "11 of 12 peers having more" dan menyebut kuartil bawah.
- **Tampilan.** Kepala daftar menulis dasar ranking beserta catatannya. Kartu menampilkan celah yang dipakai untuk ranking ("low-end gap", "median gap") dan "11/12 peers more". Dossier menambahkan kalimat sebaran, pita *middle half* (rentang antarkuartil) di grafik, dan baris hitungan celah sesuai dasar ranking.

### 8.5 Batasan

- Kuartil dari 12 angka itu kasar (interpolasi linear). Ini ukuran sebaran, bukan interval kepercayaan.
- Lapisan celah di peta tetap memakai rata-rata. Kartu dan dossier selalu menyebut celah mana yang dipakai.
- Celah tetap **belum divalidasi**. Perubahan ini hanya membuat ketidakpastiannya terlihat. Validasi celah (*back-test* dengan tanggal buka dan tutup Foursquare serta arsip rilis Overture) dijadwalkan di Fase 3.

## 9. Input personal: aset, target balik modal, dan target penghasilan

### 9.1 Prinsip

Input personal hanya **menyaring, mengurutkan sesuai risiko, dan mengubah hitungan balik modal**. Feasibility dan Gap tidak pernah bergantung pada profil (`test_payback_and_income_targets_drive_the_break_even` memastikan skornya identik). Sewa juga tidak pernah ikut menentukan ranking.

### 9.2 Input yang diminta dari pengguna

| Input | Wajib | Dipakai untuk |
|---|---|---|
| Kota, mode, modal | Ya | Cakupan, saringan modal minimum, modal di hitungan balik modal |
| Jenis usaha (M2) / titik (M3) | Per mode | Target analisis |
| Pin rumah + jarak maksimal | Tidak | Saringan jarak di M1. Bersama `owns_space`, menjadi lokasi tempat sendiri |
| Keahlian, waktu, toleransi risiko | Tidak | Label kecocokan. Risiko juga menentukan dasar ranking (§8) |
| **Aset** (`owns_space`; `owns_motorbike` dan `owns_car` sudah ada di kontrak untuk jenis usaha Fase 3) | Tidak | Sewa = 0 di sel pin rumah. Jenis usaha dengan `assets_required` turun ke `conditional_fit` kalau asetnya tidak dimiliki |
| **Target balik modal** (6–48 bulan, bawaan 18) | Tidak | `payback_months` di hitungan balik modal |
| **Penghasilan bulanan yang dibutuhkan** | Tidak | `owner_income_idr`, dihitung sebagai biaya bulanan seperti sewa |

Data identitas (NIK, nama, kontak) tidak diminta.

### 9.3 Perilaku

- **Rumus balik modal:** target bulanan = modal ÷ bulan balik modal + sewa + biaya lain + penghasilan pemilik. Rumus yang sama dipakai di `engine.required_customers_per_day`, `frontend/src/lib/breakEven.ts`, dan engine mock. Usaha yang hanya balik modal tapi tidak menggaji pemiliknya bukan mata pencaharian.
- **Tempat sendiri.** `owns_space` berarti tempat itu ada di pin rumah. Sewa dianggap 0 hanya di sel H3 pin rumah, dengan label provenance `your own premises`. Di M1, sel rumah selalu diperiksa dengan saringan pasar yang sama (Feasibility kuartil atas, celah terbuka menurut dasar risiko, klaster). Kalau lolos, sel rumah masuk kandidat. Hasilnya tercatat di `filters.own_premises` (`business_types_with_open_gap`, `best_business_id`, `best_gap`). Kalau sel rumah tidak masuk lima besar, narasi template menyebut opsi terbaik di sana.
- **Pin rumah ikut terkirim di M3 dan di dossier**, supaya klik di sel rumah langsung memakai sewa 0. M2 tetap tanpa pin, jadi M2 tidak tersaring jarak.
- **Provenance di kalkulator:** nilai dari profil ditandai "YOU" (modal, target, tempat sendiri). Penghasilan yang tidak diisi ditandai "Not set". Slider sewa sekarang bisa sampai 0, dan ada slider baru "Your monthly income".
- **Prompt LLM** (`PROMPT_VERSION 2026-11-30.5`): angka pelanggan per hari harus menyebut target pengguna, dan model boleh menyebut hasil `own_premises` sebagai satu-satunya pengecualian dari aturan "jangan menyarankan jenis usaha di luar daftar".

### 9.4 Contoh (Surabaya lewat UI: modal Rp50 juta, pin rumah, punya tempat, balik modal 24 bulan, penghasilan Rp5 juta, risiko tidak diisi)

Rekomendasi #1 laundry di Putat Jaya butuh 59 pelanggan per hari (0,77% dari 7.601 penduduk dalam 500 m). Tanpa target penghasilan, angkanya 36 per hari dengan balik modal 18 bulan. Di sel pin rumah, warung makan dan bakery masih punya celah terbuka. Narasi LLM menyebut keduanya, dan angka targetnya lolos pemeriksa angka.

### 9.5 Uji

- `tests/test_profile_inputs.py`: target balik modal dan penghasilan, sewa 0 hanya di sel rumah, aset wajib, sel rumah selalu diperiksa di M1, dan validasi rentang (422).
- `validate_contract.mjs`: ditambah dossier tempat sendiri (dengan cek sewa 0, balik modal 12, penghasilan 5 juta), M1 dengan tempat sendiri + target, dan M3 di rumah. Semua lolos.

## 10. Model cadangan OpenRouter dan privasi pin rumah

| | |
|---|---|
| Tanggal | 30 November 2026 |
| Hasil | `LLM_FALLBACK_MODEL=particle-ai/particle-1:free` di `backend/.env` |

### 10.1 Masalah

Uji cepat (jawaban pendek dan satu panggilan tool) lolos untuk kedua provider. Narasi asli jauh lebih besar, sekitar 5.700 token input. Dengan input sebesar itu, `nemotron-3-ultra:free` selalu kena batas 25 detik per panggilan, sehingga cadangan praktis tidak pernah menulis narasi.

### 10.2 Akun OpenRouter

`/api/v1/credits` menunjukkan `total_credits: 0` dan status *free tier*. Model berbayar langsung ditolak dengan **402 Insufficient credits** (dicoba pada Qwen 3.7 Flash dan DeepSeek V4 Flash). Jadi, sampai kredit diisi, hanya model `:free` yang bisa dipakai. Mengisi kredit hanya bisa dilakukan pemilik akun.

### 10.3 Benchmark model gratis

Setiap model dijalankan sebagai satu-satunya LLM dengan batas waktu produksi: 25 detik per panggilan dan 45 detik per run. Ada tiga skenario: M1 Surabaya berbahasa Indonesia dengan risiko rendah, M3 Keputih berbahasa Inggris dengan target penghasilan, dan M2 laundry di Malang dengan tempat sendiri.

| Model (`:free`) | Hasil | Penyebab |
|---|---|---|
| **`particle-ai/particle-1`** | **3/3 narasi LLM, 3,1–5,7 detik, 0 angka tertandai** | — |
| `nvidia/nemotron-3-ultra-550b-a55b` (model lama) | 0/1 | Timeout 25 detik |
| `nvidia/nemotron-3.5-lightning` | 0/2 | Timeout |
| `nvidia/nemotron-3.5-super-vl` | 0/2 | Timeout |
| `google/gemma-4-31b-it`, `gemma-4-26b-a4b-it` | 0/7 | 429 dari provider upstream (kuota gratis habis) |
| `baidu/ernie-5.5-flash-preview` | 0/1 | 404: tidak ada endpoint yang mendukung `tool_choice` |
| `openrouter/free` (router acak) | 1/5 | Bergantung model yang terpilih, sebagian besar timeout |

**Uji rantai sebenarnya:** OpenAI dibuat gagal dengan key palsu lewat env (401), lalu agent pindah ke Particle-1 untuk ketiga skenario. Waktu LLM 5,1–11,5 detik, run total 8–13 detik, 0 angka tertandai, dan bahasanya benar. Berbeda dengan `gpt-6-luna`, Particle-1 aktif memakai tool tindak lanjut (`compare`, `get_anchors`, `get_demand`).

**Catatan risiko:**
- Particle-1 adalah model *coding* (turunan DeepSeek V4.1 Flash) dalam varian gratis promosi. Model ini bisa dicabut atau dibatasi kapan saja. Free tier OpenRouter juga membatasi jumlah request harian.
- Provider model gratis bisa menyimpan prompt. Cek pengaturan privasi di akun OpenRouter.
- Kalau cadangan gagal, run tetap selesai dengan narasi template.

Catatan untuk skrip uji: `TestClient` tanpa `with` membuat event loop baru di setiap request, padahal klien `AsyncOpenAI` di-cache dan terikat ke loop pertama. Run kedua di proses yang sama gagal dengan "Event loop is closed". Uvicorn hanya punya satu loop, jadi produksi tidak terdampak. Benchmark memakai satu portal `TestClient` untuk semua request.

### 10.4 Privasi: pin rumah tidak lagi dikirim ke LLM

Konteks LLM sejak awal hanya mengirim `home_set: true/false`. Tapi raw output `score_locations` yang ikut terkirim masih memuat koordinat pin rumah (`filters.home`), dan sejak §9 juga sel H3 tempat sendiri (`own_premises.h3_index`). Sekarang `prompts.step_block` menyamarkan keduanya: `home` menjadi `"set (location withheld)"`, dan `h3_index` tempat sendiri dibuang. Timeline di UI tetap menampilkan output lengkap, dan pemeriksa angka tetap memakai output asli. Ini dites di `test_home_pin_never_reaches_the_llm`.

Sisa risiko: kalau sel rumah sendiri menjadi salah satu rekomendasi, sel itu tetap muncul sebagai rekomendasi biasa, tanpa koordinat pin.
