# PRD: Citylyst

| | |
|---|---|
| Status | Draf v0.2 |
| Tanggal | 26 November 2026 |
| Untuk | SLAY HACKS 2026 (deadline 7 Desember 2026). Lihat [ketentuan-lomba.md](ketentuan-lomba.md) |
| Tagline | *Find the business your city is missing.* |
| Perubahan v0.2 | Data usaha diganti ke sumber terbuka. Skor dipisah menjadi Kelayakan dan Celah. Ditambah kecocokan dengan pengguna, hitungan balik modal yang dibalik, dan scope yang lebih kecil |

## 1. Ringkasan

Citylyst adalah AI agent yang membantu orang menemukan **usaha apa yang dibutuhkan suatu kota, di titik mana sebaiknya dibuka, dan apakah usaha itu cocok untuk dirinya**. Pengguna memasukkan nama kota dan modal, ditambah titik rumah, jenis usaha, atau profil singkat kalau ada. Agent mengumpulkan data lokal, menghitung kelayakan dan celah pasar, lalu menampilkan rekomendasi di peta interaktif, lengkap dengan alasan, risiko, cek izin, dan data pendukung.

Citylyst bisa dipakai di berbagai kota. Untuk lomba, fokusnya satu kota supaya hasilnya konkret dan meyakinkan.

## 2. Masalah

- Orang yang mau buka usaha, misalnya karyawan yang kena PHK, pensiunan, atau mahasiswa, biasanya memilih jenis usaha dan lokasi berdasarkan feeling atau ikut tren.
- Akibatnya ada jalan yang penuh kafe, sementara di kelurahan sebelahnya tidak ada laundry atau apotek. Modal kecil habis di lokasi atau jenis usaha yang salah.
- Analisis lokasi yang serius selama ini hanya terjangkau jaringan ritel besar. Tool seperti SiteZeus atau Placer.ai mahal, dibuat untuk perusahaan yang sudah tahu mau buka usaha apa, dan tidak memakai konteks Indonesia (izin, zonasi, UMKM).

## 3. Target pengguna

**Utama:** calon pengusaha kecil dengan modal sekitar Rp10–100 juta yang belum tahu mau usaha apa atau di mana.

**Sekunder:**
- Pemilik ruko, garasi, atau lahan kosong yang bingung mau dipakai untuk usaha apa.
- Dinas UMKM atau investasi di pemda yang ingin memetakan peluang usaha di wilayahnya.

**Persona: Mr. A.** Umur 35 tahun, baru kena PHK, punya pesangon sekitar Rp50 juta. Ingin buka usaha di kota tempat tinggalnya, tapi tidak tahu usaha apa yang masih punya peluang dan di mana lokasinya.

## 4. Tujuan dan bukan tujuan

**Tujuan:**
- Memberi rekomendasi **jenis usaha + lokasi** yang bisa langsung ditindaklanjuti dan cocok dengan kondisi penggunanya.
- Setiap angka dalam rekomendasi bisa ditelusuri ke sumber data dan tanggalnya.
- Membuktikan kualitas rekomendasi lewat validasi (lihat bagian 14).

**Bukan tujuan:**
- Meramal omzet. Citylyst menghitung berapa pelanggan yang dibutuhkan untuk balik modal, bukan berapa yang akan datang.
- Mengurus izin. Citylyst hanya mengecek dan mengarahkan.
- Mencakup semua jenis usaha. Batasnya 8–10 jenis usaha UMKM yang umum.
- Memberi nasihat investasi atau nasihat hukum.

## 5. Pertanyaan yang dijawab

| Mode | Pertanyaan pengguna | Input | Output |
|---|---|---|---|
| **M1. Rekomendasi usaha** | "Di kota ini, usaha apa yang cocok untuk saya?" | Kota + modal. Opsional: titik rumah + jarak maksimal, profil singkat | Ranking kombinasi jenis usaha × lokasi, plus daftar usaha yang sebaiknya dihindari |
| **M2. Cari lokasi** | "Saya mau buka usaha X, sebaiknya di mana?" | Kota + jenis usaha | Titik-titik terbaik untuk usaha X |
| **M3. Cek titik** | "Saya punya tempat di sini, cocoknya untuk usaha apa?" | Satu titik di peta | Ranking jenis usaha untuk titik itu |

