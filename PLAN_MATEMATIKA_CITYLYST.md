# Rencana Integrasi Matematika Penambangan Data Lanjut untuk Citylyst

Dokumen ini adalah cetak biru teknis (*blueprint*) untuk membangun **FastAPI Deterministic Scoring Engine** milik **Citylyst** (pilot Kota Surabaya, ~3.200 sel H3 resolusi-9) dengan landasan matematis dari mata kuliah **Penambangan Data Lanjut (Advanced Data Mining)**.

Prinsip utamanya selaras dengan filosofi Citylyst:
> **"The numbers come from data. The words come from AI."**  
> Semua skor, bobot faktor lokal, status klaster, dan metrik validasi dihitung secara deterministik oleh model statistika spasial & nonparametrik/semiparametrik, lalu dikirim sebagai JSON tervalidasi ke UI Next.js dan dinarasikan oleh AI Agent tanpa mengarang angka.

---

## 1. Arsitektur Pipeline Matematis End-to-End

```mermaid
flowchart TD
    A["Open Data Surabaya (Overture, Foursquare, OSM, WorldPop, BPS)"] --> B["ETL DuckDB / PostGIS ke Grid H3 Res-9 (~3.200 sel)"]
    B --> C["Modul 1: Pembobot Spasial Kernel W (500m / 800m) & Spatial Lag"]
    C --> D["Modul 2: Global Moran's I & LISA (Validasi Dispersed vs Clustered + Confidence)"]
    C --> E["Modul 3: Estimasi Expected(h, b) & Gap(h, b)"]
    E --> E1["Tahap 1 (MVP): Negative Binomial GAM (Semiparametrik + Spline)"]
    E --> E2["Tahap 2 (Full Spatial): GWNBR / Mixed GWNBR (Koefisien Lokal)"]
    E1 --> F["Modul 4: Model-Weighted KNN (k=12 Comparable Peer Areas)"]
    E2 --> F
    E1 --> G["Modul 5: Spatial Block Holdout Validation (Recall@Top-K%, AICc)"]
    E2 --> G
    D --> H["FastAPI JSON Contract (/cells, /dossier, /methodology, /agent/run)"]
    F --> H
    G --> H
```

---

## 2. Notasi & Struktur Data Spasial

Untuk setiap kota pilot (Surabaya):
- **Unit spasial**: himpunan sel Uber H3 resolusi-9, $i \in \{1, 2, \dots, N\}$ dengan $N \approx 3{,}200$, luas ~0,105 km², jarak antar pusat ~175 m, dan koordinat centroid $(u_i, v_i)$.
- **Kategori UMKM**: $b \in \{1, \dots, 9\}$ (*laundry, apotek, coffee shop, warung makan, bakery, toko kelontong, barbershop, fotokopi, bengkel motor*), masing-masing dengan radius *catchment* $R_b \in \{500\text{ m}, 800\text{ m}\}$.
- **Variabel Respon (Data Cacahan / *Count Data*)**:
  - $Y_{i,b}^{\text{raw}} \in \{0, 1, 2, \dots\}$: jumlah bisnis kategori $b$ yang terobservasi di dalam *catchment* sel $i$.
- **Vektor Fitur Lingkungan ($\mathbf{x}_i \in \mathbb{R}^p$)**:
  - Fitur demografi (WorldPop dikalibrasi BPS): kepadatan penduduk total dan segmen usia relevan.
  - Fitur *demand anchors* (OSM/Overture): aksesibilitas/kepadatan kampus, stasiun/transit, rumah sakit, pasar tradisional, mall, dan perkantoran.
  - Indikator kualitas liputan data (*POI coverage density*) untuk perhitungan `Data Confidence`.

---

## 3. Modul 1 — Matriks Pembobot Spasial ($W$) & Kernel Catchment

*Landasan kuliah: Eksplorasi Data Spasial, Matriks Pembobot Spasial ($W$), Row-Standardization, dan Fungsi Kernel (Week 3 & GWR).*

