# Frontend Plan: Citylyst

| | |
|---|---|
| Status | Draf v0.1 (Siap Review) |
| Tanggal | 29 November 2026 |
| Mengacu pada | [PRD.md](PRD.md), [ketentuan-lomba.md](ketentuan-lomba.md) |
| Referensi visual | *Steal These Web Design Trends 2026* (Self-Made Web Designer) |
| Bahasa antarmuka | Inggris (untuk juri global SLAY HACKS 2026), dengan data, contoh kota, regulasi (KBLI/OSS-RBA), dan kurs Rupiah + ekuivalen USD |

---

## 1. Arah Desain & Identitas Visual: *"Urban Blueprint"*

Mayoritas aplikasi hackathon AI memakai tampilan seragam: *dark mode*, gradasi ungu-biru neon (*Tech Bro Gradient*), dan antarmuka chat generik. Untuk menonjol pada kriteria **Design & User Experience (20 poin)** serta memperkuat pesan **Responsible AI** di [PRD.md](PRD.md), Citylyst mengadopsi identitas **Urban Blueprint / Spatial Field Manual** — perpaduan presisi peta arsitektur teknis dengan keterbacaan UI modern yang tenang.

### Pemetaan Referensi Tren 2026 ke Citylyst

| Tren dari Referensi | Status | Penerapan Konkret di Citylyst |
|---|---|---|
| **#5 Spaceship Instruction Manual** | **Utama** | Garis batas tipis `1px`, grid koordinat, tanda registrasi sudut (`+`), label teknis **monospace** (`H3-RES9`, `FEASIBILITY 86`, `GAP +3.4`, `SRC: OVERTURE`), *leader lines* menunjuk hexagon terpilih di peta, dan **Agent Execution Timeline** bergaya log instrumen. |
| **#1 Barely There UI** | **Utama** | Kanvas terang bersih (*warm drafting paper*), ruang bernapas lega, maksimal 2 keluarga font, tanpa bayangan berat, namun berani menampilkan **grafik mini informatif** di hampir setiap kartu (perbandingan area mirip, kurva balik modal, grafik validasi holdout). |
| **#4 Grade School Palette (Oranye)** | **Utama** | Palet warna dasar yang matang dan membumi dengan **Signal Orange / Vermilion** sebagai aksen peluang tertinggi & CTA utama — kontras segar terhadap lautan app AI *dark mode*. |
| **#6 Democratized WebGL / 3D** | **Utama** | **MapLibre GL + deck.gl 3D H3 Hexagon** (ketinggian = *Kelayakan*, warna = *Celah*) dengan transisi kamera *fly-to* sinematik yang tersinkronisasi dengan langkah agent. WebGL dipakai murni untuk bercerita & analisis, bukan dekorasi kosong. |
| **#3 Human Touch (Wabi-Sabi)** | **Bumbu tipis** | Tekstur kertas teknik sangat halus (`opacity ~2%`), coretan garis bawah/lingkaran organik tipis pada catatan *Reality Check / Risks* dan narasi pembuka Mr. A agar terasa manusiawi, bukan keluaran mesin yang dingin. |
| **#8 Micro-Sounds (Sonic Feedback)** | **Opsional (opt-in)** | Efek suara klik/tick mekanis lembut berbasis Web Audio API saat klik hexagon atau langkah agent selesai. Default **OFF** dengan tombol toggle `[SFX: OFF/ON]` di header (tidak pernah memaksa suara). |
| **#7 Internet Nostalgia** | **Sangat minimal** | Hanya sentuhan presisi kursor *crosshair* saat mode **M3 (Inspect Point)** dan tooltip koordinat bergaya retro-teknis; tidak memakai tema retro penuh. |
| **#2 Maximalism** & **Anti-UX** | **Ditolak** | Data geospasial Citylyst sudah padat; antarmuka wajib tetap intuitif, terstruktur, dan meyakinkan bagi calon pengusaha. |
| **#9 Tech Bro Gradient** | **Ditolak** | Menghindari gradasi ungu-biru neon SaaS/AI agar langsung terlihat orisinal di mata juri. |

---

## 2. Design System & Token Visual

### 2.1 Palet Warna (*Drafting Paper + Signal Orange*)

| Peran | Nama Token | Nilai Hex | Penggunaan |
|---|---|---|---|
| Canvas utama | `--bg-canvas` | `#F6F4EF` | Latar belakang utama (*warm drafting paper*) |
| Surface panel | `--bg-surface` | `#FDFCFA` | Panel kiri, kartu rekomendasi, Inspector Drawer |
| Surface sekunder | `--bg-subtle` | `#EDEAE2` | Header tabel, chip netral, track slider, blok log |
| Border utama | `--border-hairline` | `#D8D3C8` | Garis blueprint `1px`, divider antar-bagian |
| Border aktif | `--border-strong` | `#1A1917` | Kartu terpilih, tombol aktif, bingkai fokus |
| Teks utama | `--ink-primary` | `#161513` | Judul, angka utama, label kunci |
| Teks sekunder | `--ink-secondary` | `#57534E` | Penjelasan, subjudul, deskripsi risiko |
| Teks teknis | `--ink-muted` | `#8A847A` | Koordinat H3, tanggal sumber, label metadata |
| **Aksen primer** | `--signal-orange` | `#E85A2A` | CTA utama, hexagon peluang tertinggi (*High Gap*), sorotan aktif |
| Aksen hover | `--signal-orange-dark` | `#C9461B` | State hover tombol primer |
| Aksen lembut | `--signal-orange-soft` | `#FDECE6` | Latar highlight kartu rekomendasi #1 |
| **Anchors / Data** | `--blueprint-blue` | `#2457C5` | Penarik keramaian (kampus, stasiun, RS), garis pembanding, tautan |
| **Cocok / Verified** | `--status-fit` | `#16794F` | Label `Good Fit`, `High Confidence`, validasi lolos |
| **Syarat / Sedang** | `--status-warn` | `#B86E00` | Label `Fit with Conditions`, `Medium Confidence`, catatan izin |
| **Jenuh / Hindari** | `--status-avoid` | `#B83227` | Daftar *Avoid / Oversaturated*, area dilarang zonasi, `Low Fit` |

