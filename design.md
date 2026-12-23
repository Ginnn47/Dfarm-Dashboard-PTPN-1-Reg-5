# DFARM Dashboard — Design System & UI Specification

> Version: 0.1
> Status: Draft — Frontend Foundation
> Framework: Nuxt + Vue + TypeScript
> UI: Nuxt UI + Tailwind CSS
> Visualization: Apache ECharts
> Table: TanStack Table
>
> This document defines the visual language, layout system, component behavior,
> interaction principles, and UI architecture for the DFARM Dashboard.
>
> The current Stitch-generated dashboard is the primary visual reference,
> but individual charts, metrics, labels, and visualizations are NOT considered
> final. They may change according to the actual business data, KPI definitions,
> and available Google Sheets structure.

---

# 1. Design Objective

DFARM is an enterprise-oriented agricultural data monitoring dashboard.

The interface is designed to help users quickly:

1. Understand the current regional operational condition.
2. Monitor production performance.
3. Monitor financial and investment indicators.
4. Identify problematic or invalid data sources.
5. Compare operational units.
6. Navigate between business domains.
7. Inspect data health and synchronization status.
8. Access detailed data without overwhelming the primary dashboard.

The dashboard should prioritize:

- clarity
- operational readability
- data transparency
- consistency
- fast scanning
- minimal cognitive load
- professional enterprise appearance

The interface should feel like an internal enterprise information system,
not a consumer-facing website.

---

# 2. Design Direction

## 2.1 Overall Visual Character

The visual direction should be:

- clean
- modern
- professional
- data-oriented
- lightweight
- calm
- structured
- operational

Avoid:

- excessive gradients
- excessive glassmorphism
- excessive shadows
- overly decorative illustrations
- excessive animation
- excessive rounded cards
- unnecessarily colorful dashboards

The UI should communicate that the system is used for
business monitoring and decision support.

---

# 3. Visual Reference

The current Stitch-generated dashboard establishes the following
visual direction:

- fixed left sidebar
- top application header
- large dashboard title
- filter/control area
- KPI cards
- data visualization cards
- source health/status panel
- operational data table
- compact secondary KPI cards
- light neutral page background
- white content cards
- blue as primary interaction color
- green as positive/status color
- yellow/orange as warning
- red as error/correction
- dark navy/charcoal for primary text

The screenshot is a visual reference rather than a strict pixel-perfect
implementation target.

The implementation may alter:

- chart type
- chart dimensions
- KPI count
- table columns
- metric names
- filter structure
- information density
- card arrangement

when real business requirements or data structures require it.

---

# 4. Application Layout

The application uses a desktop-first dashboard layout.

High-level structure:

```text
┌─────────────────────────────────────────────────────────────┐
│                        TOP HEADER                           │
├───────────────┬─────────────────────────────────────────────┤
│               │                                             │
│   SIDEBAR     │                MAIN CONTENT                 │
│               │                                             │
│   Overview    │   Page Header                               │
│   Produksi    │   Filters                                   │
│   Keuangan    │   KPI / Visualization / Table              │
│   Investasi   │                                             │
│               │                                             │
│   Data Source │                                             │
│               │                                             │
└───────────────┴─────────────────────────────────────────────┘
```

## 4.1 Main Regions

The application consists of:

1. App Sidebar
2. App Header
3. Page Header
4. Filter Bar
5. KPI Section
6. Visualization Section
7. Data Monitoring Section
8. Data Table Section
9. Secondary Metrics Section

---

# 5. Sidebar

## 5.1 Purpose

The sidebar is the primary navigation mechanism.

It should remain visually stable across application pages.

## 5.2 Navigation Structure

Verified information architecture and route hierarchy as implemented in `AppSidebar.vue` and `app/pages`:

### Overview
- **Dashboard** (`/`) — *Implemented*
  - Central executive portfolio summary and entry landing view.

### Data Monitor
- **Production** (`/production`) — *Implemented*
  - **Dashboard Produksi** (`/production`) — *Implemented*
    - Operational monitoring for core commodities: Kelapa Sawit, Karet, Teh, and Kopi.
  - **Lead Measure Karet** (`/production/lead-measure-karet`) — *Implemented*
    - Daily and monthly lead measures, tapping activity indicators, and observational notes.
- **Finance** (`/finance`) — *Implemented / expanding*
  - One Finance page with internal Summary, Cash Cost, and Profit & Loss sections. Summary and Cash Cost consume the existing Finance API; Profit & Loss remains a maintenance placeholder.
- **Investment On Farm** (`/investment/on-farm`) — *Implemented*
  - Capital expenditure, SAP WBS, and Rekap investment tracking for on-farm plantation projects.
- **Investment Off Farm** (`/investment/off-farm`) — *Planned*
  - Placeholder route rendering `<UnderDevelopment title="Investment Off Farm" />` with navigation labeled `"Soon"`. Off-farm investment monitoring is deferred.

### Data Source
- **Data Source** (`/data-source`) — *Implemented*
  - Multi-domain source provider status, Google Sheets configuration, persistent source selection (Development vs. Google Sheets), and ingestion health.

### Implementation State Distinctions
- **Implemented**: Active page with complete UI layout, data composables, state management, and functional visualizations.
- **Planned**: Routed placeholder destination using `UnderDevelopment.vue` and badged with `"Soon"`. No live Google Sheets connection, business calculations, or authoritative KPIs exist for planned routes.

## 5.3 Sidebar Visual Rules

Sidebar:

- fixed on desktop
- full viewport height
- white/light neutral background
- subtle right border
- moderate width
- compact but readable navigation
- active item clearly highlighted

Active navigation:

- primary blue background or blue accent
- white or high-contrast text
- icon remains visible
- subtle rounded corners

Inactive navigation:

- dark gray text
- muted icon
- transparent background

Hover:

- subtle neutral/blue background
- no aggressive animation

## 5.4 Sidebar Footer

The sidebar may contain a system status area.

Example:

```text
● Online • Synced
  Live Telemetry

                    ⚙
```

This area represents application/system connectivity,
not necessarily Google Sheets validation.

Do not mix:

- application connection
- data source validation
- Google Sheets synchronization

into a single status concept.

---

# 6. Application Header

The application header provides a persistent top navigation bar across all application pages, implemented via `AppHeader.vue`.

Reference structure:

```text
┌────────────────────────────────────────────────────────────────────────┐
│ [Collapse / Menu] [D-Farm Title & Subtitle]      [Settings] [Theme] [D]│
└────────────────────────────────────────────────────────────────────────┘
```

## 6.1 Verified Responsibilities & Elements

The application header contains persistent global navigation controls, branding, and shell-level utilities:

