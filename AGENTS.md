# Agent Instructions

Read [README.md](README.md) for project status, [CONTRIBUTING.md](CONTRIBUTING.md) for workflow, and the [technical build guide](docs/server-build/README.md) before implementation. This repository is the standalone TypeScript server. Flutter paths in the blueprint refer to the upstream evidence checkout.

For implementation requests, follow [CONTRIBUTING.md](CONTRIBUTING.md), including creating the issue, pushing the issue branch, and opening the PR. Use an existing matching issue when available. If issue or branch setup is blocked, tell the maintainer before starting implementation.

## Implementation rules

- Follow the [upload protocol](docs/server-build/upload-protocol.md) and [runtime validation contract](docs/server-build/contract.ts). Accept same-business-date schema 2 observations at `POST /api/upload`. Acknowledge committed uploads with `{"v":1,"ok":true,"data":null}` and return non-2xx on failure. A valid empty upload is a no-op.
- Follow the [filesystem contract](docs/server-build/filesystem.md). Validate the whole request before writing, serialize atomic commits with one Node writer per `DATA_DIR`, and preserve the first committed observation for each device, target, granularity, and civil slot. Preserve unreadable files for recovery.
- Keep filesystem access, credentials, and analytics in server-only modules. Server Components read directly and pass only the required serializable view model to client charts. Keep the application portable across Node hosts with persistent storage.
- Apply the [analytics rules](docs/server-build/analytics.md) to original five-minute rows for one device and target at a time. Use business-local civil fields for dates and slots, server UTC for receipts and retention, and area 0 for Entire Scene. Preserve distinctions between recorded totals, normalized rates, observed zero, and unavailable data.
- Use the [dashboard guideline](docs/server-build/DASHBOARD_DESIGN_GUIDELINE.md) for version 1 scope and presentation. Use explicit, immutable sample data through the same calculators. Public demo views use opaque aliases and neutral labels. Full raw inspection requires sample data or authorized private access. Keep raw uploads and credentials out of Git, public responses, and logs.

## Verification and documentation

- Treat the [Dart-generated expectations](docs/server-build/fixtures/README.md) as compatibility checks. Consume the portable JSON in Vitest. Regenerate fixtures only in the pinned Flutter evidence checkout.
- Cover validation and error statuses, concurrent and repeated uploads, failed writes, civil-time boundaries, and missing versus zero values when changing those paths. Use the verification steps in [CONTRIBUTING.md](CONTRIBUTING.md).
- Use the technical guide and fixtures for protocol and calculations, and the dashboard guideline for presentation and version 1 scope. Record discrepancies before implementing ambiguous behavior. Get owner confirmation for unresolved publication and access decisions.
- Update the affected blueprint and root guides when commands, layout, or contracts change. Keep detailed specifications in `docs/server-build/`.