#### Skala Warna Peta H3 (*Opportunity Gap Ramp*)
Dirancang *colorblind-friendly* dan tetap terbaca jelas di atas basemap terang monokrom:
- **Saturated (`Celah < 0`):** `#94A3B8` (slate abu kebiruan — jenuh/hindari)
- **Balanced (`Celah ≈ 0`):** `#E7E2D8` (netral transparan — seimbang)
- **Moderate Gap:** `#F5B971` → `#F08A4B` (aprikot → oranye hangat)
- **High Gap (Peluang Utama):** `#E85A2A` → `#B8370E` (vermilion pekat)
- **Low Feasibility (terfilter):** ditampilkan sangat pudar (`opacity 0.15`) agar tidak mengecoh sebagai peluang.

### 2.2 Tipografi

Menggunakan tepat **2 keluarga font** (diambil dari `next/font/google`):
1. **UI & Editorial Display:** `Space Grotesk` (judul & angka hero) atau `Plus Jakarta Sans` (body & form agar sangat nyaman dibaca pada teks padat). *Rekomendasi final:* **`Plus Jakarta Sans`** untuk seluruh UI/heading (bersih, modern, proporsional) + **`JetBrains Mono`** untuk seluruh elemen teknis.
2. **Technical / Blueprint Mono:** **`JetBrains Mono`** — wajib dipakai pada:
   - Semua angka skor (`86/100`, `+3.4`, `42/day`, `0.8%`) dengan CSS `font-variant-numeric: tabular-nums`.
   - Kode H3, kode KBLI, koordinat, radius (`500m`), timestamp, sumber data (`OVERTURE · 2026-10`), dan baris log *Agent Timeline*.
   - Label kategori uppercase kecil (`10px–11px`, `tracking: 0.08em`).

### 2.3 Elemen Blueprint & Micro-Details
- **Border-first, zero heavy shadows:** Gunakan `border: 1px solid var(--border-hairline)` dan `rounded-sm` (`2px–4px`) atau sudut tajam (`0px`) pada panel teknis. Bayangan hanya sangat tipis pada elemen melayang di atas peta (`box-shadow: 0 2px 12px rgba(22,21,19,0.08)`).
- **Corner registration marks (`+`):** Komponen pembungkus `BlueprintFrame` opsional dengan tanda silang kecil di sudut untuk kartu rekomendasi utama, panel validasi, dan header hero.
- **Basemap peta:** Gaya terang monokrom bergaya atlas cetak (Carto Positron / custom MapLibre style dengan warna jalan `#E5E1D8`, air `#DCE6F0`, latar daratan `#F3F1EC`, label jalan abu-abu halus) sehingga layer H3 oranye dan titik kompetitor menjadi fokus tunggal.

### 2.4 Gerakan (*Motion*) & Micro-Sounds
- **Map Choreography:** Saat agent memproses langkah, peta tidak diam:
  1. `get_city_profile` → `flyTo` ke batas kota fokus (zoom 11.5, pitch 0°).
  2. `score_locations` → fade-in layer H3 heatmap + transisi halus ke pitch 42° jika mode 3D aktif.
  3. Klik rekomendasi #1 → `flyTo` ke koordinat hexagon (zoom 14.5, bearing +15°), munculkan lingkaran radius jangkauan, titik kompetitor, titik anchors, dan *leader line* ke kartu ringkas di peta.
- **UI Motion:** Durasi cepat dan presisi (`180ms–280ms`, easing `[0.22, 1, 0.36, 1]`). Gunakan `prefers-reduced-motion` sebagai fallback wajib.
- **Micro-Sounds (`lib/sound/sfx.ts`):** Sintesis nada halus menggunakan `AudioContext` (tanpa file MP3):
  - `tick`: klik singkat 25ms (frekuensi ~900Hz, gain 0.03) saat memilih hexagon/tab.
  - `step`: dua nada naik sangat lembut saat satu langkah agent selesai.
  - `ready`: chord halus singkat saat ranking rekomendasi siap.
  - Selalu dikendalikan oleh state global `sfxEnabled` (default `false`, toggle `[SFX: OFF/ON]` selalu terlihat di top bar).

---

## 3. Arsitektur Halaman & Tata Letak

### 3.1 Peta Rute

| Rute | Nama View | Peran Utama |
|---|---|---|
| `/` | **Editorial Entry & Story** | Pembuka singkat bergaya blueprint + pratinjau peta 3D H3 hidup + cerita singkat Mr. A + input langsung (atau 1-klik preset *"Try Mr. A's Scenario"*) yang langsung membawa pengguna masuk ke `/explore`. |
| `/explore` | **Spatial Agent Workspace** | Inti aplikasi: peta interaktif penuh, panel input/chat + *Agent Timeline* di kiri, dan *Recommendation Dossier Inspector* di kanan. Mendukung mode **M1**, **M3**, dan **M2** (P1). |
| `/methodology` | **Validation & Responsible AI** | Halaman pembuktian untuk juri: penjelasan visual rumus `Kelayakan` & `Celah`, grafik hasil **Validasi Holdout** (model vs random vs population-only), tabel cakupan data per sumber (Overture, Foursquare, OSM), atribusi lisensi, dan pengungkapan keterbatasan. |