### A. Navigation Controls (Left Region)
- **Desktop Sidebar Collapse Button**: A button visible on desktop viewports (`lg:flex`) that toggles the sidebar state between expanded (`w-72` / 288px) and compact icon-only (`w-20` / 80px) via `useSidebar()`. Accessible labels dynamically reflect `'Perluas sidebar'` or `'Ciutkan sidebar'`.
- **Mobile Navigation Drawer Trigger**: A hamburger menu button visible on mobile and tablet viewports (`lg:hidden`) that emits `toggleNavigation` to open the full-height overlay drawer.
- **Application Branding & Title**: A link pointing to the root dashboard (`/`):
  - Primary title: **D-Farm Dashboard Monitoring** (bold, tracking-tight).
  - Subtitle: **Bidang Tanaman dan Teknik Pengolahan** (compact font, visible on `sm` viewports and above).

### B. Utility Controls & User Profile (Right Region)
- **Settings Control**: Provides quick access to application settings (`Pengaturan` action button).
- **Theme Mode Control (Placeholder)**: A dark mode toggle control exists as an accessible visual placeholder (`aria-disabled="true"`, `title="Mode gelap akan tersedia nanti"`). Light mode remains the canonical application design system; dark mode is deferred to a future milestone.
- **User Profile Avatar**: Displays the user avatar badge (`D` avatar badge for DFARM / PT Perkebunan Nusantara identity).

### C. Visual Styling & Placement
- **Glassmorphic Floating Pill**: Built with `.navbar-glass` using a semi-transparent white backdrop (`rgba(255, 255, 255, 0.56)`), subtle borders (`rgba(255, 255, 255, 0.74)`), soft drop shadow, and CSS backdrop-blur (`16px`).
- **Sticky Layout**: Pinned to the top of the viewport (`sticky top-0 z-20`) with responsive padding.

## 6.2 Architectural Decisions & Scope Boundaries

### A. Global Search — Deferred
Global search is intentionally **deferred** until backend search infrastructure, indexing capabilities, and search query requirements are formally designed. The application shell does not include a generic or fake client-side database search input.

### B. Unit Context & Quick Sync — Governed at Page Level
- **Unit / Regional Context**: Operational filters (such as regional unit, kebun/estate, commodity, and analysis period) vary significantly between domains (e.g. Production vs. Investment On-Farm vs. Lead Measure Karet). Production, Finance, and Investment On-Farm use `FilterGlobal` for presentation while each page owns its filter state and dependencies. Lead Measure Karet retains `LeadMeasureFilterBar`. The global header does not own organizational context selection.
- **Data Synchronization & Refresh**: Refresh triggers, loading states, and source switching (Development vs. Google Sheets) are handled at the domain level via `useDataSource`, `DataLoadingState`, and page-level controls. The global header does not trigger uncontrolled or unverified data refresh.

---

# 7. Page Header

Every primary page should have a consistent page header.

Example:

```text
Dashboard Eksekutif Regional

[Google Sheets Connected] [PTPN 1 · Regional]
```

Structure:

```text
Title
Subtitle / context
Status indicators
Page actions
```

Possible actions:

```text
Ekspor Data
Muat Ulang
Filter
```

Do not overload the header with actions.

Primary action should be visually dominant.

---

# 8. Filter Area

The filter area sits below the page header.

Typical filters:

```text
Periode
Wilayah
Komoditas
Status
```

Example:

```text
┌─────────────┐ ┌──────────────┐ ┌─────────────┐
│ Periode     │ │ Wilayah      │ │ Komoditas   │
└─────────────┘ └──────────────┘ └─────────────┘
```

## 8.1 Filter Principles

Filters should:

- be clearly grouped
- use consistent sizing
- display current selections
- allow easy reset
- avoid taking excessive vertical space

## 8.2 Filter State

The interface should support:

```text
Default
Selected
Loading
Disabled
Error
Empty
```

## 8.3 Reset

Provide a clear reset mechanism when multiple filters
are active.

---

# 9. KPI Cards

KPI cards are used for high-priority metrics.

Example categories:

```text
Total Production
Revenue / Financial Realization
Investment CAPEX
Data Synchronization
```

However, the exact KPI list must be determined by the
actual available business data.

Do not hardcode the screenshot's metrics as permanent requirements.

---

# 10. KPI Card Structure

Recommended structure:

```text
┌─────────────────────────────┐
│ LABEL                  ICON │
│                             │
│ 118.740 Ton                 │
│ ↑ +4.2% vs target          │
│                             │
│ ────────────────            │
│ small contextual indicator  │
└─────────────────────────────┘
```

Hierarchy:

1. KPI label
2. Main value
3. Unit
4. Change/status
5. Supporting context
6. Optional micro-visualization

## 10.1 KPI Colors

Positive:

- green

Warning:

- amber/orange

Negative:

- red

Neutral:

- gray/blue

Primary metric:

- dark navy/charcoal

Avoid coloring the entire card based on status.
Prefer small accents, badges, indicators, or text.

---

# 11. Data Visualization System

Charts should communicate business information,
not simply decorate the dashboard.

The exact chart type should be selected according to
the data relationship.

Possible chart types:

```text
Line
Bar
Stacked Bar
Area
Donut
Scatter
Heatmap
Gauge
```

The current Stitch design uses a combination of
bar and line visualization, but this is not mandatory.

---

# 12. Visualization Card

Every visualization should normally be wrapped in a consistent card.

Structure:

```text
┌──────────────────────────────────────────────────┐
│ Title                                ⋮           │
│ Short description                               │
│                                                  │
│                  CHART                           │
│                                                  │
│                                                  │
│ Footer / summary                                 │
└──────────────────────────────────────────────────┘
```

Each chart should provide:

- title
- optional description
- legend when needed
- tooltip
- readable axes
- appropriate unit formatting
- empty state
- loading state
- error state

---

# 13. Production Trend Visualization

The Stitch reference shows:

```text
Trend Produksi vs Anggaran
```

with:

- monthly categories
- production values
- target/anggaran
- line/series comparison

The exact implementation may change.

Potential implementation:

```text
Bar:
Actual Production

Line:
Target / Budget
```

or:

```text
Line:
Actual Production

Line:
Target Production
```

The final chart type should depend on the actual data model.

Do not force the screenshot's exact chart if another visualization
communicates the business relationship better.

---

# 14. Data Source Status Panel

The dashboard should provide a visible summary of
data source health.

Example:

```text
Status Data Source

● Sheet_Renteng        100% Valid
● Sheet_Kalisat        100% Valid
● Sheet_Djati...       Process 92%
⚠ Sheet_Bangunan...    Check
```

This component is important because DFARM uses
Google Sheets as the source layer.

## 14.1 Status Categories

At minimum:

```text
Connected
Syncing
Valid
Warning
Invalid
Error
Unavailable
```

Status must be represented consistently.

---

# 15. Synchronization Status

Synchronization should expose enough information
for users to understand whether dashboard data is current.

Possible information:

```text
Last sync
Sync duration
Rows retrieved
Source status
Validation status
```

Example:

```text
Last sync: 10:42 WIB
Rows: 1,840
Validation: Valid
```

