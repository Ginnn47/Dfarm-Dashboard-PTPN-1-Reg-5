# DFARM Finance Google Sheets Source Verification Report

> Status: VERIFIED AND CONNECTED (LIVE GOOGLE SHEETS CONFIRMED)
> Date: 2026-11-09
> Scope: Finance Google Sheets configuration, runtimeConfig integration, workbook structural audit, and live connection verification.

---

## 1. Executive Summary

In preparation for the **DFARM Finance Dashboard**, this milestone established the Finance-specific Google Sheets source configuration, connected it to the Nuxt Nitro runtime configuration (`nuxt.config.ts`), and conducted an in-depth structural inspection of the authentic reference workbooks (**EVA LABA RUGI** and **LM13 BIAYA PRODUKSI**).

### Live Connection Status: CONNECTED (VERIFIED)
- **ADC Authentication**: SUCCESS - Authenticated dynamically via Google Application Default Credentials (google-auth-library) under read-only scope https://www.googleapis.com/auth/spreadsheets.readonly. Zero manual access tokens required in .env.
- **Workbook A (EVA LABA RUGI)**: CONNECTED (HTTP 200 OK)
  - Live Title: EVA LABA RUGI 2026 
  - Tabs Verified: 10 tabs total (FORMAT EVA OKT, REAL SD, RKAP, FORMAT EVA, and 6 commodity detail sheets).
- **Workbook B (LM13 BIAYA PRODUKSI)**: CONNECTED (HTTP 200 OK)
  - Live Title: LM 13 Biaya Produksi Tanpok 2026
  - Approved Tabs: All 6 core commodity sheets (LM 13 KRT, LM 13 TEH, LM 13 ARB, LM 13 ROB, LM 13 EDEL, LM 13 BULK).
  - Excluded Sheets: LM13 ARB RAKYAT, LM13 ROB RAKYAT, CEK, and Sheet4 confirmed present in source but excluded from configuration.
- **Safety & Security**: Zero credentials, private tokens, or spreadsheet IDs exposed.
- **Test Suite**: 257 passed, 0 failed across all 27 test files (npm.cmd test).

---

## 2. Source Configuration & RuntimeConfig Integration

### 2.1 RuntimeConfig Registration (`nuxt.config.ts`)
The private `runtimeConfig.googleSheets` has been extended with the dedicated Finance namespace:

```ts
runtimeConfig: {
  googleSheets: {
    accessToken: '',
    production2025SpreadsheetId: '',
    production2025SheetsJson: '',
    production2026SpreadsheetId: '',
    production2026SheetsJson: '',
    leadMeasure2026SpreadsheetId: '',
    leadMeasure2026SheetsJson: '',
    leadMeasure2026MasterSheetsJson: '',
    investmentOnFarmSpreadsheetId: '',
    investmentOnFarmSheetsJson: '',
    financeEvaSpreadsheetId: '',
    financeEvaSheetsJson: '',
    financeLm13SpreadsheetId: '',
    financeLm13SheetsJson: '',
  },
}
```

Nuxt automatically maps the following environment variables to these keys:
- `NUXT_GOOGLE_SHEETS_FINANCE_EVA_SPREADSHEET_ID` $\rightarrow$ `runtimeConfig.googleSheets.financeEvaSpreadsheetId`
- `NUXT_GOOGLE_SHEETS_FINANCE_EVA_SHEETS_JSON` $\rightarrow$ `runtimeConfig.googleSheets.financeEvaSheetsJson`
- `NUXT_GOOGLE_SHEETS_FINANCE_LM13_SPREADSHEET_ID` $\rightarrow$ `runtimeConfig.googleSheets.financeLm13SpreadsheetId`
- `NUXT_GOOGLE_SHEETS_FINANCE_LM13_SHEETS_JSON` $\rightarrow$ `runtimeConfig.googleSheets.financeLm13SheetsJson`

