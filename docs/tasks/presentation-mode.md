# DFARM Presentation Mode v1 — Spesifikasi Desain & Architecture Plan

**Status:** APPROVED BASELINE — Siap Implementasi (menunggu perintah mulai develop)  
**Versi:** v1.1 (Audit Codebase + Keputusan Final Owner)  
**Tanggal:** 14 Desember 2026  
**Lokasi dokumen:** `docs/tasks/presentation-mode.md`  
**Referensi proyek:** `AGENTS.md`, `architecture.md`, `design.md`, serta hasil audit langsung terhadap `app/pages/**`, `app/components/**`, `app/composables/**`, dan `app/layouts/default.vue`.

---

## 1. Tujuan & Keputusan Produk (Baseline Final)

Menyediakan **Guided Presentation Mode (TV Mode)** tanpa operator untuk rapat evaluasi/monitoring yang memutar halaman dashboard DFARM aktual secara otomatis. Fitur ini tidak membuat dashboard duplikat atau slide statis, serta tidak mengubah API contract, rumus KPI, maupun integritas data source.

### Playlist Default & Cakupan Semua Dashboard

| Urutan | Dashboard | Rute Aktual | Default Aktif | Durasi Default | Rincian Section |
|---|---|---|---|---:|---|
| 1 | **Production** | `/production` | **ON** | **10 menit** (600 dtk) | Single page (KPI, Stream, 4 Chart, Tabel) |
| 2 | **Rainfall / Curah Hujan** | `/production/curah-hujan` | **ON** | **10 menit** (600 dtk) | Single page (KPI, Alert, 4 Layer Chart + Matrix Inline Drawer) |
| 3 | **Finance** | `/finance` | **ON** | **15 menit** (900 dtk) | **3 Section × 5 menit**: Summary (300 dtk), Cash Cost (300 dtk), Profit & Loss (300 dtk) |
| 4 | **Investment On-Farm** | `/investment/on-farm` | **ON** | **10 menit** (600 dtk) | Section 1 Ringkasan Eksekutif (360 dtk) + Section 2 Proyek, Aktivitas & Ledger (240 dtk) |
| 5 | **Lead Measure Karet** | `/production/lead-measure-karet` | Opsional (OFF by default, dapat diaktifkan di Setup) | **5 menit** (300 dtk) | Single page (Trend 4-Series + Notes + Komparasi/Detail Kebun) |
| — | *Investment Off-Farm* | `/investment/off-farm` | *Tidak tersedia* | — | Masih `<UnderDevelopment />` — dikecualikan sampai modul selesai |

- **Navigasi otomatis:** ON (berbasis scene & anchor, bukan auto-scroll konstan).
- **Loop:** ON (setelah dashboard terakhir kembali ke dashboard pertama dalam playlist aktif).
- **Siklus nominal default (4 dashboard inti):** **45 menit** (menjadi **50 menit** jika Lead Measure Karet diaktifkan).
- **Waktu pause** tidak mengurangi sisa durasi scene/dashboard. Kegagalan data kritis dapat mempersingkat siklus sesuai kebijakan failover (§8).

---

## 2. Ringkasan Hasil Audit Codebase & Keputusan Terkunci

Audit langsung terhadap source code `dfarm-dashboard` mengonfirmasi poin-poin berikut:

1. **Finance Profit & Loss sudah fungsional penuh:** [FinanceSectionNavigation.vue](../../app/components/dashboard/finance/FinanceSectionNavigation.vue) dan [FinanceSectionSetting.vue](../../app/components/dashboard/finance/FinanceSectionSetting.vue) sudah merender lengkap 5 visual Profit & Loss memakai data EVA dari payload `summary` (dengan catatan bisnis: cut-off efektif tetap Januari–Juli 2026). Oleh karena itu, **Profit & Loss disertakan penuh dalam playlist Finance dengan total durasi Finance 15 menit (5 menit per section)**.
2. **Fullscreen host persisten sudah tersedia:** [AppShell.vue](../../app/components/layout/AppShell.vue) membungkus `<NuxtPage />` melalui [default.vue](../../app/layouts/default.vue). Menjadikan wrapper `AppShell` (atau `document.documentElement`) sebagai target `useFullscreen` (`@vueuse/nuxt` v15 sudah terpasang) menjaga sesi fullscreen tetap hidup saat berpindah antar rute.
3. **ECharts `autoresize` aktif di seluruh 27 komponen chart:** Semua `<VChart>` / `<v-chart>` di Production, Rainfall, Finance, On-Farm, dan Lead Measure Karet sudah memiliki atribut `autoresize`.
4. **Perbedaan mekanisme section switching:**
   - **On-Farm** memakai `v-show` (`activeSection: '1' | '2'`) — chart tidak remount saat pindah section.
   - **Finance** memakai `v-if` / `v-else-if` (`activeSection: 'summary' | 'cash-cost' | 'profit-loss'`), dan beberapa chart Cash Cost menunggu `chartWidth > 0` — adapter Finance wajib menunggu `nextTick` + 1 animation frame sebelum scroll ke anchor.
