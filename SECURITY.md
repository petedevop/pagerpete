# Security policy

This policy covers **[pagerpete.com](https://pagerpete.com)** and the **Cloudflare Worker** and APIs that serve it. It does not cover third-party RPC providers listed on the status board.

## Reporting a vulnerability

**Preferred:** [GitHub private vulnerability reporting](https://github.com/petedevop/pagerpete/security/advisories/new) on the repository.

**Alternative:** email **pete@pagerpete.com** (same contact as [`/.well-known/security.txt`](https://pagerpete.com/.well-known/security.txt)).

Include enough detail to reproduce the issue (URL, request/response, affected commit or deploy window). Do not send secrets, live credentials, or large automated scan dumps.

## Response targets

| Severity | Initial reply | Fix target |
|----------|---------------|------------|
| Critical (active exploit, data exposure on production) | 48 hours | Best effort within 7 days |
| High (auth bypass, persistent XSS, RCE on Worker edge) | 5 business days | 30 days |
| Medium / low | 10 business days | Prioritized with normal maintenance |

Times are goals for a solo maintainer, not SLAs. I will acknowledge receipt even when a full fix takes longer.

## Safe harbour

Good-faith research that avoids privacy violations, destructive testing, and social engineering is welcome. Please:

- Stay on **pagerpete.com** and documented API paths (`/api/*`).
- Use your own test accounts and data; do not access others’ messages or leads.
- Stop if you see unexpected personal data and report it instead of exfiltrating it.

I support coordinated disclosure and will credit reporters who want attribution (unless you prefer anonymity).

## Out of scope

- **Denial of service / load testing** against production (rate limits and free-tier quotas are tight by design).
- **Third-party RPC endpoints** probed for the public board — report those to the operator of each endpoint.
- Cloudflare dashboard, DNS, mail, and registrar configuration (see [docs/security-posture.md](docs/security-posture.md) for zone hygiene).
- Issues in dependencies already tracked by Dependabot without a demonstrable exploit on this deployment.

## Published site policy

Visitor-facing explanation and verify-yourself links: [https://pagerpete.com/security/](https://pagerpete.com/security/).