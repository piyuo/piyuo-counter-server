# Piyuo Counter Server — Dashboard Design Guideline

**Status:** Version 1 implementation guideline  
**Audience:** Coding agent implementing `piyuo-counter-server`  
**Companion documents:** Product & Architecture Plan and source-derived Technical Build Guide

## 1. Purpose

Build a clean, responsive developer-facing website that demonstrates how uploaded Piyuo Counter observations become meaningful traffic insights. It is a reference implementation, not a commercial analytics platform. Prioritize correctness, transparency, simplicity and privacy.

The Technical Build Guide is authoritative for wire fields, formulas and test fixtures. This document defines presentation and interaction. Do not invent fields or reproduce known mobile presentation bugs. All example values below are illustrative.

## 2. Visual language

- Use Next.js App Router, React, Tailwind CSS and Recharts, consistent with the product plan.
- Use a restrained, light, neutral interface, subtle borders, modest corner radii and one muted blue accent for primary charts and actions. Use a distinct neutral or muted secondary color for comparisons.
- Use a system sans-serif font, tabular numerals for metrics, and clear hierarchy: page title, section heading, metric value, supporting caption.
- Use a centered content container (approximately 1200px maximum), generous whitespace and consistent spacing. On desktop use four filter columns and two to four metric columns; stack or wrap on narrow screens.
- Avoid decorative illustrations, excessive badges, gradients, animations and dense administration controls. Do not rely on color alone for status or chart series.
- Use accessible labels, visible keyboard focus, sufficient contrast and keyboard-accessible chart alternatives or data tables.

## 3. Navigation and pages

Persistent header: **Piyuo Counter Server** | Overview | Dashboard | API Docs | GitHub.

Overview explains connection and ingestion status. Dashboard explores observations. API Docs documents the actual upload contract and examples. GitHub links to the repository. No Railway branding, SDK or hosting-specific UI.

## 4. Overview — no observations

```text
Piyuo Counter Server        Overview  Dashboard  API Docs  GitHub
-----------------------------------------------------------------
Your traffic. Your server.
Receive, store and explore Piyuo Counter observations.
Open source · Local filesystem · No database

Uploaded observations                             [Dashboard]
Sample data                               [Explore sample data]

+---------------------------------------------------------------+
| Waiting for observations                                      |
| No observation data has been received yet.                    |
|                                                               |
| Upload server URL                                             |
| [ configured reachable URL /api/upload              ] [Copy] |
|                                                               |
| 1. Open Piyuo Counter.                                        |
| 2. Choose Your Own Server.                                    |
| 3. Enter the full server URL.                                 |
| 4. Start monitoring; wait for a completed five-minute slot    |
|    and scheduled upload, or use Upload Now.                   |
+---------------------------------------------------------------+
[API documentation]
```

Use the actual configured public or LAN-reachable URL; never hardcode an example IP as the real endpoint. Explain that localhost on a phone refers to the phone, that LAN/firewall access may be required, and that saving a URL does not prove connectivity. Do not show zero-filled KPIs. Distinguish no uploads from storage errors. Explain that Dashboard shows observations uploaded to the server. Give Piyuo’s built-in examples their own section and link.

## 5. Overview — with observations

```text
Observation server
Uploaded observations                             [Dashboard]
Sample data                               [Explore sample data]

[ Devices: 2 ] [ Retained observations: 1,428 ] [ Stored: 486 KB ]

Devices
Device 01   People, Vehicles   864 observations   Last receipt: ...  >
Device 02   Vehicles           564 observations   Last receipt: ...  >

Filesystem storage · Observations are stored as local JSON files.
[Copy upload URL]  [API documentation]
```

Show actual retained counts and actual file bytes, with their scope clearly labeled. Use a permitted device ID or alias, not invented camera names. Show last accepted server receipt with explicit timezone (UTC is acceptable); a retry can update it. Do not infer online/offline, camera status, or current monitoring from receipts. Selecting a device opens its dashboard.

## 6. Traffic Insights — populated dashboard

