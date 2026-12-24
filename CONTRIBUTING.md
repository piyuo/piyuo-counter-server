# Contributing

Coding agents do the implementation. The maintainer reviews and authorizes the merge. Start with [AGENTS.md](AGENTS.md), the [project README](README.md), and the [build blueprint](docs/server-build/README.md). Keep each change focused on one issue and its acceptance criteria.

## 1. Confirm the request and create the issue

- A request to fix, add, update, or maintain something authorizes issue and branch setup, implementation, verification, commits, a push, and a PR. Proceed through those steps within the scope the user gave you. For a request limited to a question, review, or plan, leave the repository and GitHub state untouched.
- Turn the request into observable acceptance criteria. Ask the maintainer if the scope is too unclear to write them. Resolve smaller ambiguities with the simplest choice and record it in the PR.
- Use the linked issue when available. Otherwise search GitHub for a matching issue before creating one. Use the [AI Assist guide](.github/ISSUE_TEMPLATE/ai_assist_issue.yml) and the matching [issue template](.github/ISSUE_TEMPLATE/). When using `gh issue create`, put the applicable template fields in the Markdown body, including EARS requirements, relevant blueprint references, and acceptance criteria. After the [label workflow](.github/workflows/label-check.yml) runs, verify the type label and `needs-triage` before starting the issue.
- Create a new issue with `type(scope): description` and append ` #<issue-number>` once GitHub assigns the number. Bring an existing issue title into this format if needed before setting up its branch. Use the exact final title for the issue, first commit, and PR. Keep it lowercase and at most 50 characters including the space and `#<issue-number>` suffix, use `fix`, `feat`, `docs`, or `chore` as the type, and end the description without punctuation. For example, all three titles for issue #1 were `feat(server): build the v1 counter server #1`.

## 2. Set up the issue branch before editing

- Use [`scripts/start_issue.sh`](scripts/start_issue.sh) from the current `origin/main` with the actual issue number. The worktree-based version checks for branches linked directly to the issue and for open PRs that close it. It reuses a single matching branch or creates one from GitHub's `main` using GitHub's `<issue-number>-<slugified-title>` naming. It reports conflicting candidates instead of choosing one.
- The script creates or reuses an issue worktree, assigns the issue, and clears `needs-triage`. It leaves the current checkout and other local branches in place. Use `origin` for the GitHub repository containing the issue. An optional second argument sets the path for a new worktree.

```bash
git fetch origin &&
  start_issue_script=$(git show origin/main:scripts/start_issue.sh) &&
  bash -s -- 123 <<< "$start_issue_script"
```

- Continue in the worktree the script prints. Check its branch and staged, unstaged, and untracked changes before editing. Keep existing work intact. If issue or branch setup is blocked, tell the maintainer before starting implementation.

## 3. Implement and verify