5. **Re-fetch saat perpindahan route:** Seluruh halaman memicu fetch ulang saat `onMounted` (mis. `googleSheetsSource.ts` mengosongkan `records` saat `loadRecords()`, `onFarmStore` set `isLoadingRemote = true`, `finance` & `rainfall` menyimpan response pada `ref` lokal). Karena itu, state `preparing` di controller **wajib menunggu sinyal `ready` dari halaman** sebelum timer scene mulai berjalan.
6. **Animasi entrance GSAP:** [useDashboardEntranceAnimation.ts](../../app/composables/useDashboardEntranceAnimation.ts) menganimasikan `y: 16 -> 0` saat `isReady`. Saat Presentation Mode aktif, animasi entrance dilewati (atau ditunggu selesai) agar perhitungan posisi scroll tidak meleset.
7. **Entry point icon verified:** `SwitchCameraIcon` tersedia pada `@hugeicons/core-free-icons` dan akan ditempatkan sebagai tombol ikon tunggal di `AppHeader.vue` tepat di sebelah ikon Pengaturan (gear).

---

## 3. Ruang Lingkup v1

### Termasuk dalam v1
- **Entry point minimal di `AppHeader.vue`**: 1 tombol ikon `SwitchCameraIcon` di sebelah kiri tombol Pengaturan (gear), membuka modal/panel Setup Presentasi.
- **Setup Modal Playlist**:
  - Aktifkan/nonaktifkan dan atur urutan 5 dashboard siap pakai (default 4 dashboard inti ON, Lead Measure Karet OFF).
  - Atur durasi per dashboard (preset: 5 / 10 / 15 menit + custom menit; default Production 10m, Rainfall 10m, Finance 15m, On-Farm 10m, Lead Measure 5m).
  - Toggle **Auto Navigation**, toggle **Loop**, toggle **Auto-Expand Top 3 Detail Showcase**.
  - **Section khusus Pengaturan Filter per Dashboard** di dalam Setup Playlist agar operator dapat menyetel filter awal tiap dashboard sebelum presentasi dimulai.
- **TV Mode Shell & Fullscreen**:
  - Sembunyikan `AppSidebar`, `AppHeader`, dan `FilterGlobal` / `LeadMeasureFilterBar` secara otomatis agar viewport 16:9 (1920×1080) maksimal untuk grafik.
  - Pertahankan `<HeaderGlobal>` halaman (identitas dashboard, periode, sumber data, status koneksi, timestamp) agar tidak menduplikasi logika status sumber.
  - Floating **`PresentationToolbar`** minimal (auto-hide saat idle): nama dashboard & scene aktif, progress bar, countdown, Play/Pause, Prev/Next Scene, Prev/Next Dashboard, **tombol trigger Filter khusus**, Fullscreen toggle, Exit.
- **Button Trigger Filter saat Presentasi Berjalan**:
  - Menekan tombol **Filter** di toolbar otomatis menjeda presentasi (`paused`) dan membuka panel/overlay filter milik dashboard aktif (menampilkan `FilterGlobal` / `LeadMeasureFilterBar` secara sementara tanpa keluar dari TV Mode). Setelah selesai mengatur filter, operator dapat menutup panel dan menekan **Resume** untuk melanjutkan presentasi dengan konteks filter baru.
- **Guided Scene Navigation & Sequential Top-3 Inline Detail Showcase Motion**:
  - Perpindahan antar visual/section menggunakan smooth scroll terkontrol dan perpindahan section resmi.
  - Motion khusus otomatis untuk panel detail/jurnal yang default-nya collapse atau memiliki trigger *Lihat Detail / Inline Drawer*: membuka otomatis **3 baris data teratas secara berurutan** agar isi detail terbaca di layar TV (§5.6).
- **Preferensi lokal saja**: menyimpan konfigurasi playlist & durasi di `localStorage` (tanpa token, kredensial, atau data bisnis).

### Tidak termasuk v1
- Backend baru, endpoint presentasi baru, database, sinkronisasi lintas perangkat, remote HP, ekspor PPT/video, AI narration, atau auto-boot kiosk OS.
- Perubahan formula KPI, perubahan kontrak API, atau fallback diam-diam ke data mock/development ketika Google Sheets gagal.

---

## 4. Spesifikasi UX & Kontrol

### 4.1 Entry Point (`AppHeader.vue`)
- Lokasi: area kanan [AppHeader.vue](../../app/components/layout/AppHeader.vue), tepat di samping kiri tombol **Pengaturan (gear)**.
- Visual: tombol lingkaran `.navbar-control` standar header, hanya ikon **`SwitchCameraIcon`** (`@hugeicons/core-free-icons`) dengan `title="Mode Presentasi"` dan `aria-label="Buka Pengaturan Mode Presentasi"`.
- Saat Presentation Mode aktif (mis. jika user keluar fullscreen tapi belum stop), ikon menampilkan indikator aktif ringan (emerald dot/ring) agar status tetap jelas.