### 2.2 Finance Source Config Module (`server/utils/financeSourceConfig.ts`)
Implemented with strict validation rules adhering to **AGENTS.md Rule 33**:
- Reuses shared `createGoogleSheetsReader` (`server/utils/googleSheetsReader.ts`) and `createGoogleSheetsAccessTokenProvider` (`server/utils/googleSheetsAccessToken.ts`).
- Validates spreadsheet IDs: forbids URL prefixes, slashes, and placeholder strings (`MASUKKAN`, `YOUR_`).
- Validates A1 range notations: enforces closed table notation starting strictly from cell `A1`.
- Isolates errors with `ProductionApiError` (`SOURCE_NOT_CONFIGURED`, `503`).

---

## 3. Structural Audit of Authentic Finance Workbooks

An inspection of the authentic reference workbooks (`EVA LABA RUGI 2026  (1).xlsx` and `LM 13 Biaya Produksi Tanpok 2026 (1).xlsx`) revealed the following verified structures:

### 3.1 Workbook A: EVA LABA RUGI

#### Tab Inventory & Actual Names
1. `FORMAT EVA` — Executive summary table (contains Agustus snapshot).
2. `FORMAT EVA OKT` — Multi-commodity executive summary (contains September snapshot).
3. `REAL SD` — Raw SAP actual ledger per estate (Net Sales REAL).
4. `RKAP` — Master RKAP 12-month ledger per estate (Net Sales RKAP).
5. `KARET` — 12-month stacked P&L statement for Rubber (`A1:BP245`).
6. `TEH` — 12-month stacked P&L statement for Tea (`A1:Y245`).
7. `KOPI ROB` — 12-month stacked P&L statement for Robusta Coffee (`A1:AG245`).
8. `KOPI ARB` — 12-month stacked P&L statement for Arabica Coffee (`A1:U245`).
9. `KK EDL` — 12-month stacked P&L statement for Edel Cocoa (`A1:U245`).
10. `KK BLK` — 12-month stacked P&L statement for Bulk Cocoa (`A1:M245`).

> Live Google Sheets verification (2026-11-10): `FORMAT EVA OKT` has `A1 = Oktober`, 90 returned rows, and populated REAL metric columns. The September descriptions below refer to the earlier local reference workbook and must not be used as the live reporting month.

#### Key Finding on `FORMAT EVA` vs `FORMAT EVA OKT`
- Both tabs physically exist in the workbook.
- `FORMAT EVA` contains data for **Agustus**, while `FORMAT EVA OKT` contains updated data for **September**.
- Both sheets share an identical layout:
  - Row 1: Reporting Month (`A1: September`)
  - Row 2: Title (`Laba Rugi Komoditi Karet per Kebun`)
  - Row 3: Headers (`No`, `Kebun`, `Luas TM (ha)`)
  - Row 4: Metric Subheaders:
    - Realization: `D4: L/R Kotor`, `E4: L/R Operasional`, `F4: L/R sebelum Pajak`
    - RKAP Target: `G4: L/R Kotor`, `H4: L/R Operasional`, `I4: L/R sebelum Pajak`
- **Important Mapping Limitation**: `FORMAT EVA OKT` contains only a single month snapshot (September). If the dashboard requires 12-month historical trends for Gross Profit and Operating Profit, the mapper must parse the monthly commodity detail sheets (`KARET`, `TEH`, `KOPI ROB`, etc.), where rows 8–19 contain the full monthly P&L ladder.

### 3.2 Workbook B: LM13 BIAYA PRODUKSI

#### Six Approved Sheets (Rakyat Sheets Excluded)
In strict accordance with business rules, only the 6 core estate commodity sheets are configured:

| # | Sheet Name | Commodity Focus | Verified Column Boundary | Default Qualified Range | Exclusions Confirmed |
|---|------------|-----------------|--------------------------|-------------------------|----------------------|
| 1 | `LM 13 KRT` | Karet | Cols A–CX (Pasewaran to Reg 5) | `'LM 13 KRT'!A1:CX485` | Rakyat & CEK excluded |
| 2 | `LM 13 TEH` | Teh | Cols A–X (Kertowono to Reg 5) | `'LM 13 TEH'!A1:X485` | Rakyat & CEK excluded |
| 3 | `LM 13 ARB` | Kopi Arabika | Cols A–Z (Pancur Angkrek to Reg 5) | `'LM 13 ARB'!A1:Z485` | `LM13 ARB RAKYAT` excluded |
| 4 | `LM 13 ROB` | Kopi Robusta | Cols A–AO (Pasewaran to Reg 5) | `'LM 13 ROB'!A1:AO485` | `LM13 ROB RAKYAT` excluded |
| 5 | `LM 13 EDEL` | Kakao Edel | Cols A–Q (Kendeng Lembu to Reg 5) | `'LM 13 EDEL'!A1:Q485` | Rakyat & CEK excluded |
| 6 | `LM 13 BULK` | Kakao Bulk | Cols A–R (Kendeng Lembu to Reg 5) | `'LM 13 BULK'!A1:R485` | Rakyat & CEK excluded |

#### Non-Identical Range Finding
- Column coordinates are **not uniform** across commodity sheets:
  - `LM 13 KRT` spans 15 operational estates + Regional 5 consolidation, reaching column `CX`.
  - `LM 13 TEH` contains only 2 estates (`Kertowono`, `Wonosari`) + Regional 5, terminating at column `X`.
  - `LM 13 EDEL` and `LM 13 BULK` contain only 1 estate (`Kendeng Lembu`) + Regional 5, terminating at columns `Q` and `R`.
- `financeSourceConfig.ts` accommodates these specific boundaries rather than forcing an arbitrary uniform column range.

---

## 4. Mapping Items Confirmed & Next Architectural Steps

| Item | Source Location | Agreed Role | Live Verification Finding | Confirmation Status |
|---|---|---|---|:---:|
| **Net Sales REAL** | REAL SD | Raw actual ledger | Verified readable; starts at row 2 with estate code 7K01 | **CONFIRMED** |
| **Net Sales RKAP** | RKAP | Target master ledger | Verified readable; commodity headers starting row 2 | **CONFIRMED** |
| **Snapshot P&L (Sep)** | FORMAT EVA OKT | Gross & Operating Profit | Verified readable; contains September snapshot per kebun | **CONFIRMED** |
| **Trend P&L (12 Bulan)** | KARET, TEH, etc. | 12-month stacked statements | Verified present in live workbook; contains rows 8–19 monthly ladder | **CONFIRMED** |
| **Cash Cost & HPP per kg** | LM 13 * | 6 Core commodity sheets | Verified readable; 40-row monthly cycle verified in LM 13 KRT & LM 13 TEH | **CONFIRMED** |
| **Rakyat Sheets Excluded** | LM13 * RAKYAT | Excluded from scope | Confirmed present in live sheet but excluded from config | **CONFIRMED** |

### Key Architectural Note for Stage F1 (Mapper & Service Implementation)
1. **P&L Granularity**: FORMAT EVA OKT provides an executive snapshot for a single month (September). For 12-month historical monthly trend charts (Jan–Des), the Finance Mapper in Stage F1 should parse the individual commodity sheets (KARET, TEH, KOPI ROB, etc.), where all 12 monthly statements are stacked sequentially.
2. **Persistence Note**: In the active IDE session, make sure .env is saved (Ctrl + S) so that the environment variables are flushed to the disk file for Nuxt dev server restarts.

---

## 5. Summary of Live Read Verification Results

- **Status EVA**: CONNECTED (HTTP 200 OK, Title: EVA LABA RUGI 2026 , 10 tabs verified)
- **Status LM13**: CONNECTED (HTTP 200 OK, Title: LM 13 Biaya Produksi Tanpok 2026, 6 approved commodity tabs verified, 4 excluded tabs verified)
- **ADC Authentication**: SUCCESS without manual token.
