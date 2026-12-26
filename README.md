# Piyuo Counter Server

A self-hosted reference server for [Piyuo Counter uploads](docs/server-build/upload-protocol.md). It receives five-minute pedestrian and vehicle observations, stores daily JSON files, and shows historical traffic insights. Uploads contain aggregate observations without camera frames or tracking IDs.

## Official demo

Open the [official Piyuo Counter Server demo](https://piyuo-counter-server-production.up.railway.app) and choose **Explore sample data** to try the dashboard with Piyuo’s bundled examples.

## Quick start

Use Node.js 24 LTS and npm. From the repository root:

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Use **Explore sample data** to try the dashboard before sending an upload. Samples use the same calculators and never enter the storage directory.

To connect a phone, set `UPLOAD_ORIGIN` in `.env.local` to the server's reachable LAN or HTTPS origin and restart the server. In Counter, choose **Your Own Server** and enter the full URL shown on Overview, including `/api/upload`. After a five-minute window closes, wait for the scheduled upload or use **Upload Now**. For a local smoke test with synthetic data:

```sh
curl -i http://localhost:3000/api/upload \
  -H 'Content-Type: application/json' \
  --data-binary @docs/server-build/fixtures/normal.upload.json
```

A successful response is `{"v":1,"ok":true,"data":null}`. On Overview, choose **Dashboard** and select your device to see the stored observation. The site's **API Docs** page documents the contract and provides example and schema downloads.

## Storage and analytics

Use one Node.js writer per `DATA_DIR` on a persistent, writable volume. The server validates every observation before changing files, replaces daily files atomically, and preserves the first committed values for each device, target and five-minute civil slot. The dashboard calculates recorded totals, normalized rates, frame-weighted occupancy, completed stay durations and peaks directly from those original rows. Yesterday and Same day last week align by business-local time and share the primary day's cutoff.

For production, run `npm run build` and `npm start`. Keep the storage volume outside public assets and Git. The default `./data` is ignored. Put confidential deployments behind HTTPS and an authorized private read boundary. Write admission is configured separately.

| Environment variable     | Default  | Purpose                                                                                                                                                   |
| ------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATA_DIR`               | `./data` | Private persistent storage root                                                                                                                           |
| `UPLOAD_ORIGIN`          | Unset    | Reachable HTTP or HTTPS origin used for the Overview upload URL                                                                                           |
| `PIYUO_UPLOAD_TOKEN`     | Unset    | Optional bearer credential for private writes, required to admit demo writes                                                                              |
| `DEMO_MODE`              | `false`  | Public projections, seven-day viewing retention, global admission budget and 100 MB committed storage cap. Use a separate volume from private data.       |
| `PRIVATE_RAW_INSPECTION` | `false`  | Enable reconstructed observation JSON behind an authorized private read boundary. Sample JSON is always available and demo upload JSON is never rendered. |

Demo observations expire seven days from first receipt. Cleanup occurs at startup and during uploads. A retry preserves the original expiry while a slot is retained. Confirm admission, data access, contact/deletion handling, the deployment origin and the license with the owner before publishing a public demo.

## Development

Use Node.js 24 LTS and npm. Install the locked dependencies with `npm ci` from the repository root, then run `./scripts/check.sh`. From another directory, invoke the script using a path to the checkout. The script runs tests, lint, type checking, and the production build. It attempts all four checks and exits nonzero if any fails.

The [Application Checks workflow](.github/workflows/application-checks.yml) installs Node.js 24 and the locked dependencies, then runs the same script on pull requests to `main`. GitHub reports the result on the pull request. The check is informational until the maintainer makes it required in GitHub branch rules.

Add focused Vitest tests for new behavior. Use the [Dart-generated compatibility fixtures](docs/server-build/fixtures/README.md) for contract and metric checks and a temporary `DATA_DIR` for filesystem integration tests. See the [technical build guide](docs/server-build/README.md) for the protocol, filesystem rules, calculations, and dashboard scope. Follow the [contribution workflow](CONTRIBUTING.md) for issue setup, verification, and review.

The included smoke test uses synthetic observations. Confirm a real Counter upload before claiming device integration. To run the repeatable production smoke check against isolated temporary private and demo instances, run `npm run smoke` (or `node scripts/smoke.mjs --skip-build` to reuse an existing `.next` build).

### Debug in VS Code

Open the repository in VS Code and choose a profile in **Run and Debug**. **Next.js: debug server** starts the development server on port 3000. **Next.js: debug browser** opens Chrome against a server already running on port 3000. **Next.js: debug full stack** starts Next.js on port 3000, waits until it is ready, and opens one Chrome debug session. Free port 3000 before using either profile that starts Next.js. Stopping either debugger in a full-stack session stops both.

The profiles filter out source maps that can trigger VS Code warnings in Turbopack’s development runtime and Next.js’s bundled React Server Components client. Application source maps stay enabled. The React DevTools prompt and `[HMR] connected` are normal development messages.

## Releases

[Release Please](.github/workflows/release-please.yml) publishes GitHub releases for this private npm package. The [Node release configuration](release-please-config.json) tracks the single root package and the [version manifest](.release-please-manifest.json) records its version. When reviewing a release PR, check that the version in `package.json`, both version fields in `package-lock.json`, the version manifest, and `CHANGELOG.md` agree.

Release automation uses the `chore(main):` exception in the [commitlint configuration](.github/workflows/commitlint.config.mjs). The workflow runs on pushes to `main` and supports manual retries from `main`.

1. In GitHub **Settings → Actions → General → Workflow permissions**, enable **Allow GitHub Actions to create and approve pull requests** so the built-in token can open release PRs.
2. After a releasable commit reaches `main`, review the generated PR and verify the version and changelog. If GitHub shows **Approve workflows to run**, approve the checks.
3. Use [the merge workflow](docs/merging.md) after review. Verify that the release workflow passes on `main` and that the GitHub release and `v<version>` tag appear.

### Deploy releases to Railway

When Release Please publishes a new version, **Deploy to Railway** checks out the release tag and uploads that source to Railway. Set up the service before merging the next release PR.

1. In the target Railway project and environment, create an **Empty Service**. Leave its GitHub repository source disconnected so GitHub Actions controls deployment. In the service settings, use Railpack with build command `npm run build`, start command `npm start`, and healthcheck path `/`. Railway provides the listening port.
2. Attach a [persistent volume](https://docs.railway.com/volumes) at `/data`, set the service variables `DATA_DIR=/data` and `RAILPACK_NODE_VERSION=24`, and keep the service at one replica. If you want a reachable upload URL, set `UPLOAD_ORIGIN` to the HTTPS origin clients will use. Follow the [storage and access guidance](#storage-and-analytics) before exposing the service.
3. Under **Railway Project Settings → Tokens**, create a [project token](https://docs.railway.com/cli/deploying#using-project-tokens) for the target environment. In the GitHub repo under **Settings → Secrets and variables → Actions**, add two repository secrets. Set `RAILWAY_TOKEN` to the project token and `RAILWAY_SERVICE` to the Railway service name or service ID. The token selects the project and environment.

Check the deploy job in the **Release Please** run, then confirm the deployment in Railway. To retry a failed deployment, use **Re-run failed jobs** on that release run while it is still the latest release.
