#!/usr/bin/env bash
# HTTP smoke tests for pagerpete.com (or local wrangler dev).
set -euo pipefail

LOCAL=0
SKIP_HEALTH=0
BASE="https://pagerpete.com"

if [[ "${1:-}" == "--local" ]]; then
	LOCAL=1
	BASE="${2:-http://localhost:8788}"
	shift 2 || true
elif [[ "${1:-}" == "--skip-health" ]]; then
	SKIP_HEALTH=1
	shift || true
	if [[ -n "${1:-}" ]]; then
		BASE="${1%/}"
		shift || true
	fi
elif [[ -n "${1:-}" ]]; then
	BASE="${1%/}"
	shift || true
fi

if [[ "${1:-}" == "--skip-health" ]]; then
	SKIP_HEALTH=1
	shift || true
fi

# Structural markers, not marketing copy: copy changes often and must not break the smoke.
HERO_MARK='<h1'

# Args: location header line or URL, expected hostname
location_is_https_host() {
	local raw="$1"
	local host="$2"
	local loc="${raw#*[Ll]ocation:}"
	loc="$(printf '%s' "$loc" | tr -d '\r' | sed 's/^[[:space:]]*//')"
	node -e 'const u=new URL(process.argv[1]); process.exit(u.protocol==="https:"&&u.hostname===process.argv[2]?0:1)' "$loc" "$host"
}

curl_ok() {
	local path="$1"
	local want="${2:-200}"
	local url="${BASE}${path}"
	local code
	code="$(curl -sS -o /tmp/smoke-body.$$ -w '%{http_code}' "$url")"
	if [[ "$code" != "$want" ]]; then
		echo "FAIL: $url expected HTTP $want got $code" >&2
		cat /tmp/smoke-body.$$ >&2 || true
		rm -f /tmp/smoke-body.$$
		exit 1
	fi
	rm -f /tmp/smoke-body.$$
	echo "ok: $path $code"
}

curl_body() {
	local path="$1"
	curl -sS "${BASE}${path}"
}

echo "smoke: base=$BASE local=$LOCAL"

if [[ "$LOCAL" -eq 1 ]]; then
	# seed-local does not write meta; probe freshness is required for /api/health 200.
	NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
	npx wrangler d1 execute pagerpete --local --command \
		"INSERT OR REPLACE INTO meta (job, last_ok_at, last_err, duration_ms) VALUES ('probe', '${NOW}', NULL, 10);" >/dev/null
	echo "ok: local meta.probe freshness"
fi

# Each public page answers 200 and renders its heading.
for page in / /sre/ /security/; do
	code="$(curl -sS -o /tmp/smoke-page.$$ -w '%{http_code}' "${BASE}${page}")"
	[[ "$code" == "200" ]] || { echo "FAIL: ${page} HTTP $code" >&2; rm -f /tmp/smoke-page.$$; exit 1; }
	if ! grep -qF "$HERO_MARK" /tmp/smoke-page.$$; then
		echo "FAIL: ${page} missing <h1>" >&2
		rm -f /tmp/smoke-page.$$
		exit 1
	fi
	rm -f /tmp/smoke-page.$$
	echo "ok: ${page} 200 h1"
done

# Data for Funds used to live at /ai/; marketing page is now /data/.
ai_code="$(curl -sS -o /dev/null -w '%{http_code}' -I "${BASE}/ai/")"
ai_loc="$(curl -sS -I "${BASE}/ai/" | tr -d '\r' | grep -i '^location:' | head -1 || true)"
if [[ "$ai_code" != "301" ]]; then
	echo "FAIL: /ai/ expected 301 got $ai_code" >&2
	exit 1
fi
if ! grep -qi 'location:.*pagerpete\.com/data/' <<<"$ai_loc"; then
	echo "FAIL: /ai/ location not /data/: $ai_loc" >&2
	exit 1
fi
echo "ok: /ai/ 301 → /data/"

