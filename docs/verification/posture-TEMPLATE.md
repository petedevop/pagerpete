# Posture verification — YYYY-MM-DD

Copy this file to `posture-YYYY-MM-DD.md` after running external checks. **Do not invent grades or scores** — paste only what each scanner returned on that date.

## How to fill this (once, before / after public flip)

1. Open the checklist in [security-posture.md](../security-posture.md) and tick the Cloudflare / DNS / GitHub rows you care about (dashboard clicks).
2. In a browser, run each scanner against `https://pagerpete.com` (and mail scanners for the domain):
   - [Mozilla Observatory](https://developer.mozilla.org/en-US/observatory)
   - [securityheaders.com](https://securityheaders.com/)
   - [SSL Labs](https://www.ssllabs.com/ssltest/)
   - [hstspreload.org](https://hstspreload.org/)
   - [internet.nl](https://internet.nl/) (web + mail)
3. Paste the **result URL** and the **grade/score the tool showed** into the table below. If something fails vs security-posture.md, note it under Deviations.
4. Run the Manual spot checks commands in a terminal; copy Actual from the output.
5. Commit the dated file under `docs/verification/` (no secrets). Skip inventing a Scorecard grade — wait for the real badge after the repo is public.

## Run metadata

| Field | Value |
|-------|--------|
| Date (UTC) | YYYY-MM-DD |
| Operator | |
| Git ref / branch | |
| Notes | e.g. MTA-STS enforce live; NEL disabled in Cloudflare |

## Scanner results

For each row: link to the result page, recorded grade/score if shown, and any deviation from [security-posture.md](../security-posture.md).

| Scanner | Link | Grade / score (as reported) | Deviations / follow-up |
|---------|------|----------------------------|-------------------------|
| Mozilla Observatory | | | |
| securityheaders.com | | | |
| SSL Labs | | | |
| hstspreload.org | | | |
| internet.nl (web) | | | |
| internet.nl (mail) | | | |

## Manual spot checks (same day)

| Check | Command or URL | Expected | Actual |
|-------|----------------|----------|--------|
| HTTP → HTTPS apex | `curl -sSv -o /dev/null http://pagerpete.com/ 2>&1 \| grep -iE '^< (HTTP\|location\|cf-ray)'` | 301 + `cf-ray` | |
| HTTP → HTTPS www | same for `www.pagerpete.com` | 301 + `cf-ray` | |
| No NEL / Report-To | `curl -sI https://pagerpete.com/ \| grep -iE '^(nel\|report-to):'` | (empty) | |
| No injected CF scripts | `curl -s https://pagerpete.com/ \| grep -cE 'cdn-cgi\|cloudflareinsights\|email-decode'` | 0 | |
| MTA-STS policy (when live) | `curl -si https://mta-sts.pagerpete.com/.well-known/mta-sts.txt` | 200, `mode: enforce`, Proton `mx:` lines, `max_age: 604800` | |

## Sign-off

- [ ] All deviations explained or tracked as action items
- [ ] No secrets, tokens, or D1 identifiers in this file