Avoid presenting fake "real-time" claims.

If the system uses polling every N minutes,
the UI should communicate the actual refresh model.

---

# 16. Operational Monitoring Table

The table is one of the primary components of the dashboard.

Reference:

```text
Monitoring Unit Kebun Jatim
```

Possible columns:

```text
Unit Kebun
Komoditas Utama
Realisasi
Capaian Target
Serapan Investasi
Status Validasi
Aksi
```

The exact columns may change according to the actual
canonical data model.

---

# 17. Table Design

Tables should prioritize:

- readability
- comparison
- scanning
- filtering
- sorting

Recommended features:

```text
Search
Sort
Filter
Pagination
Column visibility
Responsive behavior
Row actions
```

For advanced tables, use:

```text
TanStack Table
```

with Nuxt UI/Tailwind for presentation.

If future data volume requires enterprise-grade virtualization,
AG Grid may be evaluated.

---

# 18. Table Status

Status badges should use semantic colors.

Example:

```text
● Tervalidasi
● Review
● Koreksi
```

Suggested semantics:

```text
Green  → Valid / healthy
Blue   → Informational / processing
Amber  → Warning / review required
Red    → Error / correction required
Gray   → Unknown / unavailable
```

Do not use color as the only indicator.
Status text must remain visible.

---

# 19. Pagination

Pagination should appear when the dataset is larger than
the visible page size.

Example:

```text
Menampilkan 6 dari 16 unit

Sebelumnya   1  2  3   Berikutnya
```

The exact page size should be configurable.

Do not hardcode a page size based only on the Stitch screenshot.

---

# 20. Secondary KPI / Monitoring Cards

The lower section may contain additional operational metrics.

Examples from the reference:

```text
Curah Hujan
Kapasitas Pabrik
Replanting Kebun
```

These are examples, not mandatory requirements.

They should only appear if the corresponding data exists.

This section can evolve into:

```text
Environmental Indicators
Operational Capacity
Plantation Renewal
Maintenance
Weather
Other operational indicators
```

---

# 21. Color System

The primary visual language uses a light enterprise palette.

## 21.1 Primary

Primary action:

```text
Blue
```

Used for:

- primary buttons
- active navigation
- links
- selected states
- important interactive elements

## 21.2 Success

```text
Green
```

Used for:

- valid
- healthy
- successful synchronization
- positive KPI changes
- completed processes

## 21.3 Warning

```text
Amber / Orange
```

Used for:

- review
- incomplete validation
- degraded sync
- attention required

## 21.4 Error

```text
Red
```

Used for:

- invalid data
- failed synchronization
- correction required
- system errors

## 21.5 Neutral

Used for:

- secondary text
- borders
- backgrounds
- disabled states

Do not use too many accent colors simultaneously.

---

# 22. Typography

Typography should prioritize:

1. readability
2. hierarchy
3. compactness
4. professional appearance

Recommended hierarchy:

```text
Page title
    ↓
Section title
    ↓
Card title
    ↓
Metric value
    ↓
Body text
    ↓
Supporting metadata
```

Large KPI numbers should be visually dominant.

Supporting information should remain visually secondary.

Avoid excessive font-weight variation.

---

# 23. Spacing

Use a consistent spacing system based on Tailwind's spacing scale.

Prefer:

```text
4
8
12
16
20
24
32
```

Avoid arbitrary spacing values unless necessary.

Recommended card padding:

```text
16px – 24px
```

depending on card density.

---

# 24. Border Radius

Use moderate rounded corners.

Recommended:

```text
Small controls:
8px

Cards:
12px – 16px

Large containers:
16px
```

Avoid extremely rounded "pill everything" styling.

Pills should primarily be used for:

- status
- filters
- tags
- compact categorical indicators

---

# 25. Shadows

Use shadows sparingly.

Preferred hierarchy:

```text
Normal card:
subtle/no shadow

Floating dropdown:
medium shadow

Modal:
stronger shadow
```

The dashboard should rely more on:

- spacing
- borders
- background contrast

than heavy shadows.

---

# 26. Icons

Icons should communicate meaning and support scanning.

Use a consistent icon library.

Icons should:

- have consistent stroke weight
- use consistent sizing
- never replace important textual labels
- use semantic colors sparingly

Typical sizes:

```text
16px
18px
20px
24px
```

---

# 27. Responsive Behavior

The primary target is desktop because the dashboard
is an enterprise operational interface.

However, the application must remain usable on smaller screens.

## Desktop

```text
Sidebar + Main Content
```

## Tablet

```text
Collapsed Sidebar
Main Content
```

## Mobile

```text
Top Navigation / Drawer
Single-column content
Stacked KPI cards
Scrollable tables
```

Charts should resize rather than overflow the viewport.

Tables may become horizontally scrollable on small screens.

Do not force desktop tables into unreadable mobile layouts.

---

# 28. Loading States

Every data-dependent component must have a loading state.

Examples:

```text
KPI
→ skeleton

Chart
→ chart skeleton

Table
→ row skeleton

Data source
→ status skeleton
```

Avoid large full-page spinners whenever possible.

Prefer local loading indicators.

---

# 29. Empty States

When no data exists:

```text
No data available

The selected filters do not return any data.
Try changing the period or region.
```

Empty states must not look like errors.

---

# 30. Error States

Example:

```text
Unable to load production data

The data source could not be reached.
Please try again or check the data source status.

[Retry]
```

Errors should provide:

- what failed
- possible reason
- available action

Do not expose raw API errors to normal users.

---

# 31. Validation States

Because DFARM has data validation requirements,
validation status is a first-class UI concept.

Example:

```text
VALID
WARNING
INVALID
PROCESSING
ERROR
```

The dashboard should expose a summary,
while detailed validation belongs to the Data Source / Validation page.

---

# 32. Data Source Page

The Data Source section should eventually contain:

```text
Google Sheets
Sync Status
Validation
```

## Google Sheets

Shows:

- source name
- spreadsheet identifier (masked where appropriate)
- connected status
- sheet/range
- last sync
- schema status

## Sync Status

Shows:

- last successful sync
- current sync state
- sync history
- errors
- latency

## Validation

Shows:

- required columns
- detected headers
- data type validation
- missing values
- duplicate detection
- structural mismatch
- semantic mapping status

---

# 33. Admin vs Evaluator UI

The system has two primary roles:

```text
Admin
Evaluator
```

## Admin

Can access:

- source configuration
- semantic mapping
- validation details
- sync controls
- system configuration

## Evaluator

Can access:

- dashboards
- filters
- tables
- operational details
- limited data health information

Evaluator should not be able to:

- modify source configuration
- change semantic mapping
- change validation rules
- modify KPI definitions
- bypass validation

The frontend should reflect permissions,
but authorization must ultimately be enforced by the backend.

---

# 34. Interaction Principles

The dashboard should feel responsive but not animated excessively.

