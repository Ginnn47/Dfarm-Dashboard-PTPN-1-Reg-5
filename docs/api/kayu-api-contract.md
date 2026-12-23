# Dashboard Produksi Kayu v1

Endpoint: `GET /api/v1/dashboard/kayu?source=google-sheets`.

The separate Kayu page is `/production/kayu`. It uses the private server configuration documented in [kayu-sheets.env.example](../config/kayu-sheets.env.example). Existing Google Sheets authentication is reused with the read-only scope. The API performs GET requests only and has no spreadsheet write operation.

The fifteen ranges are read in four parallel batch GET requests with one token acquisition. A failed refresh keeps the last successful Google Sheets result in the open dashboard, with its original update time and a visible refresh-error message. An initial load failure shows the error state.

## Contract

`shared/api/kayu.ts` contains the canonical contract. The response contains reporting year, the LHP reporting cutoff, the latest dated input activity, retrieval timestamp, estate and species dimensions, validated daily rows, and data-quality warnings. Raw range references and credentials are kept server-side.

Each daily row is identified by date, estate and species. Actual and target values are in m³. Null denotes an unavailable cell, zero denotes a recorded numeric zero. Target comparisons use RKAP or RKO for the same period. All records are restricted to the LHP cutoff. A later dated input is detected and reported separately. The reporting cutoff is the numeric date in LHP D5, independently of the manually displayed C5 date. The source only covers 2026.

## Source mapping

- The nine species tabs contain daily counts of harvested trees, area, the seven grade volumes and the total. Estate blocks contain ten adjacent columns. The last regional total block is excluded from independent records.
- RKAP and RKO contain one column per species in the same estate-block format. The final species is labeled Lainnya or Kayu Lainnya.
- Rekapitulasi is used to compare daily totals and grade composition. LHP, Rekap Bulanan and Mutu provide independent regional control totals.
- The Mindi area header for Kalisanen Kotta Blater is blank in the verified source. Area for this combination is unavailable. Other header mismatches cause a schema error.
- Yield (rendemen) is total actual volume divided by harvested tree count, using the weighted ratio of sums. Afkir follows the Kayu Bakar grade in the Mutu formula, and Fresh is actual less Afkir. Area is retained in the canonical data without interpreting it as an authoritative productivity denominator.
- Undefined denominators are displayed as unavailable. Fractional trees, invalid numeric cells, cross-tab discrepancies and later input dates are shown as validation warnings.

All dashboard aggregation and interactive filtering use deterministic pure domain functions in `app/data/kayu/analytics.ts`. The original Production contract and spreadsheet sources are independent.
