import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	compareHeaderValues,
	defaultTraceProbe,
	failedCheckLines,
	htmlHasCdnCgi,
	locationIsHttpsApex,
	locationIsHttpsSameHost,
	parseRootHeadersBlock,
	runLivePosture,
} from "../scripts/live-posture.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HEADERS_TEXT = readFileSync(path.join(ROOT, "public/_headers"), "utf8");

describe("live-posture.mjs", () => {
	it("parseRootHeadersBlock reads the /* security headers", () => {
		const map = parseRootHeadersBlock(HEADERS_TEXT);
		assert.ok(map.get("strict-transport-security")?.includes("preload"));
		assert.ok(map.get("content-security-policy")?.includes("default-src"));
	});

	it("compareHeaderValues detects drift", () => {
		const expected = parseRootHeadersBlock(HEADERS_TEXT);
		const actual = new Map(expected);
		actual.set("content-security-policy", "default-src 'none'");
		const mism = compareHeaderValues(expected, actual, [
			"content-security-policy",
		]);
		assert.equal(mism.length, 1);
	});

	it("location helpers reject evil host suffixes", () => {
		assert.equal(
			locationIsHttpsSameHost("https://pagerpete.com/", "pagerpete.com"),
			true,
		);
		assert.equal(
			locationIsHttpsSameHost("https://pagerpete.com.evil/", "pagerpete.com"),
			false,
		);
		assert.equal(
			locationIsHttpsApex("https://pagerpete.com/path", "pagerpete.com"),
			true,
		);
	});

	it("htmlHasCdnCgi detects injection paths", () => {
		assert.equal(htmlHasCdnCgi("<html></html>"), false);
		assert.equal(htmlHasCdnCgi('<script src="/cdn-cgi/challenge.js">'), true);
	});

	it("defaultTraceProbe sends TRACE over HTTPS to a local server", async () => {
		const dir = await mkdtemp(path.join(os.tmpdir(), "trace-probe-"));
		const key = path.join(dir, "key.pem");
		const cert = path.join(dir, "cert.pem");
		const gen = spawnSync(
			"openssl",
			[
				"req",
				"-x509",
				"-newkey",
				"rsa:2048",
				"-nodes",
				"-keyout",
				key,
				"-out",
				cert,
				"-days",
				"1",
				"-subj",
				"/CN=localhost",
			],
			{ encoding: "utf8" },
		);
		assert.equal(gen.status, 0, gen.stderr);
		const server = https.createServer(
			{ key: await readFile(key), cert: await readFile(cert) },
			(req, res) => {
				if (req.method === "TRACE") {
					res.writeHead(405);
					res.end();
					return;
				}
				res.writeHead(404);
				res.end();
			},
		);
		await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
		const port = /** @type {import("node:net").AddressInfo} */ (
			server.address()
		).port;
		try {
			const out = await defaultTraceProbe(`https://127.0.0.1:${port}/`, 5000, {
				rejectUnauthorized: false,
			});
			assert.equal(out.status, 405);
		} finally {
			server.close();
			await rm(dir, { recursive: true, force: true });
		}
	});

	/** @param {number} healthStatus */
	async function fixtureReport(
		healthStatus,
		{ tls12Accepted = false, issueDays = 3 } = {},
	) {
		const now = new Date("2027-01-15T12:00:00Z");
		const issued = new Date(now.getTime() - issueDays * 86_400_000)
			.toISOString()
			.slice(0, 10);
		const expected = parseRootHeadersBlock(HEADERS_TEXT);
		const headerObj = Object.fromEntries(expected);
		/** @type {Record<string, Partial<Response>>} */
		const routes = {
			"http://pagerpete.com/": {
				status: 301,
				headers: { location: "https://pagerpete.com/" },
			},
			"http://www.pagerpete.com/": {
				status: 301,
				headers: { location: "https://www.pagerpete.com/" },
			},
			"https://www.pagerpete.com/": {
				status: 301,
				headers: { location: "https://pagerpete.com/" },
			},
			"https://pagerpete.com/": {
				status: 200,
				headers: { ...headerObj },
				body: "<!doctype html><html></html>",
			},
			"https://pagerpete.com/.well-known/security.txt": {
				status: 200,
				body: "Contact:",
			},
			"https://pagerpete.com/api/health": { status: healthStatus, body: "{}" },
			"https://pagerpete.com/weekly/latest.json": {
				status: 200,
				body: JSON.stringify({ id: issued }),
			},
		};

		const fetchImpl = async (url) => {
			const u = String(url);
			if (u.includes("live-posture-missing")) {
				return new Response("nf", { status: 404, headers: headerObj });
			}
			const hit = routes[u];
			if (!hit) throw new Error(`unexpected fetch ${u}`);
			return new Response(hit.body ?? "", {
				status: hit.status ?? 200,
				headers: hit.headers ?? {},
			});
		};

		const tlsProbe = async (_host, opts) => {
			// Production floor is TLS 1.3: 1.1 and 1.2-only handshakes fail.
			if (opts.minVersion === "TLSv1.1") return { ok: false };
			if (opts.maxVersion === "TLSv1.2" && !tls12Accepted) return { ok: false };
			return { ok: true, certDays: 90 };
		};

		const tlsV11Probe = async () => ({
			refused: true,
			reason: "server_rejected",
		});

		const traceProbe = async () => ({ status: 405 });

		const dnsQuery = async (name, type) => {
			if (type === "CAA")
				return { ad: true, answers: ["0 issue letsencrypt.org"] };
			if (name.startsWith("_dmarc"))
				return { ad: true, answers: ["v=DMARC1; p=reject"] };
			return { ad: true, answers: ["v=spf1 include:_spf.protonmail.ch ~all"] };
		};

		return runLivePosture({
			fetchImpl,
			tlsProbe,
			tlsV11Probe,
			traceProbe,
			dnsQuery,
			headersText: HEADERS_TEXT,
			now,
		});
	}

	it("runLivePosture passes with fixture fetch and TLS (no network)", async () => {
		const report = await fixtureReport(200);
		assert.equal(report.siteOk, true);
		assert.equal(report.healthStatus, 200);
	});

	it("raises the alarm when a week is missed", async () => {
		const fresh = await fixtureReport(200, { issueDays: 9 });
		assert.equal(fresh.siteOk, true);
		const stale = await fixtureReport(200, { issueDays: 11 });
		assert.deepEqual(failedCheckLines(stale), [
			"weekly-issue: latest issue is 11 days old",
		]);
	});

	it("runLivePosture fails when TLS 1.2 is accepted (floor is 1.3)", async () => {
		const report = await fixtureReport(200, { tls12Accepted: true });
		assert.equal(report.siteOk, false);
		assert.deepEqual(failedCheckLines(report), [
			"tls-v12-refused: TLS 1.2 accepted (minimum should be 1.3)",
		]);
	});

	it("runLivePosture fails when /api/health reports stale (503)", async () => {
		const report = await fixtureReport(503);
		assert.equal(report.siteOk, false);
		assert.deepEqual(failedCheckLines(report), [
			"health: expected 200 got 503",
		]);
	});

	it("runLivePosture validates enforce MTA-STS body when --expect-mta-sts", async () => {
		const expected = parseRootHeadersBlock(HEADERS_TEXT);
		const headerObj = Object.fromEntries(expected);
		const policy = [
			"version: STSv1",
			"mode: enforce",
			"mx: mail.protonmail.ch",
			"mx: mailsec.protonmail.ch",
			"max_age: 604800",
			"",
		].join("\n");
		const fetchImpl = async (url) => {
			const u = String(url);
			if (u.includes("mta-sts.pagerpete.com/.well-known/mta-sts.txt")) {
				return new Response(policy, {
					status: 200,
					headers: { "content-type": "text/plain; charset=utf-8" },
				});
			}
			if (u.includes("pagerpete.com/.well-known/mta-sts.txt")) {
				return new Response("nf", {
					status: 404,
					headers: {
						"content-security-policy": headerObj["content-security-policy"],
					},
				});
			}
			if (u.includes("live-posture-missing")) {
				return new Response("nf", {
					status: 404,
					headers: {
						"content-security-policy": headerObj["content-security-policy"],
					},
				});
			}
			if (u === "http://pagerpete.com/" || u === "http://www.pagerpete.com/") {
				return new Response(null, {
					status: 301,
					headers: { location: u.replace("http:", "https:") },
				});
			}
			if (u === "https://www.pagerpete.com/") {
				return new Response(null, {
					status: 301,
					headers: { location: "https://pagerpete.com/" },
				});
			}
			if (u.includes("/api/health")) return new Response("{}", { status: 200 });
			if (u.endsWith("/weekly/latest.json")) {
				const id = new Date().toISOString().slice(0, 10);
				return new Response(JSON.stringify({ id }), { status: 200 });
			}
			if (u.includes("security.txt"))
				return new Response("Contact:", { status: 200 });
			return new Response("<!doctype html><html></html>", {
				status: 200,
				headers: { ...headerObj },
			});
		};
		const report = await runLivePosture({
			fetchImpl,
			tlsProbe: async (_h, o) =>
				o.maxVersion === "TLSv1.2" ? { ok: false } : { ok: true, certDays: 90 },
			tlsV11Probe: async () => ({ refused: true, reason: "server_rejected" }),
			traceProbe: async () => ({ status: 405 }),
			dnsQuery: async (name, type) => {
				if (type === "CAA")
					return { ad: true, answers: ['0 issue "letsencrypt.org"'] };
				if (name.startsWith("_dmarc"))
					return { ad: true, answers: ["v=DMARC1; p=reject"] };
				return {
					ad: true,
					answers: ["v=spf1 include:_spf.protonmail.ch ~all"],
				};
			},
			headersText: HEADERS_TEXT,
			expectMtaSts: true,
		});
		assert.equal(report.siteOk, true);
	});

	it("runLivePosture fails when root headers drift", async () => {
		const expected = parseRootHeadersBlock(HEADERS_TEXT);
		const headerObj = Object.fromEntries(expected);
		headerObj["content-security-policy"] = "default-src 'none'";
		const fetchImpl = async (url) => {
			const u = String(url);
			if (u.startsWith("http://")) {
				return new Response(null, {
					status: 301,
					headers: { location: u.replace("http:", "https:") },
				});
			}
			if (u.startsWith("https://www.")) {
				return new Response(null, {
					status: 301,
					headers: { location: "https://pagerpete.com/" },
				});
			}
			if (u.includes("live-posture-missing")) {
				return new Response("nf", { status: 404, headers: headerObj });
			}
			if (u.includes("security.txt")) {
				return new Response("Contact:", { status: 200 });
			}
			if (u.includes("/api/health")) {
				return new Response("{}", { status: 200 });
			}
			return new Response("<html></html>", {
				status: 200,
				headers: { ...headerObj },
			});
		};
		const report = await runLivePosture({
			fetchImpl,
			tlsProbe: async (_h, o) =>
				o.maxVersion === "TLSv1.2" ? { ok: false } : { ok: true, certDays: 90 },
			tlsV11Probe: async () => ({ refused: true, reason: "server_rejected" }),
			traceProbe: async () => ({ status: 405 }),
			dnsQuery: async (name, type) => {
				if (type === "CAA")
					return { ad: true, answers: ['0 issue "letsencrypt.org"'] };
				if (name.startsWith("_dmarc"))
					return { ad: true, answers: ["v=DMARC1; p=reject"] };
				return { ad: true, answers: ["v=spf1 -all"] };
			},
			headersText: HEADERS_TEXT,
		});
		assert.equal(report.siteOk, false);
	});
});
