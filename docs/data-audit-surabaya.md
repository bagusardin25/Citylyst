# Audit Data Fase 0: Surabaya

| | |
|---|---|
| Tanggal | 29 November 2026 |
| Wilayah | Kota Surabaya (inti, 336 km²) + buffer 2 km ke Sidoarjo dan Gresik (total 535 km²) |
| Grid | H3 res-9: 3.458 hexagon inti, 5.509 termasuk buffer |
| Sumber | Overture Places `2026-11-18.0`, OSM (extract Jawa Geofabrik, 29 Nov 2026), batas wilayah COD-AB (BPS) |
| Belum masuk | Foursquare OS Places (perlu `HF_TOKEN`, lihat bagian 6) |
| Cara mengulang | `cd backend && uv run citylyst-pipeline run --region surabaya --steps all` |
| Output | `backend/data/processed/surabaya/audit/` (coverage, substitutes, kecamatan, samples) |

## 1. Ringkasan

1. **Overture adalah tulang punggung data usaha.** Dari 66.703 tempat Overture di area studi, 20.472 terpetakan ke 28 jenis usaha. OSM hanya menyumbang 1.227. Untuk laundry, OSM hanya punya 12 titik, sedangkan Overture punya 332.
2. **Data terbuka kemungkinan baru menangkap sekitar sepertiga sampai setengah usaha yang ada.** Perkiraan *capture–recapture* (Chapman) dari tumpang tindih Overture dan OSM: apotek ~37%, kafe ~31%, salon ~31%, warung makan ~47%, bakery ~53%. Angka ini kasar (lihat bagian 4), tapi arahnya konsisten dengan kekhawatiran di PRD bahwa usaha informal kurang terpetakan.
3. **Ketepatan klasifikasi berbeda jauh antar-jenis usaha.** Kategori Overture banyak yang berasal dari halaman Meta dan sering keliru. Toko kelontong adalah kasus terburuk: hanya sekitar separuh POI berkategori `grocery_store` yang benar-benar toko kelontong.
4. **Kepadatan POI per kecamatan berbeda sampai 34 kali lipat.** Genteng 272 POI/km², Pakal 8 POI/km². Sebagian memang nyata (pusat kota vs pinggiran dan tambak), sebagian karena bias pemetaan. Keduanya baru bisa dipisahkan setelah ada data penduduk di Fase 1.
5. **18 dari 28 jenis usaha punya data cukup (≥100 POI di inti)**, 1 terbatas, dan 6 tidak cukup untuk Surabaya.

## 2. Tabel cakupan

POI yang tercatat di lebih dari satu sumber digabung dulu (jarak ≤60 m + kemiripan nama, atau POI tanpa nama ≤25 m dari POI sejenis).

Kolom tabel:
- **Inti:** jumlah setelah digabung, di dalam batas Kota Surabaya.
- **Sel:** persentase hexagon inti yang punya minimal satu POI jenis itu.
- **Multi-sumber:** persentase POI yang tercatat di dua sumber.
- **Hanya nama:** persentase POI yang diklasifikasi dari kata kunci nama saja, tanpa kategori yang cocok.
- **Ketepatan:** perkiraan dari pemeriksaan cepat 15–20 sampel acak per jenis usaha. Ini bukan uji formal.

