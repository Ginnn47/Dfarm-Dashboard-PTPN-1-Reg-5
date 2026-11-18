# ADR-0002: Production API Contract and Processing Boundary

- Status: Approved
- Date: 2026-11-09
- Scope: DFARM Production domain API contract, processing boundary, and Google Sheets ingestion

## Context

Following the approval of ADR-0001 (Nuxt Nitro Backend Architecture) and the completion of the M3.1A Production architecture audit, DFARM requires an authoritative Architectural Decision Record to finalize the Production API contract and define the boundary between server-side data processing and client-side presentation.

The repository already contains a verified implementation of:
1. The Nitro route handler (`server/api/v1/dashboard/production.get.ts`).
2. The domain service orchestration (`server/utils/productionDashboardService.ts`).
3. The Google Sheets reader and ADC provider (`server/utils/googleSheetsReader.ts`, `server/utils/googleSheetsAccessToken.ts`).
4. The multi-year, multi-sheet semantic mapper (`server/utils/productionMapper.ts`).
5. Master Afdeling identity reference enrichment (`app/data/reference/afdelingMaster.ts`, `app/data/reference/identityMatcher.ts`).
6. The canonical Production data model (`app/data/production/types.ts`).
7. Domain-isolated frontend source switching (`app/data/sources/googleSheetsSource.ts`, `app/composables/useDataSource.ts`).

This ADR formalizes the approved decisions governing the Production API contract, the processing boundary, KPI calculation ownership, data-fetching strategy, authentication, and source isolation invariants.

## Decision Drivers

1. **Explicit API Boundaries**: Clear decoupling of frontend Vue components from upstream Google Sheets structures and Nitro server internals.
2. **Interactive Dashboard Responsiveness**: Immediate UI recalculation across 6 filter dimensions (Year, Month Range, Commodity, Estate, Afdeling, Planting Year) without unnecessary HTTP round-trips for small datasets (~1,200 records, < 250 KB compressed).
3. **Strict Credential & Schema Isolation**: Zero exposure of Google credentials, spreadsheet IDs, or raw spreadsheet cell layouts to the client.
4. **Data Integrity & Failure Transparency**: Enforcing the "No Silent Fallback" invariant so that remote failures never masquerade as successful Development data.
5. **Code Preservation**: Establishing confidence in verified, working implementations without gratuitous refactoring.

## Alternatives Considered

### Alternative A: Server-Side Precomputation of Every Filter Combination
- **Description**: Recomputing and returning aggregated KPI cards, monthly trend series, estate rankings, and afdeling tables from the server on every user filter adjustment.
- **Why Rejected**: The total Production dataset is relatively small (~1,200 canonical rows across 2025 and 2026). Slicing and aggregating on the server for every individual dropdown change would introduce network latency, increase server load, and complicate client state management without improving data accuracy.

### Alternative B: Direct Browser-to-Google-Sheets Access
- **Description**: Calling Google Sheets API directly from Vue components via client-side OAuth.
- **Why Rejected**: Strictly rejected per ADR-0001 and organizational security policy. It leaks credentials, exposes internal spreadsheet identifiers, couples UI templates to fragile source column layouts, and bypasses server-side schema validation.

### Alternative C: Immediate Adoption of TanStack Vue Query
- **Description**: Installing and configuring `@tanstack/vue-query` for Production API state.
- **Why Deferred**: While TanStack Query is cited in architecture guidelines for complex multi-resource polling, the current native Nuxt `$fetch` implementation combined with Vue reactive state in `googleSheetsSource.ts` already provides single-request deduplication (`activeRequest`), error isolation, and loading states without adding an external dependency. It is deferred until concrete requirements justify its inclusion.

## Approved Decisions

### 1. Canonical Endpoint and Response Envelopes
- **Canonical Endpoint**: `GET /api/v1/dashboard/production`
- **Source Guard**: Parameter `source=google-sheets` is mandatory. Requests missing or with invalid source parameters are rejected immediately with `400 INVALID_QUERY`.
- **Success Envelope (`200 OK`)**: Structured under `ProductionDashboardSuccess`:
  - `apiVersion: 'v1'`
  - `requestId`: Unique server-generated trace ID (`req_<timestamp>_<random>`).
  - `data.source`: Explicit source metadata (`id`, `connectionStatus`, `validationStatus`, `freshness`).
  - `data.records`: Array of canonical `ProductionRecord` items.
  - `data.validation`: Ingestion summary (`totalRows`, `acceptedRows`, `rejectedRows`, `warningCount`, and diagnostics).
  - `meta`: Metadata containing `returnedRecords` count and `generatedAt` timestamp.
- **Error Envelope**: Structured under `ProductionDashboardErrorResponse` with standard error taxonomy (`INVALID_QUERY`, `SOURCE_NOT_CONFIGURED`, `SOURCE_AUTH_FAILED`, `SOURCE_ACCESS_DENIED`, `SOURCE_NOT_FOUND`, `SOURCE_RATE_LIMITED`, `SOURCE_TIMEOUT`, `SOURCE_UNAVAILABLE`, `UPSTREAM_RESPONSE_INVALID`, `SCHEMA_INVALID`, `VALIDATION_FAILED`, `INTERNAL_ERROR`).