Ketiganya memakai mesin skor yang sama. Mesin menghitung skor untuk semua kombinasi usaha × area. M2 hanya memfilter berdasarkan jenis usaha, dan M3 hanya memfilter berdasarkan area. Jadi setelah M1 jadi, M2 dan M3 relatif murah untuk ditambahkan.

Tambahan untuk M1:
- **Dekat rumah.** Pengusaha kecil biasanya membuka usaha di sekitar tempat tinggalnya. Pengguna bisa menandai rumahnya dan jarak maksimal, lalu hasil dibatasi ke area itu.
- **Profil singkat.** Agent menanyakan keahlian, waktu yang tersedia, dan toleransi risiko. Jawabannya dipakai untuk menilai kecocokan jenis usaha dengan pengguna (lihat bagian 8).
- **Sebaiknya dihindari.** Selain rekomendasi, M1 menampilkan jenis usaha yang paling jenuh di area pengguna.

## 6. Konsep inti

- **Unit analisis berupa titik, bukan kota.** Kota dibagi menjadi grid hexagon (H3 resolusi 9, sisi sekitar 175 m). Untuk kota seukuran Surabaya itu berarti sekitar 3.200 area: cukup rinci untuk disebut titik dan cukup banyak untuk validasi. Jangkauan pelanggan sebuah area dihitung dari area itu beserta area tetangganya, sesuai radius jangkauan jenis usahanya.
- **Logika peluang: layak, tapi pasokannya kurang.** Area yang sepi kompetitor belum tentu peluang, karena bisa saja memang tidak ada pembelinya. Citylyst memperkirakan berapa usaha sejenis yang wajarnya ada di sebuah area berdasarkan area lain yang mirip, lalu membandingkannya dengan yang benar-benar ada.
- **Pola persaingan berbeda per jenis usaha.** Laundry dan apotek dirugikan oleh kompetitor di dekatnya. Kafe dan kuliner sering diuntungkan kalau berkelompok.
- **Cocok untuk orangnya, bukan hanya lokasinya.** Jenis usaha dinilai juga dari modal, keahlian, waktu, dan syarat khusus yang harus dipenuhi pengguna.
- **Angka dari data, penjelasan dari AI.** Skor dihitung dengan cara yang bisa ditunjukkan. LLM bertugas merencanakan langkah, memanggil tools, menjelaskan hasil, dan menjawab pertanyaan lanjutan. LLM tidak boleh mengarang angka.

## 7. Variabel dan sumber data

| Variabel | Sinyal | Sumber | Catatan |
|---|---|---|---|
| Demografi | Jumlah penduduk per grid, kelompok umur | Meta/CIESIN High Resolution Population atau WorldPop (HDX), dikalibrasi dengan BPS | Data Meta tidak diperbarui lagi sejak 2024 |
| Daya beli | Tingkat kesejahteraan relatif per area | Relative Wealth Index (Meta) atau citra cahaya malam satelit (VIIRS). BPS (Susenas, Kota/Kecamatan Dalam Angka) sebagai angka patokan kota | Data BPS hanya sampai level kota atau kecamatan, jadi tidak membedakan area di dalam kota. Kedua proksi lebih kasar daripada grid. Lisensi Relative Wealth Index harus dicek dulu (kemungkinan non-komersial). Kalau tidak ada proksi yang layak, komponen ini dibuang |
| Usaha yang sudah ada | Jumlah dan lokasi usaha sejenis | Overture Maps Places (CDLA Permissive 2.0), Foursquare OS Places (Apache 2.0), dan OpenStreetMap (ODbL), digabung lalu dibersihkan dari duplikat | Google Places tidak dipakai, karena ketentuannya membatasi penyimpanan data dan melarang pemakaian bersama peta non-Google. Cakupan ketiga sumber di kota fokus harus dicek sebelum pipeline dibangun |
| Penarik keramaian | Kampus, sekolah, kantor, pasar, stasiun, rumah sakit | OpenStreetMap dan Overture Maps Places | Pengaruhnya berbeda per jenis usaha |
| Tren | Minat pencarian kategori usaha | Google Trends | Tidak ada API resmi, jadi opsional |
| Regulasi | KBLI, tingkat risiko izin, zonasi, syarat khusus | Tabel KBLI + tingkat risiko (OSS RBA), RDTR lewat GISTARU, dan peraturan terkait untuk syarat khusus | RDTR belum tersedia di semua daerah. Kalau tidak ada, tampilkan "tidak ditemukan" beserta tautan cek manual. Syarat khusus dicatat per jenis usaha beserta tautan sumbernya, misalnya apotek wajib punya apoteker penanggung jawab |

