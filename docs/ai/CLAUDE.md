# Claude: plan, review, diagnose

Claude is secondary here: Opus plans, Sonnet builds inside Claude. Real builds go to the Cursor agent on **Composer**. Entry rules are in [`../../AGENTS.md`](../../AGENTS.md).

## Plan

When Pete asks or the work spans several areas, write `docs/ai/plans/p-<name>.md` with one paste-able entry point for the Cursor app, and add it to [`plans/README.md`](plans/README.md). Plans are git-ignored (the repo is public), so don't put anything in them that you'd regret leaking.

## Review and diagnose

Read-only unless Pete asks for a patch. Rank findings with `file:line`; say so if nothing is wrong. Run `make check` once, not in a retry loop.

## Model delegation (Claude Code)

- Search, fetch, or read widely → subagent on **Haiku** (`model: "haiku"`, e.g. Explore / web-fetch). Ask for a summary of 200 words or fewer with paths/URLs, not file dumps.
- Coding and medium tasks with a clear brief (a fix, a refactor, a doc pass) → subagent on **Sonnet** (`model: "sonnet"`). Brief it with files, the gate command, and what done means; check its diff before committing.
- Opus (the main session) keeps planning, judgement calls, reviewing subagent output, and edits quicker to make than to brief. Don't spawn for a lookup one grep answers.
- Builds handed off outside Claude go to the Cursor agent on **Composer**.
