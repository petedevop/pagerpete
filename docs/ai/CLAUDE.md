# Claude: plan, review, diagnose

Claude is secondary here. Entry rules are in [`../../AGENTS.md`](../../AGENTS.md).

## Plan

When Pete asks or the work spans several areas, write `docs/ai/plans/p-<name>.md` with one paste-able entry point for the Cursor app, and add it to [`plans/README.md`](plans/README.md). Plans are git-ignored (the repo is public), so don't put anything in them that you'd regret leaking.

## Review and diagnose

Read-only unless Pete asks for a patch. Rank findings with `file:line`; say so if nothing is wrong. Run `make check` once, not in a retry loop.

## Model delegation

Haiku searches, Sonnet builds from a clear brief, Opus plans and reviews. Builds outside Claude go to a Cursor agent on **Composer**.