```text
Traffic Insights                                     [Sample data*]

Device             Target             Area              Business date
[Device 01    v]   [People       v]   [Entire Scene v]  [Dec 22, 2026]
Comparison [None v]             *Only when sample source is selected

Observations from 07:00–19:00 · Based on 720 min
+----------------------------------------------------------------+
| Pass-by Traffic                                                |
| 2,400                         200 /hr                          |
| Recorded total                Hourly rate                      |
+----------------------------------------------------------------+
+------------------------------+---------------------------------+
| Lingering                    | Avg. Completed Stay             |
| 87                           | 12s                             |
| Recorded total               | Completed visits                |
+------------------------------+---------------------------------+
| Average Occupancy            | Maximum Occupancy               |
| 2.31 people                  | 12 people                       |
+------------------------------+---------------------------------+

Hourly traffic                          [Metric v] [Rate / Count]
|                   ▇                                            |
|       ▃ ▄ ▃     ▆ █ ▅       ▅ ▆                                |
+----------------------------------------------------------------+
00:00                    12:00                             23:00

Observation summary
Recorded observations: 144     Observed time: 12h
[Inspect observations]
```

### Filters

Choose device, then detection target, then area and business date. Derive options from available observations. Global area ID 0 is Entire Scene; never sum overlapping custom areas to reconstruct it. Default to the newest available business date for the selected device/target. Do not use the server clock to infer Today: the payload has no timezone. Support selecting a date with no data. Keep filters in URL query parameters where practical. Reset incompatible selections when a parent filter changes. Comparison options for V1: None, Yesterday, Same day last week, relative to the selected business date.

### KPI cards

| Card | Primary value | Supporting information |
|---|---|---|
| Pass-by Traffic | Recorded total | Separate hourly rate and observed time |
| Lingering | Recorded total | Hourly rate when selected for chart/details |
| Avg. Completed Stay | Visit-weighted duration | Completed visit sample count |
| Average Occupancy | Frame-weighted mean | People or vehicles |
| Maximum Occupancy | Maximum sampled occupancy | People or vehicles |
| Longest Completed Stay | Maximum completed duration | Available in metric selector/details; optional extra card |

Use the exact source-derived metric labels and semantics. Clicking a metric card selects its chart metric. Provide a clear selected state and a detail link. Entries/Exits are custom-area-only; additional supported metrics may be exposed through a selector without crowding the main dashboard.

## 7. Metric semantics and formatting

- Recorded event totals and normalized hourly rates are different values. Rate = sum of matching event counts / observation-level covered seconds × 3600. Do not average slot rates or divide by nominal duration. Follow the Dart contract for area absence and zero-coverage stored rows; disclose observation-level coverage and missing area rows.
- Occupancy mean = total occupancy sum / total occupancy samples. Completed stay mean = total dwell seconds / completed visit count. Neither is coverage-adjusted. Maxima are not sums or means.
- Preserve full precision in calculations. Format event counts/rates and maximum occupancy with zero fractional digits; average occupancy with up to two decimals; dwell in compact duration (e.g. 2m 45s). Use 24-hour civil time and localized dates.
- Use an em dash for unavailable values. A measured zero is 0, not a dash. For maxima with no samples, display unavailable with a reason while preserving the core calculation result for compatibility tests.
- Show actual covered seconds or rounded observed minutes, not merely the elapsed interval. Do not claim unique people or vehicles: metrics represent tracker events.
- No Live, online, in-progress or camera-state labels. The website knows only uploaded observations.

## 8. Hourly chart and comparison

Use 24 civil-hour positions, with null for missing buckets and a visible zero baseline marker for observed zero. Do not interpolate gaps or suppress the newest hour using the host clock. For event metrics offer a clearly labeled hourly-rate or recorded-count view; use appropriate units for dwell and occupancy. Default to hourly rate for consistency with the mobile insight semantics. The wireframe count/rate control is only applicable to event metrics.

Tooltips show civil hour, selected metric, unit, observed time, and comparison value if present. Clicking a populated hour opens its observation detail. Use a legend for primary/comparison series. Compare matching civil windows and like-for-like metrics; for partial days use the same exclusive cutoff and disclose both coverages. Percentage change = (primary − comparison) / comparison only for positive comparison baselines and available values. Do not present an increase as inherently good. Missing or zero baseline has no percentage change.

## 9. Observation detail

```text
< Traffic Insights
Pass-by Traffic · Device 01 · People · Entire Scene
Dec 22, 2026 · 10:00–11:00

Recorded count: 143      Hourly rate: 156 /hr
Based on 55 minutes of monitoring

Time       Count      Observed seconds
10:00        13              300
10:05        13              300
10:10        13              300
10:15        13              300
10:20         —                —
10:25        13              300
10:30        13              300
10:35        13              300
10:40        13              300
10:45        13              300
10:50        13              300
10:55        13              300
Subtotal    143            3,300

143 / 3,300 × 3,600 = 156 /hr
[Inspect JSON — when authorized]
```