### 4.2 Setup Modal & Section Pengaturan Filter Playlist (`PresentationSetupModal.vue`)
- **Bagian A — Daftar Playlist & Urutan:**
  - Daftar dashboard (Production, Rainfall, Finance, On-Farm, Lead Measure Karet) dengan checkbox aktif, tombol naik/turun urutan (`↑` / `↓`), input durasi (menit), dan badge jumlah section/scene.
  - Ringkasan dinamis total durasi 1 siklus (default: **45 menit**).
- **Bagian B — Section Pengaturan Filter per Dashboard (Collapsible per item + Tombol Trigger):**
  - Setiap dashboard yang aktif memiliki tombol trigger **`Atur Filter`** (dengan badge indikator jika ada filter non-default aktif, mis. `Filter Kustom`).
  - Saat diklik, membuka sub-panel filter yang memakai opsi resmi masing-masing domain:
    - **Production:** Tahun, Rentang Analisis (YTD/Q1–Q4/Sem/Custom), Komoditas, Kebun, Afdeling, Tahun Tanam.
    - **Rainfall:** Tahun, Rentang Analisis, Kebun, Mode Agregasi (`avg` / `max`).
    - **Finance:** Periode Cut-off, Rentang Analisis, Komoditas, Kebun. *(Catatan: Profit & Loss tetap mengikuti cut-off efektif Jan–Jul 2026 sesuai aturan domain).*
    - **Investment On-Farm:** Periode Cut-off, Rentang Analisis, Kebun, Afdeling, Komoditas, Fase Tanam.
    - **Lead Measure Karet:** Kebun (Regional / 1 Kebun), Mode Tampilan (`monthly` / `daily`), Tahun, Bulan.
  - Default semua dashboard: **"Default Dashboard (Semua Kebun / YTD aktif)"**. Tersedia tombol `Reset Filter` per dashboard.
- **Bagian C — Pengaturan Pemutaran:**
  - Toggle `Navigasi Otomatis` (default ON), `Loop Siklus` (default ON), `Buka Otomatis Top-3 Detail & Jurnal` (default ON).
  - Validasi: minimal 1 dashboard aktif & durasi ≥ 1 menit.
  - Tombol aksi utama: **`Mulai Presentasi`** (memicu `requestFullscreen` pada user gesture).

### 4.3 TV Mode Shell & Toolbar (`PresentationToolbar.vue`)
- **Canvas TV 16:9 (target utama 1920×1080, responsif hingga 1366×768):**
  - Saat aktif, `AppShell` menghilangkan padding sidebar (`lg:pl-72` / `lg:pl-20` → `pl-0`), menyembunyikan `AppSidebar` & `AppHeader`, serta menambahkan kelas root `presentation-active` yang menyembunyikan `FilterGlobal` / `LeadMeasureFilterBar` di flow halaman (kecuali saat panel Filter dipicu manual lewat tombol trigger).
  - Setiap anchor scene memakai `scroll-margin-top` yang cukup agar judul chart tidak terpotong di tepi atas layar.
- **Floating Toolbar (bawah layar, compact glass pill, auto-hide 4 detik saat idle):**
  - Kiri: indikator live/paused, nama dashboard & scene aktif (`Finance · Cash Cost · 2/5`), badge filter aktif (jika ada).
  - Tengah: progress bar scene + progress bar dashboard + countdown (`04:12`).
  - Kanan:
    - `Prev Dashboard` / `Prev Scene` / `Play-Pause` / `Next Scene` / `Next Dashboard`
    - **Tombol Trigger `Filter`** (ikon filter + badge jika filter aktif) → pause & buka drawer/popover filter dashboard aktif
    - `Fullscreen Toggle`
    - `Exit` (stop & pulihkan layout normal)
- **Keyboard & Deteksi Interaksi Manual:**
  - `Space`: Pause / Resume.
  - `ArrowRight` / `ArrowLeft`: Scene berikutnya / sebelumnya.
  - `Shift + ArrowRight` / `Shift + ArrowLeft`: Dashboard berikutnya / sebelumnya.
  - `F`: Buka/tutup panel trigger Filter (otomatis pause).
  - `Esc`: Keluar fullscreen → masuk status **Paused** (toolbar tetap muncul agar operator bisa pilih **Resume** atau **Exit**, mencegah keluar presentasi tak sengaja saat rapat).
  - **Auto-Pause Aman:** Hanya mendengarkan `wheel`, `touchstart`, dan `pointerdown` di luar toolbar — **tidak** mendengarkan event `scroll` agar smooth scroll programatik controller tidak memicu auto-pause palsu.

---

