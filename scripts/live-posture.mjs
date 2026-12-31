#!/usr/bin/env node
/**
 * Read-only live posture checks for pagerpete.com (injectable fetch/TLS for tests).
 */
import { readFile } from "node:fs/promises";
import https from "node:https";
import path from "node:path";
import tls from "node:tls";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_HOST = "pagerpete.com";
const TLS_PROBE_TIMEOUT_MS = 15000;

/** @typedef {{ ok: boolean; name: string; detail?: string }} CheckResult */

/**
 * @param {string} text
 * @returns {Map<string, string>}
 */
export function parseRootHeadersBlock(text) {
	const lines = text.split("\n");
	/** @type {Map<string, string>} */
	const map = new Map();
	let inRoot = false;
	for (const line of lines) {
		if (line.startsWith("/*")) {
			inRoot = true;
			continue;
		}
		if (inRoot && /^\S/.test(line) && !line.startsWith(" ")) {
			break;
		}
		if (!inRoot || !line.startsWith("  ")) continue;
		const idx = line.indexOf(":");
		if (idx < 0) continue;
		const name = line.slice(2, idx).trim();
		const value = line.slice(idx + 1).trim();
		map.set(name.toLowerCase(), value);
	}
	return map;
}

/** @param {Headers | Record<string, string>} raw */
export function headerMap(raw) {
	/** @type {Map<string, string>} */
	const m = new Map();
	if (raw instanceof Headers) {
		raw.forEach((v, k) => {
			m.set(k.toLowerCase(), v.trim());
		});
	} else {
		for (const [k, v] of Object.entries(raw)) {
			m.set(k.toLowerCase(), String(v).trim());
		}
	}
	return m;
}

/**
 * @param {Map<string, string>} expected
 * @param {Map<string, string>} actual
 * @param {string[]} names
 */
export function compareHeaderValues(expected, actual, names) {
	const mismatches = [];
	for (const n of names) {
		const key = n.toLowerCase();
		const want = expected.get(key);
		const got = actual.get(key);
		if (want === undefined) {
			mismatches.push(`missing expected def ${n}`);
			continue;
		}
		if (got === undefined) {
			mismatches.push(`${n}: absent on live response`);
			continue;
		}
		if (got !== want) {
			mismatches.push(`${n}: value mismatch`);
		}
	}
	return mismatches;
}

/** @param {string} html */
export function htmlHasCdnCgi(html) {
	return /\/cdn-cgi\//i.test(html);
}

/** @param {string} location @param {string} host */
export function locationIsHttpsSameHost(location, host) {
	try {
		const u = new URL(location);
		return u.protocol === "https:" && u.hostname === host;
	} catch {
		return false;
	}
}

/** @param {string} location @param {string} apexHost */
export function locationIsHttpsApex(location, apexHost) {
	try {
		const u = new URL(location);
		return u.protocol === "https:" && u.hostname === apexHost;
	} catch {
		return false;
	}
}

/** @param {{ checks: CheckResult[] }} report */
export function failedCheckLines(report) {
	return report.checks
		.filter((c) => !c.ok)
		.map((c) => (c.detail ? `${c.name}: ${c.detail}` : c.name));
}

/**
 * @param {string} urlString
 * @param {number} [timeoutMs]
 * @param {{ rejectUnauthorized?: boolean }} [tlsOptions]
 * @returns {Promise<{ status: number }>}
 */
export function defaultTraceProbe(
	urlString,
	timeoutMs = TLS_PROBE_TIMEOUT_MS,
	tlsOptions = {},
) {
	return new Promise((resolve, reject) => {
		const url = new URL(urlString);
		const req = https.request(
			{
				hostname: url.hostname,
				port: url.port || 443,
				path: `${url.pathname}${url.search}`,
				method: "TRACE",
				rejectUnauthorized: tlsOptions.rejectUnauthorized !== false,
			},
			(res) => {
				res.resume();
				resolve({ status: res.statusCode ?? 0 });
			},
		);
		req.on("error", reject);
		req.setTimeout(timeoutMs, () => {
			req.destroy(new Error("trace probe timeout"));
		});
		req.end();
	});
}

/**
 * @param {string} host
 * @returns {Promise<{ refused: boolean; reason: string }>}
 */