Atribusi semua sumber data ditampilkan di peta dan di kartu rekomendasi.

## 8. Skor: Kelayakan dan Celah

Setiap kombinasi area `h` dan jenis usaha `b` mendapat dua angka, bukan satu skor gabungan.

```
Wajar(h, b)     = jumlah usaha b yang wajarnya ada di jangkauan h,
                  diperkirakan dari area lain yang mirip
Ada(h, b)       = jumlah usaha b yang benar-benar ada di jangkauan h

Kelayakan(h, b) = Wajar(h, b), diubah ke skala 0–100 per kota
Celah(h, b)     = Wajar(h, b) − Ada(h, b)
```

- **Kelayakan** menjawab "apakah area ini punya ciri tempat usaha `b` biasanya hidup?".
- **Celah** menjawab "apakah pasokannya masih kurang dibanding area yang mirip?".

**Cara memperkirakan angka wajar.** Dua area dianggap mirip kalau faktor-faktor ini mirip:
- **Permintaan:** penduduk dalam jangkauan × proporsi segmen yang relevan untuk usaha `b` (misalnya mahasiswa untuk laundry, keluarga untuk apotek).
- **Penarik keramaian:** jumlah dan jenis tempat yang relevan untuk usaha `b`.
- **Daya beli:** proksi kesejahteraan area, kalau tersedia.

Perkiraan dibuat dengan model sederhana, misalnya regresi atau rata-rata dari area-area yang paling mirip. Besarnya pengaruh tiap faktor dipelajari dari data kota itu sendiri, tidak ditentukan dengan tangan, dan **ditampilkan ke pengguna**. Contoh penjelasan: "Area ini mirip 12 area lain yang rata-rata punya 5 laundry. Di sini baru ada 1." (angka contoh)

**Pola persaingan.** Setiap jenis usaha diberi salah satu pola:
- **Menyebar** (misalnya laundry, apotek, toko kelontong): kompetitor di dekatnya mengurangi peluang. Celah dipakai apa adanya.
- **Berkelompok** (misalnya kafe, kuliner): kompetitor di dekatnya menandakan area itu hidup. Area yang direkomendasikan adalah yang sudah punya beberapa usaha sejenis tapi jumlahnya masih di bawah angka wajar. Area tanpa satu pun usaha sejenis diberi tingkat keyakinan rendah.

**Saringan sebelum ranking.**
- **Modal:** kisaran modal awal jenis usaha harus masuk modal pengguna.
- **Jarak:** kalau pengguna menandai rumahnya, hanya area dalam jarak maksimal yang dihitung.
- **Izin:** area yang jelas dilarang oleh zonasi dikeluarkan. Kalau data zonasi tidak ada, hasil diberi label.

**Kecocokan dengan pengguna.** Dari profil singkat dan syarat khusus, setiap jenis usaha diberi label *cocok*, *cocok dengan syarat*, atau *kurang cocok*, beserta alasannya. Yang kurang cocok ditaruh di urutan bawah, tidak disembunyikan.

**Urutan rekomendasi.** Hanya area dengan Kelayakan tinggi yang dipertimbangkan (misalnya 25% teratas di kota, ambangnya disimpan di konfigurasi), lalu diurutkan berdasarkan Celah.

**Tingkat keyakinan.** Setiap hasil diberi tingkat keyakinan (tinggi/sedang/rendah) berdasarkan kelengkapan data di area itu.

**Tabel jenis usaha.** Semua parameter per jenis usaha disimpan di satu tabel konfigurasi: kode KBLI, tingkat risiko izin, pola persaingan, radius jangkauan, segmen pelanggan, kisaran modal awal, asumsi harga dan margin, syarat khusus, serta kebutuhan keahlian dan waktu. Setiap nilai mencantumkan sumbernya. Nilai yang belum bersumber diberi label "asumsi".

**Keterbatasan.** Patokan "wajar" berasal dari kota itu sendiri. Kalau suatu jenis usaha kurang di seluruh kota, kekurangan itu tidak terlihat.

## 9. Isi satu rekomendasi

