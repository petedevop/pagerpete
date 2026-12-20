# Security posture — desired state

Baseline for Cloudflare zone, DNS, GitHub, and account hygiene. **Automated** means a repo gate or scheduled workflow can detect drift; **Manual** means dashboard or registrar steps only Pete can perform.

**Deploy path today:** push to **`main`** → green CI → **Deploy** workflow (shipping paths only). Mac `make release` / preview→promote remains for manual or sensitive releases ([deploy.md](deploy.md)).

**Evidence:** capture scanner results in `docs/verification/posture-YYYY-MM-DD.md` using [posture-TEMPLATE.md](verification/posture-TEMPLATE.md). Do not invent grades.

## Port 80 / HTTP redirect (M0)

| Step | Owner | Verify |
|------|-------|--------|
| Confirm 301 from multiple networks before treating port 80 as down | Manual | `curl -sSv -o /dev/null http://pagerpete.com/ 2>&1 \| grep -iE '^< (HTTP\|server\|location\|cf-ray)'` from hotspot **and** usual network; expect **301** + `cf-ray` on both |
| If only one network fails | Manual | Treat as local middlebox/VPN; still complete M1 |
| If both fail with 500 | Manual | M1, re-test, then Cloudflare Rules → Overview; support thread with `cf-ray` |

## Edge and zone (M1)

| Control | Desired value | Owner | Verify |
|---------|---------------|-------|--------|
| Always Use HTTPS | On | Manual | `curl -sSv -o /dev/null http://pagerpete.com/ 2>&1 \| grep -iE '^< (HTTP\|location\|cf-ray)'` → **301** to HTTPS; repeat for `http://www.pagerpete.com/` |
| Minimum TLS | TLS **1.3** | Manual | `openssl s_client -tls1_2` must fail (protocol alert); `-tls1_3` succeeds. Raises internet.nl HTTPS to 100% without paid cipher ACM. |
| TLS 1.3 | On | Manual | SSL Labs |
| Encryption mode | Full (strict) | Manual | Cloudflare SSL/TLS overview (`ssl` setting `strict`) |
| Custom cipher suites | Not on Free without ACM subscription | Manual | Advanced cert packs alone are not enough; API returns 1023 without ACM. TLS 1.3-only is the free substitute. |
| HSTS in Cloudflare dashboard | **Off** (Worker/`_headers` is source) | Manual | Response headers on `https://pagerpete.com/` include `Strict-Transport-Security` from the Worker/static pair |
| Bot Fight Mode | **Off** | Manual | Security → Bot traffic |
| Email Address Obfuscation | **Off** | Manual | Security → Client-side abuse; `curl -s https://pagerpete.com/ \| grep -cE 'cdn-cgi\|cloudflareinsights\|email-decode'` → **0** |
| Browser Integrity Check | On (disable only if checks block CI) | Manual | Dashboard |
| Security Level | Medium/default; “I'm Under Attack” only during incident | Manual | Dashboard |
| Managed rules (free set) | On if offered | Manual | Dashboard |
| Rocket Loader | Off | Manual | Speed settings |
| Browser Cache TTL | Respect Existing Headers | Manual | Caching |
| Cache Rules | None (Worker sets caching) | Manual | Dashboard |
| Cloudflare Web Analytics auto setup | Off | Manual | Analytics & Logs |
| Managed robots.txt | Off | Manual | AI/bot settings search |
| Zaraz | Off / not configured | Manual | Dashboard |
| Email Routing | Do not enable or change | Manual | n/a |
| `workers.dev` route | Disabled on worker **pagerpete** (`workers_dev: false`) | `wrangler.jsonc` | Workers & Pages → Domains & Routes |
| Preview URLs | **On** (`preview_urls: true`) for staging. Public to anyone with the link; preview hosts refuse `/api/lead`, skip page-view counting and send `X-Robots-Tag: noindex` (`src/index.ts`). Zone WAF/rate-limit rules may not cover `*.workers.dev`. | `wrangler.jsonc` | Workers & Pages → Domains & Routes |
| Network Error Logging (NEL) | **Off** | Manual | No `NEL` or `Report-To` on `https://pagerpete.com/` (`curl -sI https://pagerpete.com/ \| grep -iE '^(nel\|report-to):'` → empty) |

## Rate limiting and WAF (M2)