### 3.2 Wireframe Desktop Workspace (`/explore`, 1280px–1440px)

```text
+---------------------------------------------------------------------------------------------------+
| [+] CITYLYST  v0.2 | SURABAYA (PILOT)   [M1: Recommend] [M3: Inspect Point] [M2: Find Spot]       |
|                                         [2D / 3D]  [SFX: OFF]  [Methodology & Holdout ↗]          |
+----------------------------+---------------------------------------------+------------------------+
| LEFT PANEL (360px)         | INTERACTIVE MAP CANVAS (Flex 1)             | RIGHT INSPECTOR (400px)|
|                            |                                             | (Muncul saat hex/kartu |
| [ Prompt / Form Input ]    |   +-------------------------------------+   |  dipilih; collapsible) |
| "Rp50M (~$3.1k) in         |   | [HUD Top-Left]                      |   |                        |
|  Surabaya, near Gubeng..." |   | LAYER: Opportunity Gap (H3 Res-9)   |   | #1  LAUNDRY (KBLI 9620)|
| [Pin Home] [Max 3km]       |   | CELL: 8964a4c2a3fffff               |   | Area: Keputih Selatan  |
|                            |   | [x] Competitors  [x] Anchors        |   |                        |
| [ Quick Profile Chips ]    |   +-------------------------------------+   | +---------+ +--------+ |
| Skills · Hours · Risk      |                                             | |FEASIB.  | |GAP     | |
|                            |             ⬡  ⬡  ⬡                         | |  86/100 | |  +3.4  | |
| [ AGENT TIMELINE ]         |          ⬡ [★ #1] ⬡  --- leader line        | +---------+ +--------+ |
| ✓ 01 get_city_profile      |             ⬡  ⬡  ⬡      "5.1 exp vs 1"     | [Good Fit] [High Conf] |
| ✓ 02 score_locations       |                                             |                        |
| ✓ 03 check_permit          |                                             | [1] WHY (Comparable    |
| ● 04 required_customers    |                                             |     Areas Mini-Chart)  |
|                            |   +-------------------------------------+   | [2] REALITY CHECK &    |
| [ TOP 5 OPPORTUNITIES ]    |   | [Legend Bottom-Left]                |   |     RISKS (Human note) |
| 1. Laundry · Keputih  +3.4 |   | Saturated [■■□□■■] High Gap         |   | [3] PERMIT (OSS-RBA)   |
| 2. Pharmacy · Rungkut +2.8 |   | Data: Overture · FSQ · OSM · WorldPop   | [4] REVERSE BREAK-EVEN |
| 3. Bakery · Mulyorejo +2.1 |   +-------------------------------------+   |     [42 cust/day 0.8%] |
| ...                        |                                             |     Sliders: Rent/Price|
|                            |                                             | [5] DATA PROVENANCE    |
| [ ⚠ AVOID / SATURATED ]   |                                             |     (Source + Date)    |
| • Coffee Shop (Gubeng) -4.2|                                             |                        |
+----------------------------+---------------------------------------------+------------------------+
| [ Follow-up / What-if Chat Bar: "What if my budget is Rp75M?" | "Compare #1 vs #2" ]             |
+---------------------------------------------------------------------------------------------------+
```

#### Adaptasi Mobile / Layar Sempit (`< 1024px`)
- Peta tetap menjadi latar penuh (`100dvh`).
- Panel kiri & kanan berubah menjadi **bottom sheet** bertingkat (peek / half / full) dengan tab `Search & Agent`, `Results`, dan `Inspector`.
- Prioritas optimasi visual tetap pada **Desktop 1280px–1440px** karena juri membuka live demo di laptop/desktop dan video demo direkam dalam rasio `16:9`.

---

## 4. Pemetaan Detail Fitur PRD ke Komponen UI

