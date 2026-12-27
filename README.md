# Piyuo Counter Sample Server

[Try the official demo](https://piyuo-counter-server-production.up.railway.app). Open **Explore sample data** to see the dashboard without uploading anything.

Piyuo Counter Sample Server is an open-source educational project for developers learning to build a custom server for Piyuo Counter. It demonstrates how to receive, validate, store, and visualize five-minute traffic observations using a single application and local JSON files.

The implementation is intentionally simple, designed for learning and customization, and not intended for production use.

Uploads contain aggregate counts and measurements without images, location coordinates, or tracking IDs. Observations and device IDs sent to the shared demo may be publicly accessible. The demo may remove observations automatically. For isolated or long-term testing, run the sample server on your own computer.

## Quick start

Use Node.js 24 LTS and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Use **Explore sample data** to try the dashboard before sending an upload. Samples use the same calculators and never enter the storage directory.

## Send observations

To send observations from Piyuo Counter, choose **Your Own Server** and enter a full URL ending in `/api/upload`. For the [official demo upload endpoint](https://piyuo-counter-server-production.up.railway.app/api/upload), leave the token blank. For your own server, use its reachable LAN address or HTTPS hostname. After a five-minute window closes, use **Upload Now** or wait for the scheduled upload, then open the dashboard on the server you uploaded to.

Send the bundled fixture to your local server with curl.

```sh
curl -i http://localhost:3000/api/upload \
  -H 'Content-Type: application/json' \
  --data-binary @docs/server-build/fixtures/normal.upload.json
```

A successful response is `{"v":1,"ok":true,"data":null}`. Choose **Open Dashboard** to see the stored observation. The site's **API Docs** page documents the contract and provides example and schema downloads.

Observations are stored as one JSON file per device per business day in `./data/<device-id>/YYYY-MM-DD.json`. Edit [`server.config.ts`](server.config.ts) to change the storage directory.

## Follow an observation through the code

| Stage | Source |
| --- | --- |
| Receive a JSON upload and acknowledge it after storage | [Upload route](app/api/upload/route.ts) and [request handler](lib/observations/receive.ts) |
| Validate the schema, date, and observation fields | [Upload validation](lib/observations/validation.ts) and [Zod contract](docs/server-build/contract.ts) |
| Merge retries, store daily JSON, and read observations | [Filesystem storage](lib/storage/filesystem.ts) |
| Select a device and business date and align a historical comparison | [Dashboard data loader](lib/insights/dashboard.ts) |
| Aggregate rows and calculate rates using recorded coverage | [Aggregation](lib/analytics/aggregation.ts) and [metrics](lib/analytics/metrics.ts) |
| Present insights and individual five-minute observations | [Dashboard](app/dashboard/page.tsx) and [observation detail](app/dashboard/observations/page.tsx) |

## Further documentation

- [Upload API and observation format](docs/server-build/upload-protocol.md)
- [Technical build guide and development commands](docs/server-build/README.md)
- [Contribution workflow](CONTRIBUTING.md)
- [Release and hosted demo maintenance](docs/releases.md)