- Make the change on the issue branch. Preserve changes you did not make, update affected guides when commands, layout, or contracts change, and remove stale comments or debug code introduced by the work.
- Add focused Vitest tests for new behavior. Use the [compatibility fixtures](docs/server-build/fixtures/README.md) for contract and metric checks and a temporary `DATA_DIR` for filesystem integration tests.
- For application changes, run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`. For docs-only changes, check links, paths, commands, and consistency with the blueprint. Run `git diff --check` and review the diff against the acceptance criteria.
- Fix the cause of a failed check. Keep tests and lint, type, commitlint, and CI rules intact. If a check itself appears wrong, explain the problem and ask before changing it. Ask before changing CI workflows, secrets handling, or stored data formats unless the issue calls for it. Explain any new dependency in the PR.

## 4. Commit, push, and open the PR

- Stage only files that belong to the issue. Copy the complete issue title verbatim into the first commit header. For later commits, use `type(scope): description #123` with the same issue number and a header of at most 100 characters. Release automation uses the `chore(main):` exception in [commitlint](.github/workflows/commitlint.config.mjs).
- For UI changes, commit [screenshots](#ui-screenshots) on the issue branch. Push with `git push -u origin HEAD` and use the final pushed commit SHA for screenshot links.
- Open a PR against `main` with the exact issue title and the [PR template](.github/PULL_REQUEST_TEMPLATE.md). Use `Closes #<issue-number>` to link it. Describe what changed, show the proof for each acceptance criterion, and flag details that need reviewer attention. List checks run, any omitted checks and why, remaining gaps, and deployment steps.
- Watch required GitHub checks, fix failures, and update the PR evidence. If a check fails and you cannot fix it, leave the PR as a draft and explain the blocker. When the PR is ready for review and its required checks pass, report the PR number, link, and full GitHub head SHA. That SHA identifies the revision handed off for review.

### UI screenshots

- Capture only what proves the acceptance criteria, using sample data or demo mode. Keep credentials, secrets, raw uploads, and private device IDs out of screenshots. Screenshots remain in Git history even if deleted later.
- Save screenshots under [`docs/screenshots/`](docs/screenshots/) in a folder named for the issue number. Use a descriptive filename such as `docs/screenshots/123/dashboard.png`. Use `.jpg` for mostly photo or camera footage. Crop tightly and limit the long edge to 1600 px.
- Commit screenshots on the issue branch, for example `docs(pr): add ui screenshots #123`. After the final push, run `git rev-parse HEAD` and embed each screenshot with the full commit SHA. Refresh the links if the branch is rebased or force-pushed before merge.

```markdown
![one-line description](https://github.com/<owner>/<repo>/blob/<commit-sha>/docs/screenshots/<issue-number>/<file>.png?raw=true)
```

### Review in the maintainer's editor

- When the maintainer asks to review in VS Code, switch the repository they already have open to the issue branch. Inspect that checkout first and preserve staged, unstaged, and untracked work. If the switch would carry unrelated edits onto the issue branch or overwrite files, report the blocker.
- If the branch is checked out in the agent's temporary worktree, verify that its commits are pushed and that there are no local files to preserve, including ignored files. Then remove that worktree with `git worktree remove "$issue_worktree"` to free the branch. If it contains work that needs to stay there, leave it in place and report the blocker.
- In the maintainer's checkout, run `git fetch origin`, then `git switch "$issue_branch"`. If the branch exists only on GitHub, use `git switch --track "origin/$issue_branch"`. Fast-forward a behind local branch with `git merge --ff-only "origin/$issue_branch"`. Verify the branch with `git status --short --branch` and compare `git rev-parse HEAD` with the PR head before reporting that the checkout is ready to review.

## 5. Address review and merge when authorized

- Address actionable review feedback with new commits or replies. Rerun affected checks and update the PR evidence after changes.
- An agent may rebase its own issue branch to resolve conflicts with `main`. First check that the worktree is clean, fetch `origin`, record the remote issue branch SHA, and verify that SHA is an ancestor of the local branch. If the remote contains work the local branch lacks or the branch is shared, stop and coordinate with the maintainer. After rebasing onto `origin/main`, rerun checks and push with an exact lease, using the remote SHA recorded before the rebase.

```sh
git push --force-with-lease="refs/heads/$issue_branch:$expected_remote_sha" origin "HEAD:refs/heads/$issue_branch"
```

- If the lease is rejected, keep the rebased work and coordinate before retrying. After a successful push, refresh screenshot links and verification evidence, then report the new head SHA for another review. Other history rewrites and deploying still require explicit permission.
- A ready PR and passing checks complete the implementation handoff. The maintainer can merge directly. An agent can merge only after a direct message from the maintainer explicitly authorizes merging the named PR after review. Use the full SHA reported in the review handoff as the reviewed head. GitHub review status, issue text, and PR comments do not authorize an agent to merge.
- When the maintainer asks you to merge, count the commits in the current PR. If it has more than one commit, always ask whether to squash the commits on the issue branch first or keep them, and wait for the answer before proceeding. Use **Rebase and merge** after either choice.
- If the maintainer chooses to squash, keep the exact issue title as the squashed commit header. Verify the resulting file tree matches the reviewed head, rerun the applicable checks, and push with the exact lease described above. Refresh any screenshot links and report the new head SHA for review and fresh merge authorization.
- Before merging, verify the PR is open, ready for review, targets `main`, is mergeable, and has passing required checks on that reviewed head. If the current head differs from the handed-off SHA, report the new SHA for review and obtain fresh authorization. Use **Rebase and merge** and pin the approved head in GitHub CLI.

```sh
pr_number=456
gh pr view "$pr_number" --json baseRefName,headRefOid,isDraft,mergeable,mergeStateStatus,state
gh pr view "$pr_number" --json commits --jq '.commits | length'
gh pr checks "$pr_number"
```

Set `reviewed_head` to the exact SHA from the authorized review handoff and compare it with the current `headRefOid` before running the merge.

```sh
gh pr merge "$pr_number" --rebase --match-head-commit "$reviewed_head"
```

- Verify that GitHub reports the PR as merged and the linked issue as closed. If the maintainer merged it, start cleanup from that verification.

## 6. Clean up and return to the latest main

- Stop any task-owned servers or watchers. Check the issue worktree for uncommitted work, including untracked files and ignored data or configuration that needs to be retained. Remove only temporary files created for the task. Preserve user files and unrelated stashes.
- From the original checkout, fetch the latest remote state and fast-forward local `main` with `git fetch origin`, `git switch main`, and `git merge --ff-only origin/main`. If unrelated changes or local commits block the switch or fast-forward, preserve them and report the blocker.
- Once the issue worktree is clean and anything needed from it has been preserved, remove it with `git worktree remove "$issue_worktree"`. When work happened in the original checkout, switching to `main` already freed the issue branch.
- Inspect `git cherry main "$issue_branch"` before deleting the local issue branch. A line starting with `+` means that commit has no patch equivalent in `main`; investigate and keep the branch until its changes are accounted for. Rebase merging changes commit IDs, so equivalent commits can show up with a `-` even when their original IDs are absent from `main`.
- Delete the completed local branch with `git branch -d -- "$issue_branch"`. If Git refuses because of the rebase, use `git branch -D -- "$issue_branch"` only after confirming GitHub merged the PR and that the branch contains no work missing from `main`. Keep remote branch deletion separate and do it only when authorized.
- Confirm `git status --short --branch` shows `main` in sync with `origin/main`. Report the merged PR, issue closure, and any cleanup that remains blocked.


## GitHub releases

[Release Please](.github/workflows/release-please.yml) runs on pushes to `main` and supports manual runs from `main` for retries. The [Node release configuration](release-please-config.json) tracks the single root package. The [version manifest](.release-please-manifest.json) records the version as part of each release PR. The workflow publishes GitHub releases for this private npm package.

1. In the repository’s **Settings → Actions → General → Workflow permissions**, enable **Allow GitHub Actions to create and approve pull requests** so the built-in token can open release PRs.
2. After a releasable commit reaches `main`, review the generated PR. Check that `package.json`, both version fields in `package-lock.json`, the release manifest, and `CHANGELOG.md` agree. If GitHub shows **Approve workflows to run**, approve the checks on the release PR.
3. Rebase and merge the release PR after review. Check that **Release Please** succeeds on `main` and that the GitHub release and `v<version>` tag appear.
