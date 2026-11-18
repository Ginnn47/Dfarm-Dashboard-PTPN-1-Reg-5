# DFARM Finance Source Inventory Report (F0 Discovery)

## 1. Executive Summary

This inventory documents the discovered and audited source data for the **DFARM Finance** domain (`/finance`). In accordance with **Stage F0: Source Discovery & Data Contract Audit**, this document provides a comprehensive inventory of the financial workbooks, worksheets, coordinates, structures, and business semantics required for read-only integration via Nuxt Nitro.

### Primary Discovered Workbooks
1. **Workbook A: LM13 — Biaya Produksi Tanaman Pokok 2026**
   - **Local File**: `LM 13 Biaya Produksi Tanpok 2026.xlsx`
   - **Domain Focus**: Cash Cost, HPP, Produksi Kering/Basah, Rendemen, Protas, and detailed Cost of Production (Tanaman, Pengolahan, Penyusutan) per estate and commodity.
2. **Workbook B: EVA — Laba Rugi 2026**
   - **Local File**: `EVA LABA RUGI 2026 .xlsx`
   - **Domain Focus**: Income Statement / Profit & Loss (Penjualan Bersih, Beban Pokok Penjualan, Laba Kotor, Beban Operasional, Laba Operasi, EBITDA, Laba sebelum Pajak) per estate, commodity, and regional consolidation.

---

## 2. Workbook A Inventory: LM 13 Biaya Produksi Tanpok 2026

### 2.1 General Characteristics
- **Format**: Microsoft Excel OpenXML Spreadsheet (`.xlsx`)
- **Reporting Year**: 2026
- **Sheet Count**: 10 sheets
- **Data Orientation**: Dual horizontal & vertical grid.
  - **Vertical**: 12 monthly sections (Januari – Desember), each spanning exactly 40 rows.
  - **Horizontal**: Left section (Cols A–AX) represents **Monthly / Per-Bulan** figures. Right section (Cols BA–CX) represents **Cumulative Year-to-Date / s.d. Bulan** figures.
- **Reporting Units**:
  - Areal: Hektar (Ha)
  - Produksi Basah & Kering: Kilogram (Kg)
  - Rendemen: Persentase (%)
  - Protas: Kg / Ha
  - Biaya Produksi: Ribuan Rupiah (Rp. 000)
  - Biaya per Satuan: Rupiah per Kilogram (Rp/Kg)

### 2.2 Worksheet Inventory

| # | Sheet Name | Target XML | Focus Commodity / Role | Columns Range | Max Rows | Active Data Status |
|---|------------|------------|------------------------|---------------|----------|--------------------|
| 1 | `CEK` | `sheet1.xml` | Control & Cross-Check Matrix | A1:I50 | 50 | Internal audit check |
| 2 | `LM 13 KRT` | `sheet2.xml` | Karet (Rubber) | A1:CX485 | 485 | Active (Jan–Sep populated) |
| 3 | `LM 13 TEH` | `sheet3.xml` | Teh (Tea) | A1:CX485 | 485 | Active (Jan–Sep populated) |
| 4 | `LM 13 ARB` | `sheet4.xml` | Kopi Arabika Inti | A1:CX485 | 485 | Active (Jan–Sep populated) |
| 5 | `LM 13 ROB` | `sheet5.xml` | Kopi Robusta Inti | A1:CX485 | 485 | Active (Jan–Sep populated) |
| 6 | `LM 13 EDEL` | `sheet6.xml` | Kakao Edel | A1:CX485 | 485 | Active (Jan–Sep populated) |
| 7 | `LM 13 BULK` | `sheet7.xml` | Kakao Bulk | A1:CX485 | 485 | Active (Jan–Sep populated) |
| 8 | `Sheet4` | `sheet8.xml` | Scratch / Temporary | A1:Z50 | 50 | Non-canonical |
| 9 | `LM13 ARB RAKYAT` | `sheet9.xml` | Kopi Arabika Rakyat | A1:CX485 | 485 | Supplementary |
| 10| `LM13 ROB RAKYAT` | `sheet10.xml`| Kopi Robusta Rakyat | A1:CX485 | 485 | Supplementary |

