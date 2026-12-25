# Agent Instructions

Before editing files or changing Git or GitHub state, read all of [CONTRIBUTING.md](CONTRIBUTING.md) and follow it.

## Rules that are easy to miss

- For a question, review or plan, leave the repository and GitHub unchanged.
- Check the current branch first. If you're not on `main` and the request is unrelated to the branch, stop and ask.
- Never weaken tests, lint, type, commitlint or CI rules to make a check pass.
- Your work isn't finished when the PR opens. Once checks pass, complete the [review handoff](CONTRIBUTING.md#hand-off-for-review-required).
- Never merge without a direct message from the maintainer authorizing that PR.
- After a merge, [clean up](CONTRIBUTING.md#6-clean-up-and-return-to-the-latest-main).

## Single-agent default and authorized independent review

Single-agent development is the default for all tasks, including questions and investigations, planning and design, bug fixes, feature development, architecture changes, refactoring, testing and verification, and code review. The primary agent owns requirements analysis, design, implementation, testing, self-review, Git and GitHub changes, and the complete contribution lifecycle. Complexity alone does not justify spawning additional agents.

Identify any self-review as such; never represent self-review as independent review.

### Authorization for additional agents

Consider independent review only when a task is exceptionally complex, critical, or high-risk, and independent review is expected to provide substantial value. Never spawn additional agents silently.

Before starting implementation (or immediately upon discovering an unexpected critical risk during implementation, pausing work first), explain to the maintainer:

- Why single-agent execution may be insufficient.
- What specific risks justify independent review.
- Which additional reviewer is recommended.
- What the reviewer will be responsible for.

Obtain explicit authorization from the human maintainer before spawning any additional agent. Approval of an issue, implementation plan, or pull request does not authorize multi-agent execution. If not authorized, continue with the single-agent workflow where safe and feasible, and escalate unresolved critical risks to the maintainer. No waiver is required when independent review was never authorized.

### Running an authorized review

Keep authorized reviews minimal:

- Use the minimum number of additional agents needed, with narrow, clearly defined scopes and only the relevant context, specifications, files, and acceptance criteria.
- Avoid unnecessary repository-wide exploration and duplicate investigations.
- Do not automatically invoke both design and QA reviewers, or start additional review rounds beyond the authorized scope. Obtain further maintainer authorization if another review is needed.

The [design reviewer definition](.codex/agents/design-reviewer.toml) and [QA reviewer definition](.codex/agents/qa-reviewer.toml) are the authoritative sources for reviewer responsibilities. Use this delegation order for an authorized review:

1. **Named custom agent.** Spawn the repository-level custom agent by name when supported.
2. **Default independent subagent.** Otherwise, read the corresponding TOML definition and pass its full `developer_instructions`, assigned role, restrictions, and task-specific context to a default subagent running in a separate execution context.
3. **Single-agent fallback.** If independent subagents cannot be spawned, disclose that the authorized independent review could not run and continue with the single-agent workflow where safe and feasible without representing self-review as independent review.

In each reviewer assignment, include the original request, issue number and acceptance criteria when available, absolute issue worktree path, expected branch and HEAD, relevant specifications and contracts, exact narrow scope, expected output, and applicable restrictions. For QA, include the base revision, the commit or working-tree diff under review, and any relevant untracked files, and pause edits until the review finishes. Reviewers must verify the assigned worktree and revision before inspecting changes.

Reviewers can inspect Git state and report findings to the primary agent, and cannot delegate or manage repository or GitHub state. Reviewer restrictions are behavioral instructions; technical enforcement depends on the execution environment’s permissions. Before delegation, record the assigned worktree, branch, HEAD, staged, unstaged, and untracked changes, and relevant GitHub state. After reviewers finish, verify that state against the snapshot, investigate unexpected changes, and preserve existing work before continuing.

Wait for authorized reviewers to finish. Evaluate each finding as a blocker, in-scope defect or concern, design decision, test coverage gap, or out-of-scope improvement. Use findings as evidence against the existing acceptance criteria, keep unrelated improvements separate, resolve confirmed in-scope defects, and escalate unresolved disagreements or blockers to the maintainer. A QA verdict of FAIL or INCOMPLETE leaves verification open. Independent review supplements the required checks and the maintainer's review and merge authorization.

## Project conventions

- Use `scripts/` for reusable project commands. Check for an existing script before adding one for a task that comes up often.
- Keep shared project skills in `skills/`, with each skill in `skills/<skill-name>/SKILL.md`. Read skills from this shared location across agent tools. If a tool needs its own discovery path, point it to the shared files.