export function defaultTlsV11RefusedProbe(host) {
	return new Promise((resolve) => {
		let settled = false;
		const finish = (result) => {
			if (settled) return;
			settled = true;
			resolve(result);
		};
		const socket = tls.connect(
			{
				host,
				port: 443,
				servername: host,
				minVersion: "TLSv1.1",
				maxVersion: "TLSv1.1",
				ciphers: "DEFAULT@SECLEVEL=0",
				rejectUnauthorized: true,
			},
			() => {
				socket.end();
				finish({ refused: false, reason: "handshake_ok" });
			},
		);
		socket.setTimeout(TLS_PROBE_TIMEOUT_MS, () => {
			socket.destroy();
			finish({ refused: false, reason: "timeout" });
		});
		socket.on("error", (err) => {
			const code =
				err && typeof err === "object" && "code" in err ? String(err.code) : "";
			const message = err instanceof Error ? err.message : "";
			if (code === "ERR_SSL_NO_PROTOCOLS_AVAILABLE") {
				finish({ refused: false, reason: "client_blocked_tls11" });
				return;
			}
			if (
				code === "ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION" ||
				code === "ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE" ||
				/alert protocol version/i.test(message)
			) {
				finish({ refused: true, reason: "server_rejected" });
				return;
			}
			finish({ refused: false, reason: code || "error" });
		});
	});
}

/**
 * @param {object} opts
 * @param {typeof fetch} opts.fetchImpl
 * @param {(host: string, options: tls.ConnectionOptions) => Promise<{ ok: boolean; certDays?: number }>} opts.tlsProbe
 * @param {(host: string) => Promise<{ refused: boolean; reason: string }>} [opts.tlsV11Probe]
 * @param {(url: string) => Promise<{ status: number }>} [opts.traceProbe]
 * @param {(name: string, type: string, provider: string) => Promise<{ ad: boolean; answers: string[] }>} opts.dnsQuery
 * @param {string} opts.headersText
 * @param {boolean} [opts.expectMtaSts]
 * @param {string} [opts.host]
 * @param {Date} [opts.now]
 */
