## 📝 Additional Context (if needed)
<!--
	Add context ONLY if something important is NOT covered there, such as:
     - What changed (at a high level)
     - How you verified it works
     - Technical debt or architectural trade-offs
     - Anything reviewers should pay extra attention to
-->

## ✅ Verification
- [ ] **Tests Passed** — Required for non-UI changes; attach or paste passing test case results (or verification output for docs/config-only changes).
- [ ] **UI Verified (if applicable)** — Tested through the UI with screenshots committed under `docs/screenshots/<issue-number>/` and embedded below using the full commit SHA.
- [ ] **No Side Effects** — No new warnings, regressions, or documentation gaps observed.

### Proof / Evidence
<!--
  Required: show proof that the work is actually done.
  - Non-UI changes: passing test case output / summary.
  - UI-testable changes: commit PNG screenshots (JPG only for mostly photo/camera footage; long edge <= 1600 px) under docs/screenshots/<issue-number>/<short-description>.<ext>, then embed each with a one-line description:
    ![description](https://github.com/<owner>/<repo>/blob/<commit-sha>/docs/screenshots/<issue-number>/<file>.png?raw=true)
    Use `git rev-parse HEAD` after the final push (update if rebased/force-pushed before merge).
  Use sample data or demo mode only. Never include credentials, secrets, raw uploads, or private device IDs.
-->

## 🚀 Deployment & Ops
- [ ] **Action Required** — DB migrations, env vars, or dependency updates.

Instructions (if checked):
