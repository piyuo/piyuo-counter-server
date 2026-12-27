# Release and hosted demo maintenance

[Release Please](../.github/workflows/release-please.yml) publishes GitHub releases for this private npm package. The [Node release configuration](../release-please-config.json) tracks the single root package and the [version manifest](../.release-please-manifest.json) records its version. When reviewing a release PR, check that the version in `package.json`, both version fields in `package-lock.json`, the version manifest, and `CHANGELOG.md` agree.

Release automation uses the `chore(main):` exception in the [commitlint configuration](../.github/workflows/commitlint.config.mjs). The workflow runs on pushes to `main` and supports manual retries from `main`.

1. In GitHub **Settings → Actions → General → Workflow permissions**, enable **Allow GitHub Actions to create and approve pull requests** so the built-in token can open release PRs.
2. After a releasable commit reaches `main`, review the generated PR and verify the version and changelog. If GitHub shows **Approve workflows to run**, approve the checks.
3. Use [the merge workflow](merging.md) after review. Verify that the release workflow passes on `main` and that the GitHub release and `v<version>` tag appear.

## Deploy releases to Railway

When Release Please publishes a new version, **Deploy to Railway** checks out the release tag and uploads that source to Railway. Set up the service before merging the next release PR.

1. In the target Railway project and environment, create an **Empty Service**. Leave its GitHub repository source disconnected so GitHub Actions controls deployment. In the service settings, use Railpack with build command `npm run build`, start command `npm start`, and healthcheck path `/`. Railway provides the listening port.
2. Attach a [persistent volume](https://docs.railway.com/volumes) at `/data`, set the service variables `DATA_DIR=/data` and `RAILPACK_NODE_VERSION=24`, and keep the service at one replica. Follow the [public demo policy](server-build/filesystem.md#public-sample-policy) before exposing the service.
3. Under **Railway Project Settings → Tokens**, create a [project token](https://docs.railway.com/cli/deploying#using-project-tokens) for the target environment. In the GitHub repo under **Settings → Secrets and variables → Actions**, add two repository secrets. Set `RAILWAY_TOKEN` to the project token and `RAILWAY_SERVICE` to the Railway service name or service ID. The token selects the project and environment.

Check the deploy job in the **Release Please** run, then confirm the deployment in Railway. To retry a failed deployment, use **Re-run failed jobs** on that release run while it is still the latest release.

The hosted demo detects a Railway deployment using `RAILWAY_REPLICA_ID`. It uses the server’s UTC calendar date to delete complete `<device-id>/YYYY-MM-DD.json` observation files with business dates strictly older than seven calendar days. The cutoff day stays. The first pass runs at startup and later passes run on the first nonempty upload of each new UTC day. Maintenance uses filenames alone and removes device directories that become empty. Nonempty uploads for dates before the cutoff get an HTTP 400 response. Cleanup can leave expired files on disk while the service is idle or after a filesystem error. Recent and future-dated uploads can still exhaust the demo volume. [Railway deployment variables](https://docs.railway.com/variables/reference)

GitHub reports the application check on pull requests. Configure branch protection in GitHub if the check should be required before merging.

The current server reads daily files written with the former `publicAlias` field. Earlier releases required that field and cannot read daily files written by the current server. Account for this when planning a rollback on an existing volume.