# Sample assets stay under /ai/sample/ (not redirected).
sample_code="$(curl -sS -o /dev/null -w '%{http_code}' "${BASE}/ai/sample/kubernetes-concepts-sample.jsonl")"
if [[ "$sample_code" != "200" ]]; then
	echo "FAIL: /ai/sample/… expected 200 got $sample_code" >&2
	exit 1
fi
echo "ok: /ai/sample/… 200"

status_code="$(curl -sS -o /dev/null -w '%{http_code}' -I "${BASE}/status/")"
status_loc="$(curl -sS -I "${BASE}/status/" | tr -d '\r' | grep -i '^location:' | head -1 || true)"
if [[ "$status_code" != "301" ]]; then
	echo "FAIL: /status/ expected 301 got $status_code" >&2
	exit 1
fi
if ! grep -qi 'location:.*pagerpete\.com/sre/$' <<<"$status_loc"; then
	echo "FAIL: /status/ location not /sre/: $status_loc" >&2
	exit 1
fi
echo "ok: /status/ 301 → /sre/"
cv_code="$(curl -sS -o /dev/null -w '%{http_code}' -I "${BASE}/cv/")"
if [[ "$cv_code" != "301" && "$cv_code" != "308" ]]; then
	echo "FAIL: /cv/ expected 301 got $cv_code" >&2
	exit 1
fi
cv_loc="$(curl -sS -I "${BASE}/cv/" | tr -d '\r' | grep -i '^location:' | head -1 || true)"
if ! grep -qi '/sre/#cv' <<<"$cv_loc"; then
	echo "FAIL: /cv/ Location must point to /sre/#cv ($cv_loc)" >&2
	exit 1
fi
echo "ok: /cv/ 301 → /sre/#cv"

curl_ok "/oncall.txt" 200
curl_ok "/.well-known/security.txt" 200

# API live v==2
live="$(curl_body /api/live)"
if ! grep -qE '"v"[[:space:]]*:[[:space:]]*2' <<<"$live"; then
	echo "FAIL: /api/live missing v==2" >&2
	echo "$live" >&2
	exit 1
fi
echo "ok: /api/live v==2"

if [[ "$SKIP_HEALTH" -eq 1 ]]; then
	echo "skip: /api/health (--skip-health)"
else
	curl_ok "/api/health" 200
fi

# POST /api/live → 405
post_code="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "${BASE}/api/live")"
if [[ "$post_code" != "405" ]]; then
	echo "FAIL: POST /api/live expected 405 got $post_code" >&2
	exit 1
fi
post_allow="$(curl -sS -I -X POST "${BASE}/api/live" | tr -d '\r' | grep -i '^allow:' | head -1 || true)"
if ! grep -qi 'GET' <<<"$post_allow" || ! grep -qi 'HEAD' <<<"$post_allow"; then
	echo "FAIL: POST /api/live missing Allow: GET, HEAD ($post_allow)" >&2
	exit 1
fi
echo "ok: POST /api/live 405 Allow GET, HEAD"

assert_hsts() {
	local path="$1"
	local hdr
	hdr="$(curl -sS -I "${BASE}${path}")"
	if ! tr '[:upper:]' '[:lower:]' <<<"$hdr" | grep -q 'strict-transport-security: max-age=63072000'; then
		echo "FAIL: missing HSTS on ${path}" >&2
		exit 1
	fi
	if ! tr '[:upper:]' '[:lower:]' <<<"$hdr" | grep -qi 'includesubdomains'; then
		echo "FAIL: HSTS missing includeSubDomains on ${path}" >&2
		exit 1
	fi
	if ! tr '[:upper:]' '[:lower:]' <<<"$hdr" | grep -qi 'preload'; then
		echo "FAIL: HSTS missing preload on ${path}" >&2
		exit 1
	fi
	echo "ok: HSTS ${path}"
}