## 5. Flow & Scene Map Lengkap Semua Dashboard

> Durasi tiap scene di bawah adalah **proporsi default** untuk durasi nominal dashboard. Jika operator mengubah durasi dashboard di Setup Modal (mis. dari 10 menit ke 5 menit), durasi tiap scene **diskalakan secara proporsional** dengan batas minimum baca 15 detik/scene.

### 5.1 Production — `/production` (Default: 10 menit / 600 detik)

| Scene | Anchor ID | Komponen Aktual | Perilaku / Motion Khusus | Durasi |
|---|---|---|---|---:|
| **P1** | `prod-kpi` | `HeaderGlobal` + `MetricCardGrid` (5 KPI) + `ProductionDataStream` | Fokus overview KPI & ticker stream | 60 dtk |
| **P2** | `prod-trend` | `ProductionTrendChart` + Aside Sorotan Analisis | Fokus penuh tren bulanan & 3 sorotan analisis | 105 dtk |
| **P3** | `prod-estate-rkap` | `ProductionByEstateChart` + `ProductionActualVsRKAPChart` | Tampilkan perbandingan Kebun (default) → jeda → toggle singkat level `Afdeling` jika data tersedia, lalu kembalikan ke `Kebun` | 145 dtk |
| **P4** | `prod-planting-year` | `ProductionByPlantingYearChart` | Fokus mode `Produksi (vs RKAP)` (85 dtk) → switch ke mode `Produktivitas` (60 dtk) → kembalikan | 145 dtk |
| **P5** | `prod-table` | `ProductionTable` | Fokus tabel operasional detail (halaman 1; sorot 3 baris teratas secara halus) | 145 dtk |

---

### 5.2 Rainfall / Curah Hujan — `/production/curah-hujan` (Default: 10 menit / 600 detik)

| Scene | Anchor ID | Komponen Aktual | Perilaku / Motion Khusus | Durasi |
|---|---|---|---|---:|
| **R1** | `rain-kpi` | `HeaderGlobal` + `MetricCardGrid` (5 KPI) + `RainfallAlertStream` | Fokus ringkasan curah hujan, tipe iklim & alert ekstrem | 60 dtk |
| **R2** | `rain-hero` | `RainfallMonthlyTrendChart` + `RainfallAnalysisHighlightCard` | Fokus Hero Row (8/4 split) tren CH/HH & polar/peak highlight | 110 dtk |
| **R3** | `rain-climate-quadrant` | `RainfallClimateDonutCard` + `RainfallIntensityQuadrantChart` | Fokus Analytical Pair (50/50): komposisi iklim + kuadran intensitas (tanpa mengubah posisi bubble/filter) | 115 dtk |
| **R4** | `rain-ranking` | `RainfallEstateRankingChart` | Fokus peringkat curah hujan antar kebun | 95 dtk |
| **R5** | `rain-matrix-overview` | `RainfallMonthlyMatrix` (tampilan matriks penuh) | Fokus heatmap matriks bulanan semua kebun | 80 dtk |
| **R6** | `rain-matrix-drawer` | `RainfallMonthlyMatrix` → **`RainfallInlineDailyDrawer`** | **Top-3 Auto-Showcase Motion**: buka otomatis inline drawer harian untuk **3 baris kebun teratas yang memiliki data** (skip `unreported`) secara berurutan (~40 dtk/baris, total 140 dtk termasuk transisi & tutup bersih) | 140 dtk |

---

### 5.3 Finance — `/finance` (Default: 15 menit / 900 detik — 3 Section × 5 menit)

#### Section 1: Summary (`activeSection = 'summary'`) — 5 menit (300 detik)
| Scene | Anchor ID | Komponen Aktual | Perilaku / Motion Khusus | Durasi |
|---|---|---|---|---:|
| **FS1** | `fin-sum-kpi-monthly` | `MetricCardGrid` (4 KPI Summary) + `FncSummaryMonthlyPerformance` | Fokus KPI Summary + performa bulanan & strip marquee | 90 dtk |
| **FS2** | `fin-sum-pie` | `FncSummaryMultiSeriesPieChart` | Fokus kontribusi komoditas & kebun (multi-series pie/sunburst) | 70 dtk |
| **FS3** | `fin-sum-ratio` | `FncSummaryFinancialRatio` | Fokus gauge rasio finansial | 70 dtk |
| **FS4** | `fin-sum-dominance` | `FncSummaryCostDominance` | Fokus struktur dominasi biaya | 70 dtk |

