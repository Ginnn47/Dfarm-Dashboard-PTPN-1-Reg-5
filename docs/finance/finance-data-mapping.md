# DFARM Finance Data Mapping Analysis (F0 Discovery)

## 1. Candidate Source-to-Canonical Metric Mapping

This document specifies the exact mapping between raw source cells in **LM13** and **EVA Laba Rugi** to the proposed **Finance Canonical Data Contract**.

### 1.1 Metric Mapping Matrix

| No | Canonical Field Name | Business Meaning | Primary Source | Source Identifier / Coordinate | Units in Source | Canonical Storage Unit | Transformation Rule |
|----|----------------------|------------------|----------------|--------------------------------|-----------------|------------------------|---------------------|
| 1  | `dryProductionKg` | Produksi Kering | LM 13 | Row 6 (Jan) / Row 4+m*40+2 | Kilogram (Kg) | Kilogram (Kg) | Direct numeric parse |
| 2  | `netSales` | Penjualan Bersih | EVA | Item Code `AA` (Row 8) | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `val * 1000` |
| 3  | `cogs` / `hppTotal` | Beban Pokok Penjualan | EVA | Item Code `BB` (Row 9) | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | Stored negative in source; take `Math.abs(val) * 1000` |
| 4  | `grossProfit` | Laba Kotor | EVA | Header `LABA KOTOR` (Row 10) | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `netSales - cogs` (`val * 1000`) |
| 5  | `sellingExpense` | Beban Pemasaran & Penjualan | EVA | Item Code `CC` (Row 11) | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `Math.abs(val) * 1000` |
| 6  | `gaExpense` | Beban Umum & Administrasi | EVA | Item Code `DD` (Row 12) | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `Math.abs(val) * 1000` |
| 7  | `otherOperatingExpense` | Beban Operasi Lainnya | EVA | Item Code `EE` (Row 13) | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `Math.abs(val) * 1000` |
| 8  | `operatingProfit` | Laba Operasi | EVA | Header `LABA OPERASI` (Row 14) | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `val * 1000` |
| 9  | `depreciationExpense`| Beban Penyusutan & Amortisasi | EVA / LM13 | EVA Item `HH` / LM13 Row 28 | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `Math.abs(val) * 1000` |
| 10 | `ebitda` | EBITDA | EVA | Header `EBITDA` (Row 19) | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `operatingProfit + depreciationExpense` |
| 11 | `profitBeforeTax` | Laba Sebelum Pajak / PPh | EVA | Header `LABA SEBELUM PPh` (Row 17) | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `val * 1000` |
| 12 | `cashCostTotal` | Total Beban Tunai (Tanaman+Pabrik)| LM 13 | Row 16 + Row 25 | Ribuan Rp (Rp. 000) | IDR Full (Rupiah) | `(valTanaman + valPabrik) * 1000` |
| 13 | `cashCostPerKg` | Cash Cost per Satuan | LM 13 | Row 40 (Jan) / Row 4+m*40+36 | Rupiah per Kg (Rp/Kg) | Rp / Kg | Direct numeric parse |
| 14 | `hppPerKg` | HPP Termasuk Penyusutan per Kg | LM 13 | Row 41 (Jan) / Row 4+m*40+37 | Rupiah per Kg (Rp/Kg) | Rp / Kg | Direct numeric parse |
| 15 | `targetRkap` | Target Anggaran RKAP | Both | Column `RKAP` (LM13 Col D/G.. / EVA Col E/I..) | Source Units | Canonical Units | Mapped per metric |
| 16 | `variance` | Selisih (Real - RKAP) | Both | Column `∆` in EVA / Computed in LM13 | Source Units | Canonical Units | `realValue - rkapValue` |
| 17 | `achievementPercent` | Persentase Capaian | Both | Column `%` | Persen (%) | Persen (%) | `(real / rkap) * 100` |

---

## 2. Join Keys and Data Granularity

### 2.1 The Canonical Grain
Each financial analytical record represents:
$$\text{Grain} = (\text{ReportingYear}, \text{PeriodMonth}, \text{CommodityId}, \text{EstateCode})$$

Where:
- `ReportingYear`: 2026 (number)
- `PeriodMonth`: 1 to 12 (number)
- `CommodityId`: Canonical slug: `'karet' | 'teh' | 'kopi-robusta' | 'kopi-arabika' | 'kakao-edel' | 'kakao-bulk' | 'aneka-kayu'`
- `EstateCode`: Canonical 4-character SAP Cost Center (e.g. `'7K01'`) or normalized name code (e.g. `'PSW'`), plus special consolidated sentinel `'REGIONAL_5'`.

### 2.2 Estate Code Mapping Dictionary (Regional 5)

