# DFARM Finance API Contract

> Status: IMPLEMENTED — PHASE 2 BACKEND COMPLETE
> Date: 2026-11-09
> Scope: Summary and Cash Cost API endpoints implemented in Nuxt Nitro.
> Target Frontend Route: `/finance`
> References: AGENTS.md, docs/finance/finance-source-verification.md, docs/finance/finance-data-mapping.md

---

## 1. Executive Summary

Phase 2 delivers the backend implementation for the DFARM Finance domain using Nuxt Nitro. The backend transforms raw Google Sheets data from two configured workbooks (**EVA LABA RUGI 2026** and **LM13 BIAYA PRODUKSI 2026**) into normalized, validated, and testable canonical JSON payloads.

In accordance with Phase 2 specifications, exactly two dashboard domain endpoints are exposed:
1. `GET /api/v1/dashboard/finance/summary` — High-level financial KPIs, commodity summary, and 12-month performance trends.
2. `GET /api/v1/dashboard/finance/cash-cost` — Deep cost analysis, hierarchical cost breakdown (Plant, Processing, Depreciation, Cash Cost, HPP), commodity breakdown, estate breakdown, and monthly series.

Detailed Profit & Loss statement drilldown is deferred to a future milestone.

---

## 2. Endpoints Specification

### 2.1 Summary Endpoint

```http
GET /api/v1/dashboard/finance/summary
```

#### Query Parameters
| Parameter | Type | Required | Default | Allowed Values | Description |
|-----------|------|----------|---------|----------------|-------------|
| `period` | Integer | No | `11` | `1..11` | Month number for the Finance dashboard cutoff. November is the latest selectable month. |
| `commodity` | String | No | `'all'` | `'all'`, `'karet'`, `'teh'`, `'arabika'`, `'robusta'`, `'edelweis'`, `'bulk'` | Commodity scope. |
| `basis` | String | No | `'cumulative'` | `'cumulative'`, `'monthly'` | Period basis (Year-to-date s.d. bulan vs per-bulan). |
| `comparison`| String | No | `'rkap'` | `'rkap'`, `'none'` | Target comparison mode. |

#### Success Response Schema (`200 OK`)
```json
{
  "apiVersion": "v1",
  "requestId": "req_fin_sum_12345678",
  "data": {
    "source": {
      "id": "google-sheets",
      "type": "remote",
      "selection": "google-sheets",
      "connectionStatus": "available",
      "freshness": {
        "status": "current",
        "retrievedAt": "2026-11-09T07:30:00.000Z",
        "sourceUpdatedAt": null
      }
    },
    "payload": {
      "kpi": {
        "netSales": { "real": 630000000000, "rkap": 650000000000, "variance": -20000000000, "achievementPercent": 96.9, "status": "complete" },
        "grossProfit": { "real": 15000000000, "rkap": 14000000000, "variance": 1000000000, "achievementPercent": 107.1, "status": "complete" },
        "operatingProfit": { "real": 8000000000, "rkap": 7500000000, "variance": 500000000, "achievementPercent": 106.7, "status": "complete" },
        "profitBeforeTax": { "real": 7500000000, "rkap": 7000000000, "variance": 500000000, "achievementPercent": 107.1, "status": "complete" },
        "cashCostTotal": { "real": 245000000000, "rkap": 250000000000, "variance": -5000000000, "achievementPercent": 98.0, "status": "complete" },
        "hppTotal": { "real": 270000000000, "rkap": 275000000000, "variance": -5000000000, "achievementPercent": 98.2, "status": "complete" },
        "dryProductionKg": { "real": 35000000, "rkap": 36000000, "variance": -1000000, "achievementPercent": 97.2, "status": "complete" },
        "cashCostPerKg": { "real": 7000, "rkap": 6944.4, "variance": 55.6, "achievementPercent": 100.8, "status": "complete" }
      },
      "commodities": [
        {
          "commodity": "karet",
          "commodityName": "Karet",
          "netSales": { "real": null, "rkap": null, "variance": null, "achievementPercent": null, "status": "unavailable" },
          "grossProfit": { "real": 1500000000, "rkap": 1400000000, "variance": 100000000, "achievementPercent": 107.1, "status": "complete" },
          "operatingProfit": { "real": 800000000, "rkap": 750000000, "variance": 50000000, "achievementPercent": 106.7, "status": "complete" },
          "cashCostTotal": { "real": 100000000000, "rkap": 105000000000, "variance": -5000000000, "achievementPercent": 95.2, "status": "complete" },
          "dryProductionKg": { "real": 20000000, "rkap": 21000000, "variance": -1000000, "achievementPercent": 95.2, "status": "complete" },
          "cashCostPerKg": { "real": 5000, "rkap": 5000, "variance": 0, "achievementPercent": 100, "status": "complete" },
          "status": "complete"
        }
      ],
      "monthlyTrends": [
        { "month": 1, "monthName": "Jan", "netSales": 50000000000, "cashCostTotal": 25000000000, "dryProductionKg": 3500000, "cashCostPerKg": 7142.9, "status": "complete" }
      ],
      "regionalBenchmark": {
        "estateCode": "REG5",
        "estateName": "PTPN I REGIONAL 5",
        "netSales": { ... },
        "grossProfit": { ... },
        "operatingProfit": { ... },
        "cashCostTotal": { ... }
      }
    }
  },
  "meta": {
    "reportingPeriod": {
      "year": 2026,
      "month": 9,
      "monthName": "September",
      "periodBasis": "cumulative",
      "comparisonMode": "rkap",
      "selectedCommodity": "all",
      "dataStatus": "complete",
      "completeness": {
        "availableMonths": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        "completeMonths": [1, 2, 3, 4, 5, 6, 7, 8, 9],
        "partialMonths": [10],
        "unavailableMonths": [11, 12]
      }
    },
    "unit": {
      "monetary": "IDR",
      "unitRate": "RP_PER_KG",
      "volume": "KG",
      "areal": "HA"
    },
    "generatedAt": "2026-11-09T07:30:00.000Z"
  }
}
```