Use animation for:

- navigation transitions
- dropdowns
- modal appearance
- loading state
- subtle state changes

Avoid:

- large entrance animations
- continuous animation
- excessive chart animation
- distracting motion

Transitions should generally be short and subtle.

---

# 35. Dashboard Density

The dashboard is information-dense by nature.

However, information density must be controlled.

Priority order:

```text
1. Critical KPI
2. Current operational status
3. Trend
4. Data source health
5. Detailed table
6. Secondary indicators
```

Users should understand the overall situation
within a few seconds.

---

# 36. Dashboard Information Hierarchy

Recommended order:

```text
Page Header
    ↓
Global Filters
    ↓
Primary KPI
    ↓
Main Trend / Performance
    ↓
Data Source Health
    ↓
Operational Table
    ↓
Secondary Indicators
```

This hierarchy may be adjusted per business domain.

For example, the Production page may prioritize production trends,
while Finance may prioritize financial KPIs.

---

# 37. Domain-specific Dashboard Structure

The same visual system should be reused across:

```text
Produksi
Keuangan
Investasi On Farm
Investasi Off Farm
```

but each page can have domain-specific KPIs and charts.

Example:

```text
Produksi
→ production
→ target
→ yield
→ operational unit

Keuangan
→ realization
→ budget
→ variance
→ category

Investasi
→ CAPEX
→ realization
→ allocation
→ project/status
```

These are conceptual examples only.
Actual metrics must follow the final business data contract.

---

# 38. Component Architecture

Recommended frontend component organization:

```text
app/
│
├── components/
│   │
│   ├── layout/
│   │   ├── AppSidebar.vue
│   │   ├── AppHeader.vue
│   │   └── AppBreadcrumb.vue
│   │
│   ├── dashboard/
│   │   ├── KpiCard.vue
│   │   ├── ChartCard.vue
│   │   ├── FilterBar.vue
│   │   └── SectionHeader.vue
│   │
│   ├── data/
│   │   ├── DataSourceStatus.vue
│   │   ├── SyncStatus.vue
│   │   ├── ValidationStatus.vue
│   │   └── DataTable.vue
│   │
│   └── common/
│       ├── StatusBadge.vue
│       ├── EmptyState.vue
│       ├── ErrorState.vue
│       └── LoadingState.vue
│
├── layouts/
│   └── default.vue
│
├── pages/
│   ├── index.vue
│   ├── production/
│   ├── finance/
│   ├── investment/
│   └── data-source/
│
├── composables/
│
└── assets/
```

Components should be reusable.

Avoid putting page-specific business logic
inside generic UI components.

---

# 39. Data Visualization Architecture

Charts should not contain business calculations directly.

Preferred flow:

```text
API Data
   ↓
Composable / Query
   ↓
Transformation
   ↓
Chart-ready data
   ↓
ECharts component
```

Example:

```text
Nuxt Nitro API
    ↓
useProductionData()
    ↓
productionTrendData
    ↓
ProductionTrendChart.vue
```

Do not make ECharts components responsible
for understanding raw Google Sheets structures.

---

# 40. API Independence

The frontend must communicate through API contracts.

Frontend components should NOT depend on:

- Nitro server implementation details
- Google Sheets API
- Google Sheets credentials
- backend implementation details

The frontend only consumes the agreed API response.

Example:

```json
{
  "status": "success",
  "data": {
    "total_production": 125000,
    "achievement": 94.2,
    "monthly": []
  }
}
```

The frontend remains independent of Nitro route and service internals as long
as the approved API contract remains compatible.

---

# 41. Mock Data Strategy

During UI development, use local mock data.

Example:

```text
mock/
├── dashboard.ts
├── production.ts
├── finance.ts
├── investment.ts
└── data-source.ts
```

Mock data must be clearly separated from production API data.

Do not embed large mock datasets directly inside Vue components.

---

# 42. Design vs Data Separation

The UI must remain functional even if:

- chart type changes
- KPI values change
- columns change
- source data changes
- API implementation changes

Therefore:

```text
UI Design
     ↓
Component
     ↓
Data Contract
     ↓
Business Data
```

not:

```text
UI
 ↓
hardcoded values
 ↓
business logic
```

---

# 43. Current Stitch Reference Mapping

The current Stitch screenshot can be mapped conceptually as:

```text
LEFT
│
├── PTPN Identity
├── Overview
├── Data Monitor
├── Data Source
└── System Status


TOP
│
├── Search
├── Organizational Context
├── Quick Sync
├── Notifications
└── User Profile


MAIN
│
├── Dashboard Header
├── Connection Status
├── Filters
├── KPI Cards
├── Main Trend Visualization
├── Data Source Status
├── Operational Monitoring Table
└── Secondary KPI Cards
```

This structure should be preserved unless
business requirements indicate otherwise.

---

# 44. Visual Flexibility Rule

The following elements are considered flexible:

- chart type
- chart placement
- number of charts
- KPI count
- table columns
- filter arrangement
- secondary metric arrangement
- exact card dimensions

The following elements should remain stable:

- overall navigation model
- visual hierarchy
- design language
- semantic color system
- component consistency
- accessibility
- responsive behavior
- loading/error/empty states
- role-aware UI
- separation between UI and business logic

---

# 45. Accessibility

The interface should follow accessible UI practices.

Requirements:

- sufficient color contrast
- keyboard navigable controls
- visible focus state
- semantic labels
- icon buttons with accessible labels
- status not represented only by color
- table headers clearly associated with columns
- form inputs with labels

Do not rely exclusively on color to communicate:

```text
success
warning
error
```

---

# 46. Performance Principles

Dashboard performance is important because
the application may display multiple charts and large tables.

Prefer:

- lazy loading where appropriate
- component-level loading
- chart data transformation outside render-heavy components
- table virtualization when necessary
- API pagination
- caching
- controlled refresh intervals

Avoid:

- loading all datasets at application startup
- rendering unnecessary charts
- continuously polling without reason
- huge reactive objects
- unnecessary watchers

---

# 47. Future Integration with Existing Portal

The dashboard is designed to eventually integrate
with the existing PTPN portal.

The frontend should therefore avoid assumptions
that require a standalone application.

Possible final architecture:

```text
Existing Portal
      │
      ├── Existing Modules
      │
      └── DFARM Dashboard
               │
               ▼
           Backend API
               │
               ▼
        Google Sheets API
```

The exact production integration mechanism
will be decided after the portal deployment,
authentication, reverse proxy, and backend constraints
are confirmed.

---

# 48. Technology Rules

Frontend:

```text
Nuxt
Vue
TypeScript
Tailwind CSS
Nuxt UI
```

Visualization:

```text
Apache ECharts
```

Table:

```text
TanStack Table
```

Data fetching:

```text
TanStack Query
```

State:

```text
Pinia
```

Utilities:

```text
VueUse
```

Backend:

```text
Nuxt Nitro server
```

Data source:

```text
Google Sheets API
```

The exact deployment topology, authentication, and operational identity
remain pending and must be confirmed before production rollout.

---

# 49. Implementation Rules for Codex

When implementing this design:

1. Inspect the existing project before modifying files.
2. Preserve existing Nuxt configuration unless a change is required.
3. Do not introduce another UI framework.
4. Use Nuxt UI components where appropriate.
5. Use Tailwind for layout and visual adjustments.
6. Keep components modular.
7. Do not hardcode production business data.
8. Use mock data during the UI development phase.
9. Keep chart components independent from API implementation.
10. Keep table components independent from backend implementation.
11. Do not implement Google Sheets credentials in the frontend.
12. Do not implement backend business logic in Vue components.
13. Follow this design document as the visual source of truth.
14. If the screenshot and this document conflict, prioritize this document.
15. If actual business requirements conflict with the visual reference,
    prioritize the business requirements.
16. Do not rewrite unrelated existing files.
17. Prefer incremental implementation over large rewrites.

---

# 50. Planned Frontend Foundation Scope

M2.2.1 is a documentation and architecture-validation milestone. It does
not implement visual components, application shell, mock data, or routes.

After M2.2.1, implement the following scope incrementally according to the
roadmap in `architecture.md` and the milestone limits in `AGENTS.md`:

```text
1. Application shell
2. Sidebar
3. Header
4. Dashboard page structure
5. Navigation
6. Filter area
7. KPI card components
8. Generic chart card
9. Data source status card
10. Generic data table
11. Loading / empty / error states
12. Responsive behavior
```

Use mock data.

Do NOT implement yet:

```text
Google Sheets API
Nuxt Nitro API
Authentication
Database
Production credentials
Real synchronization
Real validation engine
Semantic mapping engine
```

Those belong to later milestones.

---

# 51. Definition of Done — Frontend Foundation

This definition of done applies to the future frontend-foundation work, not
to M2.2.1. Each item must be delivered only in its assigned milestone.

This milestone is complete when:

- [ ] Nuxt application runs successfully.
- [ ] Nuxt UI is configured.
- [ ] Tailwind styling works.
- [ ] Sidebar is implemented.
- [ ] Header is implemented.
- [ ] Navigation routes work.
- [ ] Dashboard shell matches the design direction.
- [ ] KPI components are reusable.
- [ ] Chart container is reusable.
- [ ] Table component is reusable.
- [ ] Data source status component is reusable.
- [ ] Loading state exists.
- [ ] Empty state exists.
- [ ] Error state exists.
- [ ] Responsive behavior works.
- [ ] No production API dependency exists yet.
- [ ] No hardcoded business logic exists in visual components.

---

# 52. Finance Summary Visual Specification

This section defines the visual implementation contract for the existing
Finance Summary page. It is a frontend presentation specification only. The
page must continue to consume canonical Finance API responses and must not
reimplement backend calculations or use the HTML reference values as data.

## 52.1 Scope and Composition

Finance remains one route, `/finance`, with three internal sections:

```text
Finance page
  - Summary
  - Cash Cost
  - Profit & Loss (maintenance state)
```

Summary is the default section. Finance-specific visual components live
directly under `app/components/dashboard/finance/` and should remain focused
on one visualization or analytical unit:

```text
app/components/dashboard/reusable/MetricCardGrid.vue (renders MetricCard.vue)
FncSummaryMonthlyPerformance.vue
FncSummaryMonthlyBarChart.vue
FncSummaryVirtualMarquee.vue
FncSummaryVerMarquee.vue
FncSummaryMultiSeriesPieChart.vue
FncSummaryFinancialRatio.vue
FncSummaryCostDominance.vue
```

The current repository may use equivalent `Finance*` names while the visual
responsibilities remain separate. Do not create nested Finance subfolders for
these units.

## 52.2 Shared KPI Cards

Components: `app/components/dashboard/reusable/MetricCardGrid.vue` and `MetricCard.vue`

Use one reusable KPI component and one styling system across Summary, Cash
Cost, and Profit & Loss. Each section supplies its own four metric definitions;
only the four metrics for the active section are visible at one time.

- Layout: four equal cards on wide screens, two columns on tablet, one column on mobile.
- Hierarchy: compact metric label, prominent value, unit, then REAL versus RKAP comparison.
- Formatting: use the API unit metadata; use Indonesian number formatting; do not format null/unavailable as zero.
- Icon: one restrained semantic icon per card, aligned with the metric title.
- Comparison: show variance and achievement only when both values are available.
- Status: green indicates favorable performance, orange indicates partial/warning, and red indicates unfavorable or invalid data; status text must accompany color.
- Empty data: show `Tidak tersedia` and preserve the card footprint so the grid does not shift.

## 52.3 Monthly Performance

Container: `FncSummaryMonthlyPerformance.vue`

Chart: `FncSummaryMonthlyBarChart.vue`

Supporting marquee: `FncSummaryVirtualMarquee.vue`

The main visualization is a grouped monthly bar chart. Months remain in
chronological Jan-Dec order and the chart preserves the distinction between
REAL and RKAP.

Two modes use the same container and axis treatment:

1. `Profit Performance`: Penjualan Bersih and Laba Operasional.
2. `Cost Performance`: Cash Cost / Kg and HPP.

Visual and interaction rules:

- REAL uses the primary orange Finance accent; RKAP uses a restrained green or amber comparison accent.
- The legend must name the metric and basis explicitly; do not rely on color alone.
- Tooltips show month, metric name, REAL/RKAP basis, formatted value, unit, and unavailable state.
- A partial reporting period is visibly labeled and must not be presented as a complete year.
- Missing monthly values remain gaps or `Tidak tersedia`; they are never coerced to zero.
- Switching mode updates the metric labels, series, units, tooltip, and scale without changing the surrounding layout.
- Loading, empty, warning, and error states use the shared dashboard state pattern.

`FncSummaryVirtualMarquee.vue` is a supporting estate-information stream inside
the monthly performance composition. It must remain separate from chart
calculation and rendering, use canonical records only, and hide records that
do not have meaningful display data.

## 52.4 Vertical Marquee

Component: `FncSummaryVerMarquee.vue`

This is a separate visualization from the monthly performance container. It
uses `public/images/vmbg.png` as the background asset and moves content from
bottom to top.

- Use a clipped, overflow-hidden viewport with a stable content column.
- Keep the background asset subtle enough that text and status colors remain readable.
- Use a calm continuous upward animation with consistent item spacing; avoid aggressive easing or rapid cycling.
- Pause movement on hover and keyboard focus when the component is interactive.
- Preserve the source order and provenance of each item.
- On mobile, reduce item density and animation distance without changing the direction.
- If there are no eligible items, show an honest empty state instead of a blank animated track.

## 52.5 Multi-Series Contribution Chart

Component: `FncSummaryMultiSeriesPieChart.vue`

