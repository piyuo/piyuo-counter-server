# Contributing

Read the [README](README.md) and the technical specifications it links. Keep each contribution focused on one issue and its acceptance criteria.

## Choose the issue

- A change request authorizes issue and branch setup, implementation, verification, commits, push, and a PR.
- First check the maintainer's branch, linked issue and PR, and uncommitted or unpushed work. Report a blocker if the checkout is unavailable.
- On `main`, find or create a matching issue. On another branch with an open PR or active issue, continue there only if the request serves that issue or fixes what the branch changed. Use the existing PR, or open one if needed. Ask if the relationship is unclear. Treat a branch with a merged or closed PR as unrelated.
- For unrelated work off `main`, stop and ask the maintainer to choose:
  1. Create the issue and stop.
  2. Finish the current branch through its PR, then start fresh. Offer this only for an unmerged branch with uncommitted or unpushed work, or work without a PR.
  3. Start fresh. Leave the existing branch in place. Run `git fetch origin`, `git switch --no-overwrite-ignore main`, and `git merge --ff-only --no-overwrite-ignore origin/main`. Confirm `main` matches `origin/main`. Stop if the switch or update fails or would carry over or disturb local changes.
- Search for an existing issue first. Use the [AI Assist guide](.github/ISSUE_TEMPLATE/ai_assist_issue.yml) and [matching template](.github/ISSUE_TEMPLATE/) for EARS requirements, relevant blueprint links, and observable acceptance criteria. Include the applicable fields when using `gh issue create`. Verify the type and `needs-triage` labels after the [label workflow](.github/workflows/label-check.yml). Ask about unclear scope and record minor assumptions in the PR.
- Use a lowercase `type(scope): description` GitHub issue title, with `fix`, `feat`, `docs`, or `chore` and no trailing punctuation. Append ` #<issue-number>` after creation. Fix existing titles as needed before branch setup. Keep the full title at most 50 characters and use it verbatim for the first commit and PR.

## Start work

If the issue branch is already in the maintainer checkout, work there. Otherwise, run [issue setup](scripts/start_issue.sh) from current `origin/main` using the actual issue number. It reuses the linked branch or open PR branch, stops on conflicting candidates, or creates a branch from GitHub's `main` named `<issue-number>-<type>-<scope>-<description-slug>`. For a closed issue with an open PR, continue on its head branch.

```bash
git fetch origin &&
  start_issue_script=$(git show origin/main:scripts/start_issue.sh) &&
  bash -s -- 123 <<< "$start_issue_script"
```

Use the worktree it prints and inspect the branch, staged, unstaged, and untracked changes before editing. The script uses `origin`, assigns the issue, clears `needs-triage`, and accepts an optional worktree path as its second argument. Report setup blockers before implementing.

## Verify and open the PR

- Add focused tests for new behavior and use the [development verification commands](docs/server-build/README.md#development). Run targeted tests while editing and run [the full check](scripts/check.sh) once before pushing application changes. For docs-only changes, verify links, paths, commands, and technical accuracy.
- Fix the cause of check failures. Never weaken tests, lint, type, commitlint, or CI rules. Ask before changing a suspect check, or changing CI workflows, secrets handling, or stored data formats outside the issue's scope. Explain new dependencies in the PR.
- Update affected guides, remove stale comments and debug code from your changes, run `git diff --check`, and self-review the diff against the acceptance criteria.
- Stage only issue files. Use `type(scope): description #123` for later commits, with the same issue number and a header of at most 100 characters. Push with `git push -u origin HEAD`.
- Update the branch's open PR or open one against `main` with the [PR template](.github/PULL_REQUEST_TEMPLATE.md) and `Closes #<issue-number>`. Show proof for each acceptance criterion. Report checks run or omitted, reasons, gaps, reviewer concerns, and deployment steps.

### UI screenshots

Prove the acceptance criteria with sample data or demo mode. Exclude credentials, secrets, raw user data, and private identifiers because Git retains screenshots. Commit tightly cropped images in [docs/screenshots/](docs/screenshots/) under the issue number. Use descriptive PNG filenames, or JPG for mostly photos or footage. Limit the long edge to 1600 px. Embed links with the full final pushed SHA from `git rev-parse HEAD` and refresh them after a rebase or force-push.

```markdown
![one-line description](https://github.com/<owner>/<repo>/blob/<commit-sha>/docs/screenshots/<issue-number>/<file>.png?raw=true)
```

## Review handoff

As soon as the PR is ready, run [the handoff script](scripts/handoff.sh). Supply the separate issue worktree path only if you own it and can remove it. The first Git worktree is the maintainer checkout. Repeat the handoff after every review-ready push.

```sh
./scripts/handoff.sh 456
```

It waits with `gh pr checks --watch --fail-fast`, then puts the maintainer checkout on the exact PR head. If CI fails, fix it and update the PR evidence. Leave the PR in draft if you cannot fix a check. If the checkout is inaccessible, include the applicable fetch, protected switch, and fast-forward commands with the actual branch name.

End the report with the PR number and link, full PR head SHA, and maintainer checkout path and status from the script. Include `BLOCKED: <reason>` for an incomplete handoff.

## Review fixes

Address actionable feedback with commits or replies. Rerun affected checks and update the PR evidence.

To resolve conflicts on your own issue branch, confirm its worktree is clean, fetch `origin`, record the remote branch SHA, and verify it is an ancestor of the local branch. Stop and coordinate if the branch is shared or the remote has work absent locally. Rebase onto `origin/main`, rerun checks, and push with an exact lease.

```sh
git push --force-with-lease="refs/heads/$issue_branch:$expected_remote_sha" origin "HEAD:refs/heads/$issue_branch"
```

If the lease fails, keep the rebased work and coordinate before retrying. Get explicit permission for other history rewrites. After pushing, refresh the evidence and screenshot links.

A ready PR with passing checks and a completed handoff ends implementation. Follow [merge and cleanup](docs/merging.md) when the maintainer authorizes a merge or merges directly.
