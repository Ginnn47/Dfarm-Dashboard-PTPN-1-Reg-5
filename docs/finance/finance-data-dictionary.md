# DFARM Finance Data Dictionary

> Status: IMPLEMENTED — PHASE 2 BACKEND
> Scope: Canonical domain data dictionary for DFARM Finance (Summary & Cash Cost sections).
> Reference: shared/api/finance.ts, server/utils/financeLm13Mapper.ts, server/utils/financeEvaMapper.ts

---

## 1. Core Commodities (Strictly 6 Core Commodities)

| Commodity Key | Display Name | LM13 Sheet Name | Unit | Exclusions |
|---------------|--------------|-----------------|------|------------|
| `karet` | Karet (Rubber) | `LM 13 KRT` | Kg | Rakyat sheets excluded |
| `teh` | Teh (Tea) | `LM 13 TEH` | Kg | Rakyat sheets excluded |
| `arabika` | Kopi Arabika | `LM 13 ARB` | Kg | `LM13 ARB RAKYAT` strictly excluded |
| `robusta` | Kopi Robusta | `LM 13 ROB` | Kg | `LM13 ROB RAKYAT` strictly excluded |
| `edelweis` | Kakao Edelweis | `LM 13 EDEL` | Kg | Rakyat & CEK excluded |
| `bulk` | Kakao Bulk | `LM 13 BULK` | Kg | Rakyat & CEK excluded |

---

## 2. Canonical Metrics & Invariants

### 2.1 Summary KPIs

| Canonical Metric | Business Meaning | Source Location | Storage Unit | Transformation / Formula |
|---|---|---|---|---|
| `netSales` | Penjualan Bersih | EVA: `REAL SD` (Col F:Q) / `RKAP` (Col G:R) | Full IDR | Source Ribuan Rp * 1000 |
| `grossProfit` | Laba Kotor | EVA: `FORMAT EVA OKT` Col D (Real) & Col G (RKAP) | Full IDR | Source Rp Juta * 1,000,000 |
| `operatingProfit` | Laba Operasi | EVA: `FORMAT EVA OKT` Col E (Real) & Col H (RKAP) | Full IDR | Source Rp Juta * 1,000,000 |
| `profitBeforeTax` | Laba Sebelum PPh | EVA: `FORMAT EVA OKT` Col F (Real) & Col I (RKAP) | Full IDR | Source Rp Juta * 1,000,000 |
| `cashCostTotal` | Total Beban Kas Tunai | LM13: Row 16 + Row 25 | Full IDR | `(valPlant + valProc) * 1000` |
| `hppTotal` | Total Beban Pokok (HPP) | LM13: Row 29 (Row 16 + 25 + 28) | Full IDR | `valTotal * 1000` |
| `dryProductionKg` | Produksi Kering | LM13: Row 6 | Kg | Direct numeric parse |
| `cashCostPerKg` | Cash Cost per Satuan | LM13: Computed / Row 40 | Rp / Kg | $\frac{\sum \text{Eligible Cash Cost}}{\sum \text{Eligible Dry Production}}$ |
| `hppPerKg` | HPP per Satuan | LM13: Computed / Row 41 | Rp / Kg | $\frac{\sum \text{Eligible HPP}}{\sum \text{Eligible Dry Production}}$ |

### 2.2 Hierarchical Cost Breakdown (LM13 Biaya Produksi)

```text
Total Production Cost (HPP) = Cash Cost + Depreciation Cost
+-- Cash Cost = Plant Cost + Processing Cost
¦   +-- Plant Cost (Jumlah Pemel, Row 16)
¦   ¦   +-- Gaji dan biaya Karyawan Staf (Row 10)
¦   ¦   +-- Pemeliharaan TM (Row 11)
¦   ¦   +-- Pemupukan (Row 12)
¦   ¦   +-- Panen (Row 13)
¦   ¦   +-- Angkutan (Row 14)
¦   ¦   +-- Biaya Over Head Tanaman (Row 15)
¦   +-- Processing Cost (Jumlah Pengolahan, Row 25)
¦       +-- Gaji Pengolahan (Row 19)
¦       +-- Pengolahan (Row 20)
¦       +-- Sortasi (Row 21)
¦       +-- Pengepakan (Row 22)
¦       +-- Biaya Pemel Mesin & Bangunan (Row 23)
¦       +-- Biaya Over Head Pabrik (Row 24)
+-- Depreciation Cost (Jumlah Penyusutan, Row 28) [SEPARATE FROM CASH COST]
    +-- Alokasi & Depresiasi Tanaman (Row 26)
    +-- Alokasi & Depresiasi Pabrik (Row 27)
```

---

## 3. Special Business Rules & Anti-Traps

1. **Anti Double-Counting Regional 5**:
   - The column `REGIONAL 5` / `PTPN I REGIONAL 5` is assigned canonical code `REG5` with `isRegionalConsolidated: true`.
   - In all aggregation services, records with `isRegionalConsolidated: true` are filtered out from estate summations.
   - It is provided separately under `regionalConsolidation` / `regionalBenchmark` as an executive benchmark.

2. **Weighted Rates Calculation**:
   - Unit rates ($\text{Rp/Kg}$) are never calculated as an arithmetic average of per-estate ratios.
   - They are always calculated as $\frac{\text{Total Cost}}{\text{Total Volume}}$.
   - If total volume is $0$ or null, the rate is strictly `null` (never $0$ or `Infinity`).

3. **Robusta YTD Special Rule**:
   - For Robusta YTD, unit rate is computed from cumulative SD:
     $$\text{Robusta YTD Rate} = \frac{(\text{SD REAL Row 16} + \text{SD REAL Row 25}) \times 1000}{\text{SD REAL Dry Production Row 6}}$$

4. **Arabica Special Allocation**:
   - `DEPRE PBK KLJ & BLW` is flagged with `isSpecialAllocation: true`.
   - It is isolated from standard estate operations.

5. **Data Completeness & October Semantics**:
   - Months 1–9 (Jan–Sep) are `complete`.
   - Month 10 (October) is marked as `partial` when incomplete.
   - Months 11–12 (Nov–Dec) are marked as `unavailable` when empty.
   - Distinguishes numeric zero (`0`) from blank (`null`), dash (`-`), and formula errors (`#REF!`, etc.).
