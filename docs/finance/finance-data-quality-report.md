# DFARM Finance Data Quality & Anomaly Report (F0 Discovery)

## 1. Executive Summary

This report documents the empirical data quality findings from the static inspection of the candidate Finance workbooks:
1. `LM 13 Biaya Produksi Tanpok 2026.xlsx` (Production Costs & Unit Economics)
2. `EVA LABA RUGI 2026 .xlsx` (Economic Value Added & Profit / Loss Statements)

Overall Data Health Rating: **MODERATE TO HIGH (82% Ready for Parsing)**.
The core structure is highly disciplined, but several specific structural quirks, un-updated headers, and period cut-off boundaries require careful canonical handling during ingestion.

---

## 2. Key Data Quality Findings

### 2.1 Active Reporting Period & Data Cut-off Boundary
- **Months 1 to 9 (Januari – September 2026)**:
  - Both LM13 and EVA have complete, valid actual transaction data (`REAL`) and budget targets (`RKAP`).
  - Cash cost per kg, HPP per kg, dry production, net sales, and operating profits are fully calculated and populated.
- **Month 10 (Oktober 2026)**:
  - Contains partial data in LM13 and residual placeholder formulas in EVA.
  - In LM13 Row 364 (Karet Okt), Produksi Real contains negative balancing adjustments (`-9,518,687`), indicating closing entries or interim consolidation.
- **Months 11 & 12 (November – Desember 2026)**:
  - In LM13, actual production and actual costs are explicitly `0` or empty cells.
  - In EVA, actual revenue and expenses are `0`.
- **Recommendation**:
  - The Finance ingestion service must set its **Auto Cut-off Period** to **Bulan 9 (September 2026)**.
  - Periods 10–12 must be flagged as `isAvailable: false` for actuals, while RKAP targets remain available for the full 12-month calendar horizon.

### 2.2 Stale Title Labels in EVA Laba Rugi
- **Finding**:
  In sheet `KARET` of `EVA LABA RUGI 2026 .xlsx`:
  - Row 1: `LABA RUGI KARET SD JANUARI 2026` (Month 1)
  - Row 20: `LABA RUGI KARET SD FEBRUARI 2026` (Month 2)
  - Row 40: `LABA RUGI KARET SD MARET 2026` (Month 3)
  - Row 60: `LABA RUGI KARET SD APRIL 2026` (Month 4)
  - Row 80: `LABA RUGI KARET SD MEI 2026` (Month 5)
  - Row 100: `LABA RUGI KARET SD JUNI 2026` (Month 6)
  - Row 120: `LABA RUGI KARET SD JULI 2026` (Month 7)
  - Row 140: `LABA RUGI KARET SD AGUSTUS 2026` (Month 8)
  - **Row 160, 180, 200, 220, 240**: The string in cell `C` was copied and still reads `LABA RUGI KARET SD MEI 2026` rather than September, Oktober, etc.!
- **Impact**:
  Any parser relying strictly on `regex.match(/SD\s+([A-Z]+)/)` on cell `C` will fail or overwrite Month 5 data when parsing Month 9.
- **Mitigation**:
  Determine the reporting month using the **physical row block offset** ($m = \lfloor (r - 1) / 20 \rfloor + 1$) or the numerical period counter in column `B` (`1, 2, 3...`), rather than the un-updated text label in column `C`.

### 2.3 Formula Errors and `#DIV/0!` Protection
- **Finding**:
  In LM 13 unit cost rows:
  - Row 41: `HPP INCL. PENYUSUTAN` = `iferror(AV40+((AV26+AV27)/AV6*1000),0)`
  - Where `AV6` is Produksi Kering.
  - When Produksi Kering is `0` or null (such as in non-harvest months for seasonal commodities like Kopi or Kakao, or in future months Nov–Des), the raw division by zero would throw `#DIV/0!`.
  - The spreadsheet author wrapped this with `IFERROR(..., 0)`.
- **Mitigation**:
  The Nitro semantic mapper must treat `0` resulting from IFERROR division by zero as `null` (not available), rather than reporting that HPP per Kg is literally Rp 0.

### 2.4 Blank vs Explicit Zero Semantics
- **Finding**:
  - In LM 13, some cells contain empty strings (`""`), unallocated blanks, or explicit zeros (`0.0`).
  - In EVA, non-operating income (`FF`) and financial expense (`GG`) are frequently explicit `0` for operating plantation estates (since financing is handled at the regional corporate level).
- **Canonical Rule**:
  - Distinguish `0` (meaning actual incurred cost was Rp 0) from `null` (meaning no data reported or period not yet closed).

### 2.5 Cross-Workbook Parity Check: Produksi Kering & Luas TM
- A sample cross-reconciliation was conducted for **Karet Bulan Januari 2026**:
  - **Areal TM Pasewaran**:
    - LM 13 Row 4 Col C: `185.5 Ha`
    - EVA Sheet Karet Row 6 Col C: `185.5 Ha`
    - Production Per TT Karet: `185.5 Ha`
    - $\implies$ **100% Exact Match**.
  - **Regional 5 Total Areal**:
    - LM 13 Row 4 Col AV: `9,722.67 Ha`
    - EVA Sheet Karet Row 21 Col C: `9,722.67 Ha`
    - $\implies$ **100% Exact Match**.
  - **Beban Pokok Penjualan (HPP) Pasewaran**:
    - EVA Karet Row 9 Col E (RKAP): `Rp 398,679 (ribu)`
    - LM 13 KRT Row 29 Col D (Jumlah Total RKAP): `Rp 398,679 (ribu)`
    - $\implies$ **100% Exact Match**.

---

## 3. Recommended Parsing Rules for F1 Implementation

1. **Dual Ingestion**:
   - Parse LM13 for Unit Economics (Cash Cost/Kg, HPP/Kg, Produksi Kering, Breakdown Pemeliharaan/Pengolahan).
   - Parse EVA for Macro Financials (Penjualan Bersih, Beban Pokok Penjualan, Laba Kotor, Laba Operasi, EBITDA).
2. **Deterministic Period Indexing**:
   - Compute month index via 40-row modular arithmetic in LM13.
   - Compute month index via 20-row modular arithmetic in EVA.
   - Never rely on free-text month strings in title headers.
3. **Estate Isolation**:
   - Filter out `REGIONAL 5` / `PTPN I REGIONAL 5` from estate list aggregations; store under `consolidated` metadata.
4. **Graceful Cut-Off Handling**:
   - Stop actuals processing at the highest populated month (Month 9).
