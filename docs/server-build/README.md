# Technical Build Guide for Piyuo Counter Sample Server

The sample demonstrates the full path from a Counter upload to a traffic metric. It uses one Next.js application and a writable filesystem so developers can follow and customize the implementation. Production use is outside its scope.

The Flutter evidence is pinned to commit `fc038ef9abfbef0585017683f7d322b6d6368ae6` of the Piyuo Counter repository. Source paths throughout the guide are verification references. The server implementation and its Vitest suite can run from this package and the product plan without the Flutter checkout. The application and Vitest suite import the portable JSON and Zod contract directly from this directory. See the [root README](../../README.md) for install and launch commands.

| Read in this order | Use it for |
|---|---|
| [Upload protocol and observation model](upload-protocol.md) | Endpoint, HTTP behavior, data fields, versioning, time, local storage evidence |
| [TypeScript types and Zod schemas](contract.ts) and [JSON Schema](payload-schema-v2.json) | Runtime request validation and the API Docs schema download |
| [Filesystem and operating policy](filesystem.md) | Daily files, concurrency, crash recovery, limits, privacy |
| [Analytics and presentation](analytics.md) | Metrics, rollups, comparisons, labels, page mapping |
| [Dart compatibility fixtures](fixtures/README.md) | Portable datasets, expected results, generation and acceptance tests |

## Design principles

- **Educational value first.** Follow the observation lifecycle with explicit data flow, clear module responsibilities, small functions, and tests that double as examples. Optimize only for a demonstrated problem.
- **One application and a filesystem.** Keep data access close to the upload and dashboard handlers. Leave databases, storage adapters, queues, distributed coordination, tenancy, and cloud integrations to projects that need them.
- **Correctness and compatibility.** Keep the app’s wire contract, business-local calendar, first-committed values on retries, and distinction between missing data and recorded zero. Calculate rates from observed coverage and align historical periods by business-local time.
- **Basic safeguards.** Validate the entire request, bound body size and concurrent work, enforce safe filesystem paths, and report useful errors. Keep hosted-demo presentation policy at the UI boundary and operational limits with the handler or storage they protect.
- **Feature decisions.** Add features or dependencies when they teach the integration, preserve correctness, or solve a demonstrated security, reliability, or usability problem. Choose the simplest implementation that works and document limits outside the sample’s scope.

## Implementation order

1. Scaffold a single App Router application. Add the Overview, Dashboard, and API Docs routes and the shared GitHub link. Set the default storage directory in [server.config.ts](../../server.config.ts) and ignore real data and credentials in Git. Use mutually compatible stable package versions. Keep Node's filesystem and request handling on the server. Confirm that `npm install`, `npm run dev`, `npm run build`, and `npm start` work without a cloud account.
2. Implement the upload schema and pure identity helpers. Test valid payloads and unsupported versions, unknown fields, null optional fields, boundary dates, invalid types and histograms, same-date enforcement, and empty upload handling. Keep wire inputs distinct from derived dashboard view models.
3. Implement filesystem read, merge, listing, and atomic commit. Implement the single POST route, stream byte limits, and return success after commit. Use a temporary `DATA_DIR` in integration tests. Exercise a retry after response loss, conflicting duplicate values, concurrent requests, disk/write failure, and restart. Test against a real Counter client before presenting this as a live integration.
4. Port the pure metric and rollup functions and load the fixture expectations in Vitest. Use the same fixtures to verify observations, hourly series, missing data, comparisons, and SQL-independent filesystem behavior. Compute from the original five-minute source rows. Materialized summaries are unnecessary.
5. Implement the page mapping and explicitly labeled sample mode. Send serializable chart view models to Recharts. Add the API Docs page, observation disclosure, and raw JSON inspection for authorized data. Verify empty and observed-zero states separately.
6. Apply the demo policy and measure actual representative payload sizes and storage growth. Test upload limits, metadata projection, and sample data isolation. Publish README content including the project and demo links once known, screenshots, quick start, API, storage, analytics, config, security, development, generic deployment requirements, and the approved license.

## Modules and data flow

**Piyuo Counter App → upload API → validation → filesystem → retrieval → metrics → dashboard**

