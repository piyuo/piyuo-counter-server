# Piyuo Counter Server

A self-hosted reference server for [Piyuo Counter uploads](docs/server-build/upload-protocol.md). It receives five-minute pedestrian and vehicle observations, stores one JSON file per device and business date, and turns those observations into historical traffic insights. Uploads contain aggregate observations without camera frames or tracking IDs.

## Development status

This checkout contains the build blueprint, compatibility fixtures, and GitHub workflow. The application scaffold is the first implementation task. The server and its tests run independently of the Flutter checkout.

## Build from the blueprint

Read the [technical build guide](docs/server-build/README.md) for the implementation order and module layout. Use the following references for each part of the application.

| Area | Source |
| --- | --- |
| Upload endpoint, response behavior, and observation identity | [Upload protocol](docs/server-build/upload-protocol.md), [TypeScript and Zod contract](docs/server-build/contract.ts), [JSON Schema](docs/server-build/payload-schema-v2.json) |
| Daily files, atomic writes, retention, and public demo policy | [Filesystem guide](docs/server-build/filesystem.md) |
| Metric formulas, units, and comparisons | [Analytics guide](docs/server-build/analytics.md) |
| Pages, interactions, and version 1 scope | [Dashboard design guideline](docs/server-build/DASHBOARD_DESIGN_GUIDELINE.md) |
| Expected protocol and analytics results | [Dart-generated JSON fixtures](docs/server-build/fixtures/README.md) |

Build in this order.

1. Scaffold a single npm-managed Next.js App Router app with Node.js LTS, TypeScript, React, Tailwind CSS, Recharts, Zod, and Vitest.
2. Implement `POST /api/upload` with schema 2 validation, bounded request parsing, and retry-safe atomic JSON storage.
3. Verify metric calculations against the fixtures, then build Overview, Dashboard with observation drill-down, and API Docs. Include explicit sample mode and historical comparisons for Yesterday and Same day last week.
4. Verify a real Counter upload before claiming client integration. Confirm the public URL, access policy, demo limits, and license with the owner before publication.

## Local setup after scaffolding

Run from the repository root once `package.json` and its scripts exist.

```sh
npm install
npm run dev
```

The scaffold should provide `.env.example` with `DATA_DIR=./data` and `DEMO_MODE=false`. Run one Node.js writer per `DATA_DIR` on a persistent, writable volume outside public assets. For a production build, run `npm run build` and then `npm start`.

In the Counter app, select **Your Own Server** and enter the full reachable URL ending in `/api/upload`. Use a LAN address for a phone on the same network or a reachable HTTPS endpoint. After a five-minute window closes, wait for the scheduled upload or use **Upload Now**.

Read [AGENTS.md](AGENTS.md) for implementation rules and [CONTRIBUTING.md](CONTRIBUTING.md) for the issue, verification, and PR workflow.
