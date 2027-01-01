# Piyuo Counter Sample Server Dashboard Design Guide

**Status:** Implementation guideline
**Audience:** Coding agent implementing `piyuo-counter-server`  
**Companion documents:** Product & Architecture Plan and source-derived Technical Build Guide

## 1. Purpose

Build a clean, responsive developer-facing website that demonstrates how uploaded Piyuo Counter observations become meaningful traffic insights. It is a reference implementation, not a commercial analytics platform. Prioritize correctness, transparency, simplicity and privacy.

The Technical Build Guide is authoritative for wire fields, formulas and test fixtures. This document defines presentation and interaction. Do not invent fields or reproduce known mobile presentation bugs. All example values below are illustrative.

## 2. Visual language

- Use Next.js App Router, React, Tailwind CSS and Recharts, consistent with the product plan.
- Follow the App’s semantic palette in [the shared styles](../../app/globals.css). Use system light and dark appearance, solid card surfaces, blue for primary values in charts and actions, and gray for comparison bars.
- Use a system sans-serif font, tabular numerals for metrics, and clear hierarchy: page title, section heading, metric value, supporting caption.
- Use a centered content container (approximately 1200px maximum), a compact filter toolbar and consistent spacing. On narrow screens the Pass-by Traffic hero spans the full width above the four secondary cards.
- Avoid decorative illustrations, excessive badges, gradients, animations and dense administration controls. Do not rely on color alone for status or chart series.
- Use accessible labels, visible keyboard focus, sufficient contrast and keyboard-accessible chart alternatives or data tables.

## 3. Navigation and pages

The header shows **Piyuo Counter · Demo Server** and links to Overview, Dashboard, API Docs and GitHub. The overview displays **Piyuo Counter Sample Server**.

Overview explains how to connect to the official demo. Dashboard explores observations. API Docs documents the actual upload contract and examples. GitHub opens the repository in a new tab. The footer links to the Piyuo Counter App website. No Railway branding, SDK or hosting-specific UI.

## 4. Overview

Introduce the sample briefly and link to the official demo on local and other hosted instances. The **Try It Yourself** panel shows the public demo disclosure above the copyable upload URL, followed by the Counter setup steps. Link to **Open Dashboard** for uploaded observations, **Explore sample data** for bundled observations, and **API Docs** for the upload contract.

## 6. Traffic Insights — populated dashboard

```text
Traffic Insights                                     [Explore sample data]
Understand your recorded traffic.

Device       Target       Area          Business date    Dates with observations
[Device ▾]   People       Entire Scene  [Date] [Go]      [Date ▾]

December 22, 2026 · 07:00–19:00 · 720 min observed

Pass-by Traffic   Lingering   Avg. Stay    Avg. Occupancy    Peak Occupancy
200 /hr           87          12s          2.31              12
Recorded total 2,400

Pass-by Traffic
Compare with [Yesterday ▾]
[Selected date and historical values]

Business Periods
[Breakfast 07:00–09:00] [Lunch 11:30–13:30] [Dinner 17:00–19:00]

Hourly Activity                                      Display [Hourly rate ▾]
[Hourly chart]
View hourly data table
```

### Filters

Choose device, then detection target, then area and business date. Derive options from observations and show a static value for a single device, target or area. The categorical selection menus use buttons and an accessible listbox in a browser popover. Keep the native business date input so visitors can enter a date without observations. Dates with observations provide shortcuts to recorded days.

Global area ID 0 is Entire Scene. Summing overlapping custom areas would double-count activity. Default to the newest available business date for the selected device and target. Derive business dates from the payload’s civil fields. Store the filter selections in the URL and reset incompatible selections when a parent filter changes.

### Daily overview and selected insight

| Card | Primary value | Supporting information |
|---|---|---|
| Pass-by Traffic | Hourly rate | Recorded total |
| Lingering | Recorded total | Hourly rate in the selected insight by default |
| Avg. Stay | Visit-weighted duration | Completed visit sample count |
| Avg. Occupancy | Frame-weighted mean | Target from the filter toolbar |
| Peak Occupancy | Maximum sampled occupancy | Target from the filter toolbar |

The selected metric in the URL drives the insight heading, historical comparison, Business Periods, Hourly Activity and observation detail links. Each card links to its metric and the selected card uses an accent outline and checkmark. Additional metrics are available with the metric definitions. Entries and exits are available for custom areas only.

Compare with **None**, **Yesterday**, or **Same day last week**, relative to the selected business date. The daily comparison appears only when a historical period is selected. Event comparisons use rates in the daily comparison and business periods. Hourly Activity can display either rate or count.