assert_hsts /
assert_hsts /api/live

# 404 — pager HTML body
nf_code="$(curl -sS -o /tmp/smoke-404.$$ -w '%{http_code}' "${BASE}/this-path-should-not-exist-smoke-404")"
if [[ "$nf_code" != "404" ]]; then
	echo "FAIL: unknown path expected HTTP 404 got $nf_code" >&2
	exit 1
fi
if ! grep -qi 'ERR 404' /tmp/smoke-404.$$ || ! grep -qi 'no one is on call' /tmp/smoke-404.$$; then
	echo "FAIL: 404 body missing pager copy" >&2
	head -20 /tmp/smoke-404.$$ >&2 || true
	rm -f /tmp/smoke-404.$$
	exit 1
fi
rm -f /tmp/smoke-404.$$
echo "ok: 404 pager page"

if [[ "$LOCAL" -eq 0 ]]; then
	assert_plain_http_redirect() {
		local host="$1"
		local url="http://${host}/"
		local hdr code loc server cf_ray
		hdr="$(curl -sS -I --max-time 20 "$url" 2>/dev/null || true)"
		code="$(printf '%s' "$hdr" | tr -d '\r' | awk 'toupper($1) ~ /^HTTP/ { print $2; exit }')"
		loc="$(printf '%s' "$hdr" | tr -d '\r' | grep -i '^location:' | head -1 || true)"
		server="$(printf '%s' "$hdr" | tr -d '\r' | grep -i '^server:' | head -1 || true)"
		cf_ray="$(printf '%s' "$hdr" | tr -d '\r' | grep -i '^cf-ray:' | head -1 || true)"
		if [[ "$code" != "301" && "$code" != "308" ]]; then
			echo "FAIL: plain HTTP ${host} expected 301/308 got ${code:-unknown} (${server:-no Server}; ${cf_ray:-no CF-Ray})" >&2
			exit 1
		fi
		if ! location_is_https_host "$loc" "$host"; then
			echo "FAIL: plain HTTP ${host} Location must be https same host (${loc}; ${server:-no Server}; ${cf_ray:-no CF-Ray})" >&2
			exit 1
		fi
		echo "ok: http://${host}/ → https (${code})"
	}

	assert_plain_http_redirect "pagerpete.com"
	assert_plain_http_redirect "www.pagerpete.com"

	# www → apex 301
	www_code="$(curl -sS -o /dev/null -w '%{http_code}' -I "https://www.pagerpete.com/")"
	if [[ "$www_code" != "301" && "$www_code" != "308" ]]; then
		echo "FAIL: www expected 301/308 got $www_code" >&2
		exit 1
	fi
	echo "ok: www redirect $www_code"

	# CV PDF
	cv_code="$(curl -sS -o /dev/null -w '%{http_code}' "${BASE}/cv/Peter-Gilham-CV.pdf")"
	cv_type="$(curl -sS -I "${BASE}/cv/Peter-Gilham-CV.pdf" | tr -d '\r' | grep -i '^content-type:' | head -1 || true)"
	if [[ "$cv_code" != "200" ]]; then
		echo "FAIL: CV HTTP $cv_code" >&2
		exit 1
	fi
	if ! grep -qi 'application/pdf' <<<"$cv_type"; then
		echo "FAIL: CV content-type not application/pdf ($cv_type)" >&2
		exit 1
	fi
	echo "ok: CV pdf 200"

	# Security headers on /
	hdr="$(curl -sS -I "${BASE}/")"
	for need in 'x-content-type-options: nosniff' 'referrer-policy:' 'content-security-policy:'; do
		if ! tr '[:upper:]' '[:lower:]' <<<"$hdr" | grep -qi "$need"; then
			echo "FAIL: missing header matching $need" >&2
			exit 1
		fi
	done
	echo "ok: security headers"
else
	echo "skip: www, CV, TLS headers (--local)"
fi

echo "smoke: all passed"