| SAP Code | Short Code | Full Estate Name (Sumber) | Commodity Produced | Primary LM13 Col | Primary EVA Col |
|----------|------------|---------------------------|--------------------|------------------|-----------------|
| `7K01`   | `PSW`      | Pasewaran                 | Karet, Kopi Robusta| Col C            | Col D           |
| `7K03`   | `SGL`      | Sungai Lembu              | Karet              | Col F            | Col H           |
| `7K04`   | `SBJ`      | Sumber Jambe              | Karet              | Col I            | Col L           |
| `7K05`   | `KLK`      | Kalikempit                | Karet              | Col L            | Col P           |
| `7K09`   | `KDL`      | Kendeng Lembu             | Karet, Kakao       | Col O            | Col T           |
| `7K11`   | `MLS`      | Malangsari                | Karet, Kopi Robusta| Col R            | Col X           |
| `7K17`   | `SIL`      | Silosanen                 | Karet, Kopi Robusta| Col U            | Col AB          |
| `7K19`   | `GLT`      | Glantangan                | Karet              | Col X            | Col AF          |
| `7K20`   | `KLN`      | Kalisanen                 | Karet              | Col AA           | Col AJ          |
| `7K24`   | `BJS`      | Banjarsari                | Karet, Kopi Robusta| Col AD           | Col AN          |
| `7K25`   | `ZLD`      | Zeelandia                 | Karet              | Col AG           | Col AR          |
| `7K26`   | `GGB`      | Gunung Gambir             | Karet, Teh         | Col AJ           | Col AV          |
| `7K28`   | `PCS`      | Pancursari                | Karet              | Col AM           | Col AZ          |
| `7K33`   | `NPW`      | Ngrangkah Pawon           | Karet              | Col AP           | Col BD          |
| `7K34`   | `TRT`      | Tretes                    | Karet              | Col AS           | Col BH          |
| `7K27`   | `KTW`      | Kertowono                 | Teh, Kopi Arabika  | LM 13 TEH: Col C | EVA TEH: Col H  |
| `7K32`   | `WNS`      | Wonosari                  | Teh                | LM 13 TEH: Col F | EVA TEH: Col L  |
| `7K12`   | `GTR`      | Gunung Gumitir            | Kopi Robusta       | LM 13 ROB: Col I | EVA ROB: Col L  |
| `7K15`   | `BLW`      | Blawan                    | Kopi Arabika       | LM 13 ARB: Col F | EVA ARB: Col L  |
| `7K16`   | `PCA`      | Pancur Angkrek            | Kopi Arabika       | LM 13 ARB: Col C | EVA ARB: Col D  |
| `7K31`   | `BTR`      | Bantaran                  | Kopi Robusta, Kakao| LM 13 ROB: Col R | EVA ROB: Col X  |
| `REG5`   | `REG5`     | PTPN I REGIONAL 5         | Konsolidasi Wilayah| LM 13 KRT: Col AV| EVA KARET: Col BL|

---

## 3. High-Risk Mapping Traps & Mitigation Strategies

### Risk 1: Double Counting of Regional Consolidation
- **Risk**: In both LM13 (column `AV` / `CV`) and EVA (column `BL`), the sheet provides a pre-calculated total column labeled `REGIONAL 5` or `PTPN I REGIONAL 5`. If an aggregation function naively does `SUM(allColumns)`, the regional total will be doubled (kebun sum + regional column).
- **Mitigation**: The canonical parser must explicitly separate detail estate records from regional summary records. Use a flag `isRegionalConsolidated: boolean` or store regional figures under a dedicated structure, never in the general estate sum.

### Risk 2: Monthly vs Cumulative Collision
- **Risk**:
  - In **LM13**, monthly figures are in columns `A..AX` and cumulative year-to-date (`sd. Bulan`) figures are in columns `BA..CX`.
  - In **EVA**, the primary sheets (`KARET`, `TEH`, etc.) state `LABA RUGI ... SD [BULAN] 2026`, which means the reported P&L line items are **CUMULATIVE (Year-to-Date)**.
- **Mitigation**:
  - When comparing LM13 Cash Cost per Kg with EVA Laba Kotor, both must use the same period semantics.
  - The API contract must provide both `monthly` and `cumulative` properties on the canonical record:
    ```ts
    netSales: { monthly: number; cumulative: number }
    cashCostPerKg: { monthly: number; cumulative: number }
    ```

### Risk 3: Negative Value Signs in P&L Accounting
- **Risk**: In EVA Sheet `KARET`, Beban Pokok Penjualan (`BB`), Beban Umum (`DD`), and Beban Pemasaran (`CC`) are entered as negative numbers (e.g. `BB = -398,679`) because in accounting statements they are subtracted from Penjualan (`AA`).
- **Mitigation**: In canonical presentation, cost items should be normalized to positive magnitudes (`Math.abs(val)`), while formula aggregations (`grossProfit = netSales - cogs`) are explicitly handled in canonical calculation logic.

### Risk 4: Merged Historical Units
- **Risk**: Notes in `RKAP` sheet state `JTR Sdh digabung KLK` (Jatirono merged into Kalikempit) and `SBT Sdh digabung SIL` (Sumber Tengah merged into Silosanen).
- **Mitigation**: Use canonical estate mapping dictionary that maps legacy unit codes `JTR` -> `7K05 (Kalikempit)` and `SBT` -> `7K17 (Silosanen)` to avoid orphaned transactions.

### Risk 5: Unit Scaling Divergence (Ribuan vs Full Rupiah vs Rp/Kg)
- **Risk**:
  - EVA reports values in **Ribuan Rupiah** (`Rp. 000`).
  - LM13 absolute costs are in **Ribuan Rupiah** (`Rp. 000`).
  - LM13 unit costs are in **Rupiah per Kg** (`Rp/Kg`).
  - Produksi is in **Kilogram** (`Kg`).
- **Mitigation**:
  - Enforce canonical unit consistency: all monetary aggregate values (`netSales`, `cogs`, `operatingProfit`, `cashCostTotal`) are normalized to **Full IDR** (multiply by 1000).
  - Unit rates (`cashCostPerKg`, `hppPerKg`) are maintained as **Rp/Kg**.