### Business Periods

Use the selected metric across the server-configured windows. Each card names the period and shows its 24-hour time range, metric value, observed duration and percentage comparison when available. See [Business periods](analytics.md#business-periods) for coverage and configuration.

## 7. Metric semantics and formatting

- Recorded event totals and normalized hourly rates are different values. Rate = sum of matching event counts / observation-level covered seconds × 3600. Do not average slot rates or divide by nominal duration. Follow the Dart contract for area absence and zero-coverage stored rows; disclose observation-level coverage and missing area rows.
- Occupancy mean = total occupancy sum / total occupancy samples. Completed stay mean = total dwell seconds / completed visit count. Neither is coverage-adjusted. Maxima are not sums or means.
- Preserve full precision in calculations. Format event counts/rates and maximum occupancy with zero fractional digits; average occupancy with up to two decimals; dwell in compact duration (e.g. 2m 45s). Use 24-hour civil time and localized dates.
- Use an em dash for unavailable values. A measured zero is 0, not a dash. For maxima with no samples, display unavailable with a reason while preserving the core calculation result for compatibility tests.
- Show actual covered seconds or rounded observed minutes, not merely the elapsed interval. Do not claim unique people or vehicles: metrics represent tracker events.
- No Live, online, in-progress or camera-state labels. The website knows only uploaded observations.

## 8. Hourly chart and comparison

Use 24 civil-hour positions, with null for missing buckets. Draw a hollow baseline marker for unavailable selected-date values and a short colored bar for observed zero. Do not interpolate gaps or suppress the newest hour using the host clock. For event metrics offer a clearly labeled hourly-rate or recorded-count view; use appropriate units for dwell and occupancy. Default to hourly rate for consistency with the mobile insight semantics. The wireframe count/rate control is only applicable to event metrics.

Tooltips show civil hour, selected metric, unit, observed time, and comparison value if present. Clicking a populated hour opens its observation detail. Use a legend for primary/comparison series. Compare matching civil windows and like-for-like metrics; for partial days use the same exclusive cutoff and disclose both coverages. Percentage change = (primary − comparison) / comparison only for positive comparison baselines and available values. Do not present an increase as inherently good. Missing or zero baseline has no percentage change.

## 9. Observation detail

```text
< Traffic Insights
Pass-by Traffic · 041bfec6-8923-4b09-be5f-0fd11d3df7f5 · People · Entire Scene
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
| Storage or parsing failure | Show an unreadable selected day or comparison as unavailable. Mark affected filter choices as incomplete, keep healthy days navigable, and offer a retry for unavailable selections. |

Sample data must never silently replace an empty uploaded-data selection.

## 11. Sample mode and public demo

Load immutable bundled fixtures through the same analytics functions as uploaded data. Display a persistent Sample data label and an explicit way to return to uploaded observations. Do not use fixture expected results as dashboard inputs or copy samples into DATA_DIR.

Show complete uploaded device IDs and neutral area labels. Display a read-only ID for one device or a selector ordered by recent storage activity for multiple devices. Keep assignment and project IDs, supplied area names, and credentials out of HTML, client props, downloads, and logs. JSON inspection is available for bundled sample data. See the [filesystem guide](filesystem.md#public-sample-policy) for operating limits.

## 12. Implementation guidance

Keep filesystem and analytics modules server-only. Use Next.js server components for data retrieval and calculations; pass only the necessary serializable view model to client chart/filter components. Use request-time data rendering or appropriate revalidation so uploads appear on refresh. Do not create a separate REST API solely for the dashboard. POST /api/upload is the integration endpoint. Reuse formatting and metric definitions across cards, chart, tooltip and disclosure.

Suggested components: AppHeader, DashboardFilters, MetricCard, HourlyChart, ObservationSummary, ObservationDetail, EmptyState, SampleNotice. Names are suggestions, not required abstractions.

## 13. Version 1 scope

Required: overview connection instructions, device/target/area/date filters, recorded totals, hourly rates, weighted means, peaks, configurable business periods, hourly charts, yesterday and same-day-last-week comparisons, observation details, authorized JSON inspection, sample mode, API documentation and responsive layouts.

Deferred: monthly/yearly average profiles, recent-hour reconstruction and dwell histogram visualization. Preserve their source-derived technical contracts and fixtures for later use. No account system, live camera UI, database, object storage or cloud-specific integration.

## 14. Acceptance checklist

- [ ] Empty installation gives actionable connection instructions without fake zero metrics.
- [ ] Real uploads populate the dashboard after refresh.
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
