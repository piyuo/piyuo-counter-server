# Contributing

Coding agents do all implementation work. The maintainer reviews and approves. Start with [AGENTS.md](AGENTS.md) and the [build blueprint](docs/server-build/README.md). Keep each change focused on one issue and its acceptance criteria.

## Definition of done

A request to fix, add, update or maintain something authorizes you to create the issue and branch, commit, push and open a PR. Do not stop to ask for permission between these steps. The task is done when the PR is ready for review, its required checks pass and you have reported its link.

Exceptions:

- If the user only asks a question or wants a review or plan, do not change anything.
- If the user limits the scope (for example, "don't push"), follow that.
- Stop and ask if the request is too unclear to write acceptance criteria. For smaller ambiguities, choose the simplest option and record it in the PR.
- If a check fails and you cannot fix it, leave the PR as a draft and explain the failure.

Merging, force-pushing and deploying need explicit permission.

## Guardrails

- Never make a check pass by deleting, skipping or weakening tests, or by relaxing lint, type, commitlint or CI settings. If a check is wrong, say so and ask.
- Ask before changing CI workflows, secrets handling or stored data formats, unless the issue calls for it.
- Do not add a dependency without stating why in the PR.

## Issue and branch

- Use the linked issue. Without one, search existing issues for duplicates, then create it with any available GitHub tool (such as `gh` or a GitHub MCP server).
- Use the same title for the issue, first commit and PR. The format is `type(scope): description #123`, where `123` is the GitHub issue number. Keep the full title lowercase and at most 50 characters. Use `fix`, `feat`, `docs` or `chore`, choose a scope that names the area of work, and end the description without punctuation.
- Create a new issue with `type(scope): description`. Once GitHub assigns the number, append ` #<issue-number>` to the issue title before creating the branch. Update a linked issue's title to the same format if needed. For issue #1, use `feat(server): build the v1 counter server #1` on all three.
- Format the body using [ai_assist_issue.yml](.github/ISSUE_TEMPLATE/ai_assist_issue.yml) and the matching [issue template](.github/ISSUE_TEMPLATE/). Include EARS requirements, relevant blueprint references and acceptance criteria. [label-check.yml](.github/workflows/label-check.yml) applies the type label and `needs-triage`.
- Reuse an existing issue branch. Otherwise create one from an up-to-date `main`, in its own worktree so that existing uncommitted work is never touched:

```sh
git fetch origin
gh issue develop <issue-number> --base main
git fetch origin
git worktree add ../issue-<issue-number> <branch-name>
```

- `scripts/start_issue.sh` also assigns the issue, updates labels and can force-delete local branches whose upstreams are gone. Use it only when the task calls for that.

## Implement and verify

- Preserve changes you did not make.
- Do not add comments to self-explanatory code. Remove or update stale comments you encounter.
- Add focused Vitest tests for new behavior. Use the [compatibility fixtures](docs/server-build/fixtures/README.md) for contract and metric checks and a temporary `DATA_DIR` for filesystem integration tests.
- Once the scaffold exists, run `npm test`, `npm run build` and the configured lint and type checks before opening the PR. For docs-only changes, check local links, paths, commands and consistency with the blueprint.
- Review your own diff before opening the PR. Remove unrelated edits, debug output and dead code.

## Commit and PR

- Copy the complete issue title verbatim as the first commit header. For later commits, use `type(scope): description #123` with the same issue number and a header of at most 100 characters. Release automation uses the `chore(main):` exception in [commitlint](.github/workflows/commitlint.config.mjs).
- Stage only files that belong to the issue, commit and run `git push -u origin HEAD`.
- Open a PR against `main` using the [PR template](.github/PULL_REQUEST_TEMPLATE.md) and copy the complete issue title verbatim into the PR title.

### PR description

Write it so the reviewer can decide without reconstructing your work:

- `Closes #<issue-number>`
- What changed and why, in a few sentences
- Each acceptance criterion with its proof
- Where to look closely: risky areas, assumptions and decisions you made
- Checks run, checks not run (with reasons), remaining gaps and deployment steps

Proof means passing test results or other verification output. UI changes also need screenshots.

### After opening

- Watch the required checks and fix failures.
- Address each review comment with a new commit or a reply explaining why not. Re-run checks and update the proof.
- Preserve branch history unless rewriting is authorized (`scripts/squash_commits.sh` rebases and force-pushes).
- A maintainer uses **Rebase and merge** after approval and passing checks.

## UI screenshots

- Capture only what proves the acceptance criteria, using sample data or demo mode. Never include credentials, secrets, raw uploads or private device IDs. Screenshots remain in Git history even if deleted later.
- Save them under [docs/screenshots/](docs/screenshots/) as `<issue-number>-<short-description>.png` (use `.jpg` only for mostly photo or camera footage). Crop tightly, with the long edge at most 1600 px.
- Commit them on the issue branch (for example, `docs(pr): add ui screenshots #123`) and push.
- After the final push, run `git rev-parse HEAD` and embed each screenshot in the PR body using the full commit SHA. Update the SHA if the branch is rebased or force-pushed before merge.

```markdown
![one-line description](https://github.com/<owner>/<repo>/blob/<commit-sha>/docs/screenshots/<file>.png?raw=true)
```