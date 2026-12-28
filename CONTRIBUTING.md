# Contributing

## Choose the issue

A change request authorizes issue and branch setup, implementation, verification, commits, push, and a PR. Keep the work focused on one issue and its acceptance criteria.

Check the maintainer's branch, linked issue and PR, and any uncommitted or unpushed work. Report a blocker if the checkout is unavailable.

- On `main`, find or create a matching issue.
- On an issue branch, continue only if it has an active issue or open PR and the request serves that issue or fixes the branch's changes. Use the existing PR or open one if needed. Ask if the relationship is unclear. A branch with a merged or closed PR is unrelated.

For unrelated work off `main`, stop and ask the maintainer to choose one option.

1. Create the issue and stop.
2. Finish the current branch through its PR, then start fresh. Offer this only for an unmerged branch with uncommitted or unpushed work, or work without a PR.
3. Start fresh and leave the current branch in place. Run `git fetch origin`, `git switch --no-overwrite-ignore main`, and `git merge --ff-only --no-overwrite-ignore origin/main`. Confirm `main` matches `origin/main`. Stop if the switch or update fails or would carry over or disturb local changes.

### Issue details

- Search for an existing issue before creating one. Use the [AI Assist guide](.github/ISSUE_TEMPLATE/ai_assist_issue.yml) and [matching template](.github/ISSUE_TEMPLATE/) for EARS requirements, relevant blueprint links, and observable acceptance criteria. Fill in the applicable fields with `gh issue create`. Verify the type and `needs-triage` labels after the [label workflow](.github/workflows/label-check.yml).
- Ask about unclear scope and record minor assumptions in the PR.
- Use a lowercase `type(scope): description` title with `fix`, `feat`, `docs`, or `chore` and no trailing punctuation. Append ` #<issue-number>` after creation. Keep the full title at most 50 characters, fix existing titles before branch setup as needed, and use the full issue title verbatim for the first commit and PR.

## Start work

Use the maintainer checkout if it is already on the issue branch. Otherwise, run [issue setup](scripts/start_issue.sh) from current `origin/main` with the actual issue number.

```bash
git fetch origin &&
  start_issue_script=$(git show origin/main:scripts/start_issue.sh) &&
  bash -s -- 123 <<< "$start_issue_script"
```

The script reuses the linked branch or open PR head, including for a closed issue with an open PR. It stops on conflicting candidates or creates `<issue-number>-<type>-<scope>-<description-slug>` from GitHub's `main` when no branch exists. It uses `origin`, assigns the issue, and clears `needs-triage`. Pass a worktree path as the second argument if needed.

Before editing, check the branch and inspect staged, unstaged, and untracked files in the selected worktree. Report setup blockers before implementing.

## Verify and open the PR

### Verify the change

- Add focused tests for new behavior. Use the [development verification commands](docs/server-build/README.md#development) for targeted tests while editing. Run [the full check](scripts/check.sh) once before pushing application changes. For docs-only changes, verify links, paths, commands, and technical accuracy.
- Fix the cause of check failures. Never weaken tests, lint, type, commitlint, or CI rules. Ask before changing a suspect check or changing CI workflows, secrets handling, or stored data formats outside the issue's scope.
- Add tests freely. Change, skip, or delete an existing test only when the issue changes that behavior or the test is wrong. List each such test in the PR with the old expectation, the new one, and the reason.
- Update affected guides, remove stale comments and debug code from your changes, run `git diff --check`, and self-review the diff against the acceptance criteria.

### Publish the PR

1. Stage only issue files. For later commits, use `type(scope): description #123` with the same issue number and a header of at most 100 characters. Push with `git push -u origin HEAD`.
2. Update the branch's open PR or open one against `main`. Use the [PR template](.github/PULL_REQUEST_TEMPLATE.md) and include `Closes #<issue-number>`.
3. Show evidence for each acceptance criterion. Report the checks you ran, why you omitted any, and any gaps, reviewer concerns, or deployment steps. Explain new dependencies.

### UI screenshots

For visible UI changes, show the result with sample data or demo mode, using before and after when changing an existing screen. Exclude credentials, secrets, raw user data, and private identifiers. Attachments may be public and are hard to remove.

Never commit PR screenshots. Save them outside the repository, crop tightly, and limit the long edge to 1600 px. Use PNG, or JPG for photos.

Upload with `gh` 2.99.0 or later. Reference each local path in the PR body file as `![description](/tmp/pr-123/name.png)`, then pass the same path to `--attach`:

```sh
gh pr create --title "<title>" --body-file /tmp/pr-123/body.md --attach /tmp/pr-123/name.png
```

For an existing PR, start from its current body so nothing is lost, then use `gh pr edit <number>` with the same flags.

If the upload fails, report it in the PR. Do not commit the image instead.

## Review handoff

Run [the handoff script](scripts/handoff.sh) as soon as the PR is ready and after every review-ready push. Pass a separate issue worktree path as the second argument only if you own it and can remove it.

```sh
./scripts/handoff.sh 456
```

The script waits for CI with `gh pr checks --watch --fail-fast`, then puts the maintainer checkout (the first Git worktree) on the exact PR head.

- If CI fails, fix it and update the PR evidence. Leave the PR in draft if you cannot fix a check.
- If the maintainer checkout is inaccessible, include the applicable fetch, protected switch, and fast-forward commands with the actual branch name.
- End the report with the PR number and link, full PR head SHA, and maintainer checkout path and status from the script. Include `BLOCKED: <reason>` for an incomplete handoff.

## Review fixes

Address actionable feedback with commits or replies. Rerun affected checks and update the PR evidence.

To resolve conflicts on your own issue branch, start with a clean worktree. Fetch `origin`, record the remote branch SHA, and verify it is an ancestor of the local branch. Stop and coordinate if the branch is shared or the remote has work absent locally.

Rebase onto `origin/main`, rerun checks, and push with an exact lease.

```sh
git push --force-with-lease="refs/heads/$issue_branch:$expected_remote_sha" origin "HEAD:refs/heads/$issue_branch"
```

If the lease fails, keep the rebased work and coordinate before retrying. Get explicit permission for other history rewrites. After pushing, refresh the evidence and replace outdated screenshots.

A ready PR with passing checks and a completed handoff ends implementation. Follow [merge and cleanup](docs/merging.md) when the maintainer authorizes a merge or merges directly.