Display two related concentric donut layers:

- Inner ring: sales contribution by commodity.
- Outer ring: estate contribution belonging to the selected commodity.

The rings are related data, not two unrelated totals. Commodity colors define
the inner ring; the associated estate segments use coordinated lighter/darker
variants. Selecting or hovering a commodity highlights its inner segment,
filters or emphasizes its estate segments, and updates the supporting panel.

- Tooltip: commodity or estate, value, share, REAL/RKAP basis where available, and unit.
- Center label: selected commodity and its contribution summary.
- Supporting panel: selected commodity, estate distribution, total, and unavailable notes.
- Keep legends and labels readable on small screens; move the supporting panel below the chart on mobile.
- No value is fabricated when a commodity or estate contribution is unavailable.

## 52.6 Financial Ratio

Component: `FncSummaryFinancialRatio.vue`

Display three consistently sized semicircular gauges:

- Serapan Anggaran Cash Cost (LM13 REAL / RKAP, with 100% budget benchmark)
- Cash Cost / Revenue
- Gross Profit Margin

Each gauge contains a neutral track, an actual arc, a centered percentage,
and a compact REAL versus RKAP comparison. Show the difference in percentage
points when both values exist. Use green/orange/red semantic status treatment
with an accompanying text label. If the API does not provide the ratio,
render `Tidak tersedia` in the gauge footprint and identify the missing field;
do not calculate an authoritative ratio inside the presentational component.

## 52.7 Cost Dominance

Component: `FncSummaryCostDominance.vue`

Use a treemap for the largest production cost components with two modes:

- Biaya Tanaman
- Biaya Pengolahan

Tile area follows the canonical cost value. Preserve the distinctive Finance
reference palette while keeping text contrast high:

- large tile: category name and formatted value;
- secondary tile: category name and percentage;
- tooltip: full category, value, percentage, basis, and reporting period.

Switching modes changes the tile dataset, labels, tooltip, and legend without
changing the container dimensions. Empty or unavailable component data uses a
state panel, not zero-sized fabricated tiles. The tile arrangement must remain
responsive and must not allow labels to overlap neighboring content.

## 52.8 Shared Visual and Data Rules

- Page background is neutral and light; visualization containers are white with subtle borders and restrained radius/shadow.
- Orange is the primary Finance accent; dark slate is used for primary typography; green and orange remain semantic comparison colors.
- Keep spacing and card proportions consistent with the existing dashboard shell.
- Use ECharts for charts and existing reusable loading/error/empty components.
- Preserve six commodities only: Karet, Teh, Arabika, Robusta, Edelweis, and Bulk.
- Regional 5 is a benchmark/consolidation and is not counted as an estate.
- Arabica special allocation remains separate where the API exposes it.
- REAL and RKAP remain separate series throughout the page.
- Partial periods must be visibly distinguished.
- Missing values remain unavailable and are never silently converted to zero or filled from another source.
- Summary and Cash Cost are the current functional scope. Profit & Loss stays in maintenance state until its approved API fields exist.
- The HTML and screenshot are visual references only; sample values, decorative text, and source-specific implementation details must not be copied as business data.

---

# 53. Design Principle Summary

DFARM should follow one central principle:

> Make complex operational data easy to understand without hiding
> the underlying data condition.

Therefore the interface should always balance:

```text
Business clarity
       +
Data transparency
       +
Visual simplicity
       +
Operational usefulness
```

The dashboard should not merely look attractive.

It should help the user answer:

1. What is happening?
2. Is performance good or bad?
3. Where is the problem?
4. Is the underlying data trustworthy?
5. What should I inspect next?

---

# 54. Current Design Status

```text
Design System        → Draft
Application Shell    → Planned
Dashboard Layout     → Planned
Production Dashboard → Planned
Finance Dashboard    → Implemented / expanding
Investment Dashboard → Planned
Data Source UI       → Planned
Validation UI        → Planned
Responsive UI        → Planned
API Integration      → Future
Google Sheets        → Future
```

The Stitch screenshot is currently treated as
the primary visual reference for the first implementation,
not as a permanent restriction on the final dashboard.

---

# 55. Investment On Farm Dashboard (Two-Section Architecture & Downward Inline Drawer)

This specification defines the visual hierarchy, component architecture, and interaction
model for the DFARM Investment On Farm monitoring domain.

## 55.1 Navigation Architecture — Two-Section Single-Page UX (Terminology: Strictly "Section")

To provide non-technical users with an intuitive, executive-friendly experience while avoiding visual clutter,
the dashboard strictly adopts the user-mandated **"Section"** terminology (retiring the term "Layer") and
organizes content into **two cohesive analytical sections** on the `/investment/on-farm` route:

```text
[Global Filter Bar: Periode (Bulan Cutoff), Kebun, Afdeling, Komoditi, Fase Tanam]
[Section Navigation Tabs: Section 1 | Section 2]
  │
  ├── Section 1 — Ringkasan Eksekutif (Answers: "Bagaimana kondisi belanja investasi saat ini?")
  │     ├── 5 Reusable Metric Cards (Realisasi SAP YTD, Target RKAP YTD, Pagu Tahunan, Deviasi, Serapan %)
  │     ├── Realisasi SAP dibandingkan Rencana Anggaran (Discrete Monthly Bars 1–12, Lead Chart)
  │     ├── Perkembangan Belanja Kumulatif (Cumulative S-Curve through Cutoff)
  │     ├── Serapan Anggaran per Bulan (Monthly Absorption % with 100% Target Markline)
  │     ├── Perbandingan Realisasi antar Kebun (Horizontal Grouped Bar Chart with 5 Sorting Modes)
  │     ├── Distribusi Belanja menurut Komoditas & Fase Tanam (Center-total Donut + ViewLevelToggle + Ocean Earthy Glow + Inline Expandable Drawer)
  │     └── Quick Navigation Footer to Section 2
  │
  └── Section 2 — Eksplorasi Proyek & Aktivitas (Answers: "Aktivitas dan proyek mana yang membentuk realisasi?")
        ├── Reconciliation Discrepancy Banner (SAP Authoritative vs Rekap Reported)
        ├── Aktivitas dengan Realisasi Terbesar (2-Line Smooth Horizontal Scrollable Chips without horizontal scrollbar)
        ├── Rincian Proyek dan Struktur Biaya (Project WBS table & Cost Element table)
        │     └── Primary CTA: "Lihat Ringkasan Proyek" (Expands Downward Inline Drawer directly beneath the row)
        └── Navigation Footer to Section 1
```