#### Section 2: Cash Cost (`activeSection = 'cash-cost'`) — 5 menit (300 detik)
| Scene | Anchor ID | Komponen Aktual | Perilaku / Motion Khusus | Durasi |
|---|---|---|---|---:|
| **FC1** | `fin-cc-kpi-comp` | `MetricCardGrid` (4 KPI Cash Cost) + `FncCCCompositionChart` | Switch ke `cash-cost`, tunggu `nextTick` + render chart → fokus KPI & komposisi Cash Cost | 70 dtk |
| **FC2** | `fin-cc-variance` | `FncCCVarianceChart` | Fokus variance Cash Cost REAL vs RKAP | 65 dtk |
| **FC3** | `fin-cc-estate` | `FncCCEstateBreakdown` (inline detail per kebun) | **Top-3 Auto-Showcase Motion**: buka otomatis `expandedEstate` untuk **3 baris kebun teratas** secara berurutan (~30 dtk/baris + orientasi) agar Ringkasan Biaya & Komposisi HPP terlihat jelas | 100 dtk |
| **FC4** | `fin-cc-detail-table` | `FncCCDetailTable` | Rotasi otomatis 3 tab LM 13: `Biaya Tanaman` (25 dtk) → `Biaya Pengolahan` (20 dtk) → `Penyusutan & Rekap` (20 dtk) | 65 dtk |

#### Section 3: Profit & Loss (`activeSection = 'profit-loss'`) — 5 menit (300 detik)
*(Catatan: menggunakan data EVA efektif Januari–Juli 2026 sesuai banner resmi komponen.)*

| Scene | Anchor ID | Komponen Aktual | Perilaku / Motion Khusus | Durasi |
|---|---|---|---|---:|
| **FP1** | `fin-pl-kpi-comp` | Banner Jan–Jul 2026 + `MetricCardGrid` (4 KPI P&L) + `FncProfitComparison` | Switch ke `profit-loss`, tunggu render → fokus KPI P&L & perbandingan bulanan + gauge | 65 dtk |
| **FP2** | `fin-pl-waterfall` | `FncProfitWaterfall` | Fokus jembatan/waterfall Laba Rugi REAL vs RKAP | 55 dtk |
| **FP3** | `fin-pl-expense` | `FncProfitExpenseStructure` | Fokus struktur beban operasional | 45 dtk |
| **FP4** | `fin-pl-matrix` | `FncProfitProfitabilityMatrix` (inline trend chart per kebun-komoditas) | **Top-3 Auto-Showcase Motion**: pilih otomatis `selectedId` untuk **3 baris kebun-komoditas teratas** secara berurutan (~22 dtk/baris) agar grafik bar tren Laba Kotor YTD terlihat | 70 dtk |
| **FP5** | `fin-pl-statement` | `FncProfitStatementTable` (hierarki parent-child akun) | **Top-3 Auto-Showcase Motion**: buka otomatis `expanded` untuk **3 akun parent teratas** secara bertahap/berurutan agar rincian sub-akun Laba Rugi terbaca jelas | 65 dtk |

---

### 5.4 Investment On-Farm — `/investment/on-farm` (Default: 10 menit / 600 detik)

#### Section 1: Ringkasan Eksekutif (`activeSection = '1'`, `v-show`) — 360 detik (6 menit)
| Scene | Anchor ID | Komponen Aktual | Perilaku / Motion Khusus | Durasi |
|---|---|---|---|---:|
| **O1** | `onfarm-s1-kpi-lead` | `MetricCardGrid` (5 KPI On-Farm) + `OnFarmMonthlyLeadBarChart` | Fokus KPI eksekutif + rekapitulasi RKAP vs SAP bulanan | 85 dtk |
| **O2** | `onfarm-s1-scurve` | `OnFarmScurveChart` + `OnFarmMonthlyAbsorptionChart` | Fokus baris 2-kolom Kurva S Kumulatif & Serapan per Bulan | 95 dtk |
| **O3** | `onfarm-s1-estate` | `OnFarmEstateBarChart` | Fokus komparasi realisasi SAP vs RKAP antar kebun | 80 dtk |
| **O4** | `onfarm-s1-commodity` | `OnFarmCommodityAnalyticsCard` (donut + inline drawer) | **Top-3 Auto-Showcase Motion**: buka otomatis `expandedItem` untuk **3 baris komoditas teratas** secara berurutan (~28 dtk/baris + orientasi) agar detail serapan & deviasi tampil | 100 dtk |

#### Section 2: Eksplorasi Proyek & Aktivitas (`activeSection = '2'`, `v-show`) — 240 detik (4 menit)
| Scene | Anchor ID | Komponen Aktual | Perilaku / Motion Khusus | Durasi |
|---|---|---|---|---:|
| **O5** | `onfarm-s2-activity-projects` | `OnFarmReconciliationBanner` + `OnFarmActivitySection` → **`OnFarmProjectDrawer`** | Switch `activeSection = '2'` (tanpa remount) → tampilkan aktivitas terbesar & tabel proyek WBS → **Top-3 Auto-Showcase Motion**: buka otomatis `expandedProject` (inline `OnFarmProjectDrawer`) untuk **3 proyek WBS teratas** secara berurutan (~40 dtk/proyek + orientasi) | 145 dtk |
| **O6** | `onfarm-s2-ledger` | `#section2-transaction-ledger` (`isGlobalLedgerOpen` + `OnFarmTransactionTable`) | **Auto-Expand Ledger + Top-3 Row Showcase**: buka otomatis panel `Jurnal Mutasi Transaksi SAP Global` (`isGlobalLedgerOpen = true`), scroll halus ke tabel, sorot berurutan **3 baris mutasi teratas** (highlight halus + jeda baca per baris), lalu tutup kembali saat keluar scene/exit | 95 dtk |