---

### 2.2 Cash Cost Endpoint

```http
GET /api/v1/dashboard/finance/cash-cost
```

#### Query Parameters
Same query parameters as Summary endpoint (`period`, `commodity`, `basis`, `comparison`).

#### Success Response Schema (`200 OK`)
Includes:
1. `kpi`: Total Cash Cost, Cash Cost/kg, Total HPP, HPP/kg, Dry Production.
2. `costHierarchy`:
   - `plantCost`: Subtotal + 6 individual items (`gajiStaf`, `pemelTm`, `pemupukan`, `panen`, `angkutan`, `biayaOverHead`).
   - `processingCost`: Subtotal + 6 individual items (`gajiPengolahan`, `pengolahan`, `sortasi`, `pengepakan`, `pemelMesin`, `overHeadPabrik`).
   - `depreciationCost`: Subtotal + 2 items (`depresiasiTanaman`, `depresiasiPabrik`). **Strictly isolated from Cash Cost**.
   - `cashCost`: Plant + Processing.
   - `totalProductionCost`: Cash Cost + Depreciation (= Total HPP).
3. `commodities`: Breakdown for all 6 core commodities.
4. `estates`: Breakdown for each producing estate, with `arealHa`, `dryProductionKg`, `plantCost`, `processingCost`, `cashCostTotal`, `cashCostPerKg`, `depreciationCost`, `hppTotal`, `hppPerKg`.
   - Special allocation `DEPRE PBK KLJ & BLW` flagged as `isSpecialAllocation: true`.
   - All estates have `isRegionalConsolidated: false`.
5. `regionalConsolidation`: Dedicated benchmark object for `REGIONAL 5`, completely isolated so it is never summed into estate tables.
6. `monthlySeries`: 12-month array of Cash Cost & Volumes for trend charts.

---

## 3. Error Envelope (`400`, `422`, `502`, `503`)

All errors conform to DFARM API standards:

```json
{
  "apiVersion": "v1",
  "requestId": "req_fin_err_12345678",
  "error": {
    "code": "SOURCE_UNAVAILABLE",
    "message": "Gagal membaca sheet LM13 \"LM 13 KRT\" dari Google Sheets.",
    "retryable": true,
    "details": null
  }
}
```

Zero credentials, spreadsheet IDs, or tokens are ever exposed.