| Control | Desired value | Owner | Verify |
|---------|---------------|-------|--------|
| Rate limit `api-and-badge-per-ip` | 30 req / 10 s per IP on `/api/*`, block 10 s | Manual | Burst `curl` to `/api/health`; expect **429** then recovery (~10 s) |
| Custom block rule (probe paths) | Block `.php`, `/wp-`, `/.env`, `/.git` in URI | Manual | Dashboard rule present; optional test with harmless path |

## DNS and mail (M3)

| Control | Desired state | Owner | Verify |
|---------|---------------|-------|--------|
| MX / SPF / DKIM / DNSSEC / CAA | Unchanged; mail on Proton | Manual | internet.nl mail test; DoH AD=true |
| TLS-RPT (`_smtp._tls`) | `v=TLSRPTv1; rua=mailto:pete@pagerpete.com` | Manual | DNS TXT lookup |
| DMARC | `p=reject` with `rua=mailto:pete@pagerpete.com` | Manual | DNS TXT `_dmarc` |
| MTA-STS hostname | **`mta-sts.pagerpete.com`** serves policy in **`mode: enforce`** (`max_age: 604800`) | Manual | `curl -si https://mta-sts.pagerpete.com/.well-known/mta-sts.txt` → 200, `text/plain`, `mode: enforce`, Proton `mx:` lines; apex `/.well-known/mta-sts.txt` stays **404** |
| `_mta-sts` TXT | `v=STSv1; id=<UTC-ish id>` on `_mta-sts.pagerpete.com`; **bump `id`** whenever policy body changes | Manual | DNS TXT matches deployed policy |
| TLS-RPT review | Watch `pete@pagerpete.com` after enforce; regressions → playbook in [runbook.md](runbook.md) | Manual | Filtered mail / incident notes |

**Not fixable from this zone (provider-scoped):** Proton MX hosts (`mail.protonmail.ch`, `mailsec.protonmail.ch`) publish **no AAAA**, so internet.nl mail “IPv6” fails until Proton adds IPv6. DANE / STARTTLS quality on those hosts is the same class of issue. Do **not** rewrite MX for scanner cosmetics.

## GitHub (M5)

| Control | Desired value | Owner | Verify |
|---------|---------------|-------|--------|
| `production` environment | Deploy branches **main** only; **no required reviewers** while auto-deploy is on (reviewers would block the workflow) | Manual | Settings → Environments |
| Actions `GITHUB_TOKEN` | Read-only default | Manual | Settings → Actions |
| Tag ruleset `v*` | Block delete/update (when repo is public and rulesets are available) | Manual | Settings → Rules |
| CI gates | `gates`, `browser` on **push to `main`**; `workflow-lint` on `.github/**` pushes (`.github/workflows/ci.yml`) | **Automated** | Green checks on the commit |
| CI deploy | `.github/workflows/deploy.yml` after green CI on **main** push; skips docs/tests-only | **Automated** | Actions → Deploy |
| Scheduled workflow activity | GitHub disables schedules after ~60 days repo idle | Manual | Quarterly review |

**GitHub Advanced Security:** On GitHub Free public repos, dependency review runs in Actions when the workflow is enabled; CodeQL default setup may still require an org plan. Confirm Settings → Code security after publishing.

**CI deploy secrets (Environment `production`):** `CLOUDFLARE_API_TOKEN` (Workers Scripts Edit, this account only), `CLOUDFLARE_ACCOUNT_ID`. D1 `database_id` stays in committed `wrangler.jsonc` (not a secret). Rollback remains manual (`wrangler versions deploy` / Mac promote).

## Account hygiene (M6)

| Control | Desired value | Owner | Verify |
|---------|---------------|-------|--------|
| Cloudflare login | Passkey or hardware key + recovery codes | Manual | Dashboard |
| Cloudflare members / audit / tokens | Review quarterly; delete unused API tokens | Manual | Audit Log |
| Cloudflare notifications | Enable free-tier alerts (DDoS, certs, Workers usage, Security Insights) | Manual | Notifications |
| GitHub | Passkey; review OAuth apps, PATs, deploy keys | Manual | Security log |
| Registrar + Proton | 2FA, transfer lock, auto-renew | Manual | Provider dashboards |
| Worker secret bindings | Names only via `wrangler secret list` | Manual | After deploy |

## Application (repo)