---

### 5.5 Lead Measure Karet — `/production/lead-measure-karet` (Opsional, Default: 5 menit / 300 detik)

| Scene | Anchor ID | Komponen Aktual | Perilaku / Motion Khusus | Durasi |
|---|---|---|---|---:|
| **L1** | `lm-trend` | `HeaderGlobal` + `LeadMeasureTrendChart` (4-series + metric cards) | Fokus tren gabungan 4 metrik Lead Measure Karet | 110 dtk |
| **L2** | `lm-notes` | `LeadMeasureObservationNotes` | Fokus catatan observasi lapangan periode aktif (read-only view saat TV Mode) | 60 dtk |
| **L3** | `lm-estate-view` | Scope Regional: `LeadMeasureEstateBarChart` + `LeadMeasureDetailTable` · Scope 1 Kebun: `LeadMeasureEstateDetailSection` | Fokus komparasi antar kebun & tabel rincian (sorot 3 kebun teratas secara halus) atau detail kinerja kebun terpilih | 130 dtk |

---

### 5.6 Spesifikasi Motion Khusus: Sequential Top-3 Inline Detail Showcase

Aturan baku agar motion pembukaan otomatis 3 baris teratas terasa halus, profesional (eksekutif), dan tidak merusak interaksi normal:

1. **Seleksi baris:** Ambil maksimum `3` baris teratas dari daftar yang sedang tampil di halaman 1 (filter out baris kosong/unreported yang memang tidak punya detail). Jika data < 3 baris, putar sesuai jumlah baris yang ada; jika 0 baris, lewati sub-motion dengan aman.
2. **Ritme motion (sub-step dalam budget durasi scene):**
   - **Orientasi (15% durasi scene):** Tampilkan tabel/kartu dalam keadaan tertutup agar audiens melihat struktur ringkas dulu.
   - **Showcase Baris #1 → #2 → #3 (masing-masing ~25–28% durasi scene):**
     - Buka baris `#i` melalui state resmi komponen (prop/expose/event, bukan klik DOM liar).
     - Tunggu `nextTick` + 1 animation frame agar inline drawer (dan ECharts di dalamnya jika ada) selesai render & `autoresize`.
     - Lakukan smooth scroll minimal (`block: 'nearest'` atau fokus ke baris terbuka) bila drawer keluar batas viewport bawah.
     - Beri indikator fokus lembut (mis. subtle ring / progress pill kecil `Detail 1/3`, `2/3`, `3/3` di toolbar).
   - **Penutupan bersih:** Saat pindah ke scene berikut, atau saat `cleanup()` / `exit()`, kembalikan state expanded/drawer/ledger ke tertutup (`null` / `false`).
3. **Interupsi & Reduced Motion:**
   - Saat `paused` atau user klik manual, sub-timer showcase berhenti tepat di baris yang sedang terbuka (tidak menutup paksa apa yang sedang dibaca user!).
   - Menghormati `prefers-reduced-motion: reduce` (transisi instan tanpa animasi gerak berlebih).
   - Dapat dimatikan global melalui toggle `Buka Otomatis Top-3 Detail & Jurnal` di Setup Modal.

---

## 6. Architecture Plan

### 6.1 Diagram Arsitektur

```text
AppShell.vue (Persistent Fullscreen Host + TV Mode Layout Hook)
  ├── AppSidebar.vue        (hidden saat presentation active)
  ├── AppHeader.vue         (hidden saat presentation active · 1 tombol SwitchCameraIcon di samping gear)
  ├── <NuxtPage />          (4+1 halaman DFARM asli, tanpa duplikasi chart/API)
  │     └── mendaftarkan PageBridge tipis:
  │           • status: 'loading' | 'ready' | 'error' | 'empty'
  │           • setSection?(sectionId)
  │           • runShowcaseStep?(sceneId, stepIndex | null)
  │           • filterBridge: { getFilters, applyFilters, openInlineFilter }
  ├── PresentationSetupModal.vue   (Playlist, Durasi, Section Pengaturan Filter per Dashboard)
  └── PresentationToolbar.vue      (Floating Controls, Progress, Trigger Filter Button, Error/Skip Banner)
            │
            ▼
  usePresentationMode.ts (Singleton Client Controller via appScopedStore / useState)
    ├── Playlist & Filter Presets (persisted preferensi UI di localStorage)
    ├── FSM: idle → preparing → playing ↔ paused → transitioning → error-skip → stopped
    ├── Monotonic Clock (performance.now / Date.now delta, single RAF/interval, generation guard)
    ├── Fullscreen (VueUse useFullscreen) & Optional Wake Lock
    └── Scene Registry (app/utils/presentationScenes.ts)
```

