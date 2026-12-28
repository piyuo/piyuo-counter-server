# Agent instructions

- For questions, reviews, and plans, leave files, Git, and GitHub unchanged. For changes, read [CONTRIBUTING.md](CONTRIBUTING.md) before editing or changing Git or GitHub state.
- Preserve the maintainer's uncommitted, untracked, and ignored files. Never overwrite or delete them.
- Merge a PR only after a direct message from the maintainer explicitly authorizes that specific PR after review.
- Save [PR screenshots](CONTRIBUTING.md#ui-screenshots) in a dedicated OS-managed temporary directory outside the repository, such as one created with `mktemp -d`. After confirming the PR merged into `main`, delete the local screenshots you created and remove the directory if empty.
- Work alone by default. Follow the [independent review rules](docs/agent-review.md) before involving another agent. Get explicit maintainer authorization before deploying.
- Check for a reusable command in `scripts/` before adding one. Keep shared skills in `skills/<skill-name>/SKILL.md` and point tool-specific discovery paths there.

## Sample server design

- Teach developers how to build a Piyuo Counter server. Prefer explicit data flow, readable functions, minimal dependencies, and tests that show how observations move from upload through the dashboard.
- Keep one application and filesystem storage. Add complexity only when it teaches a core concept, preserves compatibility or correctness, or fixes a demonstrated security, reliability, or usability problem. Document production requirements that belong in a developer’s own implementation.
- Preserve the upload contract, validation, duplicate handling, business-local dates, missing-data semantics, coverage-based metrics, comparisons, and clear errors. Keep request and resource bounds and safe filesystem access. Keep hosted-demo policy close to its boundary where practical.