- Jenis usaha, area, **Kelayakan**, **Celah**, dan tingkat keyakinan.
- **Alasan:** perbandingan dengan area yang mirip, misalnya "area ini mirip 12 area lain yang rata-rata punya 5 laundry, di sini baru ada 1" (angka contoh).
- **Kecocokan dengan pengguna:** cocok, cocok dengan syarat, atau kurang cocok, beserta alasannya.
- **Risiko:** misalnya "sewa tinggi", "ramai hanya saat semester berjalan", atau "akan berbagi pasar dengan 3 laundry dalam 300 m".
- **Izin:** kode KBLI, tingkat risiko (cukup NIB atau perlu izin tambahan), kecocokan zona, dan syarat khusus.
- **Hitungan balik modal:** jumlah pelanggan per hari yang dibutuhkan untuk balik modal dalam jangka waktu yang dipilih, dan persentasenya terhadap penduduk dalam jangkauan. Contoh: "butuh 45 pelanggan per hari, yaitu 0,9% penduduk dalam radius 500 m" (angka contoh). Asumsi sewa, harga rata-rata, dan margin terlihat dan bisa diubah pengguna.
- **Data pendukung:** setiap angka disertai sumber dan tanggal datanya.

## 10. Fitur dan prioritas

**P0 (wajib untuk lomba):**
- Input bahasa natural atau form: kota + modal. Opsional: jenis usaha, titik rumah + jarak maksimal.
- Pertanyaan profil singkat (keahlian, waktu, toleransi risiko) dan label kecocokan dengan pengguna.
- Pipeline data untuk satu kota fokus yang dihitung di awal, dari sumber terbuka.
- Tabel 8–10 jenis usaha beserta atributnya (lihat bagian 8).
- Mesin skor: Kelayakan, Celah, saringan, dan ranking jenis usaha × area.
- Peta interaktif: zoom ke kota terpilih, heatmap area, titik rekomendasi, titik usaha sejenis yang sudah ada, dan sorotan area terbaik beserta skor dan penjelasan singkat.
- Kartu rekomendasi berisi Kelayakan, Celah, alasan, risiko, serta data dan sumbernya.
- Agent dengan tool calling, plus **timeline langkah agent** yang terlihat oleh pengguna.
- Cek izin dasar: KBLI, tingkat risiko, dan syarat khusus dari tabel.
- Validasi holdout untuk Kelayakan beserta angka hasilnya.
- Mode M3 (cek titik), kalau keputusan di bagian 17 menyetujuinya.

**P1 (penting, dikerjakan kalau waktu cukup):**
- Mode M2 (cari lokasi untuk usaha tertentu).
- Hitungan balik modal: pelanggan per hari yang dibutuhkan, dengan asumsi yang bisa diubah.
- Daftar "sebaiknya dihindari": jenis usaha paling jenuh di area pengguna.
- Pertanyaan lanjutan dan what-if: modal berubah, bandingkan dua titik, "kenapa tidak di area Y?".
- Cek zonasi RDTR untuk kota fokus, kalau datanya tersedia.
- Mode "Gurun Layanan": area tanpa apotek, toko kelontong, atau laundry dalam radius tertentu.

**P2 (bonus):**
- Ekspor laporan PDF.
- Mode live untuk kota lain dengan data terbuka saja (lebih lambat dan kurang lengkap).
- Hexagon 3D yang tingginya mengikuti skor.

## 11. Alur pengguna

1. Pengguna membuka Citylyst dan mengetik, misalnya, "Saya punya modal 30 juta di Surabaya", atau mengisi form. Pengguna bisa menandai rumahnya di peta.
2. Agent menanyakan profil singkat: keahlian, waktu yang tersedia, dan toleransi risiko.
3. Peta zoom ke kota terpilih. Timeline agent menampilkan langkah yang sedang dikerjakan, misalnya "Mengambil data penduduk" lalu "Menghitung usaha sejenis".
4. Heatmap area dan lima rekomendasi teratas muncul, masing-masing dengan Kelayakan, Celah, dan label kecocokan. Daftar usaha yang sebaiknya dihindari ditampilkan terpisah.
5. Pengguna mengklik satu rekomendasi. Peta zoom ke area itu dan menampilkan usaha sejenis yang sudah ada, jangkauan, area pembanding yang mirip, alasan, risiko, izin, dan hitungan balik modal.
6. Pengguna bertanya lanjut, mengubah modal atau asumsi, atau membandingkan dua titik.

## 12. Arsitektur tingkat tinggi