### Section Navigation State Rules & Segmented Toggle Switch
- Rendered via `OnFarmLayerNavigation.vue` as a unified horizontal, pill-shaped segmented toggle switch:
  - Outer control: White background, `2px` blue accent border (`border-sky-500`), fully rounded pill radius (`rounded-full`), desktop height `50px`, centered max-width `440px`.
  - Sliding active pill: Rounded light-blue background (`bg-sky-100/90`) positioned behind the active segment with a smooth CSS transition (`transition-transform duration-300 ease-in-out`).
  - Option 1 (`General Summary`): `AiSearchLinesIcon` + label, active text in bold sky-950 and icon in sky-600.
  - Option 2 (`Detail Section`): `ZoomInAreaIcon` + label, active text in bold sky-950 and icon in sky-600.
  - Inactive state: Muted slate text (`text-slate-500`) and icon (`text-slate-400`).
  - Accessibility: Semantic `role="tablist"`, `role="tab"`, `:aria-selected`, and full keyboard navigation (Arrows / Enter / Space).
- Single-page view using Vue `v-show` conditional rendering to preserve chart instances, scroll states, and pagination without reloading.
- Global filter state (`selectedPeriod`, `isManualCutoff`, `selectedEstate`, `selectedCommodity`, `selectedPhase`, `selectedAfdeling`) is 100% preserved and shared across both sections.
- Tab 3 (old Transaction Journal page) is completely retired from the main navigation; transaction ledger inspection is embedded directly inside the Downward Inline Project Drawer.

## 55.2 Activity Chips — 2-Line Smooth Horizontal Scroll & Hierarchy

The activity cards in Section 2 communicate field work to non-technical users with smooth navigation and strict information hierarchy:
1. **2-Line Horizontal Scroll Layout**: Cards are arranged in a 2-row multi-column grid (`grid-rows-2 grid-flow-col`) with `auto-cols-[calc((100%-3*0.625rem)/4)]` on desktop. Exactly 8 cards display by default in 2 lines. When more than 8 activities exist, the container scrolls horizontally without clipping.
2. **Hidden Horizontal Scrollbar**: Styled with `.no-scrollbar` (`scrollbar-width: none; -ms-overflow-style: none; ::-webkit-scrollbar: display: none`) for a smooth, modern visual feel. Includes header arrow navigation buttons (`←` and `→`) for desktop ease.
3. **Verified Activity Name**: Primary prominent label derived from SAP `wbsDescription` (e.g. `Pemeliharaan Tanaman`).
4. **Honest Fallback**: When no descriptive name is available in the data, the chip explicitly displays `Aktivitas [code]` and `Nama aktivitas belum tersedia` (italic fallback subtext). Never infers names without verified data.
5. **Activity Code & Amount**: Monospace code (`Kode 18-03`) and compact Rupiah format (`formatRupiahCompact(totalCost)`).
6. **Contribution Percentage**: Labeled clearly as `Porsi [X]%` with accessible tooltip *"Porsi dari total realisasi yang ditampilkan"* to prevent confusion with budget absorption.
7. **Activity Selection & Quick Clear**: Clicking an activity chip toggles a local filter on related projects and displays an active-filter badge: `Aktivitas dipilih: [Nama] ✕`. Clearing restores the full exploration without altering global filters.

## 55.3 Downward Inline Project Drawer (`OnFarmProjectDrawer.vue`)

Instead of opening a floating modal or fixed slide-over overlay from the right edge, clicking on any project in Section 2 (via Project Definition or `Lihat Ringkasan Proyek` button) extends the content **downward directly beneath the project table row** (`<tr v-if="expandedProject === p.projectDefinition"><td colspan="7">...`), pushing the page down naturally without secondary popup dialogs or overlays.

### Visual Hierarchy & Master–Detail Layout
1. **Header & Project Financial Orientation**:
   - Indicator dot + Title: `Rincian Anggaran Proyek: [projectDefinition]`
   - Mapping Status Badge (`Mapped Rekap` vs `Belum Terpetakan`)
   - Program Code (e.g. `Program: 5K31/WL/26/08456`)
   - Subtitle: Kebun · Komoditas · Afdeling
   - Close / Collapse button (`✕`)
2. **4 Project-Level Financial Metric Cards**:
   - **Realisasi SAP**: Compact amount, full nominal subtext, transaction count, signed negative credit reversals count.
   - **Pagu RKAP YTD**: Compact amount, full nominal subtext (or `Level Program` note if consolidated).
   - **Deviasi / Selisih**: Compact deviation amount with `(Hemat)` or `(Defisit)` badge (or `—` for program-level).
   - **Serapan**: Absorption percentage with visual progress bar and total active spend contribution (`Porsi: X%`).
3. **Left Column — Struktur WBS Tree Navigation**:
   - Header with WBS count (`Struktur WBS (X)`) and quick sort action.
   - Instant search input: `Cari kode atau nama WBS...`.
   - 2-digit prefix grouping (e.g. `01: Pembibitan`, `12: LC TAD (X 1)`, `15: TB (TTI)`, `16: TB (TTI) - Pelindung`, `99: Alokasi & Lainnya`) with collapsible folders.
   - Child WBS items displaying verified suffix code (`99-01`, `12-04`), clean title-cased agronomic name, and SAP realization amount.
   - Active WBS highlighted with blue pill background and indicator.
4. **Right Column — WBS Inspector**:
   - **WBS Identity Header**: Selected WBS suffix and title, Project Definition context, SAP realization, and mutation count.
   - **Top 2 Insight Cards**:
     - *Porsi terhadap Realisasi Proyek*: SVG donut ring indicator showing exact contribution percentage against the project total.
     - *Ringkasan / Deskripsi WBS*: Contextual operational description derived from verified WBS and activity data.
   - **Segmented Inspector Tabs**:
     - **Tab 1: Ringkasan WBS**:
       - *Informasi WBS*: Key-value metrics (Kode, Nama, Mutasi, Realisasi SAP, Porsi Proyek).
       - *Material & Volume Fisik*: Validated material code, material description, UoM, aggregated quantity, and actual cost with `Lihat semua →` toggle. If no materials exist for the selected WBS, displays honest empty state *"Tidak ada data material untuk WBS ini"*.
       - *Realisasi per Periode*: Interactive monthly bar chart displaying monthly spend dynamics and highlighting highest and lowest periods.
     - **Tab 2: Beban Akuntansi**:
       - G/L cost elements table for the selected WBS with account code, description, actual cost, and mutation count.
       - Direct CTA banner to open the dedicated full transaction journal.
5. **Journal Transaction Navigation**:
   - One unified CTA: `Buka Jurnal Transaksi`, passing the project definition and selected WBS filter to the full transaction ledger in Section 2 without duplicating pagination or transaction tables inside the drawer.

## 55.4 Minimalist Icon Styling & Enterprise Theme Standards

- Replaces arbitrary icon containers with 32px bold (`stroke-width="2.2"`) standalone **Hugeicons** without background boxes (`no-bg`).
- **Production Theme**: Emerald green (`text-emerald-700`).
- **On-Farm Theme**: Sky blue (`text-sky-600` / `text-sky-700`).
- Every card on a page features a unique, contextually appropriate icon (zero repeating icons per page).