### 2. Processing Boundary: Server vs. Frontend
- **Server Responsibilities**:
  1. Private server configuration retrieval (`productionSourceConfig.ts`).
  2. Google authentication via ADC or optional static token (`googleSheetsAccessToken.ts`).
  3. Raw Google Sheets values retrieval with timeout and bounded retry (`googleSheetsReader.ts`).
  4. Multi-sheet parsing, summary exclusion, deduplication, and semantic mapping (`productionMapper.ts`).
  5. Master Afdeling identity enrichment (`identityMatcher.ts`).
  6. Schema validation and error sanitization (`productionApiError.ts`).
  7. Delivery of canonical `ProductionRecord[]` and validation diagnostics.
- **Frontend Responsibilities**:
  1. Invocation of `/api/v1/dashboard/production` via `googleSheetsSource.ts`.
  2. Reactive filtering across reporting years, commodities, estates, afdelings, and planting years.
  3. Period slicing across 12 calendar months (`selectedRange`).
  4. Reactive calculation of dashboard KPI cards and chart aggregations from period-scoped canonical records.
  5. UI state management (`DataLoadingState.vue` for loading and error presentations).

### 3. KPI Calculation Boundary
- **Relationship to Architecture Principles**: `architecture.md` and `AGENTS.md` establish that authoritative business logic belongs to the backend and UI components must not independently invent formulas. In v1, this is satisfied by centralizing all Production formulas into a dedicated, pure domain module (`app/data/production/types.ts`):
  - `computeKpis()`: `totalActual`, `totalRkap`, `totalArea`, `totalPopulation`, `achievement`, `variance`, `productivity`.
  - `aggregateMonthly()`: Monthly breakdown for trend visualization.
  - `aggregateByEstate()` & `aggregateByAfdeling()`: Grouped estate and afdeling metrics.
  - `aggregateByPlantingYear()`: Age profile aggregations.
  - `calculateProductivity()`: Standardized production-to-area ratio.
- **Architectural Rules**:
  1. Business KPI definitions must be strictly centralized in this pure domain layer, separate from UI components.
  2. The frontend executes these deterministic functions reactively against validated canonical records to support instant filter interactions.
  3. All formulas must be verified by automated unit tests.
  4. Vue presentational components must never independently define or calculate business metrics.
  5. If authoritative KPI aggregations are later required by external systems or non-Vue clients, backend calculation endpoints will be introduced.

### 4. Data-Fetching Strategy for v1
- DFARM v1 uses native Nuxt `$fetch` integrated with `googleSheetsSource.ts` and Vue reactivity.
- Active requests are deduplicated (`activeRequest` promise cache) to prevent duplicate concurrent network calls.
- `@tanstack/vue-query` is not installed or required for v1 Production integration.

### 5. Server-Side Authentication
- Primary credential mechanism: Google Application Default Credentials (ADC) using `google-auth-library` with read-only scope `https://www.googleapis.com/auth/spreadsheets.readonly`.
- Compatibility fallback: Optional static bearer token (`NUXT_GOOGLE_SHEETS_ACCESS_TOKEN`) for deployment environments where ADC is unavailable.
- Credentials and tokens are strictly server-only.

### 6. Source Isolation and Invariants
- **No Silent Fallback**: When Google Sheets ingestion fails (auth failure, network timeout, schema invalid), the dashboard displays an explicit error state (`DataLoadingState.vue`) and clears records. It never silently reverts to Development fixtures.
- **Zero Cross-Source Leakage**: Stale remote records are wiped upon failed refresh.
- **Independent Development Mode**: Development fixtures (`developmentSource.ts`) and manual Excel report imports remain 100% functional and offline-capable.

## Consequences

### Positive
- Fully typed, auditable API contract decoupling frontend presentation from Google Sheets.
- Instant, fluid user experience when adjusting filters without server latency.
- Robust security: zero client exposure of Google service secrets or internal sheet ranges.
- Clear error diagnostics allowing operators to distinguish authentication failures from workbook schema errors.
- Full backwards compatibility with existing Development and Excel workflows.

### Trade-offs
- The client receives the complete validated Production dataset (~1,200 rows, ~250 KB) rather than pre-filtered slices. This is optimal for the current scale, but would require server-side pagination if data volume increases by orders of magnitude.
- In v1, the client runtime performs reactive aggregations; external consumers cannot yet call a backend endpoint for precomputed KPI totals.

## Future Reassessment Conditions
This architecture shall be reassessed if:
1. Production canonical dataset exceeds 50,000 records, necessitating server-side pagination and database caching.
2. External systems or mobile apps require pre-aggregated KPI endpoints.
3. Multi-resource background polling justifies introducing TanStack Query.

## References
- `docs/adr/0001-nuxt-nitro-backend.md`
- `docs/api/production-api-contract.md`
- `architecture.md`
- `AGENTS.md`
- `shared/api/production.ts`
- `server/api/v1/dashboard/production.get.ts`
