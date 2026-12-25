# Agent Instructions

Before editing files or changing Git or GitHub state, read all of [CONTRIBUTING.md](CONTRIBUTING.md) and follow it.

## Rules that are easy to miss

- For a question, review or plan, leave the repository and GitHub unchanged.
- Check the current branch first. If you're not on `main` and the request is unrelated to the branch, stop and ask.
- Never weaken tests, lint, type, commitlint or CI rules to make a check pass.
- Your work isn't finished when the PR opens. Once checks pass, complete the [review handoff](CONTRIBUTING.md#hand-off-for-review-required).
- Never merge without a direct message from the maintainer authorizing that PR.
- After a merge, [clean up](CONTRIBUTING.md#6-clean-up-and-return-to-the-latest-main).

## Lead agent and independent review

The primary Codex conversation is led by the lead agent, who coordinates review automatically and is the sole agent responsible for implementation, Git and GitHub changes, and the full contribution lifecycle. Reviewers can inspect Git state and report findings to the lead. They cannot delegate or manage repository or GitHub state. The maintainer continues to work with the lead agent.

Classify implementation requests by risk and scope. Escalate to a higher classification when warranted. Questions, plans, and review-only requests remain read-only for the repository and GitHub.

| Classification | Examples | Review |
| --- | --- | --- |
| Simple | Typos, minor documentation corrections, straightforward label changes | The lead may complete the work directly. |
| Standard | Ordinary bug fixes, UI features, application behavior changes | Obtain independent QA review after implementation and before final PR delivery. |
| Complex | Architecture, data contracts, storage, analytics calculations, security, privacy, major refactoring, or cross-component changes | Obtain independent design review before implementation. Evaluate the findings, implement and add focused tests where applicable, then obtain independent QA review. Resolve confirmed in-scope defects and verify the final changes before PR delivery. |

The [design reviewer definition](.codex/agents/design-reviewer.toml) and [QA reviewer definition](.codex/agents/qa-reviewer.toml) are the authoritative sources for reviewer responsibilities. Use this delegation order for each required review.

1. **Named custom agent.** Prefer spawning the corresponding repository-level custom agent by name when supported.
2. **Default independent subagent.** If named custom-agent execution is unavailable, read the corresponding TOML definition and explicitly pass its full `developer_instructions`, assigned role, restrictions, and task-specific context to a default subagent. The review counts as independent when the subagent receives those instructions, runs in a separate execution context, and returns its own findings.
3. **Single-agent fallback.** If independent subagents cannot be spawned, disclose the missing independent review. The lead may continue under the single-agent workflow. Self-review does not satisfy the independent-review requirement. For standard and complex tasks, obtain maintainer approval before treating the unavailable review as waived.

In each reviewer assignment, include the original request, issue number and acceptance criteria when available, absolute issue worktree path, expected branch and HEAD, relevant specifications and contracts, exact scope, expected output, and applicable restrictions. For QA, include the base revision and the commit or working-tree diff under review. Identify any relevant untracked files in a working-tree review and pause edits until it finishes. Reviewers must verify the assigned worktree and revision before inspecting changes.

Reviewer restrictions are behavioral instructions. Technical enforcement depends on the execution environment’s permissions. Before delegation, record the assigned worktree, branch, HEAD, staged, unstaged, and untracked changes, and any relevant GitHub state. After reviewers finish, verify that state against the pre-review snapshot. Investigate unexpected changes and preserve existing work before continuing.

Wait for required reviewers to finish. Evaluate each finding as a blocker, in-scope defect or concern, design decision, test coverage gap, or out-of-scope improvement. Use findings as evidence against the existing acceptance criteria and keep unrelated improvements separate. Resolve confirmed in-scope defects and request renewed independent review when a fix materially changes reviewed behavior. Escalate unresolved disagreements or blockers to the maintainer and stop repeating the same review-and-fix cycle. A QA verdict of FAIL or INCOMPLETE leaves verification open.

Identify any self-review as such. Independent review supplements the required checks and the maintainer's review and merge authorization.

## Project conventions

- Use `scripts/` for reusable project commands. Check for an existing script before adding one for a task that comes up often.
- Keep shared project skills in `skills/`, with each skill in `skills/<skill-name>/SKILL.md`. Read skills from this shared location across agent tools. If a tool needs its own discovery path, point it to the shared files.