| Jenis usaha | Overture | OSM | Inti | Sel | Multi-sumber | Hanya nama | Kelengkapan (Chapman) | Ketepatan | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| **Laundry** | 332 | 12 | 301 | 7,4% | 1,0% | 13% | – | ~93% | ready |
| **Apotek** | 457 | 53 | 444 | 10,3% | 3,8% | 4% | ~37% | ~90% | ready |
| **Kafe** | 4.243 | 342 | 3.975 | 40,7% | 2,3% | 6% | ~31% | ~93% | ready |
| **Warung makan** | 8.451 | 503 | 7.992 | 47,3% | 2,7% | 7% | ~47% | ~93% | ready |
| **Bakery** | 756 | 48 | 734 | 15,8% | 3,3% | 10% | ~53% | ~87% | ready |
| **Toko kelontong** | 933 | 42 | 871 | 18,1% | 0,2% | 1% | – | **~50%** | ready (perlu LLM) |
| **Barbershop** | 264 | 7 | 246 | 5,6% | 1,2% | 9% | – | ~93% | ready |
| **Fotokopi** | 609 | 8 | 556 | 12,3% | 0,2% | 7% | – | **~10–70%** | ready (perlu LLM) |
| **Bengkel motor** | 515 | 12 | 461 | 10,2% | 0,2% | 7% | – | ~80% | ready |
| Konter HP | 504 | 8 | 451 | 8,3% | 0,4% | 24% | – | ~80% | ready |
| Salon kecantikan | 1.026 | 35 | 953 | 18,6% | 1,0% | 15% | ~31% | ~80% | ready |
| Cuci kendaraan | 224 | 12 | 209 | 5,0% | 1,4% | 9% | – | ~100% | ready |
| Bimbel | 236 | 10 | 214 | 5,3% | 1,9% | 43% | – | ~100% | ready |
| Agen ekspedisi | 203 | 36 | 207 | 5,3% | 6,8% | 50% | ~46% | ~80% | ready |
| Pet shop | 229 | 5 | 207 | 5,3% | 0,5% | 16% | – | ~80% | ready |
| Gym | 209 | 16 | 200 | 5,0% | 0,5% | 8% | – | ~95% | ready |
| Toko bangunan | 456 | 12 | 411 | 8,9% | 0,0% | 3% | – | ~85% | ready |
| Bengkel mobil | 190 | 0 | 162 | 4,2% | 0,0% | 10% | – | ~70% | ready |
| Kos-kosan | 174 | 9 | 170 | 4,3% | 0,0% | 66% | – | ~100% | ready |
| Rental mobil | 196 | 6 | 176 | 4,5% | 0,6% | 17% | – | ~87% | ready |
| Homestay | 86 | 37 | 108 | 2,9% | 4,6% | 8% | – | ~55% | ready (perlu LLM) |
| Penjahit | 79 | 4 | 77 | 2,1% | 1,3% | 47% | – | ~80% | limited |
| Rental PS | 15 | 0 | 15 | 0,4% | 0% | 53% | – | ~85% | insufficient |
| Depot air isi ulang | 17 | 0 | 15 | 0,4% | 0% | 100% | – | ~100% | insufficient |
| Penitipan anak | 29 | 2 | 26 | 0,8% | 3,8% | 46% | – | ~100% | insufficient |
| Toko pertanian | 10 | 2 | 11 | 0,3% | 0% | 91% | – | ~50% | insufficient |
| Rental motor | 13 | 1 | 13 | 0,3% | 0% | 92% | – | ~100% | insufficient |
| Toko oleh-oleh | 10 | 2 | 11 | 0,3% | 9,1% | 91% | – | ~100% | insufficient |

Yang dicetak tebal adalah 9 jenis usaha untuk lomba. Ambang status sementara: **ready** ≥100 POI di inti, **limited** 40–99, **insufficient** <40.

**Substitusi** (tidak dihitung sebagai jenis usaha, dipakai sebagai fitur di Fase 1, jumlah di inti):

| Kelas | Inti |
|---|---:|
| Hotel | 862 |
| Minimarket & supermarket jaringan (Indomaret, Alfamart, dll.) | 725 |
| Fast food jaringan (KFC, Mie Gacoan, dll.) | 232 |
| Warnet | 44 |
| Jaringan toko bangunan (Mitra10, Depo Bangunan, dll.) | 22 |
| Toko obat | 18 |
| Arena game di mal (Timezone, dll.) | 16 |

## 3. Masalah klasifikasi yang ditemukan dan diperbaiki

Kategori Overture yang berasal dari halaman Meta sering salah. Contoh nyata dari sampel:

| Masalah | Contoh | Perbaikan |
|---|---|---|
| Kategori `arcade` berisi tempat yang tidak berhubungan | "Satuan Lintas Laut Militer", "Nasi Bebek depan stasiun" | Rental PS wajib dikonfirmasi lewat nama |
| `day_care_preschool` mayoritas TK | "TK Aisyiyah Bustanul Athfal" | Penitipan anak wajib dikonfirmasi lewat nama. "TPA" tidak dipakai karena biasanya berarti Taman Pendidikan Al-Qur'an |
| `shipping_center` berisi perusahaan kargo B2B | "Putra Laut Perkasa PT" | Agen ekspedisi wajib dikonfirmasi lewat nama |
| Kategori generik mengalahkan nama yang jelas | "Sewu Cell" di `convenience_store` | Kata kunci nama yang kuat menang atas kategori |
| "Depot" di Surabaya biasanya rumah makan | "Depot Bu Rudy" vs "Depot Air Isi Ulang" | Pola khusus untuk membedakan keduanya |
| Dealer mobil masuk bengkel mobil | "Hoiron Toyota", "Jual Mobil Mitsubishi" | Nama merek saja tidak dipakai. Kata "jual", "dealer", "showroom" dikecualikan |
| Oleh-oleh haji dan umroh | "Oleh oleh Haji Umroh" | Dipisahkan dari oleh-oleh wisata |
| Pabrik farmasi dan toko obat masuk apotek | "PT Otto Pharmaceutical", "Toko Obat Ban Tjie Tong" | Dikecualikan. Toko obat menjadi substitusi |

