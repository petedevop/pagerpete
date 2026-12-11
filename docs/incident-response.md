# Incident response — pagerpete.com

One-page guide for Pete. Public visitors see [/status/](/status/); internal playbooks live in [runbook.md](runbook.md).

## Severity

The site no longer tracks incidents on the public RPCs it probes (retired 2026-11-30). This guide is about **this site** breaking.

| Severity | When | Action |
|----------|------|--------|
| **SEV1** | Site down, or board stale (`/api/health` 503) | Fix now |
| **SEV2** | Contact form failing, or the race not updating | Fix today |
| **SEV3** | Cosmetic, docs or tooling | Ticket |

## First 15 minutes

1. **Confirm impact** — `/status/`, `curl -sS https://pagerpete.com/api/health`, Cloudflare Workers logs (read-only).
2. **Classify severity** using the table above.
3. **Stabilize** — follow the matching playbook in [runbook.md](runbook.md) (quota, cron, upstream, HTTP edge). Do not run mutating `wrangler` or DNS changes until the cause is understood.
4. **Communicate** — post a short update on [/status/](/status/) and email affected clients who asked for direct notice (no phone blast list in repo).
5. **Track time** in UTC for the write-up.

## Status update template

Use on [/status/](/status/) (banner or incident note) and in direct email:

```text
Subject: PagerPete status — [investigating | identified | monitoring | resolved]

What: [One sentence — e.g. scoreboard data stale]
Impact: [Who/what — public RPC board readers]
Since: [UTC time]
Current: [What you are doing now]
Next update: [UTC time or “within 30 minutes”]
```

Do not paste account secrets or D1 identifiers.

## After resolution

- Write a short blameless note (what, impact, root cause, follow-ups) as a dated doc under `docs/`.
- File follow-up action items with owners, not only in chat.

## Security reports (pete@pagerpete.com)

1. **Acknowledge** within **2 business days** (even if root cause is unknown).
2. **Triage** — reproduce if safe; classify as site bug, infrastructure, or social engineering.
3. **Fix privately** — patch on a branch, `make check` green, deploy only after owner approval on the Mac path ([deploy.md](deploy.md)).
4. **Disclosure** — if user-impacting, note resolution on [/security/](/security/) or in security.txt `Policy` follow-up when appropriate; no claim of certification or bounty program.

## Credential compromise

If a Cloudflare token, GitHub credential, or Worker secret may be exposed:

1. **Revoke** the Cloudflare API token in the dashboard (delete unused tokens; confirm Global API Key is not in use).
2. **Rotate GitHub** — passkey/password, personal access tokens, deploy keys, OAuth apps; review the security log.
3. **Review audit logs** — Cloudflare Audit Log and GitHub audit/security log for unexpected actions.
4. **Rotate Worker secrets by name** — after `wrangler secret list` (names only; never commit values), rotate any exposed bindings with `npx wrangler secret put <NAME>`.
5. **Re-run** local gates (`make predeploy`) before any production deploy.

## Related

- [runbook.md](runbook.md) — operator playbooks
- [security-posture.md](security-posture.md) — desired zone and account baseline
- [deploy.md](deploy.md) — Mac deploy checklist (owner approval before mutating steps)
