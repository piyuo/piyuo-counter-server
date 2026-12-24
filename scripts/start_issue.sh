#!/bin/bash
# Usage: start_issue.sh <issue-number> [worktree-path]
set -euo pipefail

find_issue_branch() {
    local issue="$1"
    gh api graphql -F owner='{owner}' -F name='{repo}' -F issue="$issue" -f query='
        query($owner: String!, $name: String!, $issue: Int!) {
          repository(owner: $owner, name: $name) {
            nameWithOwner
            issue(number: $issue) {
              state
              linkedBranches(first: 50) {
                nodes { ref { name repository { nameWithOwner } } }
                pageInfo { hasNextPage }
              }
              closedByPullRequestsReferences(first: 50, includeClosedPrs: false) {
                nodes { headRefName isCrossRepository state baseRefName }
                pageInfo { hasNextPage }
              }
            }
          }
        }' --jq '
        .data.repository as $repo |
        $repo.issue as $issue |
        [$issue.linkedBranches.nodes[]? | .ref | select(. != null)] as $refs |
        [$issue.closedByPullRequestsReferences.nodes[]? | select(.state == "OPEN")] as $prs |
        if $issue.state != "OPEN" then
          error("Issue must exist and be open.")
        elif $issue.linkedBranches.pageInfo.hasNextPage or $issue.closedByPullRequestsReferences.pageInfo.hasNextPage then
          error("Too many linked branches or PRs. Identify the issue branch before continuing.")
        elif any($refs[]; .repository.nameWithOwner != $repo.nameWithOwner) or
             any($prs[]; .isCrossRepository or .baseRefName != "main") then
          error("A linked branch or open PR uses a fork or another base. Identify the issue branch before continuing.")
        else
          ([$refs[].name] + [$prs[].headRefName] | unique) as $branches |
          if ($branches | length) > 1 then
            error("Issue has multiple candidate branches: " + ($branches | join(", ")))
          else
            $branches[]
          end
        end'
}

main() {
    local issue="${1:-}"
    if [[ ! "$issue" =~ ^[1-9][0-9]*$ || $# -gt 2 ]]; then
        echo 'Usage: start_issue.sh <issue-number> [worktree-path]' >&2
        return 1
    fi

    local branch
    branch=$(find_issue_branch "$issue")
    if [[ -z "$branch" ]]; then
        # Without --name, GitHub uses the issue number and slugified title.
        gh issue develop "$issue" --base main >/dev/null
        branch=$(find_issue_branch "$issue")
        if [[ -z "$branch" ]]; then
            printf 'Could not find the new branch for issue #%s.\n' "$issue" >&2
            return 1
        fi
    fi
    git check-ref-format "refs/heads/$branch"
    git fetch origin "+refs/heads/$branch:refs/remotes/origin/$branch"

    local root='' path='' worktree='' field
    while IFS= read -r -d '' field; do
        case "$field" in
            'worktree '*)
                path="${field#worktree }"
                root="${root:-$path}"
                ;;
            "branch refs/heads/$branch")
                worktree="$path"
                ;;
        esac
    done < <(git worktree list --porcelain -z)

    if [[ -n "$worktree" ]]; then
        if [[ ! -d "$worktree" ]] ||
           [[ "$(git -C "$worktree" symbolic-ref --quiet HEAD)" != "refs/heads/$branch" ]]; then
            printf 'The existing worktree is unavailable: %s\n' "$worktree" >&2
            return 1
        fi
    else
        worktree="${2:-$(dirname "$root")/issue-$issue}"
        if git show-ref --verify --quiet "refs/heads/$branch"; then
            git worktree add -- "$worktree" "$branch"
        else
            git worktree add --track -b "$branch" -- "$worktree" "origin/$branch"
        fi
    fi

    gh issue edit "$issue" --add-assignee @me >/dev/null ||
        printf 'Warning: could not assign issue #%s.\n' "$issue" >&2

    local labels
    if labels=$(gh issue view "$issue" --json labels --jq '.labels[].name'); then
        if grep -qx 'needs-triage' <<< "$labels"; then
            gh issue edit "$issue" --remove-label needs-triage >/dev/null ||
                printf 'Warning: could not remove needs-triage from issue #%s.\n' "$issue" >&2
        fi
    else
        printf 'Warning: could not check labels for issue #%s.\n' "$issue" >&2
    fi

    printf 'Branch: %s\nWorktree: %s\n' "$branch" "$worktree"
}

main "$@"