Semua kasus di atas sekarang punya unit test di `backend/tests/test_classify_rules.py` (24 tes, semua lolos).

## 4. Catatan metodologi

- **Capture–recapture.** Estimator Chapman memperkirakan total usaha dari dua daftar yang saling tumpang tindih: N ≈ (n₁+1)(n₂+1)/(m+1) − 1. Estimasi hanya dihitung kalau tumpang tindihnya minimal 7. Ada dua asumsi yang dilanggar:
  - Overture dan OSM tidak independen, karena keduanya cenderung mencatat usaha yang terlihat dan bermerek. Ini membuat N terlalu rendah.
  - Pencocokan antar-sumber tidak sempurna. Pencocokan yang terlewat membuat N terlalu tinggi.

  Karena dua bias ini berlawanan arah, angka kelengkapan dibaca sebagai orde besaran saja (sekitar 30–50%), bukan angka pasti.
- **Ketepatan** diperkirakan dari pemeriksaan cepat sampel acak saat menyusun aturan, bukan anotasi formal. Daftar sampel ada di `samples.csv` untuk diperiksa ulang secara manual.
- **Tumpang tindih antar-sumber kecil (0–7%)**, terutama karena OSM sangat tipis. Begitu Foursquare masuk, estimasi kelengkapan bisa dihitung dari tiga sumber dan lebih stabil.

## 5. Keputusan jenis usaha

**Untuk lomba (9 jenis usaha yang ada).** Semuanya berstatus ready, tapi dua perlu perhatian sebelum skornya dipercaya:
- **Toko kelontong:** ketepatannya hanya ~50%. Wajib melewati klasifikasi LLM di Fase 1 (S07). Selain itu, 725 minimarket jaringan harus masuk sebagai fitur substitusi, karena justru itu pesaing utama toko kelontong.
- **Fotokopi:** kategori `printing_service` mayoritas berisi percetakan offset dan merchandise. Tempat fotokopi kecil dekat kampus hanya sebagian kecil. Pilihannya: (a) ganti nama kategori menjadi "Percetakan & fotokopi", atau (b) pisahkan lewat klasifikasi LLM. Usulan: (b).

**Jenis usaha baru untuk lomba**, kalau waktu cukup:
- **Konter HP** (451 POI, ~80%) dan **cuci kendaraan** (209, ~100%): datanya cukup, seperti diperkirakan di rencana.
- **Depot air isi ulang** tidak bisa dipakai: hanya 15 POI di seluruh Surabaya, padahal di lapangan jumlahnya jelas jauh lebih banyak.
- Sebagai pengganti depot air, usulan saya **bimbel** (214 POI, ~100%).
- Kos-kosan datanya cukup (170, ~100%), tapi butuh model pendapatan per unit dan perubahan kontrak, jadi tetap di Fase 3.

**Tidak cukup untuk Surabaya:** rental PS, depot air, penitipan anak, toko pertanian, rental motor, dan oleh-oleh. Konfigurasinya tetap disimpan, lalu dicek ulang:
- setelah Foursquare masuk;
- di Malang dan Lumajang, terutama toko pertanian, rental motor, dan oleh-oleh yang memang lebih relevan di sana;
- setelah ada kalibrasi Podes di Fase 3.

Kalau tetap kurang, jenis usaha ini ditampilkan dengan tingkat keyakinan rendah, bukan disembunyikan.

## 6. Tindak lanjut

1. **Foursquare OS Places:** buat akun Hugging Face gratis, setujui ketentuan dataset `foursquare/fsq-os-places`, buat token *read*, lalu isi `HF_TOKEN` di `backend/.env`. Pipeline langsung mengambil rilis terbaru (2026-11-17) tanpa perubahan kode.
2. **BPS WebAPI:** daftar di webapi.bps.go.id dan isi `BPS_API_KEY`. Dibutuhkan untuk kalibrasi penduduk di Fase 1.
3. **Fase 1:** bangunan, penduduk, penarik keramaian, klasifikasi LLM untuk POI yang ambigu (perlu `OPENAI_API_KEY`), fitur, model baseline, dan endpoint REST.
4. **Validasi lapangan:** hitung manual 30–50 hexagon sampel untuk mengukur kelengkapan secara langsung.