export async function runLivePosture(opts) {
	const host = opts.host ?? DEFAULT_HOST;
	const base = `https://${host}`;
	const expected = parseRootHeadersBlock(opts.headersText);
	const headerNames = [
		"strict-transport-security",
		"x-content-type-options",
		"referrer-policy",
		"cross-origin-opener-policy",
		"cross-origin-resource-policy",
		"permissions-policy",
		"content-security-policy",
	];
	/** @type {CheckResult[]} */
	const checks = [];
	/** @type {Record<string, unknown>} */
	const report = { host, checks: /** @type {CheckResult[]} */ ([]) };

	const fail = (name, detail) => {
		checks.push({ ok: false, name, detail });
	};
	const pass = (name, detail) => {
		checks.push({ ok: true, name, detail });
	};

	const traceProbe = opts.traceProbe ?? defaultTraceProbe;
	const tlsV11Probe = opts.tlsV11Probe ?? defaultTlsV11RefusedProbe;

	for (const h of [host, `www.${host}`]) {
		try {
			const res = await opts.fetchImpl(`http://${h}/`, {
				method: "GET",
				redirect: "manual",
			});
			const code = res.status;
			const loc = res.headers.get("location") || "";
			if (code !== 301 && code !== 308) {
				fail(`http-redirect-${h}`, `expected 301/308 got ${code}`);
				continue;
			}
			if (!locationIsHttpsSameHost(loc, h)) {
				fail(`http-redirect-${h}`, "location not https same host");
				continue;
			}
			pass(`http-redirect-${h}`);
		} catch (e) {
			fail(
				`http-redirect-${h}`,
				e instanceof Error ? e.message : "fetch error",
			);
		}
	}

	try {
		const res = await opts.fetchImpl(`https://www.${host}/`, {
			method: "GET",
			redirect: "manual",
		});
		const code = res.status;
		const loc = res.headers.get("location") || "";
		if (code !== 301 && code !== 308) {
			fail("www-redirect", `expected 301/308 got ${code}`);
		} else if (!locationIsHttpsApex(loc, host)) {
			fail("www-redirect", "location not apex https");
		} else {
			pass("www-redirect");
		}
	} catch (e) {
		fail("www-redirect", e instanceof Error ? e.message : "fetch error");
	}

	try {
		const res = await opts.fetchImpl(`${base}/`, {
			method: "GET",
			redirect: "manual",
		});
		const mism = compareHeaderValues(
			expected,
			headerMap(res.headers),
			headerNames,
		);
		if (mism.length) fail("headers-root", mism.join("; "));
		else pass("headers-root");
	} catch (e) {
		fail("headers-root", e instanceof Error ? e.message : "fetch error");
	}

	try {
		const res = await opts.fetchImpl(`${base}/`, { method: "GET" });
		const html = await res.text();
		if (htmlHasCdnCgi(html)) fail("no-cdn-cgi", "found /cdn-cgi/ in HTML");
		else pass("no-cdn-cgi");
	} catch (e) {
		fail("no-cdn-cgi", e instanceof Error ? e.message : "fetch error");
	}

	try {
		const trace = await traceProbe(`${base}/`);
		if (trace.status !== 405)
			fail("trace-method", `expected 405 got ${trace.status}`);
		else pass("trace-method");
	} catch (e) {
		fail("trace-method", e instanceof Error ? e.message : "trace error");
	}

	try {
		const res = await opts.fetchImpl(
			`${base}/live-posture-missing-${Date.now()}`,
			{
				method: "GET",
				redirect: "manual",
			},
		);
		if (res.status !== 404) {
			fail("not-found", `expected 404 got ${res.status}`);
		} else {
			const csp = res.headers.get("content-security-policy") || "";
			const want = expected.get("content-security-policy");
			if (!want || csp !== want) fail("not-found-csp", "CSP mismatch on 404");
			else pass("not-found-csp");
		}
	} catch (e) {
		fail("not-found-csp", e instanceof Error ? e.message : "fetch error");
	}

	try {
		const res = await opts.fetchImpl(`${base}/.well-known/security.txt`, {
			method: "GET",
		});
		if (res.status !== 200)
			fail("security-txt", `expected 200 got ${res.status}`);
		else pass("security-txt");
	} catch (e) {
		fail("security-txt", e instanceof Error ? e.message : "fetch error");
	}

	try {
		const res = await opts.fetchImpl(`${base}/api/health`, { method: "GET" });
		report.healthStatus = res.status;
		// 503 means the probe or daily job is stale (board frozen) — alert on it.
		if (res.status !== 200) fail("health", `expected 200 got ${res.status}`);
		else pass("health");
	} catch (e) {
		report.healthStatus = null;
		fail("health", e instanceof Error ? e.message : "fetch error");
	}

	try {
		const v11 = await tlsV11Probe(host);
		if (!v11.refused) fail("tls-v11-refused", v11.reason);
		else pass("tls-v11-refused");
		const v12 = await opts.tlsProbe(host, {
			minVersion: "TLSv1.2",
			maxVersion: "TLSv1.2",
		});
		// Cloudflare minimum TLS is 1.3 (docs/security-posture.md): 1.2 must be refused.
		if (v12.ok)
			fail("tls-v12-refused", "TLS 1.2 accepted (minimum should be 1.3)");
		else pass("tls-v12-refused");
		const v13 = await opts.tlsProbe(host, {
			minVersion: "TLSv1.3",
			maxVersion: "TLSv1.3",
		});
		if (!v13.ok) fail("tls-v13", "TLS 1.3 not accepted");
		else pass("tls-v13");
		const cert = await opts.tlsProbe(host, {
			minVersion: "TLSv1.2",
			maxVersion: "TLSv1.3",
		});
		if (!cert.ok || cert.certDays === undefined || cert.certDays < 14) {
			fail("cert-expiry", `cert days remaining ${cert.certDays ?? "unknown"}`);
		} else {
			pass("cert-expiry", `${cert.certDays} days`);
		}
	} catch (e) {
		fail("tls-probes", e instanceof Error ? e.message : "tls error");
	}

	// A missed week looks worse than no report (scripts/weekly.sh).
	try {
		const res = await opts.fetchImpl(`${base}/weekly/latest.json`, {
			method: "GET",
		});
		if (res.status !== 200) {
			fail("weekly-issue", `expected 200 got ${res.status}`);
		} else {
			const { id } = await res.json();
			const days = Math.floor(
				((opts.now ?? new Date()).getTime() - Date.parse(`${id}T00:00:00Z`)) /
					86_400_000,
			);
			if (days <= 10) pass("weekly-issue", `${days} days old`);
			else fail("weekly-issue", `latest issue is ${days} days old`);
		}
	} catch (e) {
		fail("weekly-issue", e instanceof Error ? e.message : "fetch error");
	}

	for (const provider of ["cloudflare", "google"]) {
		try {
			const txt = await opts.dnsQuery(host, "TXT", provider);
			if (!txt.ad) fail(`dns-ad-${provider}`, "AD not true");
			else pass(`dns-ad-${provider}`);
			const joined = txt.answers.join(" ");
			if (!/v=spf1/i.test(joined)) fail(`dns-spf-${provider}`, "SPF not found");
			else pass(`dns-spf-${provider}`);
			const dmarc = await opts.dnsQuery(`_dmarc.${host}`, "TXT", provider);
			if (!/p=reject/i.test(dmarc.answers.join(" "))) {
				fail(`dns-dmarc-${provider}`, "DMARC p=reject not found");
			} else pass(`dns-dmarc-${provider}`);
			const caa = await opts.dnsQuery(host, "CAA", provider);
			if (caa.answers.length === 0) fail(`dns-caa-${provider}`, "no CAA");
			else pass(`dns-caa-${provider}`);
		} catch (e) {
			fail(`dns-${provider}`, e instanceof Error ? e.message : "dns error");
		}
	}

	if (opts.expectMtaSts) {
		try {
			const pol = await opts.fetchImpl(
				`https://mta-sts.${host}/.well-known/mta-sts.txt`,
			);
			const ct = pol.headers.get("content-type") || "";
			if (pol.status !== 200 || !/text\/plain/i.test(ct)) {
				fail("mta-sts-host", `status ${pol.status} type ${ct}`);
			} else pass("mta-sts-host");
			const policyBody = await pol.text();
			if (!/^mode:\s*enforce\s*$/m.test(policyBody)) {
				fail("mta-sts-mode", "expected mode: enforce");
			} else pass("mta-sts-mode");
			if (
				!policyBody.includes("mx: mail.protonmail.ch") ||
				!policyBody.includes("mx: mailsec.protonmail.ch")
			) {
				fail("mta-sts-mx", "Proton MX lines missing");
			} else pass("mta-sts-mx");
			if (!/^max_age:\s*604800\s*$/m.test(policyBody)) {
				fail("mta-sts-max-age", "expected max_age: 604800");
			} else pass("mta-sts-max-age");
			const apex = await opts.fetchImpl(`${base}/.well-known/mta-sts.txt`, {
				redirect: "manual",
			});
			if (apex.status !== 404)
				fail("mta-sts-apex", `expected 404 got ${apex.status}`);
			else pass("mta-sts-apex");
		} catch (e) {
			fail("mta-sts", e instanceof Error ? e.message : "fetch error");
		}
	}

	report.checks = checks;
	report.siteOk = checks.every((c) => c.ok);
	return report;
}