Follow the [source map in the README](../../README.md#follow-an-observation-through-the-code). The upload handler parses bounded UTF-8 JSON, checks it against the app-compatible schema, and acknowledges after storage succeeds. A dashboard request selects stored rows, applies the same metric functions used by bundled samples, and renders the chart and detail view. Node.js handles filesystem access on the server. One process writes to each storage directory.

## Source disagreements and decisions to confirm

| Topic | Source finding and recommended decision |
|---|---|
| Upload path | The app uses the configured full URL. Adopt `/api/upload` for this reference server. Confirm the final public origin and GitHub links before publication. |
| Protocol versions | Historical `docs/payload-*-v1.json` and `packages/core_domain/lib/telemetry/upload.json` use obsolete shapes. Use request schema 2 and response envelope version 1. SQLite migration version, local observation storage version, and queue row version are independent. |
| Success and failure | Non-2xx reliably fails. Almost any 2xx body is treated as success. Always wait for persistence and use a non-2xx status for failure. |
| Timeout, metadata and retention | Stale source comments mention a 30-second timeout and appending business IDs to custom URLs. The transport applies no explicit deadline and IDs are JSON fields. The seven-day client retention is for queue and upload logs, while local analytics is independent. |
| Day total and presence | The `DaySummary.dailyTotal` comment says hourly totals feed daily totals, while `SummaryBuilder` uses raw five-minute rows. Active metrics use frame-weighted occupancy and completed-visit dwell. Presence fields support disclosure, while the optional time-weighted estimate in the payload guide is outside the app dashboard. |
| Dwell details and equation | Some mobile grand-total paths feed dwell **minutes** to a **seconds** formatter and render the event-rate equation for non-rate metrics. Preserve the verified Dart core and per-slot calculations in seconds and show the equation appropriate to each metric. |
| Coverage and area history | The Dart rate denominator is observation-level coverage, even when a requested area is missing from some inputs. An area's configuration history and coverage are unavailable. Show the disclosure and confirm product expectations before offering area-specific coverage or combining a reused ID across known configuration changes. |
| Wall clock and “Today” | Wire data lacks a timezone. Default to the most recent uploaded business date and show its date. Enable relative “Today” only with an explicit server-managed business timezone. Preserve historical comparisons relative to the selected business date. |
| Demo access | The sample accepts uploads without a token. Operating limits and public projections are in the filesystem guide. Device UUIDs and free-text metadata must stay out of public raw exports. |
| Product choices | MIT remains subject to approval. Real device integration requires verification with a Counter installation. |

## Version 1 implementation decisions

- All uploads use the same shared rate limiter.
- Public views show complete device IDs and neutral area labels. JSON inspection is available for bundled sample data.
- The hourly chart and its accessible data table preserve missing buckets and measured zero. Charts, cards and detail subtotals use original observations directly. A zero-coverage row can display the stored event count in detail, but has no individual rate.
- Calendar rollups are available for compatibility checks. Monthly and yearly average profiles, business-period presets, and recent-hour reconstruction remain deferred as specified by the dashboard guideline.
- For launch, measure sizes using representative device uploads and confirm admission limits, site origin, read access, contact/deletion handling, and license. Verify a real-device upload from the intended network.

The Next.js configuration disables framework-managed agent rules and upgrade prompts so starting the development server preserves the repository's own agent instructions.

## Development

Use Node.js 24 LTS and npm. Run `npm ci` and `./scripts/check.sh` from the repository root. To run the compiled sample locally, run `npm run build` and `npm start`. The script runs tests, lint, type checking, and the production build. It attempts all four checks and exits nonzero if any fails.

The [Application Checks workflow](../../.github/workflows/application-checks.yml) installs Node.js 24 and the locked dependencies, then runs the same script on pull requests to `main`. GitHub reports the result on the pull request.

Add focused Vitest tests for new behavior. Use the [Dart-generated compatibility fixtures](fixtures/README.md) for contract and metric checks and a temporary `DATA_DIR` for filesystem integration tests.

The included smoke test uses synthetic observations. Confirm a real Counter upload before claiming device integration. To run the repeatable production smoke check against a temporary storage directory, run `npm run smoke` (or `node scripts/smoke.mjs --skip-build` to reuse an existing `.next` build).

### Debug in VS Code

Open the repository in VS Code and choose a profile in **Run and Debug**. **Next.js: debug server** starts the development server on port 3000. **Next.js: debug browser** opens Chrome against a server already running on port 3000. **Next.js: debug full stack** starts Next.js on port 3000, waits until it is ready, and opens one Chrome debug session. Free port 3000 before using either profile that starts Next.js. Stopping either debugger in a full-stack session stops both.

The profiles filter out source maps that can trigger VS Code warnings in Turbopack’s development runtime and Next.js’s bundled React Server Components client. Application source maps stay enabled. The React DevTools prompt and `[HMR] connected` are normal development messages.