---

# 56. Data Source Management and Multi-Source UI/UX Architecture

This section specifies the user experience, component states, and interaction patterns for managing data sources (Development vs. Google Sheets) across DFARM dashboards.

## 56.1 Four-Dimensional Source State Model

To eliminate ambiguous UI states, the user interface must strictly decouple four separate dimensions of data source status:

1. **Selected Source (`id`)**: The user's intended source mode (`development` vs. `google-sheets`).
2. **Connection Status (`connectionStatus`)**: The connectivity and credential health of the external provider (`not-checked`, `checking`, `connected`, `failed`).
3. **Data Fetch State (`dataStatus`)**: The progress of active network transport (`idle`, `loading`, `success`, `empty`, `error`).
4. **Validation Status (`validationStatus`)**: The outcome of backend contract and semantic verification (`not-run`, `valid`, `warning`, `invalid`).

UI Rules:
- Selecting `google-sheets` must NEVER automatically mark the source as "Connected".
- A successful HTTP 200 response must NEVER be displayed as "Valid" until the schema validation payload verifies zero critical schema errors.
- A connection failure must never be masked as an empty dataset.

## 56.2 Data Source Management Page (`/data-source`)

The Data Source page serves as the centralized administrative hub for source governance:
- **Domain Switcher**: Tabs for independent domain control (`Produksi`, `Lead Measure Karet`, `Investasi On-Farm`, `Keuangan`, `Investasi Off-Farm`).
- **Available Sources List**: Displays cards for available source adapters with type badge (`Local Fixture`, `Cloud Spreadsheet`), active badge, and description.
- **Primary Source Selection**: An explicit radio card or button to select the active source for the domain.
- **Connection Health & Verification**:
  - `Periksa Koneksi` / `Refresh Data` button to trigger real-time connectivity and schema check on demand.
  - Live status indicator with timestamp of last successful sync.
- **Transparent Diagnostics**: Displays technical details (sheet names, cell ranges, record counts, detected columns, and non-fatal warnings) without exposing private spreadsheet IDs or API tokens.
- **Concise Content Standard**: Avoid duplicate helper text, unneeded placeholder alerts, or redundant status banners.

## 56.3 Dashboard-Level Source Context & Switching

Dashboards supporting multiple compatible data sources (such as Production Monitoring) provide contextual awareness and source controls directly on the dashboard page:

- **Source Selector / Trigger**:
  - Located within the dashboard header or secondary toolbar.
  - Reflects the exact reactive source state managed by `useDataSource()`.
  - Selecting a source immediately triggers a clean reload of dashboard records.
- **Stale Data Prevention**:
  - While switching or refreshing, prior records must be cleared immediately. The dashboard must display a dedicated loading indicator rather than continuing to render outdated metrics from the previous source.
- **Filter Preservation Policy**:
  - When switching sources, global filters (e.g. year, commodity, estate) are preserved ONLY IF their selected values exist in the new dataset.
  - If a filter value is invalid in the newly loaded source, it must automatically reset to the domain default (e.g. all commodities, all estates).
- **Single-Source Dashboards**:
  - Dashboards currently limited to a single operational mode (e.g., local development or prototype mode) display an informative status pill linked to `/data-source` but do NOT display an active source switch.

## 56.4 Consistent Failure & Edge-Case States

The UI must render distinct visual states for all failure and edge-case categories rather than collapsing them into a generic error message:

| State | Badge Color | User-Facing Message | Actionable Guidance |
| --- | --- | --- | --- |
| `Not Configured` | Slate / Gray | "Konfigurasi Belum Lengkap" | Inform user that spreadsheet ID or range environment variables are missing on the server. |
| `Not Checked` | Slate / Gray | "Belum Diverifikasi" | Provide "Periksa Koneksi" button to run live verification. |
| `Connecting / Loading` | Amber Pulse | "Memeriksa Koneksi..." / "Memuat Data..." | Display spinner / animated pulse; disable filter controls during fetch. |
| `Connected & Valid` | Emerald Green | "Terhubung · Valid" | Display record count and last checked timestamp. |
| `Authentication Failure` | Rose / Red | "Gagal Autentikasi Google" | Check Google ADC credentials or service account permissions. |
| `Access Denied` | Rose / Red | "Akses Spreadsheet Ditolak" | Confirm the target spreadsheet is shared with the configured Google identity. |
| `Schema Invalid` | Rose / Red | "Struktur Data Tidak Sesuai" | Detail missing columns or altered sheet headers in the diagnostics panel. |
| `Empty but Valid` | Amber Yellow | "Data Kosong" | Inform user that the sheet is connected and valid, but contains zero rows. |
| `Request Failure / Timeout`| Rose / Red | "Permintaan Waktu Habis (Timeout)" | Prompt user to verify network stability and retry. |

*UI Invariant: Never label schema or mapping errors as a "connection failure". Always distinguish credential/transport errors from data structure errors.*

## 56.5 Visual Consistency & Design Token Compliance

All source management UI components must adhere to the DFARM Design System:
- **Card Containers**: White card, `border border-slate-200/80`, `rounded-2xl`, subtle elevation `shadow-2xs`, and standard padding (`p-5 sm:p-6`).
- **Typography**: Subtitle font `text-xs sm:text-sm text-slate-500`, section titles `font-bold text-slate-900`.
- **Status Pills**: Fully rounded or `rounded-xl`, uppercase/semibold status text (`text-xs font-semibold`), accompanied by colored dot indicators (`size-2 rounded-full`).
- **Icons**: Authentic **Hugeicons** (`Database01Icon`, `File01Icon`, `ArrowUpRight01Icon`, `CheckmarkCircle02Icon`, `AlertCircleIcon`), styled with context-specific stroke weights.
- **Responsiveness**: Grid layouts collapse gracefully from multi-column desktop to single-column mobile without horizontal overflow or clipped text.


## Google Sheets-only dashboard policy (2026-12-07)

This policy supersedes earlier Development source selection and startup hydration guidance. Operational dashboards use the read-only Google Sheets API through Nitro. Retired Development selections in cookies or localStorage are ignored; only Google Sheets is selectable. No local fixture is a fallback on upstream failure. Development upload panels and source switching controls are retired. Existing local snapshots are not deleted. Test fixtures may remain for offline regression tests. Other settings and server credential configuration remain unchanged.

## Kayu production dashboard

Use the Production emerald theme, four KPI cards, area trend and compact rendemen trend inside Sorotan Analisis. Combine the contribution donut and stacked bars in one card with linked category colors and dimension/unit switches. Hasil Tebangan uses a full-height treemap on the left, and selected-class estate distribution with its interactive legend on the right. The independent kebun × jenis achievement matrix precedes the detail table. The footer on original Production Monitoring uses the selected dark-green navigation panel, with Kayu active and Gulpa marked planned. All Kayu visual components live under `app/components/dashboard/newcomodity/`.