| Lapisan | Usulan |
|---|---|
| Frontend | Next.js + MapLibre GL, ditambah deck.gl (H3HexagonLayer) |
| Backend | FastAPI (Python) untuk tools dan mesin skor |
| Data | PostgreSQL + PostGIS + h3. Pipeline ETL Python menghitung kota fokus di awal, dengan DuckDB untuk membaca berkas GeoParquet dari Overture dan Foursquare |
| Agent | LLM dengan tool calling. Kandidat model: Claude Sonnet 5.5 (`claude-sonnet-5-5`). Keputusan final di bagian 17 |
| Deploy | Vercel untuk frontend, Railway untuk backend dan database |

**Tools agent (draf):**

| Tool | Fungsi |
|---|---|
| `get_city_profile(city)` | Ringkasan kota: penduduk, batas wilayah, cakupan data |
| `get_demand(area, segment)` | Perkiraan penduduk dan segmen di jangkauan area |
| `get_competitors(category, area)` | Daftar dan jumlah usaha sejenis yang sudah ada |
| `get_anchors(area)` | Penarik keramaian di sekitar area |
| `score_locations(city, budget, business?, home?, max_distance?, profile?)` | Ranking jenis usaha × area dengan Kelayakan, Celah, dan label kecocokan |
| `get_similar_areas(area, business)` | Area pembanding yang mirip, beserta angka wajar dan jumlah usaha yang ada |
| `get_saturated(city, area?)` | Jenis usaha yang paling jenuh, untuk daftar "sebaiknya dihindari" |
| `check_permit(business, point)` | KBLI, tingkat risiko, syarat khusus, dan zonasi (kalau tersedia) |
| `required_customers(business, area, budget, assumptions?)` | Pelanggan per hari yang dibutuhkan untuk balik modal, dan persentasenya terhadap penduduk dalam jangkauan |
| `compare(area_a, area_b, business)` | Perbandingan dua titik |

## 13. Responsible AI

- **Tanpa angka karangan.** Angka di jawaban LLM harus berasal dari output tools. Jawaban dicek otomatis: angka yang tidak ada di data ditandai atau ditolak.
- **Sumber dan tanggal** ditampilkan untuk setiap angka.
- **Ketidakpastian ditunjukkan.** Setiap hasil disertai tingkat keyakinan. Hitungan balik modal memakai asumsi yang terlihat dan bisa diubah. Ada disclaimer bahwa ini bukan nasihat investasi atau hukum.
- **Klaim sebatas yang terbukti.** Hanya Kelayakan yang divalidasi dengan holdout. Celah ditampilkan sebagai hitungan terbuka (angka wajar dikurangi jumlah yang ada), tanpa klaim sudah terbukti.
- **Hanya data agregat**, tanpa data pribadi.
- **Hanya data berlisensi terbuka**, dengan atribusi ke setiap sumber.
- **Keterbatasan diungkapkan:** data usaha dari sumber terbuka belum lengkap, RDTR belum merata, data penduduk per grid adalah estimasi, daya beli memakai proksi, dan kekurangan yang merata di seluruh kota tidak terlihat.
- **Efek ikut-ikutan diakui.** Kalau banyak pengguna mendapat rekomendasi yang sama, celahnya tertutup, dan usaha kecil yang sudah ada di sekitar titik itu ikut terdampak. Ini dicantumkan sebagai keterbatasan, dan kartu rekomendasi selalu menampilkan usaha sejenis yang sudah ada di sekitarnya.
- **Mengurangi bias.** Supaya rekomendasi tidak hanya mengarah ke area kaya, ada mode Gurun Layanan, dan alasan setiap skor selalu ditampilkan.
- **Data dari luar diperlakukan sebagai data.** Nama tempat atau ulasan tidak boleh dianggap sebagai instruksi oleh LLM (pencegahan prompt injection).

## 14. Metrik keberhasilan