### 4.1 Landing & Cerita Pembuka Mr. A (`/`)
Sesuai [PRD.md bagian 16](PRD.md#L233-L239):
- **Split Hero Blueprint:**
  - Kiri: Headline tegas (*"Find the business your city is missing."*), subheadline yang menekankan *spatial data + transparent scoring*, dan kotak input langsung + tombol 1-klik **`Run Mr. A Scenario (IDR 50M / ~$3,100)`** agar juri bisa melihat nilai produk dalam < 5 detik tanpa mengetik.
  - Kanan: Peta H3 3D interaktif kota fokus berputar perlahan dengan label anotasi bergaya *Spaceship Instruction Manual* (tanda `+`, garis penunjuk `EX: 12 SIMILAR CELLS AVG 5.1 -> ONLY 1 HERE`, diberi label jelas `LIVE PILOT DATA` atau `ILLUSTRATION` jika statis).
- **Mini-Strip Transparansi di Bawah Hero:** 3 kotak metrik bergaris `1px` yang langsung membangun kredibilitas:
  1. `ZERO HALLUCINATED NUMBERS` (skor deterministik dari data terbuka).
  2. `HOLDOUT VALIDATED` (menampilkan angka lift nyata setelah validasi selesai, tautan ke `/methodology`).
  3. `OPEN LICENSES ONLY` (Overture · Foursquare OS · OSM · WorldPop).
- **Prinsip Demo:** Tidak memakai merek asli sebagai tokoh cerita Mr. A (merek fiktif saja); merek asli hanya tampil sebagai titik kompetitor di layer peta.

### 4.2 Tiga Mode Utama (`M1`, `M3`, `M2`)
Ketiganya berbagi kanvas peta dan mesin skor yang sama ([PRD.md bagian 5](PRD.md#L46-L60)):
1. **M1 — Recommend (`What should I open?`, P0):**
   - Input: Natural text atau form ringkas (`City`, `Budget` dalam IDR + otomatis tampil `~USD`, opsional `Pin Home` + slider `Max Distance`).
   - **Quick Profile Intake:** Muncul sebagai kartu ringkas inline (tidak memblokir peta) dengan 3 pertanyaan cepat: *Background/Skills*, *Time Availability* (Full-time / Part-time / Passive), *Risk Tolerance* (Low / Medium / High). Pengguna bisa klik chip atau ketik bebas di chat.
   - Output: Ranking Top 5 kombinasi *Jenis Usaha × Area* + bagian terpisah **`Avoid / Oversaturated`**.
2. **M3 — Inspect Point (`I have a spot here`, P0):**
   - Kursor peta berubah menjadi *precision crosshair* dengan koordinat live `LAT / LNG / H3` mengikuti pointer.
   - Pengguna klik satu titik di peta (atau cari nama jalan/area) → muncul pin + lingkaran jangkauan → Inspector langsung menampilkan ranking jenis usaha paling layak & paling besar celahnya khusus untuk titik tersebut.
3. **M2 — Find Location (`Where to open X?`, P1):**
   - Dropdown/grid pilih salah satu dari 8–10 kategori usaha → peta langsung mengganti heatmap H3 khusus kategori tersebut dan menampilkan titik-titik terbaik.

### 4.3 Live Agent Execution Timeline (Anti-"ChatGPT + Peta")
Salah satu komponen paling penting untuk menjawab risiko di [PRD.md bagian 15](PRD.md#L230):
- Ditampilkan sebagai **log instrumen vertikal** dengan garis penghubung tipis (`1px`), nomor langkah monospace (`01`, `02`, `03`), nama tool, parameter ringkas, durasi (`140ms`), dan ringkasan fakta yang ditemukan:
  - `✓ 01 get_city_profile(Surabaya)` → `3,214 H3 cells · 4 open data layers`
  - `✓ 02 score_locations(budget=50M, radius=3km)` → `248 cells evaluated · Top gap +3.4`
  - `✓ 03 get_similar_areas(cell=8964a4..., laundry)` → `12 peer areas avg 5.1 vs 1 actual`
  - `✓ 04 check_permit(KBLI 96201)` → `Low Risk (NIB only) · No special license`
- Setiap baris bisa di-klik untuk membuka **Raw Tool Payload** (JSON terformat) sebagai bukti audit bahwa angka bukan karangan LLM.

### 4.4 Blueprint Recommendation Inspector (Dossier Kanan)
Saat pengguna memilih salah satu rekomendasi (atau klik hexagon), panel kanan menampilkan 6 blok terstruktur sesuai [PRD.md bagian 9](PRD.md#L124-L133):

1. **Header & Dual-Score Gauge:**
   - Nama usaha, nama kelurahan/area, ID hexagon H3, dan pola persaingan (`Dispersed` atau `Clustered`).
   - Dua angka terpisah — **tidak digabung**:
     - **Feasibility (`0–100`)** + bar skala persentil kota.
     - **Opportunity Gap (`+X.X` atau `-X.X`)** dengan penjelasan singkat (`Expected 5.1 − Existing 1 = +4.1`).
   - Badge **User Fit** (`Good Fit` / `Fit with Conditions` / `Low Fit`) + alasan satu baris (mis. *"Matches budget & part-time schedule"* atau *"Requires licensed pharmacist"*).
   - Badge **Data Confidence** (`High` / `Medium` / `Low`) berdasarkan kelengkapan data terbuka di area tersebut.
2. **Evidence: Comparable Areas Micro-Chart:**
   - Grafik batang/dot horizontal ultra-bersih membandingkan jumlah usaha di **area ini** vs **distribusi 12 area mirip** (*peer areas*), plus daftar faktor kemiripan (penduduk segmen target, jumlah penarik keramaian/anchors) dengan bobot yang dipelajari model.
   - Tombol kecil `Show Peer Areas on Map` yang menyalakan garis/sorotan ke area pembanding di peta!
3. **Reality Check & Risks (Sentuhan *Human Touch*):**
   - Blok dengan aksen garis pinggir oranye/kuning hangat dan sedikit sentuhan garis bawah organik.
   - Menampilkan risiko nyata: jumlah kompetitor eksisting dalam radius (mis. *"Shares catchment with 2 existing laundries within 500m"*), sifat musiman (mis. dekat kampus), dan catatan **Herd Effect / Disclaimer** (*"Not financial or legal advice"*).
4. **Licensing & Zoning (`Indonesia OSS-RBA / KBLI`):**
   - Kode **KBLI**, tingkat risiko izin (`Low — NIB Only`, `Medium-Low`, `High — Full Permit`), daftar **Syarat Khusus** (beserta tautan regulasi), dan status zonasi RDTR (jika belum tersedia: tampilkan jujur `RDTR Not Available` + tombol `Verify on GISTARU ↗`).
5. **Interactive Reverse Break-Even Calculator (`required_customers`):**
   - Dipromosikan ke **P0 UI** karena berdampak sangat tinggi untuk demo dan *Responsible AI*.
   - Menampilkan angka besar: **`42 customers / day`** — sublabel: **`0.84% of 5,000 residents within 500m`** untuk balik modal dalam `18 months`.
   - Slider interaktif yang bisa digeser langsung oleh juri/pengguna: `Monthly Rent`, `Avg. Ticket Size`, `Gross Margin %`, `Payback Target (months)`.
   - Setiap nilai awal memiliki tag monospace `ASSUMPTION` (atau nama sumber jika bersumber) sehingga pengguna tahu jelas mana fakta data dan mana asumsi.
6. **Data Provenance & Audit Footer:**
   - Daftar ringkas sumber dan tanggal setiap angka di kartu (`Overture Maps 2026-10`, `Foursquare OS 2026-09`, `OSM 2026-11`, `WorldPop 2025`, `OSS-RBA`), plus tombol `Compare with Another Spot` (`compare` tool).

### 4.5 Halaman Methodology, Holdout Validation & Responsible AI (`/methodology`)
Dirancang khusus agar juri (terutama dengan latar belakang peneliti) langsung yakin pada rigor ilmiahnya ([PRD.md bagian 13 & 14](PRD.md#L196-L220)):
- **Diagram Exploded Blueprint:** Visualisasi bagaimana 1 kota dipecah menjadi hexagon H3 resolusi 9, digabung dengan populasi + anchors + kompetitor, lalu menghasilkan `Wajar(h, b)` → `Kelayakan` & `Celah`.
- **Panel Validasi Holdout (Bukti Empiris):**
  - Grafik perbandingan **Recall@Top-K%** antara:
    1. Model Citylyst (`Feasibility`)
    2. Baseline `Population Density Only`
    3. Baseline `Random`
  - Catatan metodologi jujur: menjelaskan kenapa holdout hanya memvalidasi `Kelayakan`, bukan `Celah`.
- **Tabel Cakupan Data Terbuka & Lisensi:** Jumlah POI per kategori dari Overture vs Foursquare OS vs OSM + status lisensi terbuka & atribusi penuh.
- **Kartu Responsible AI & Keterbatasan:** Pengungkapan eksplisit tentang *under-mapped UMKM*, tidak meratanya RDTR, estimasi grid populasi, *herd effect*, proteksi prompt injection, dan verifikasi anti-halusinasi angka.

---

## 5. Arsitektur Teknis Frontend

### 5.1 Stack & Library

| Kebutuhan | Pilihan | Alasan |
|---|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript** | Routing bersih, deploy instan ke Vercel, dukungan font & optimasi baik. |
| Styling | **Tailwind CSS + CSS Variables** | Cepat membangun token blueprint (`--bg-canvas`, `--signal-orange`, hairline borders). |
| Peta & WebGL 3D | **MapLibre GL JS** + **`react-map-gl/maplibre`** + **`deck.gl`** (`MapboxOverlay`, `H3HexagonLayer`, `ScatterplotLayer`, `GeoJsonLayer`, `ArcLayer`) | 100% open-source (tanpa token Mapbox berbayar), performa WebGL tinggi untuk 3.200+ hexagon 3D. |
| Geospasial ringan | **`h3-js`** | Konversi koordinat klik peta → index H3 resolusi 9 secara instan di client (mode M3). |
| Micro-Charts | **Custom SVG Blueprint Components** (untuk dot-plot, bar perbandingan, gauge) + **`recharts`** (khusus kurva holdout validation di `/methodology`) | Komponen SVG kustom jauh lebih tajam dan menyatu sempurna dengan estetika garis `1px` + monospace. |
| Animasi | **`motion` (Framer Motion)** | Transisi panel Inspector, staggered timeline steps, dan animasi transisi yang mudah dikontrol. |
| State Management | **Zustand** | Mengelola sinkronisasi lintas komponen (peta viewport, hover/selected H3 cell, layer toggle, hasil agent, state SFX) tanpa re-render berlebihan. |
| Streaming & Validasi | **Fetch SSE (`ReadableStream`) + `zod`** | Streaming langkah *Agent Execution Timeline* real-time dari FastAPI + validasi payload ketat. |
| Ikon | **`lucide-react`** (`strokeWidth={1.5}`) | Garis tipis yang serasi dengan estetika *Spaceship Instruction Manual*. |

### 5.2 Struktur Folder (`frontend/`)

```text
frontend/
├── src/
│   ├── app/
│   │   ├── layout.tsx                 # Fonts (Plus Jakarta Sans + JetBrains Mono), Metadata, Grain overlay
│   │   ├── globals.css                # Blueprint CSS tokens, tabular-nums, hairline utilities
│   │   ├── page.tsx                   # Landing editorial + Mr. A story + live preview map
│   │   ├── explore/
│   │   │   └── page.tsx               # Main Spatial Agent Workspace (M1 / M3 / M2)
│   │   └── methodology/
│   │       └── page.tsx               # Holdout Validation, Data Coverage, Responsible AI
│   ├── components/
│   │   ├── blueprint/                 # Primitif desain: BlueprintFrame, MonoLabel, SourceTag, HumanUnderline
│   │   ├── layout/                    # TopNav, ModeSwitcher, SfxToggle, AttributionBar
│   │   ├── map/
│   │   │   ├── CityMapCanvas.tsx      # MapLibre + deck.gl MapboxOverlay
│   │   │   ├── layers.ts              # H3HexagonLayer (2D/3D), Competitors, Anchors, Catchment, PeerArcs
│   │   │   ├── MapHud.tsx             # Coordinate HUD, layer toggles, legend ramp
│   │   │   └── HexCallout.tsx         # Leader-line floating annotation di atas peta
│   │   ├── agent/
│   │   │   ├── QueryComposer.tsx      # Natural input + form budget (IDR/~USD) + Home Pin + Presets
│   │   │   ├── ProfileIntake.tsx      # Inline chips: skills, time, risk
│   │   │   ├── AgentTimeline.tsx      # Live streaming tool-calling log + raw JSON audit toggle
│   │   │   └── FollowUpBar.tsx        # What-if & compare follow-up input
│   │   ├── results/
│   │   │   ├── RecommendationList.tsx # Top 5 cards + Avoid/Oversaturated list
│   │   │   ├── InspectorDrawer.tsx    # Deep-dive Blueprint Dossier (6 blok)
│   │   │   ├── PermitCard.tsx         # KBLI, OSS-RBA risk, syarat khusus, GISTARU link
│   │   │   ├── BreakEvenCalc.tsx      # Interactive sliders + required customers/day
│   │   │   └── CompareModal.tsx       # Side-by-side blueprint comparison (Area A vs Area B)
│   │   └── charts/
│   │       ├── PeerComparisonChart.tsx # Dot/bar chart area ini vs peer areas
│   │       ├── DualScoreMeters.tsx     # Feasibility (0-100) + Gap (+X.X)
│   │       └── HoldoutLiftChart.tsx    # Model vs Population vs Random baseline
│   ├── stores/
│   │   └── useWorkspaceStore.ts       # Zustand: mode, mapView, selectedHex, agentSteps, recommendations, sfx
│   ├── lib/
│   │   ├── api/
│   │   │   ├── client.ts              # FastAPI client + SSE stream parser
│   │   │   └── schemas.ts             # Zod schemas + TypeScript types
│   │   ├── mock/
│   │   │   └── surabayaFixture.ts     # Mock realistis berbasis kontrak (hanya untuk fase dev UI)
│   │   ├── format.ts                  # IDR + ~USD formatter, H3 shortener, persentase
│   │   └── sound/
│   │       └── sfx.ts                 # Web Audio API micro-sounds (opt-in)
│   └── types/
│       └── citylyst.ts                # Kontrak domain bersama frontend ↔ backend
└── public/
    └── textures/                      # Opsional: SVG noise pattern ringan untuk kertas drafting
```

### 5.3 Strategi *Contract-First* & *Mock-First*
Agar pembangunan front-end bisa langsung dimulai dan dipoles kualitas visualnya tanpa menunggu pipeline data/backend rampung:
1. Definisikan kontrak TypeScript + Zod di `src/types/citylyst.ts` sejak langkah pertama.
2. Buat data fixture realistis di `src/lib/mock/surabayaFixture.ts` (berisi subset grid H3 Surabaya yang valid secara geografis, contoh kompetitor, anchors, simulasi SSE `AgentTimeline`, dan contoh laporan holdout) dengan flag environment `NEXT_PUBLIC_DATA_MODE=mock|live`.
3. Ketika `NEXT_PUBLIC_DATA_MODE=mock`, tampilkan badge kecil `DEV FIXTURE` di pojok agar tidak pernah tertukar dengan data asli saat rekaman demo atau penjurian (mematuhi [ketentuan-lomba.md](ketentuan-lomba.md#L96)).

---

## 6. Kontrak Data Utama (Frontend ↔ Backend)

Ringkasan tipe inti yang harus disepakati agar integrasi ke FastAPI mulus:

```ts
export type AppMode = "recommend" | "inspect_point" | "find_location";
export type CompetitionPattern = "dispersed" | "clustered";
export type UserFitLevel = "good_fit" | "conditional_fit" | "low_fit";
export type ConfidenceLevel = "high" | "medium" | "low";

export interface SourceCitation {
  source: string;          // e.g. "Overture Maps Places"
  license: string;         // e.g. "CDLA Permissive 2.0"
  as_of: string;           // e.g. "2026-10"
  url?: string;
}

export interface AgentStepEvent {
  step_id: string;
  index: number;
  tool:
    | "get_city_profile"
    | "get_demand"
    | "get_competitors"
    | "get_anchors"
    | "score_locations"
    | "get_similar_areas"
    | "get_saturated"
    | "check_permit"
    | "required_customers"
    | "compare";
  status: "running" | "done" | "error";
  label: string;           // Human-readable log line
  summary?: string;        // e.g. "12 peer areas avg 5.1 vs 1 actual"
  duration_ms?: number;
  map_action?: {           // Sinkronisasi koreografi peta
    type: "fly_to" | "highlight_cells" | "show_peers";
    target?: [number, number];
    zoom?: number;
    h3_cells?: string[];
  };
  raw_output?: Record<string, unknown>; // Untuk audit transparansi di UI
}

export interface RecommendationItem {
  id: string;
  rank: number;
  business_id: string;
  business_name: string;
  area_name: string;
  h3_index: string;
  centroid: [number, number]; // [lng, lat]
  catchment_radius_m: number;
  competition_pattern: CompetitionPattern;
  scores: {
    feasibility: number;      // 0–100 (skala per kota)
    feasibility_percentile: number;
    expected_count: number;   // Wajar(h, b)
    existing_count: number;   // Ada(h, b)
    gap: number;              // Wajar - Ada
  };
  confidence: {
    level: ConfidenceLevel;
    reason: string;
  };
  user_fit: {
    level: UserFitLevel;
    reasons: string[];
  };
  comparable_areas: {
    peer_count: number;
    peer_avg_existing: number;
    peer_cells: { h3_index: string; area_name: string; existing: number }[];
    top_factors: { factor: string; weight_pct: number; value_label: string }[];
  };
  risks: string[];
  permit: {
    kbli_code: string;
    kbli_title: string;
    risk_level: "low" | "medium_low" | "medium_high" | "high";
    license_summary: string;
    special_requirements: { text: string; source_url?: string }[];
    zoning_status: "allowed" | "restricted" | "not_available";
    gistaru_url: string;
  };
  break_even_defaults: {
    catchment_population: number;
    monthly_rent_idr: number;
    avg_ticket_idr: number;
    gross_margin_pct: number;
    payback_months: number;
    assumptions_meta: Record<string, "assumption" | string>; // label sumber vs asumsi
  };
  citations: SourceCitation[];
}
```

### Aturan Tampilan Anti-Halusinasi di Frontend
- Seluruh angka pada kartu rekomendasi, grafik, skor, izin, dan kalkulator balik modal **wajib dirender langsung dari objek JSON terstruktur** (`RecommendationItem`), bukan diparsing dari teks narasi LLM.
- Blok narasi AI dari agent ditampilkan terpisah sebagai **"Agent Synthesis"** dengan *citation pills* yang tertaut ke tool output terkait, serta menyertakan indikator apabila server menandai adanya angka yang tidak cocok dengan data.

---

## 7. Roadmap Eksekusi Front-End (Fase demi Fase)

Setiap fase memiliki target jelas dan kriteria selesai (*Definition of Done*) yang dapat diuji secara visual di browser.

### Fase 0 — Fondasi Proyek & Design System
- **Yang dikerjakan:**
  - Inisialisasi Next.js (App Router, TypeScript, Tailwind CSS) di `frontend/`.
  - Pasang font `Plus Jakarta Sans` & `JetBrains Mono` serta seluruh CSS design tokens (*Drafting Paper*, *Signal Orange*, hairline borders, `tabular-nums`).
  - Buat komponen primitif `blueprint/`: `BlueprintFrame`, `MonoLabel`, `BadgeFit`, `BadgeConfidence`, `SourceTag`, `HumanUnderline`, `CurrencyDisplay` (IDR + `~USD`).
  - Implementasi utilitas `lib/sound/sfx.ts` (Web Audio API opt-in).
  - Buat kontrak tipe (`types/citylyst.ts`, `lib/api/schemas.ts`) dan fixture Surabaya realistis (`lib/mock/surabayaFixture.ts`).
- **Definition of Done:** Halaman playground/preview internal menampilkan semua komponen blueprint dengan tipografi, warna, dan *micro-sound* yang tajam serta konsisten.

### Fase 1 — Kanvas Peta Spasial 2D/3D (MapLibre + deck.gl)
- **Yang dikerjakan:**
  - Integrasi MapLibre GL dengan basemap terang monokrom bergaya atlas arsitektur.
  - Pasang `deck.gl` `MapboxOverlay` dengan:
    - `H3HexagonLayer` mendukung toggle **2D Flat ↔ 3D Extruded** (elevasi = `Kelayakan`, warna = `Celah`).
    - `ScatterplotLayer` untuk titik kompetitor eksisting & titik penarik keramaian (*anchors*).
    - `GeoJsonLayer` untuk lingkaran radius jangkauan (*catchment*) dan radius jarak dari rumah.
    - `ArcLayer` opsional untuk menghubungkan area terpilih ke *peer areas* pembanding.
  - Interaksi peta: hover tooltip monospace presisi, klik hexagon, kursor *crosshair* + koordinat live di HUD, serta fungsi helper `flyToCell` yang mulus.
- **Definition of Done:** 3.000+ hexagon H3 merender lancar di 60fps pada desktop, toggle 2D/3D mulus, dan klik/hover responsif tanpa lag.

### Fase 2 — Workspace Layout, Input & Live Agent Timeline
- **Yang dikerjakan:**
  - Bangun layout 3 kolom `/explore` (Left Panel, Map Canvas, Collapsible Right Inspector) + Top Bar (`Mode Switcher M1/M3/M2`, `2D/3D`, `SFX`, `Methodology`).
  - Bangun `QueryComposer` (input bahasa natural + form budget IDR/`~USD` + mode *Pin Home* di peta + slider jarak maksimal + chip preset *"Mr. A — IDR 50M"*).
  - Bangun `ProfileIntake` (3 pertanyaan profil singkat berbasis chip cepat).
  - Bangun `AgentTimeline` dengan mekanisme streaming (simulasi SSE di mode mock, siap disambungkan ke SSE FastAPI) yang memicu koreografi kamera peta pada setiap langkah, plus fitur expand *Raw Tool Output*.
  - Implementasi penuh alur **Mode M3 (Inspect Point)** (klik titik bebas di peta → konversi `h3-js` → tampilkan ranking usaha untuk titik tersebut).
- **Definition of Done:** Pengguna bisa menjalankan skenario M1 maupun M3 dari awal hingga akhir; langkah agent mengalir live sambil menggerakkan peta.

### Fase 3 — Kartu Rekomendasi, Inspector Dossier & Kalkulator Interaktif
- **Yang dikerjakan:**
  - `RecommendationList`: Top 5 kartu rekomendasi + bagian terpisah **`Avoid / Oversaturated`**. Hover kartu menyalakan *leader line* / sorotan hexagon di peta.
  - `InspectorDrawer` dengan 6 blok lengkap:
    - `DualScoreMeters` (`Kelayakan` & `Celah` terpisah + persentil).
    - `PeerComparisonChart` (SVG dot/bar chart area ini vs area pembanding + tombol *Show Peer Areas on Map*).
    - Blok *Reality Check & Risks* (aksen *Human Touch* + peringatan *herd effect*).
    - `PermitCard` (KBLI, risiko OSS-RBA, syarat khusus, status zonasi / link GISTARU).
    - `BreakEvenCalc` (slider interaktif real-time menghitung `required customers/day` dan `% populasi jangkauan`, dengan label `ASSUMPTION` eksplisit).
    - *Data Provenance Footer* (sumber + lisensi + tanggal pada setiap metrik).
  - `FollowUpBar` untuk pertanyaan lanjutan (*what-if* ubah modal) & `CompareModal` untuk perbandingan dua titik berdampingan (P1).
- **Definition of Done:** Seluruh angka di Inspector memiliki sumber/label asumsi, interaksi slider balik modal instan (`< 16ms`), dan setiap klik kartu terhubung rapi dengan highlight peta.

### Fase 4 — Editorial Landing (`/`) & Halaman Methodology/Validation (`/methodology`)
- **Yang dikerjakan:**
  - Bangun halaman `/` dengan nuansa *Urban Blueprint*: headline tajam, pratinjau peta H3 interaktif hidup, narasi singkat Mr. A (merek fiktif), dan 1-klik langsung masuk ke `/explore` dengan parameter terisi.
  - Bangun halaman `/methodology`:
    - Diagram visual alur H3 → `Wajar(h, b)` → `Kelayakan` & `Celah`.
    - `HoldoutLiftChart` (perbandingan Recall@Top-K% model vs *Population Only* vs *Random*).
    - Tabel cakupan data terbuka & atribusi penuh (Overture, Foursquare OS, OSM, WorldPop, BPS, OSS-RBA).
    - Ringkasan komitmen *Responsible AI* dan pengungkapan keterbatasan.
- **Definition of Done:** Juri yang membuka URL utama langsung paham masalah, bisa masuk ke demo dalam 1 klik, dan dapat memeriksa bukti validasi holdout di halaman `/methodology`.

### Fase 5 — Integrasi Backend, State Tangguh & Polish Demo
- **Yang dikerjakan:**
  - Sambungkan `lib/api/client.ts` ke endpoint FastAPI real (`NEXT_PUBLIC_DATA_MODE=live`) dan verifikasi seluruh schema Zod terhadap respons asli.
  - Tangani semua *edge cases* dengan jujur:
    - Area dengan data minim → tampilkan badge `Low Confidence` + penjelasan.
    - RDTR tidak tersedia → tampilkan `Not Available` + tautan GISTARU.
    - Tidak ada usaha yang masuk modal/jarak → saran penyesuaian filter, bukan layar kosong.
    - Error jaringan/LLM → pesan ramah + tombol coba lagi tanpa menghilangkan konteks peta.
  - Audit responsivitas (1280px, 1440px, mobile sheet), kontras warna, aksesibilitas keyboard, dan optimasi bundle/WebGL.
  - Persiapan demo: pastikan skenario Mr. A berjalan mulus dari `/` → `/explore` → Inspector → Kalkulator Balik Modal → Mode M3 → `/methodology` untuk rekaman video 2–4 menit.
- **Definition of Done:** Aplikasi ter-deploy di Vercel, terhubung ke backend live, bebas error console, tanpa API key bocor, dan siap dinilai langsung oleh juri.

---

## 8. Checklist Kualitas UI/UX untuk SLAY HACKS 2026

- [ ] **Kesan pertama < 5 detik:** Halaman awal langsung memperlihatkan keunikan visual *Urban Blueprint* + peta H3 (bukan template chat *dark mode* ungu).
- [ ] **1-Klik Demo untuk Juri:** Tersedia tombol preset skenario Mr. A di halaman awal & panel workspace agar juri tidak bingung harus mengetik apa.
- [ ] **Konteks Global Mudah Dicerna:** Seluruh label UI berbahasa Inggris; nominal Rupiah selalu disertai perkiraan USD (`IDR 50M · ~$3.1k`); istilah lokal (`KBLI`, `OSS-RBA`, `NIB`) disertai keterangan ringkas 1 baris.
- [ ] **100% Keterlacakan Visual:** Setiap angka pada kartu rekomendasi punya sumber & tanggal (atau label `ASSUMPTION` pada input kalkulator balik modal).
- [ ] **Pembeda Agent Terlihat Jelas:** *Agent Execution Timeline* bergerak real-time beriringan dengan kamera peta dan bisa diinspeksi raw output-nya.
- [ ] **Atribusi Terbuka Selalu Terlihat:** Atribusi Overture Maps, Foursquare OS Places, OpenStreetMap, dan data demografi tampil permanen di sudut peta dan kartu rekomendasi.
- [ ] **Tidak Ada Misrepresentasi:** Mode fixture dev tidak boleh aktif di deployment produksi; data ilustrasi apa pun wajib berlabel eksplisit.