/**
 * @param {string} host
 * @param {tls.ConnectionOptions} options
 */
export function defaultTlsProbe(host, options) {
	return new Promise((resolve) => {
		const socket = tls.connect(
			{
				host,
				port: 443,
				servername: host,
				rejectUnauthorized: true,
				...options,
			},
			() => {
				const cert = socket.getPeerCertificate();
				const validTo = cert?.valid_to ? Date.parse(cert.valid_to) : NaN;
				const certDays = Number.isFinite(validTo)
					? Math.floor((validTo - Date.now()) / 86400000)
					: undefined;
				socket.end();
				resolve({ ok: true, certDays });
			},
		);
		socket.setTimeout(TLS_PROBE_TIMEOUT_MS, () => {
			socket.destroy();
			resolve({ ok: false });
		});
		socket.on("error", () => resolve({ ok: false }));
	});
}

/**
 * @param {string} name
 * @param {string} type
 * @param {"cloudflare"|"google"} provider
 */
export async function defaultDnsQuery(name, type, provider) {
	const typeNum = type === "TXT" ? 16 : type === "CAA" ? 257 : 16;
	let url;
	if (provider === "cloudflare") {
		url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${typeNum}`;
	} else {
		url = `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${typeNum}`;
	}
	const res = await fetch(url, {
		headers: { Accept: "application/dns-json" },
	});
	if (!res.ok) throw new Error(`DoH HTTP ${res.status}`);
	const data = await res.json();
	const ad = Boolean(data.AD ?? data.Ad);
	/** @type {string[]} */
	const answers = [];
	if (Array.isArray(data.Answer)) {
		for (const a of data.Answer) {
			if (typeof a.data === "string")
				answers.push(a.data.replace(/^"|"$/g, ""));
		}
	}
	return { ad, answers };
}

async function main() {
	const expectMtaSts = process.argv.includes("--expect-mta-sts");
	const headersText = await readFile(
		path.join(ROOT, "public/_headers"),
		"utf8",
	);
	const report = await runLivePosture({
		fetchImpl: fetch,
		tlsProbe: defaultTlsProbe,
		dnsQuery: (name, type, provider) => defaultDnsQuery(name, type, provider),
		headersText,
		expectMtaSts,
	});
	process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
	if (!report.siteOk) process.exit(1);
}

const invoked = process.argv[1]
	? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
	: false;
if (invoked) {
	main().catch((e) => {
		console.error(e instanceof Error ? e.message : "live-posture failed");
		process.exit(1);
	});
}