### 2.3 Row Layout Structure (40 Rows per Month Block)
Using `JAN` (Rows 4–43) as the canonical archetype:
- **Header Rows**:
  - Row 1: Section Labels (`A1`: "BULAN", `B1`: "BEBAN PRODUKSI", `BA1`: "BULAN", `BB1`: "BEBAN PRODUKSI")
  - Row 2: Estate Names (Merged across 3 columns per estate: e.g., `C2:E2`: PASEWARAN)
  - Row 3: Metric Triad Header (`REAL`, `RKAP`, `% thd RKAP`)
- **Operational & Production Volume Rows**:
  - Offset +0 (Row 4): `Areal` (Ha)
  - Offset +1 (Row 5): `Produksi Basah` (Kg)
  - Offset +2 (Row 6): `Produksi Kering` (Kg)
  - Offset +3 (Row 7): `Rendemen` (%)
  - Offset +4 (Row 8): `Protas` (Kg/Ha)
- **Cost Element Rows (Rp. 000)**:
  - Offset +6 (Row 10): `Gaji dan biaya Kary.Staf`
  - Offset +7 (Row 11): `Pemel TM.`
  - Offset +8 (Row 12): `Pemupukan`
  - Offset +9 (Row 13): `Panen`
  - Offset +10 (Row 14): `Angkutan`
  - Offset +11 (Row 15): `Biaya Over Head`
  - Offset +12 (Row 16): `Jumlah Pemel` (Total Biaya Pemeliharaan Tanaman)
  - Offset +14 (Row 18): Section Header `PENGOLAHAN`
  - Offset +15 (Row 19): `Gaji IIIA-IVD pengolahan`
  - Offset +16 (Row 20): `Pengolahan`
  - Offset +17 (Row 21): `Sortasi`
  - Offset +18 (Row 22): `Pengepakan`
  - Offset +19 (Row 23): `Biaya Pemel Mesin dan Bangunan`
  - Offset +20 (Row 24): `Biaya Over Head` (Pabrik)
  - Offset +21 (Row 25): `Jumlah Pengolahan`
  - Offset +22 (Row 26): `ALOKASI & DEPRESIASI TANAMAN`
  - Offset +23 (Row 27): `ALOKASI & DEPRESIASI PABRIK`
  - Offset +24 (Row 28): `Jumlah Penyusutan`
  - Offset +25 (Row 29): `Jumlah Total` (Total Beban Produksi)
- **Unit Cost Rows (Rp/Kg)**:
  - Offset +27 (Row 31): Section Header `BIAYA PRODUKSI PER KILOGRAM ( Rp/Kg )`
  - Offset +28 (Row 32): `- Gaji dan biaya Kary.Staf`
  - Offset +29 (Row 33): `- Pemel TM.`
  - Offset +30 (Row 34): `- Pemupukan`
  - Offset +31 (Row 35): `- Panen`
  - Offset +32 (Row 36): `- Angkutan`
  - Offset +33 (Row 37): `- Biaya Over Head`
  - Offset +34 (Row 38): `- BIAYA TANAMAN`
  - Offset +35 (Row 39): `- BIAYA PENGOLAHAN`
  - Offset +36 (Row 40): `- CASH COST` (= Biaya Tanaman/Kg + Biaya Pengolahan/Kg)
  - Offset +37 (Row 41): `- HPP INCL. PENYUSUTAN` (= Cash Cost + Penyusutan/Kg)