| Control | Owner | Verify |
|---------|-------|--------|
| Security headers matched static/API pair | **Automated** | `make check` (header parity tests) |
| No third-party scripts on pages | **Automated** | `check-site`, beacon guard |
| Parameterized SQL, no visitor write API | **Automated** | `make test`, code review |
| `security.txt` + `Policy` URL | **Automated** | `make site`; expiry gate in `make gates` |
| Git history secret scan | **Automated** | `make scan-history` |
| Vulnerability reporting policy | **Automated** | Root [SECURITY.md](../SECURITY.md); GitHub private reporting when repo is public |

### HTTP response headers (owner decisions)

These choices apply to the paired sources `public/_headers` (static HTML and assets) and `src/security-headers.ts` (Worker-generated JSON, redirects, and errors). CSP `frame-ancestors 'none'` already blocks embedding; extra headers are for scanner clarity and browser hygiene.

| Decision | Header change | Rationale |
|----------|---------------|-----------|
| Q6 — remove deprecated FLoC toggle | Drop `interest-cohort=()` from `Permissions-Policy` | Chrome logs an unrecognized feature; can affect Lighthouse Best Practices |
| Q7 — explicit framing deny | Add `X-Frame-Options: DENY` | Redundant with CSP but satisfies [securityheaders.com](https://securityheaders.com) expectations |
| Q8 — COEP only if assets survive | Add `Cross-Origin-Embedder-Policy: require-corp` **only after** `make tour` confirms fonts, images, and `/og.png` load correctly; otherwise **do not** ship COEP and record the skip here | COEP is strict; a failed sweep means cross-origin or credentialed loads need CORP fixes first |

**COEP status:** `require-corp` is **not enabled** until a green browser sweep passes with that header present. If a sweep fails, leave COEP out and note the failure date in `docs/verification/` (no change to live site copy).

### OpenSSF Scorecard expectations (public repo)

README already includes the standard Scorecard badge pointing at `github.com/petedevop/pagerpete`. While the GitHub repo remains **private**, the public API cannot publish a grade — leave the badge markdown in place and **do not invent scores**. After the repo is public, confirm `.github/workflows/scorecard.yml` runs on `main` and record the measured grade in a `docs/verification/posture-*.md`.

Even with strong CI, some Scorecard checks stay low by design until GitHub settings and repo age catch up:

| Check | Why it may score low |
|-------|----------------------|
| Code-Review | Direct pushes to `main` for routine work |
| Maintained | Repository younger than ~90 days |
| Branch-Protection | Rulesets and required checks are configured in GitHub, not in git |
| CI-Tests | Mitigated by running full CI on every push (no `paths-ignore` on docs) |

Record measured grades in `docs/verification/posture-*.md`; do not treat badge colour as a guarantee.

## Free-tier limits (honest scope)

- Daily Worker request cap applies to **HTML, API, and badge** traffic when `run_worker_first` excludes only static asset prefixes — see [runbook.md](runbook.md) and [ARCHITECTURE.md](ARCHITECTURE.md).
- Rate rules and WAF reduce abuse but cannot guarantee quota safety under a determined flood.
- Custom cipher suites need a paid ACM **subscription** (advanced cert packs alone are not enough). This zone uses **TLS 1.3 minimum** instead so internet.nl web HTTPS passes without that add-on.

## Quarterly review checklist

Do at calendar quarter boundary (record date in a new `docs/verification/posture-*.md` or personal notes):

- [ ] Cloudflare API token expiry (90-day TTL when CI token exists) and unused token cleanup
- [ ] Cloudflare and GitHub audit logs reviewed
- [ ] `public/.well-known/security.txt` `Expires` still in the future (`make gates` security.txt check)
- [ ] DMARC and TLS-RPT mailboxes reviewed (Proton filter; no third-party parser unless explicitly chosen)
- [ ] Re-run five public scanners (links on [/security/](/security/)) and file evidence — grades are measured, not assumed
- [ ] hstspreload.org status (pending is expected until listed)
- [ ] GitHub scheduled workflows still enabled (repo activity)
- [ ] M1 grep check (`cdn-cgi`, insights, email-decode) still **0**

## Related

- [runbook.md](runbook.md) — quota, live checks, mail policy failures
- [incident-response.md](incident-response.md) — severity and comms
- [deploy.md](deploy.md) — Mac release checklist