Enumerate all 12 five-minute slots for an hour, using display-only placeholders for missing slots. Do not persist placeholders. For missing selected areas show metric dash; for stored zero coverage explain unavailability for rate purposes and retain the original value for authorized raw inspection. Use Count for events and Value for other metrics. Show only the applicable equation: rate for events, weighted numerator/denominator for means, maximum for peaks. Never apply the rate equation to dwell or occupancy. Raw inspection is schema-supported original observations or a clearly labeled reconstructed selection, not an invented original HTTP request history.

## 10. Empty, loading and error states

| State | Presentation |
|---|---|
| No uploads anywhere | Waiting for observations, connection instructions, sample-data action |
| No records for selection | No observations for this device, target, area and date; change filters |
| Observed zero traffic | Numeric zero with positive observed time |
| Missing samples | Dash and explanation, e.g. No completed visits |
| Partial coverage | Show observed time and gaps; do not imply continuous monitoring |
| Loading | Lightweight skeleton or loading text; preserve filter context |
| Storage or parsing failure | Show an unreadable selected day or comparison as unavailable. Mark Overview summaries and affected filter choices as incomplete, keep healthy days navigable, and offer a retry for unavailable selections. |

Sample data must never silently replace an empty uploaded-data selection.

## 11. Sample mode and public demo

Load immutable bundled fixtures through the same analytics functions as uploaded data. Display a persistent Sample data label and an explicit way to return to uploaded observations. Do not use fixture expected results as dashboard inputs or copy samples into DATA_DIR.

Public demo mode uses opaque device aliases and neutral area labels. Do not expose original UUIDs, assignment/project IDs, user-provided area names or credentials in HTML, client props, downloads or logs. Full raw JSON is available only for sample data or appropriately authorized private deployments. Show a clear public-data warning, seven-day viewing retention and best-effort availability; explain periodic physical cleanup. Keep private Piyuo data separate. Follow the Technical Build Guide for limits, retention and authorization. The hosting provider is not part of the UI.

## 12. Implementation guidance

Keep filesystem and analytics modules server-only. Use Next.js server components for data retrieval and calculations; pass only the necessary serializable view model to client chart/filter components. Use request-time data rendering or appropriate revalidation so uploads appear on refresh. Do not create a separate REST API solely for the dashboard. POST /api/upload is the integration endpoint. Reuse formatting and metric definitions across cards, chart, tooltip and disclosure.

Suggested components: AppHeader, OverviewEmpty, OverviewStatus, DeviceList, DashboardFilters, MetricCard, HourlyChart, ObservationSummary, ObservationDetail, EmptyState, SampleNotice, DemoNotice. Names are suggestions, not required abstractions.

## 13. Version 1 scope

Required: overview states, device/target/area/date filters, recorded totals, hourly rates, weighted means, peaks, hourly charts, yesterday and same-day-last-week comparisons, observation details, authorized JSON inspection, sample mode, API documentation and responsive layouts.

Deferred: monthly/yearly average profiles, configurable business periods, recent-hour reconstruction and dwell histogram visualization. Preserve their source-derived technical contracts and fixtures for later use. No account system, live camera UI, database, object storage or cloud-specific integration.

## 14. Acceptance checklist

- [ ] Empty installation gives actionable connection instructions without fake zero metrics.
- [ ] Real uploads populate overview and dashboard after refresh.
- [ ] Device and target selection never mixes incompatible observations.
- [ ] Entire Scene uses area 0, not a sum of custom areas.
- [ ] Latest business date is derived from observations, independent of host timezone.
- [ ] KPI, chart and detail calculations pass the shared Dart-generated fixtures.
- [ ] Missing, zero, partial coverage and no-sample cases are visually distinct.
- [ ] Rate and recorded count are clearly distinguished throughout.
- [ ] Chart gaps, comparison alignment and detail boundaries are correct.
- [ ] Sample data is explicit and independent of persisted uploads.
- [ ] Public demo projections do not leak private metadata or raw uploads.
- [ ] Loading and storage errors are distinguishable from empty states.
- [ ] Keyboard navigation and narrow-screen layouts are usable.
- [ ] No Railway-specific UI, dependencies or configuration.

## 15. Decisions and limitations

The wireframes, spacing, component names and illustrative numbers are design proposals, not pixel-perfect requirements. The 143-count detail example uses eleven equal counts to keep its arithmetic consistent. Actual upload fields, supported metrics, response semantics and fixture expectations must be taken from the Technical Build Guide. The underlying fixture files and source code have not been independently executed or verified in preparing this guideline. If the documents disagree on a calculation, use verified source-derived semantics and document the discrepancy before implementation.