### 2.4 Estate Column Coordinate Mapping in LM 13 KRT
Each unit has 3 columns: `[REAL, RKAP, %]`.
- Pasewaran: `C..E` (Monthly) | `BC..BE` (Cumulative)
- Sungai Lembu: `F..H` | `BF..BH`
- Sumber Jambe: `I..K` | `BI..BK`
- Kalikempit: `L..N` | `BL..BN`
- Kendeng Lembu: `O..Q` | `BO..BQ`
- Malangsari: `R..T` | `BR..BT`
- Silosanen: `U..W` | `BU..BW`
- Glantangan: `X..Z` | `BX..BZ`
- Kalisanen: `AA..AC` | `CA..CC`
- Banjarsari: `AD..AF` | `CD..CF`
- Zeelandia: `AG..AI` | `CG..CI`
- Gunung Gambir: `AJ..AL` | `CJ..CL`
- Pancursari: `AM..AO` | `CM..CO`
- Ngrangkah Pawon: `AP..AR` | `CP..CR`
- Tretes: `AS..AU` | `CS..CU`
- **REGIONAL 5 (Konsolidasi)**: `AV..AX` (Monthly) | `CV..CX` (Cumulative)

---

## 3. Workbook B Inventory: EVA LABA RUGI 2026

### 3.1 General Characteristics
- **Format**: Microsoft Excel OpenXML Spreadsheet (`.xlsx`)
- **Reporting Year**: 2026
- **Sheet Count**: 10 sheets
- **Data Orientation**: Vertically stacked monthly statements (Januari – Desember) per commodity sheet.
  - In `KARET`, month statements are spaced at 20-row intervals (Row 1 = Jan, Row 20 = Feb, Row 40 = Mar, etc.).
- **Reporting Units**:
  - Financial P&L: Ribuan Rupiah (Rp. 000)
  - Area: Hektar (Ha)
  - Productivity / Laba per Ha: Rupiah per Hektar (Rp/Ha)
  - Percentage: Capaian terhadap RKAP (%)

### 3.2 Worksheet Inventory

| # | Sheet Name | Target XML | Focus Commodity / Role | Columns Range | Max Rows | Active Data Status |
|---|------------|------------|------------------------|---------------|----------|--------------------|
| 1 | `FORMAT EVA` | `sheet1.xml` | Executive Template (Agustus) | A1:I30 | 30 | Summary view |
| 2 | `FORMAT EVA OKT` | `sheet2.xml` | Multi-Commodity Summary (Sep) | A1:I95 | 95 | Active September snapshot |
| 3 | `KARET` | `sheet3.xml` | Laba Rugi Karet | A1:BP245 | 245 | Active (Jan–Sep populated) |
| 4 | `TEH` | `sheet4.xml` | Laba Rugi Teh | A1:Y245 | 245 | Active (Jan–Sep populated) |
| 5 | `KOPI ROB` | `sheet5.xml` | Laba Rugi Kopi Robusta | A1:AG245 | 245 | Active (Jan–Sep populated) |
| 6 | `KOPI ARB` | `sheet6.xml` | Laba Rugi Kopi Arabika | A1:U245 | 245 | Active (Jan–Sep populated) |
| 7 | `KK EDL` | `sheet7.xml` | Laba Rugi Kakao Edel | A1:U245 | 245 | Active (Jan–Sep populated) |
| 8 | `KK BLK` | `sheet8.xml` | Laba Rugi Kakao Bulk | A1:M245 | 245 | Active (Jan–Sep populated) |
| 9 | `REAL SD` | `sheet9.xml` | Raw SAP Actual Ledger per Kebun | A1:DL100 | 100 | Transaction source bridge |
| 10| `RKAP` | `sheet10.xml`| Master RKAP 12-Bulan Laba Rugi | A1:EB1100 | 1100 | Target source bridge |