### 6.2 Rencana File yang Akan Dibuat / Disentuh (Saat Implementasi Diperintahkan)

**File baru (ramping, tanpa over-engineering):**
- `app/utils/presentationScenes.ts` — definisi playlist default, scene map semua 5 dashboard, proporsi durasi, metadata filter & showcase step.
- `app/composables/usePresentationMode.ts` — singleton controller (FSM, monotonic timer, generation guard, fullscreen, auto-pause detector, page bridge registry, filter preset bridge, top-3 showcase scheduler).
- `app/components/presentation/PresentationSetupModal.vue` — modal pengaturan playlist, urutan, durasi, dan section khusus filter per dashboard.
- `app/components/presentation/PresentationToolbar.vue` — floating TV toolbar + trigger filter button + quick filter drawer + error/skip status overlay.
- `tests/presentationMode.test.ts` — unit test FSM, monotonic clock, scaling durasi, top-3 showcase step, error skip + all-fail backoff, dan filter preset isolation.

**Hook minimal pada file existing:**
- `app/components/layout/AppHeader.vue` — tambah 1 tombol ikon `SwitchCameraIcon` di sebelah kiri tombol Pengaturan (gear).
- `app/components/layout/AppShell.vue` — pasang ref fullscreen host, sembunyikan `AppSidebar`/`AppHeader` saat aktif, mount `PresentationSetupModal` & `PresentationToolbar`, tambah kelas `presentation-active`.
- `app/composables/useDashboardEntranceAnimation.ts` — skip tween GSAP ketika Presentation Mode aktif agar scroll anchor akurat.
- 5 halaman dashboard (`production`, `curah-hujan`, `finance`, `investment/on-farm`, `lead-measure-karet`) — tambahkan:
  - atribut `data-presentation-scene="..."` pada blok visual,
  - toggle visibilitas `FilterGlobal` / `LeadMeasureFilterBar` saat TV mode (tampil jika tombol trigger Filter ditekan),
  - registrasi `PageBridge` tipis (readiness, `setSection`, sinkronisasi filter preset, dan trigger top-3 showcase ke komponen anak via `defineExpose` / props).
- Komponen dengan inline drawer/collapse (`RainfallMonthlyMatrix`, `FncCCEstateBreakdown`, `FncCCDetailTable`, `FncProfitProfitabilityMatrix`, `FncProfitStatementTable`, `OnFarmCommodityAnalyticsCard`, `OnFarmActivitySection`) — ekspos method kecil `setPresentationRow(index: number | null)` / `setPresentationTab(...)` tanpa mengubah interaksi normal pengguna.

**Tidak disentuh sama sekali:** `server/**`, `shared/**`, rumus kalkulasi KPI, `useDataSource`, dan Google Sheets ingestion.

### 6.3 State Machine, Clock & Guard

- **States:** `idle` → `preparing` → `playing` ↔ `paused` → `transitioning` → `error-skip` → `stopped`.
- **Monotonic Clock:** Hitung elapsed dari delta `performance.now()` (bukan decrement counter mentah). Saat `paused` atau `document.hidden === true`, simpan sisa waktu dan hentikan akumulasi (tidak lompat scene saat tab kembali aktif).
- **Generation Guard:** Setiap perpindahan dashboard/scene menaikkan `runToken`. Semua `await` (route navigation, `nextTick`, showcase sub-step, error countdown) membatalkan diri jika `runToken` sudah berubah.
- **Single Scheduler:** Maksimal 1 interval/tick aktif di seluruh aplikasi; dibersihkan tuntas di `stop()` dan `onScopeDispose`.

---

## 7. Integritas Data & Keamanan

- **Read-only terhadap data bisnis:** Presentation Mode tidak menyentuh `useDataSource()`, canonical records, atau rumus KPI.
- **Filter aman & transparan:** Jika operator mengatur filter khusus melalui Setup Playlist atau tombol trigger Filter di toolbar, nilai filter masuk lewat jalur state filter resmi halaman — sehingga KPI, chart, dan badge status tetap 100% akurat sesuai filter yang aktif. Ketika Presentasi dihentikan (`Exit`), filter halaman kembali ke state normal.
- **Jujur terhadap error:** Jika Google Sheets gagal, dilarang fallback ke Development/mock; tampilkan status error jujur.
- **LocalStorage aman:** Hanya menyimpan konfigurasi presentasi (urutan dashboard, durasi, toggle loop/autoplay/showcase, dan filter preset UI). Dilarang menyimpan token, Spreadsheet ID, atau data finansial/produksi.

---

## 8. Kebijakan Error, Loading, Empty & Recovery

