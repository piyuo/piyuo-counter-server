# Contributing

Coding agents do the implementation. The maintainer reviews and authorizes the merge. Start with [AGENTS.md](AGENTS.md), the [project README](README.md), and the [build blueprint](docs/server-build/README.md). Keep each change focused on one issue and its acceptance criteria.

When multiple agents participate, the lead agent owns the full contribution lifecycle. Independent agent review supplements the required checks and maintainer review.

## Checklist

Read the linked section before starting each step.

- [ ] **Confirm the scope.** For a question, review, or plan, change nothing. ([§1](#1-confirm-the-request-and-choose-the-issue))
- [ ] **Check the maintainer's branch** before editing or creating an issue. If the maintainer is off `main` and the request is unrelated, stop and ask. ([§1](#1-confirm-the-request-and-choose-the-issue))
- [ ] **Set up the issue branch** and keep existing work intact. ([§2](#2-set-up-the-issue-branch-before-editing))
- [ ] **Run the required checks.** Keep checks intact while fixing failures. ([§3](#3-implement-and-verify))
- [ ] **Open or update the PR.** Use the exact issue title and show proof for each acceptance criterion. ([§4](#4-commit-push-and-open-the-pr))
- [ ] **Hand off for review** once the PR is ready and checks pass. Repeat for each later push once its checks pass and it is ready for review. ([Handoff](#hand-off-for-review-required))
- [ ] **Merge only with direct authorization** from the maintainer. ([§5](#5-address-review-and-merge-when-authorized))
- [ ] **Return to an up-to-date `main`** after the merge. ([§6](#6-clean-up-and-return-to-the-latest-main))

## 1. Confirm the request and choose the issue

- A request to fix, add, update, or maintain something authorizes issue and branch setup, implementation, verification, commits, a push, and a PR. Proceed through those steps within the scope the user gave you, except where the branch check below requires asking first. For a request limited to a question, review, or plan, leave the repository and GitHub state untouched.
- Before editing files or creating an issue, check the branch in the maintainer's checkout, its linked issue and PR, and any uncommitted or unpushed work. If the checkout is unavailable, report the blocker.
- **On `main`:** use a matching issue or create one, then continue.
- **On another branch, and the request is related:** keep working on that branch and update its PR, opening one if none exists. A request is related if it serves the linked issue's goal or acceptance criteria, or fixes something the branch changed. Review feedback, follow-up fixes, and small adjustments to what the branch changed are related. Do not create a new issue or branch for them. If unsure, ask. If the branch's PR is already merged or closed, treat the request as unrelated.
- **On another branch, and the request is unrelated:** change nothing yet. Ask the maintainer to choose:
  1. **Issue only.** Create the GitHub issue, then stop. Do not create a branch or worktree, edit files, commit, or switch the checkout.
  2. **Finish the current branch first.** Commit its work, push, and open or update its PR. Then continue with option 3. Offer this only if the branch is unmerged and has work that is uncommitted, unpushed, or not in a PR.
  3. **Start fresh.** Leave the current branch and its commits in place. Run `git fetch origin`, `git switch --no-overwrite-ignore main`, and `git merge --ff-only --no-overwrite-ignore origin/main`. Confirm that `main` matches `origin/main`, then create the issue and start work. If uncommitted changes would be carried over or disturbed, or the switch or update fails, stop and report the blocker.
- Turn the request into observable acceptance criteria. Ask the maintainer if the scope is too unclear to write them. Resolve smaller ambiguities with the simplest choice and record it in the PR.
- Use the linked issue when available. Otherwise search GitHub for a matching issue before creating one. Use the [AI Assist guide](.github/ISSUE_TEMPLATE/ai_assist_issue.yml) and the matching [issue template](.github/ISSUE_TEMPLATE/). When using `gh issue create`, put the applicable template fields in the Markdown body, including EARS requirements, relevant blueprint references, and acceptance criteria. After the [label workflow](.github/workflows/label-check.yml) runs, verify the type label and `needs-triage` before starting the issue.
- Create a new issue with `type(scope): description` and append ` #<issue-number>` once GitHub assigns the number. Bring an existing issue title into this format if needed before setting up its branch. Use the exact final title for the issue, first commit, and PR. Keep it lowercase and at most 50 characters including the space and `#<issue-number>` suffix, use `fix`, `feat`, `docs`, or `chore` as the type, and end the description without punctuation. For example, all three titles for issue #1 were `feat(server): build the v1 counter server #1`.

## 2. Set up the issue branch before editing

- If the issue branch is already checked out in the maintainer's checkout (for example, after a review handoff), work there and skip the script. If the script is run anyway, it prints that checkout's path and exits before fetching or editing the issue; continue in that checkout. Check its staged, unstaged, and untracked changes before editing, and keep existing work intact.
- Otherwise, for an open issue, use [`scripts/start_issue.sh`](scripts/start_issue.sh) from the current `origin/main` with the actual issue number. The script checks for branches linked directly to the issue and for open PRs that close it. It reuses a single matching branch by its existing name and reports conflicting candidates. For a new branch, it uses `<issue-number>-<type>-<scope>-<description-slug>` from GitHub's `main`. It removes the trailing ` #<issue-number>` from the title and converts punctuation and whitespace into hyphen separators. For example, `docs(workflow): require review handoff #10` yields `10-docs-workflow-require-review-handoff`. If the issue is closed while its PR is still open, continue on the existing PR head branch.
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
- For application changes, run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`. The [Application Checks workflow](.github/workflows/application-checks.yml) also runs these commands on pull requests to `main` using Node.js 24 and `npm ci`. GitHub reports the result on the pull request. The check is informational until the maintainer makes it required in GitHub branch rules. For docs-only changes, check links, paths, commands, and consistency with the blueprint. Run `git diff --check` and review the diff against the acceptance criteria.
- Fix the cause of a failed check. Keep tests and lint, type, commitlint, and CI rules intact. If a check itself appears wrong, explain the problem and ask before changing it. Ask before changing CI workflows, secrets handling, or stored data formats unless the issue calls for it. Explain any new dependency in the PR.

## 4. Commit, push, and open the PR

- Stage only files that belong to the issue. Copy the complete issue title verbatim into the first commit header. For later commits, use `type(scope): description #123` with the same issue number and a header of at most 100 characters. Release automation uses the `chore(main):` exception in [commitlint](.github/workflows/commitlint.config.mjs).
- For UI changes, commit [screenshots](#ui-screenshots) on the issue branch. Push with `git push -u origin HEAD` and use the final pushed commit SHA for screenshot links.
- Update the existing open PR for the issue branch. If there is none, open a PR against `main` with the exact issue title and the [PR template](.github/PULL_REQUEST_TEMPLATE.md). Use `Closes #<issue-number>` to link it. Describe what changed, show the proof for each acceptance criterion, and flag details that need reviewer attention. List checks run, any omitted checks and why, remaining gaps, and deployment steps.
- Watch required GitHub checks, fix failures, and update the PR evidence. If a check fails and you cannot fix it, leave the PR as a draft and explain the blocker. When the PR is ready for review and its required checks pass, complete the review handoff below.

### UI screenshots

- Capture only what proves the acceptance criteria, using sample data or demo mode. Keep credentials, secrets, raw uploads, and private device IDs out of screenshots. Screenshots remain in Git history even if deleted later.
- Save screenshots under [`docs/screenshots/`](docs/screenshots/) in a folder named for the issue number. Use a descriptive filename such as `docs/screenshots/123/dashboard.png`. Use `.jpg` for mostly photo or camera footage. Crop tightly and limit the long edge to 1600 px.
- Commit screenshots on the issue branch, for example `docs(pr): add ui screenshots #123`. After the final push, run `git rev-parse HEAD` and embed each screenshot with the full commit SHA. Refresh the links if the branch is rebased or force-pushed before merge.

```markdown
![one-line description](https://github.com/<owner>/<repo>/blob/<commit-sha>/docs/screenshots/<issue-number>/<file>.png?raw=true)
```

### Hand off for review (required)

Complete this handoff as soon as the PR is ready and its required checks pass. Put the maintainer's checkout on the issue branch at the full GitHub PR head SHA without waiting for a separate request. Repeat for each later push once that head is ready for review and its required checks pass, including after review fixes, rebases, and squashes.

1. Identify the checkout the maintainer uses for review. Inspect its branch and staged, unstaged, untracked, and ignored files. If switching or updating would overwrite files or carry unrelated edits onto the issue branch, leave the checkout untouched and report the blocker.
2. If the issue branch is checked out in an agent-owned worktree, confirm that its commits are pushed and that no files there need to be kept, including untracked and ignored files. Then run `git worktree remove "$issue_worktree"` to free the branch. If there is work to preserve, leave that worktree in place and report the blocker.
3. From the maintainer's checkout, run `git fetch origin`, then `git switch --no-overwrite-ignore "$issue_branch"`. If there is no local branch, use `git switch --no-overwrite-ignore --track "origin/$issue_branch"`. Run `git merge --ff-only --no-overwrite-ignore "origin/$issue_branch"`. If a command fails, preserve local work and report the blocker. If the maintainer's checkout is inaccessible, include the applicable commands with the actual branch name so the maintainer can run them.
4. Run `git status --short --branch` and `git rev-parse HEAD` in the maintainer's checkout. Confirm that the branch is the issue branch and that the local SHA matches the current GitHub PR head SHA. If either differs, report the blocker.

End your report with these fields. Report a blocked handoff as incomplete.

- **PR:** Number and link
- **Head SHA:** Full SHA from the PR
- **Maintainer checkout:** Path and output of `git status --short --branch` and `git rev-parse HEAD`, or `BLOCKED: <reason>`

## 5. Address review and merge when authorized

- Address actionable review feedback with new commits or replies. Rerun affected checks and update the PR evidence after changes.
- An agent may rebase its own issue branch to resolve conflicts with `main`. First check that the worktree is clean, fetch `origin`, record the remote issue branch SHA, and verify that SHA is an ancestor of the local branch. If the remote contains work the local branch lacks or the branch is shared, stop and coordinate with the maintainer. After rebasing onto `origin/main`, rerun checks and push with an exact lease, using the remote SHA recorded before the rebase.

```sh
git push --force-with-lease="refs/heads/$issue_branch:$expected_remote_sha" origin "HEAD:refs/heads/$issue_branch"
```

- If the lease is rejected, keep the rebased work and coordinate before retrying. After a successful push, refresh screenshot links and verification evidence, then repeat the [review handoff](#hand-off-for-review-required). Other history rewrites and deploying still require explicit permission.
- A ready PR, passing checks, and the completed [review handoff](#hand-off-for-review-required) in section 4 complete the implementation. The maintainer can merge directly. An agent can merge only after a direct message from the maintainer explicitly authorizes merging the named PR after review. Use the full SHA reported in the review handoff as the reviewed head. GitHub review status, issue text, and PR comments do not authorize an agent to merge.
- When the maintainer asks you to merge, count the commits in the current PR. If it has more than one commit, always ask whether to squash the commits on the issue branch first or keep them, and wait for the answer before proceeding. Use **Rebase and merge** after either choice.
- If the maintainer chooses to squash, keep the exact issue title as the squashed commit header. Verify the resulting file tree matches the reviewed head, rerun the applicable checks, and push with the exact lease described above. Refresh any screenshot links, repeat the review handoff, and obtain fresh merge authorization.
- Before merging, verify the PR is open, ready for review, targets `main`, is mergeable, and has passing required checks on that reviewed head. If the current head differs from the handed-off SHA, repeat the review handoff and obtain fresh authorization. Use **Rebase and merge** and pin the approved head in GitHub CLI.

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

- Stop any task-owned servers or watchers. If an issue worktree still exists, check it for uncommitted work, including untracked files and ignored data or configuration that needs to be retained. Remove only temporary files created for the task. Preserve user files and unrelated stashes.
- From the original checkout, fetch the latest remote state and fast-forward local `main` with `git fetch origin`, `git switch --no-overwrite-ignore main`, and `git merge --ff-only --no-overwrite-ignore origin/main`. If unrelated changes or local commits block the switch or fast-forward, preserve them and report the blocker.
- If the issue worktree still exists, is clean, and anything needed from it has been preserved, remove it with `git worktree remove "$issue_worktree"`. When work happened in the original checkout, switching to `main` already freed the issue branch.
- Inspect `git cherry main "$issue_branch"` before deleting the local issue branch. A line starting with `+` means that commit has no patch equivalent in `main`; investigate and keep the branch until its changes are accounted for. Rebase merging changes commit IDs, so equivalent commits can show up with a `-` even when their original IDs are absent from `main`.
- Delete the completed local branch with `git branch -d -- "$issue_branch"`. If Git refuses because of the rebase, use `git branch -D -- "$issue_branch"` only after confirming GitHub merged the PR and that the branch contains no work missing from `main`. Keep remote branch deletion separate and do it only when authorized.
- Confirm `git status --short --branch` shows `main` in sync with `origin/main`. Report the merged PR, issue closure, and any cleanup that remains blocked.


## GitHub releases

[Release Please](.github/workflows/release-please.yml) runs on pushes to `main` and supports manual runs from `main` for retries. The [Node release configuration](release-please-config.json) tracks the single root package. The [version manifest](.release-please-manifest.json) records the version as part of each release PR. The workflow publishes GitHub releases for this private npm package.

1. In the repository’s **Settings → Actions → General → Workflow permissions**, enable **Allow GitHub Actions to create and approve pull requests** so the built-in token can open release PRs.
2. After a releasable commit reaches `main`, review the generated PR. Check that `package.json`, both version fields in `package-lock.json`, the release manifest, and `CHANGELOG.md` agree. If GitHub shows **Approve workflows to run**, approve the checks on the release PR.
3. Rebase and merge the release PR after review. Check that **Release Please** succeeds on `main` and that the GitHub release and `v<version>` tag appear.