### 3.3 Income Statement Row Hierarchy (Per-Month Block in EVA Commodity Sheets)
Using `KARET` Month 1 (Rows 1–19) as the canonical archetype:
- **Row 1**: Title Banner (e.g. `LABA RUGI KARET SD JANUARI 2026`)
- **Row 2**: Cost Center Abbreviation (e.g. `PSW`, `SGL`, `SBJ`, etc.)
- **Row 3**: Full Estate Name (e.g. `PASEWARAN`, `SUNGAI LEMBU`, etc.)
- **Row 4**: SAP Cost Center Code (e.g. `7K01`, `7K03`, `7K04`, `7K05`, `7K09`, `7K11`, `7K17`, `7K19`, `7K20`, `7K24`, etc.)
- **Row 5**: Metric Quadruple Header (`REAL`, `RKAP`, `∆` (Selisih), `%`)
- **P&L Line Items (Values in Rp. 000)**:
  - Row 8 (`AA`): `Penjualan Bersih` (Net Sales)
  - Row 9 (`BB`): `Beban Pokok Penjualan` (Cost of Goods Sold / HPP) — *Stored as negative value*
  - Row 10: `LABA KOTOR` (Gross Profit) = `AA + BB`
  - Row 11 (`CC`): `Beban Pemasaran dan Penjualan` (Selling Expense)
  - Row 12 (`DD`): `Beban Umum dan Administrasi` (G&A Expense)
  - Row 13 (`EE`): `Beban Operasi Lainnya` (Other Operating Expense)
  - Row 14: `LABA OPERASI` (Operating Profit) = `Laba Kotor - (CC + DD + EE)`
  - Row 15 (`FF`): `Pendapatan Di Luar Usaha` (Non-operating Income)
  - Row 16 (`GG`): `Beban Keuangan` (Financial Expense / Interest)
  - Row 17: `LABA SEBELUM PPh` (Profit Before Tax / EBT)
  - Row 18 (`HH`): `Beban Penyusutan dan Amortisasi` (Depreciation & Amortization)
  - Row 19: `EBITDA` = `Laba Operasi + HH`

### 3.4 Estate Column Coordinate Mapping in EVA KARET
Each unit has 4 columns: `[REAL, RKAP, ∆, %]`.
- Pasewaran (`PSW` / `7K01`): `D..G`
- Sungai Lembu (`SGL` / `7K03`): `H..K`
- Sumber Jambe (`SBJ` / `7K04`): `L..O`
- Kalikempit (`KLK` / `7K05`): `P..S`
- Kendeng Lembu (`KDL` / `7K09`): `T..W`
- Malangsari (`MLS` / `7K11`): `X..AA`
- Silosanen (`SIL` / `7K17`): `AB..AE`
- Glantangan (`GLT` / `7K19`): `AF..AI`
- Kalisanen (`KLN` / `7K20`): `AJ..AM`
- Banjarsari (`BJS` / `7K24`): `AN..AQ`
- Zeelandia (`ZLD` / `7K25`): `AR..AU`
- Gunung Gambir (`GGB` / `7K26`): `AV..AY`
- Pancursari (`PCS` / `7K28`): `AZ..BC`
- Ngrangkah Pawon (`NPW` / `7K33`): `BD..BG`
- Tretes (`TRT` / `7K34`): `BH..BK`
- **PTPN I REGIONAL 5 (Konsolidasi)**: `BL..BO`

---

## 4. Google Sheets Deployment Prerequisites & Gaps

Currently, the Finance source workbooks exist only as **local offline workbooks** in `C:\Users\HP VICTUS\Downloads\`.
In the production `.env` file:
- `NUXT_GOOGLE_SHEETS_FINANCE_SPREADSHEET_ID`: **NOT CONFIGURED**
- `NUXT_GOOGLE_SHEETS_FINANCE_SHEETS_JSON`: **NOT CONFIGURED**

To transition from local discovery to Google Sheets ingestion in Stage F1:
1. Both workbooks must be published or copied into designated Google Drive folders accessible by the PTPN service account or Application Default Credentials (ADC).
2. The server-side environment variables `NUXT_GOOGLE_SHEETS_FINANCE_LM13_SPREADSHEET_ID` and `NUXT_GOOGLE_SHEETS_FINANCE_EVA_SPREADSHEET_ID` must be configured with their corresponding worksheet name ranges.