- **Preparing / Loading:** Countdown scene **tidak berjalan** selama halaman masih `loading`. Tampilkan indikator loading jujur di halaman & toolbar.
- **Loading timeout (> 25 detik) atau Error Google Sheets:**
  - Masuk state `error-skip`: tampilkan banner diagnostik aman (non-stacktrace) dengan countdown **15 detik** serta tombol `Coba Lagi` dan `Lewati Sekarang`.
  - Setelah 15 detik, lompat otomatis ke dashboard berikutnya dalam playlist.
- **Kegagalan beruntun seluruh playlist (all-fail backoff):**
  - Jika **semua dashboard aktif gagal dalam 1 siklus penuh** (mis. jaringan kantor putus), jangan melakukan looping cepat tiap 15 detik yang membanjiri API (`AGENTS.md` §15).
  - Tampilkan layar status dengan **backoff 3 menit** sebelum mencoba siklus ulang otomatis, disertai tombol manual `Coba Lagi Sekarang` dan `Keluar`.
- **Empty state (filter menghasilkan 0 data):** Tampilkan empty state jujur selama dwell singkat (±20 detik) lalu lanjut ke scene/dashboard berikutnya tanpa mengubah angka menjadi 0 palsu.

---

## 9. Rencana Milestone Implementasi

| Milestone | Fokus | Deliverable Utama |
|---|---|---|
| **P0 — Spec Freeze** *(Selesai)* | Audit codebase & kunci semua keputusan | Dokumen `docs/tasks/presentation-mode.md` v1.1 disetujui |
| **P1 — Core Engine + Pilot On-Farm** | Validasi arsitektur pada kasus tersulit | `usePresentationMode`, `AppHeader` (`SwitchCameraIcon`), `AppShell` fullscreen/TV mode, `PresentationSetupModal` (termasuk section filter), `PresentationToolbar` (termasuk tombol trigger Filter), integrasi penuh On-Farm (Section 1 & 2 + Top-3 showcase `Commodity`, `ProjectDrawer`, dan `Global Ledger`) |
| **P2 — Full Multi-Dashboard Playlist** | Aktifkan seluruh dashboard | Integrasi Production (10m), Rainfall (10m + Top-3 `InlineDailyDrawer`), Finance (15m: Summary 5m + Cash Cost 5m + Profit & Loss 5m + Top-3 showcase di `EstateBreakdown`, `ProfitabilityMatrix`, `StatementTable`), dan Lead Measure Karet (5m opsional); total siklus default 45 menit + loop |
| **P3 — QA, Soak Test & Polish** | Stabilitas TV 16:9 & keandalan | Unit test FSM/clock/backoff, uji 2+ siklus penuh (90+ menit simulasi) tanpa memory leak/timer ganda, uji 1920×1080 & 1366×768, uji error Google Sheets & manual pause/filter trigger |

---

## 10. Definition of Done (Acceptance Criteria)

- [ ] Tombol ikon `SwitchCameraIcon` tampil di `AppHeader` tepat di samping tombol Pengaturan (gear) dan membuka `PresentationSetupModal`.
- [ ] Default playlist berjalan berurutan: Production (10 mnt) → Rainfall (10 mnt) → Finance (15 mnt: Summary 5m, Cash Cost 5m, Profit & Loss 5m) → On-Farm (10 mnt) → Loop kembali ke Production (total nominal 45 menit); Lead Measure Karet (5 mnt) tersedia sebagai opsi aktif di playlist.
- [ ] `FilterGlobal` / `LeadMeasureFilterBar` disembunyikan otomatis saat TV Mode, dapat dikonfigurasi dari section filter di Setup Playlist, dan dapat dipicu kapan saja lewat tombol trigger **Filter** di toolbar (otomatis pause).
- [ ] Seluruh panel detail/inline drawer/jurnal mutasi yang ditargetkan (`RainfallMonthlyMatrix`, `FncCCEstateBreakdown`, `FncProfitProfitabilityMatrix`, `FncProfitStatementTable`, `OnFarmCommodityAnalyticsCard`, `OnFarmActivitySection`, `#section2-transaction-ledger`) menjalankan motion otomatis membuka 3 baris teratas secara halus dan menutup bersih saat pindah/exit.
- [ ] Pause/Resume, Prev/Next, Keyboard shortcuts, auto-pause interaksi manual (tanpa false trigger dari smooth scroll), dan Exit bekerja akurat.
- [ ] Error Google Sheets ditampilkan jujur dengan kebijakan skip 15 detik + backoff 3 menit jika seluruh playlist gagal, tanpa fallback mock diam-diam.
- [ ] Tidak ada perubahan backend/API/rumus KPI, tidak ada dependency baru, dan tidak ada timer/listener ganda setelah looping berulang.
- [ ] Semua halaman kembali bersih ke tampilan normal ketika presentasi dihentikan.