| Metrik | Cara ukur | Target |
|---|---|---|
| Kualitas Kelayakan | **Validasi holdout:** sembunyikan sekitar 20% usaha sejenis yang sudah ada, hitung ulang Kelayakan, lalu hitung berapa usaha tersembunyi yang berada di top-k% area | Lebih baik dari baseline acak dan baseline "kepadatan penduduk saja". Angka target ditetapkan setelah baseline diukur |
| Cakupan data usaha | Jumlah usaha per kategori dari tiap sumber di kota fokus, dibandingkan dengan hitungan manual di beberapa area contoh | Terdokumentasi, dan dipakai untuk menentukan tingkat keyakinan |
| Keterlacakan | Persentase angka di kartu rekomendasi yang punya sumber | 100% |
| Kecepatan | Waktu sampai rekomendasi pertama muncul untuk kota fokus | Di bawah 15 detik |
| Uji pengguna | 3–5 calon pengusaha atau pemilik ruko mencoba dan memberi umpan balik | Umpan balik terdokumentasi |

Holdout tidak dipakai untuk Celah. Usaha yang disembunyikan berada di area yang sudah ramai, sedangkan Celah justru rendah di area ramai, jadi hasilnya akan menyesatkan.

## 15. Risiko dan mitigasi

| Risiko | Mitigasi |
|---|---|
| Data usaha dari sumber terbuka tidak lengkap | Gabungkan Overture, Foursquare OS Places, dan OSM. Cek cakupan di kota fokus sebelum pipeline dibangun. Turunkan tingkat keyakinan di area dengan data minim |
| Area kosong disangka peluang | Bandingkan dengan area yang mirip, bedakan pola persaingan per jenis usaha, dan beri keyakinan rendah pada area tanpa usaha sejenis |
| Proksi daya beli tidak tersedia atau lisensinya tidak cocok | Buang komponen daya beli dan ungkapkan sebagai keterbatasan |
| Scope terlalu besar untuk sisa waktu | Satu kota fokus, 8–10 jenis usaha, prioritas P0 dulu |
| RDTR tidak tersedia | Tampilkan "tidak ditemukan" dan tautan GISTARU. Jangan ditebak |
| Dianggap "cuma ChatGPT ditempeli peta" | Tampilkan cara hitung skor, timeline tools, dan angka validasi |
| Biaya API LLM | Data kota fokus dihitung di awal. Batasi panggilan LLM per sesi |

## 16. Prinsip cerita demo

- Persona Mr. A boleh dipakai sebagai animasi pembuka.
- Usaha Mr. A memakai **merek fiktif**. Merek asli hanya muncul sebagai data usaha yang sudah ada di peta.
- Tidak ada hasil karangan yang ditampilkan seolah-olah nyata. Ilustrasi harus diberi label.
- Bukti nyata yang bisa dipilih: validasi lokasi kafe yang sudah ada, kunjungan lapangan ke titik rekomendasi, atau reaksi calon pengguna asli.

## 17. Keputusan terbuka

| # | Keputusan | Usulan |
|---|---|---|
| 1 | Target utama: perorangan atau pemda | Perorangan |
| 2 | Mode yang dibangun | M1 + M3 di P0, M2 di P1 |
| 3 | Kota fokus | Kota tempat tim tinggal, supaya cek lapangan dan uji pengguna bisa dilakukan. Surabaya kalau tidak ada pilihan lain |
| 4 | Penyedia LLM | Claude Sonnet 5.5 |
| 5 | Daftar 8–10 jenis usaha | Dipilih dari kategori yang datanya paling lengkap, disusun bersama tabel atribut di bagian 8 |
| 6 | Bukti nyata untuk video | Validasi lokasi kafe yang sudah ada |
| 7 | Bahasa antarmuka | Inggris untuk juri, data dan contoh bernuansa Indonesia |
| 8 | Proksi daya beli | Relative Wealth Index kalau lisensinya cocok. Kalau tidak, cahaya malam. Kalau keduanya tidak layak, komponen dibuang |
| 9 | Cara memperkirakan angka wajar | Regresi sederhana atau rata-rata area paling mirip, dipilih dari hasil holdout |

## 18. Milestone (draf)

| Tanggal | Target |
|---|---|
| 26–28 Nov | Keputusan di bagian 17 final. Cek cakupan data usaha (Overture, Foursquare, OSM) di kota fokus. Daftar 8–10 jenis usaha beserta tabel atributnya. Pipeline data kota fokus |
| 29 Nov–2 Des | Mesin skor (Kelayakan dan Celah), API tools, dan agent |
| 30 Nov–4 Des | Frontend: peta, heatmap, kartu rekomendasi, timeline agent |
| 3–5 Des | Validasi holdout, fitur P1, deploy |
| 5–7 Des | Video, screenshot, README, submission. Target submit 6 Desember sebagai cadangan waktu |