### Masalah yang Diselesaikan
Pada *catchment* biner murni (*Threshold Distance* kaku 500 m atau 800 m), muncul **cliff effect**: kompetitor di jarak 495 m dihitung penuh $1$, sedangkan kompetitor di jarak 505 m langsung dihitung $0$. Padahal secara ekonomi ruang, tekanan kompetisi meluruh secara bertahap seiring jarak.

### Formulasi Matematis
1. **Pembobot Jarak Kernel Tricube** (atau Bisquare) pada tetangga H3 dalam radius $R_b$ (diambil via `h3.grid_disk(cell, k_ring)`):

   $$w_{ij}^{(b)} = \begin{cases} \left(1 - \left(\dfrac{d_{ij}}{R_b}\right)^3\right)^3, & \text{jika } d_{ij} < R_b \\ 0, & \text{jika } d_{ij} \ge R_b \end{cases}$$

   di mana $d_{ij}$ adalah jarak geodesik (meter) antara centroid sel $i$ dan sel $j$.

2. **Standardisasi Baris (*Row-Standardization*)** untuk analisis ketetanggaan (Moran's I, LISA, dan *Spatial Lag*):

   $$w_{ij}^{*} = \frac{w_{ij}^{(b)}}{\sum_{j=1}^{N} w_{ij}^{(b)}}, \qquad w_{ii}^{*} = 0$$

3. **Dua Representasi Supply (Transparan untuk User & Halus untuk Model)**:
   - **Raw Catchment Count** ($Y_{i,b}^{\text{raw}} = \sum_{j: d_{ij} \le R_b} c_{j,b}$): tetap disimpan sebagai bilangan bulat untuk ditampilkan di UI (*"3 existing competitors within 500m"*) dan dipakai sebagai target distribusi cacahan (Negative Binomial).
   - **Kernel-Weighted Neighbor Pressure / Spatial Lag** ($\tilde{S}_{i,b} = \sum_{j \ne i} w_{ij}^{(b)} c_{j,b}$): digunakan sebagai fitur lingkungan (*neighborhood supply*) dan visualisasi gradien halus di peta 3D `deck.gl`.

---

## 4. Modul 2 — Diagnostik Spasial: Global Moran's I & LISA

*Landasan kuliah: Indeks Global Moran's I, Moran Scatterplot 4 Kuadran, dan Local Moran's I / LISA (Week 3).*

### 4.1 Validasi Empiris Pola `Dispersed` vs `Clustered` (Global Moran's I)
Di README Citylyst, 9 kategori UMKM dikelompokkan secara domain menjadi **Dispersed** (7 kategori) dan **Clustered** (2 kategori: *coffee shop*, *warung makan*). Dengan **Global Moran's I**, klaim ini bisa diuji secara empiris dari data Surabaya untuk halaman `/methodology`:

$$I_b = \frac{N}{S_0} \cdot \frac{\sum_{i=1}^{N}\sum_{j=1}^{N} w_{ij}^{*}\big(Y_{i,b} - \bar{Y}_b\big)\big(Y_{j,b} - \bar{Y}_b\big)}{\sum_{i=1}^{N}\big(Y_{i,b} - \bar{Y}_b\big)^2}, \qquad S_0 = \sum_{i=1}^{N}\sum_{j=1}^{N} w_{ij}^{*} = N$$

- **Uji Hipotesis**: gunakan **uji permutasi Monte Carlo** (misal $999$ permutasi acak) untuk mendapatkan *pseudo $p$-value*, karena data cacahan H3 tidak berdistribusi normal.
- **Interpretasi**:
  - $I_b$ tinggi positif dan $p < 0{,}05$ → mengonfirmasi pola **Clustered** (aglomerasi kuat).
  - $I_b$ rendah / mendekati nol atau negatif → mengonfirmasi pola menyebar / **Dispersed**.

### 4.2 Identifikasi Klaster & Peningkatan *Data Confidence* (Local Moran's I / LISA)
Untuk setiap sel $i$, hitung nilai standar $z_i = (v_i - \bar{v}) / s_v$ (di mana $v_i$ dapat berupa `Existing` maupun `Gap`), lalu hitung statistik lokal:

$$I_i = z_i \sum_{j=1}^{N} w_{ij}^{*}\, z_j$$

Peta 4 kuadran LISA (dengan filter signifikansi $p_i < 0{,}05$ hasil permutasi kondisional + koreksi *False Discovery Rate / FDR*):

| Variabel $v_i$ | Kuadran LISA | Arti di Konteks Citylyst | Aksi pada Ranking & UI |
|---|---|---|---|
| **`Existing`** (untuk kategori *Clustered*) | **HH (Hotspot)** | Koridor kuliner/kafe yang *foot traffic*-nya terbukti hidup | Kandidat prioritas jika `Gap > 0` |
| **`Existing`** (untuk kategori *Clustered*) | **LL / Zero-neighbor** | Area tanpa klaster pendukung | Tandai **`Low Confidence`** (sesuai aturan README) |
| **`Gap`** (semua kategori) | **HH (Hotspot Gap)** | Zona *underserved* yang konsisten lintas beberapa heksagon | Boost **`Data Confidence`** (kecil kemungkinan error OSM acak) |
| **`Gap`** (semua kategori) | **HL (Spatial Outlier)** | Satu sel gap tinggi di tengah area jenuh (*micro-pocket*) | Tampilkan peringatan *"Verify field mapping / micro-anchor"* |
| **`Gap`** (semua kategori) | **LL (Coldspot Gap)** | Zona jenuh (*oversaturated*) yang luas | Masukkan ke daftar **Avoid / Oversaturated** |

---

## 5. Modul 3 — Estimasi `Expected(h, b)` dan `Gap(h, b)`

*Landasan kuliah: Keterbatasan Regresi Parametrik (Part 2), Regresi Nonparametrik & Semiparametrik — Spline & GAM (Part 1), serta Pemodelan Spasial Data Cacahan — GWPR & GWNBR (Pilar 1 / Jalur A).*

### Mengapa Tidak Memakai Regresi Linear (OLS)?
1. **Data cacahan & non-negatif**: `Existing(h, b)` bernilai $\{0, 1, 2, \dots\}$; OLS dapat menghasilkan prediksi negatif yang tidak masuk akal untuk `Expected(h, b)`.
2. **Overdispersi**: pada ~3.200 sel H3, banyak sel bernilai $0$ sementara pusat komersial bernilai puluhan, sehingga $\text{Var}(Y) > E(Y)$ (melanggar asumsi Poisson *equidispersion*).
3. **Hubungan non-linear**: dampak jarak ke *anchor* meluruh melengkung (*distance decay*), dan interaksi kompetitor pada kategori *Clustered* berbentuk kurva U-terbalik.
4. **Heterogenitas spasial**: pengaruh kampus vs perkantoran vs perumahan berbeda antara Surabaya Timur, Pusat, Utara, dan Barat.

Oleh karena itu, mesin estimasi dirancang dalam **dua tahap berurutan**:

---

### Tahap 1 (MVP Cepat & Non-Linear): Semiparametric Negative Binomial GAM (`NB-GAM`)
Cocok sebagai *baseline engine* pertama untuk hackathon karena cepat dihitung (~3.200 sel hanya butuh beberapa detik), bebas *underfitting* linear, dan langsung menghasilkan skor yang stabil.

**Distribusi respon:**

$$Y_{i,b} \sim \text{NegativeBinomial}(\mu_{i,b}, \alpha_b), \qquad \text{Var}(Y_{i,b}) = \mu_{i,b} + \alpha_b \mu_{i,b}^2$$

**Persamaan model Semiparametrik (`NB-GAM`):**

$$\log(\mu_{i,b}) = \beta_{0,b} + \underbrace{\sum_{m=1}^{M} \beta_{m,b}\, x_{im}^{\text{pop}}}_{\text{Komponen Parametrik (Linear)}} + \underbrace{\sum_{l=1}^{L} f_{l,b}\!\left(x_{il}^{\text{anchor}}\right)}_{\text{Komponen Nonparametrik (Spline)}} + \underbrace{s_b(u_i, v_i)}_{\text{Permukaan Spasial Halus}}$$

- **Komponen Parametrik ($\beta_{m,b}$)**: variabel populasi (misal $\log(\text{pop}_{\text{catchment}} + 1)$) dijaga tetap linear agar koefisien elastisitasnya mudah diinterpretasi.
- **Komponen Nonparametrik ($f_{l,b}$)**: fungsi *penalized spline* (atau *Spline Truncated* dengan pemilihan parameter pemulus / titik *knot* optimal via **GCV** atau **REML**) untuk jarak/kepadatan *demand anchors* (kampus, transit, RS, pasar, mall, kantor).
- **Komponen Spasial ($s_b(u_i, v_i)$)**: *2D smooth spline* atas koordinat Surabaya untuk menyerap efek makro kawasan yang belum terekam open data.
- **Khusus kategori *Clustered*** (*coffee shop*, *warung makan*): dapat ditambahkan suku non-linear $f_{\text{clust}}(\tilde{S}_{i,b}^{\text{other\_fnb}})$ (kepadatan F&B/komersial sekitar, bukan target dirinya sendiri agar tidak *target leakage*) untuk menangkap kurva U-terbalik aglomerasi.

---

### Tahap 2 (Upgrade Spasial Penuh): GWNBR (*Geographically Weighted Negative Binomial Regression*)
Setelah uji **Breusch-Pagan** / **uji overdispersi** dan **variabilitas spasial** mengonfirmasi bahwa bobot faktor berbeda signifikan antar wilayah Surabaya, naikkan *engine* ke **GWNBR** (atau **Mixed GWNBR** jika sebagian faktor terbukti konstan secara global).

**Persamaan model GWNBR:**

$$\log(\mu_{i,b}) = \beta_{0,b}(u_i, v_i) + \sum_{k=1}^{p} \beta_{k,b}(u_i, v_i)\, x_{ik}$$

- **Estimasi Lokal**: untuk tiap sel $i$ di $(u_i, v_i)$, koefisien lokal $\hat{\boldsymbol{\beta}}_b(u_i, v_i)$ diestimasi dengan *Locally Weighted Maximum Likelihood* menggunakan matriks pembobot geografis $\mathbf{W}_{\text{gwr}}(u_i, v_i)$.
- **Pemilihan Kernel & Bandwidth**:
  - Gunakan **Adaptive Bandwidth** (jumlah $k$ tetangga H3 terdekat konstan) dengan fungsi **Tricube** atau **Bisquare** karena kepadatan POI dan aktivitas di Surabaya Pusat jauh lebih rapat dibanding Surabaya Barat/Timur pinggiran.
  - Pilih *bandwidth* optimal $k^*$ yang meminimalkan **AICc**:

    $$\text{AICc}(k) = -2\ell(\hat{\boldsymbol{\theta}}) + 2\,\text{ENP} + \frac{2\,\text{ENP}(\text{ENP} + 1)}{N - \text{ENP} - 1}$$

    di mana $\text{ENP}$ adalah *Effective Number of Parameters*.
- **Nilai Tambah Langsung untuk UI Citylyst**:
  - Koefisien lokal $\hat{\beta}_{k,b}(u_i, v_i)$ (distandardisasi per skala $x_k$) langsung mengisi bagian **"Learned Factor Weights"** di *Blueprint Recommendation Inspector* secara **spesifik per lokasi**!
  - Contoh narasi deterministik untuk AI Agent: di sel dekat ITS (Sukolilo), kontribusi fitur `campus_anchor` ($\hat{\beta}_{\text{campus}} \cdot x_{i,\text{campus}}$) dominan; sedangkan di Tegalsari, kontribusi `office_anchor` yang dominan.

---

### Perhitungan Skor Akhir (Menjaga Prinsip *"Two Separate Scores — Never Blended"*)
Dari nilai ekspektasi model $\hat{\mu}_{i,b} = \text{Expected}(i, b)$:

1. **Feasibility (`0–100`)**:

   $$\text{Feasibility}(i, b) = 100 \times \text{PercentileRank}_{j \in \text{Surabaya}}\!\left(\hat{\mu}_{j,b}\right)$$

   *(Alternatif: min-max ter-winsorize pada persentil ke-2 dan ke-98 agar tidak rusak oleh outlier tunggal.)*

2. **Opportunity Gap (Raw & Standardized)**:
   - **Raw Gap** (ditampilkan di UI agar mudah dicerna user, misal `+2.4`):

     $$\text{Gap}(i, b) = \hat{\mu}_{i,b} - Y_{i,b}^{\text{raw}}$$

   - **Standardized Opportunity Score (Pearson Residual)** (opsional untuk tie-breaking / perbandingan adil antara kawasan super padat vs menengah):

     $$z_{i,b}^{\text{gap}} = \frac{\hat{\mu}_{i,b} - Y_{i,b}^{\text{raw}}}{\sqrt{\hat{\mu}_{i,b} + \hat{\alpha}_b \hat{\mu}_{i,b}^2}}$$

3. **Aturan Kelayakan Ranking (sesuai README)**:
   - Hanya sel dengan $\text{Feasibility}(i, b) \ge 75$ (kuartil atas kota) yang diizinkan masuk daftar *Top Opportunities*.
   - Sel dengan $\text{Feasibility}(i, b) \ge 50$ namun $\text{Gap}(i, b) \ll 0$ (atau masuk LISA **LL Gap**) masuk ke daftar **Avoid / Oversaturated**.

---

## 6. Modul 4 — `Comparable Peer Areas (~12 Similar Areas)` via Model-Weighted KNN

*Landasan kuliah: KNN Regression & Curse of Dimensionality (Materi Part 1).*

### Masalah yang Diselesaikan
Menghitung jarak Euclidean mentah pada semua kolom fitur H3 rentan terhadap ***Curse of Dimensionality***: fitur yang sebenarnya tidak berpengaruh terhadap kategori bisnis $b$ (misal jarak ke pelabuhan untuk bisnis *laundry*) akan mengaburkan pencarian 12 area pembanding. Selain itu, tanpa syarat jarak geografis, tetangga tepat di sebelah sel $i$ akan terpilih sebagai "peer" padahal *catchment*-nya saling tumpang tindih.

### Formulasi Matematis
1. Standardisasi setiap fitur inti ($p \le 8$ fitur teraggregasi agar dimensi ringkas): $\tilde{x}_{ik} = (x_{ik} - \bar{x}_k) / s_k$.
2. Ambil bobot kepentingan fitur $\omega_{k,b} \ge 0$ ($\sum_k \omega_{k,b} = 1$) dari besarnya kontribusi variabel pada model Modul 3 (NB-GAM / GWNBR).
3. Hitung jarak fitur terbobot antara sel target $i$ dan kandidat *peer* $j$:

   $$D_{\text{feat}}^{(b)}(i, j) = \sqrt{\sum_{k=1}^{p} \omega_{k,b}\left(\tilde{x}_{ik} - \tilde{x}_{jk}\right)^2}$$

4. **Filter Non-Overlap Geografis**: pilih $k = 12$ sel $j$ dengan $D_{\text{feat}}^{(b)}(i, j)$ terkecil yang memenuhi syarat:

   $$d_{\text{geo}}(i, j) > 2 R_b$$

   sehingga ke-12 *peer areas* benar-benar berada di kawasan lain di Surabaya dengan *catchment* yang **independen** (bagus secara statistik sekaligus visualnya menarik saat dihubungkan `ArcLayer` di peta 3D!).
5. **Cross-Check Nonparametrik**: rata-rata $\bar{Y}_{\text{peers}(i,b)} = \frac{1}{12}\sum_{j \in \mathcal{N}_{12}(i)} Y_{j,b}^{\text{raw}}$ menjadi pembanding transparan bagi $\hat{\mu}_{i,b}$ di *Comparable Peer Areas Chart*. Jika selisih keduanya terlalu lebar, turunkan badge `Data Confidence`.

---

## 7. Modul 5 — Validasi Ilmiah Bebas *Spatial Leakage* (`/methodology`)

*Landasan kuliah: Pelanggaran Independensi Spasial (Week 3) & Evaluasi Model (AICc, GCV, Bias–Variance Trade-off).*

### Masalah pada *Random 20% Holdout*
Karena sel H3 res-9 hanya berjarak ~175 m sementara *catchment* bernilai 500–800 m, membagi data 80/20 secara acak akan membuat sel latih dan sel uji saling berbagi POI dan populasi yang sama (**spatial data leakage**), sehingga metrik `Recall@Top-K%` menjadi terlalu optimistis secara semu.

### Desain Spatial Block Holdout Validation
1. **Agregrasikan sel ke blok spasial**: petakan setiap sel H3 res-9 ke induknya di **H3 resolusi-6** (~3,2 km) atau batas **kecamatan** di Surabaya.
2. **Holdout 20% blok utuh** (atau lakukan **5-Fold Spatial Block Cross-Validation**).
3. **Buffer eksklusi**: saat melatih model pada 80% blok latih, kecualikan sel latih yang berjarak $< R_b$ dari batas blok uji agar tidak ada tumpang tindih *catchment*.
4. **Hitung Kurva Perbandingan untuk `/methodology`**:
   - **Recall@Top-K%** ($K \in \{5\%, 10\%, 15\%, 20\%, 30\%\}$): sembunyikan keberadaan bisnis riil pada blok uji, lalu ukur berapa persen lokasi bisnis eksisting yang berhasil masuk ke dalam *Top-K%* prediksi `Feasibility` dari:
     1. Model Citylyst (**NB-GAM** / **GWNBR**)
     2. Baseline **Population-only**
     3. Baseline **Random**
   - **Tabel Diagnostik Kebaikan Model** (ditampilkan di `/methodology`):
     - Perbandingan **AICc** (Global Poisson vs Global NB vs NB-GAM vs GWNBR; target $\Delta\text{AICc} > 3$).
     - **Overdispersion parameter ($\hat{\alpha}_b$)** (justifikasi pemakaian Negative Binomial).
     - **Global Moran's I pada residual model** (memeriksa seberapa banyak pola spasial yang berhasil dijelaskan oleh model).

---

## 8. Pemetaan ke Backend Stack & Kontrak API Citylyst

### Stack Python yang Direkomendasikan (FastAPI + Offline Batch ETL)
Pemodelan spasial dijalankan **offline secara terjadwal per kota** (hasil disimpan ke tabel PostgreSQL/PostGIS atau file Parquet), sehingga saat user membuka `/explore`, FastAPI cukup membaca tabel hasil + menjalankan komputasi ringan *on-the-fly* (< 50 ms).

| Modul | Pustaka Python Utama | Waktu Eksekusi |
|---|---|---|
| ETL & H3 Grid | `duckdb`, `geopandas`, `h3`, `shapely` | Offline batch (menit) |
| Kernel Matrix, Moran's I, LISA | `libpysal`, `esda`, `scipy.sparse` | Offline batch (detik) |
| NB-GAM (Tahap 1) | `pygam` / `statsmodels` (`GLM` + `BSplines`) | Offline batch (detik per kategori) |
| GWNBR (Tahap 2) | `mgwr` / *custom iteratively reweighted local NB* (`scipy`/`numba`) | Offline batch (menit per kategori) |
| Weighted KNN Peers | `scikit-learn` (`NearestNeighbors`) | Offline batch / precomputed |
| Serving & What-If | `fastapi`, `pydantic` v2 | Realtime (< 50 ms) |

### Pemetaan Field Baru ke Endpoint Existing

| Endpoint di README | Tambahan Field Matematis yang Direkomendasikan |
|---|---|
| `GET /cities/surabaya/cells?business={id}` | `expected`, `existing_raw`, `existing_kernel`, `feasibility`, `gap`, `gap_zscore`, `lisa_quadrant` (`HH`/`LL`/`HL`/`LH`/`NS`), `lisa_pvalue`, `confidence_tier` |
| `POST /cities/surabaya/dossier` | `factor_weights` (dari koefisien lokal GWNBR atau kontribusi marginal NB-GAM), `peer_cells` (12 sel hasil Weighted KNN dengan $d_{\text{geo}} > 2R_b$), `peer_mean_existing`, `spatial_context_label` |
| `GET /cities/surabaya/methodology` | `global_morans_i_by_category` (bukti *Clustered* vs *Dispersed*), `model_comparison` (`AICc`, `overdispersion_alpha`, `residual_morans_i`), `spatial_block_holdout_recall` |
| `POST /agent/run` *(SSE)* | Tool `score_locations` & `get_similar_areas` mengirim angka deterministik + label kuadran LISA + bobot faktor lokal langsung ke konteks LLM agar narasi 100% terikat data |

---

## 9. Roadmap Implementasi Bertahap

| Fase | Fokus Pekerjaan | Output Terukur |
|---|---|---|
| **Fase 1: Data & Ruang Spasial** | ETL Overture + Foursquare + OSM + WorldPop + BPS Surabaya ke ~3.200 sel H3 res-9; bangun matriks pembobot **Kernel Tricube** (500 m & 800 m) dan fitur *catchment*. | Tabel fitur H3 bersih di DuckDB/PostGIS tanpa *missing value*. |
| **Fase 2: Diagnostik & MVP Model** | Jalankan **Global Moran's I** & **LISA** per kategori; latih **NB-GAM** (Semiparametrik) untuk `Expected(h, b)` & `Gap(h, b)`; bangun **Weighted KNN ($k=12$)** non-overlap untuk *peer areas*. | Skor real Surabaya menggantikan `DEV FIXTURE` di `/explore` + kurva Spline & hasil Moran's I siap. |
| **Fase 3: Validasi & Integrasi Agent** | Implementasikan **Spatial Block Holdout** (H3 res-6) untuk kurva `Recall@Top-K%` di `/methodology`; sambungkan endpoint FastAPI + tool-calling AI Agent dengan *zero-hallucination schema*. | Aplikasi live (`NEXT_PUBLIC_DATA_MODE=live`) siap demo SLAY HACKS 2026. |
| **Fase 4: Upgrade Spasial Penuh (Post-MVP)** | Latih **GWNBR / Mixed GWNBR** (Adaptive Tricube, AICc optimal); bandingkan AICc & Recall melawan NB-GAM; tampilkan *local learned factor weights* $\hat{\beta}_k(u_i, v_i)$ di inspector dan siap ekspansi ke kota lain (Jakarta, Bandung, dll.). | Mesin pemodelan spasial penuh setara standar riset & produksi. |

---

## 10. Checklist *Responsible AI* & Batasan Matematis

- **Jangan mencampur skor**: `Feasibility` (berbasis $\hat{\mu}$) dan `Gap` (berbasis $\hat{\mu} - Y$) selalu disajikan terpisah, dan filter kuartil atas `Feasibility` wajib diterapkan sebelum mengurutkan `Gap`.
- **Transparansi *under-mapped POI***: sel dengan kepadatan POI total sangat rendah (kuartil bawah cakupan OSM/Overture) otomatis diberi label `Low Confidence` meskipun `Gap` tinggi, kecuali didukung konsistensi klaster LISA dan kepadatan WorldPop.
- **Anti-kebocoran validasi**: halaman `/methodology` secara eksplisit menyatakan penggunaan **Spatial Block Holdout** (bukan *random split*) sebagai bukti integritas ilmiah.
- **Disclaimer klaim kausal**: koefisien NB-GAM/GWNBR mencerminkan *asosiasi spasial lokal* (bukan jaminan keuntungan/pendapatan), tetap disandingkan dengan kalkulator *Reverse Break-Even* yang menandai seluruh input bisnis sebagai `ASSUMPTION`.
