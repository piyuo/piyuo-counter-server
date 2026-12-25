# Agent Instructions

Before editing files or changing Git or GitHub state, read all of [CONTRIBUTING.md](CONTRIBUTING.md) and follow it.

## Rules that are easy to miss

- For a question, review or plan, leave the repository and GitHub unchanged.
- Check the current branch first. If you're not on `main` and the request is unrelated to the branch, stop and ask.
- Never weaken tests, lint, type, commitlint or CI rules to make a check pass.
- Your work isn't finished when the PR opens. Once checks pass, complete the [review handoff](CONTRIBUTING.md#hand-off-for-review-required).
- Never merge without a direct message from the maintainer authorizing that PR.
- After a merge, [clean up](CONTRIBUTING.md#6-clean-up-and-return-to-the-latest-main).

## Project conventions

- Use `scripts/` for reusable project commands. Check for an existing script before adding one for a task that comes up often.
- Keep shared project skills in `skills/`, with each skill in `skills/<skill-name>/SKILL.md`. Read skills from this shared location across agent tools. If a tool needs its own discovery path, point it to the shared files.