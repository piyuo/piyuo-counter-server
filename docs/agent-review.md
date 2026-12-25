# Independent agent review

The primary agent owns the entire contribution, including self-review and Git and GitHub changes.

Identify any self-review as such; never represent self-review as independent review.

### Authorization for additional agents

Consider independent review only when a task is exceptionally complex, critical, or high-risk, and independent review is expected to provide substantial value. Never spawn additional agents silently.

Before starting implementation (or immediately upon discovering an unexpected critical risk during implementation, pausing work first), explain to the maintainer:

- Why single-agent execution may be insufficient.
- What specific risks justify independent review.
- Which additional reviewer is recommended.
- What the reviewer will be responsible for.

Get explicit maintainer authorization for the proposed review. Continue alone where feasible and escalate unresolved critical risks. Issue, plan, and PR approvals do not authorize delegation.

### Running an authorized review

Keep authorized reviews minimal:

- Use the minimum number of additional agents needed, with narrow, clearly defined scopes and only the relevant context, specifications, files, and acceptance criteria.
- Avoid unnecessary repository-wide exploration and duplicate investigations.
- Do not automatically invoke both design and QA reviewers, or start additional review rounds beyond the authorized scope. Obtain further maintainer authorization if another review is needed.

The [design reviewer definition](../.codex/agents/design-reviewer.toml) and [QA reviewer definition](../.codex/agents/qa-reviewer.toml) are the authoritative sources for reviewer responsibilities. Use this delegation order for an authorized review:

1. **Named custom agent.** Spawn the repository-level custom agent by name when supported.
2. **Default independent subagent.** Otherwise, read the corresponding TOML definition and pass its full `developer_instructions`, assigned role, restrictions, and task-specific context to a default subagent running in a separate execution context.
3. **Single-agent fallback.** If independent subagents cannot be spawned, disclose that the authorized independent review could not run and continue with the single-agent workflow where safe and feasible without representing self-review as independent review.

In each reviewer assignment, include the original request, issue number and acceptance criteria when available, absolute issue worktree path, expected branch and HEAD, relevant specifications and contracts, exact narrow scope, expected output, and applicable restrictions. For QA, include the base revision, the commit or working-tree diff under review, and any relevant untracked files, and pause edits until the review finishes. Reviewers must verify the assigned worktree and revision before inspecting changes.

Reviewers can inspect Git state and report findings to the primary agent, and cannot delegate or manage repository or GitHub state. Reviewer restrictions are behavioral instructions; technical enforcement depends on the execution environment’s permissions. Before delegation, record the assigned worktree, branch, HEAD, staged, unstaged, and untracked changes, and relevant GitHub state. After reviewers finish, verify that state against the snapshot, investigate unexpected changes, and preserve existing work before continuing.

Wait for authorized reviewers to finish. Evaluate each finding as a blocker, in-scope defect or concern, design decision, test coverage gap, or out-of-scope improvement. Use findings as evidence against the existing acceptance criteria, keep unrelated improvements separate, resolve confirmed in-scope defects, and escalate unresolved disagreements or blockers to the maintainer. A QA verdict of FAIL or INCOMPLETE leaves verification open. Independent review supplements the required checks and the maintainer's review and merge authorization.
