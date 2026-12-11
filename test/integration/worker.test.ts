import {
	applyD1Migrations,
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import { beforeAll, describe, expect, it } from "vitest";
import { ASSERTIONS } from "../../src/budget.ts";
import { PROBE_CRON } from "../../src/cron.ts";
import worker from "../../src/index.ts";
import { loadProbeEndpoints } from "../../src/upstreams.ts";
import { INIT_MIGRATION_QUERIES } from "../fixtures/schema.ts";
import { network } from "../network.ts";

function rpcPostHandlers(
	url: string,
	handler: (body: { method: string }) => string,
	times: number,
) {
	const u = new URL(url);
	const target = `${u.origin}${u.pathname}`;
	return Array.from({ length: times }, () =>
		http.post(
			target,
			async ({ request }) => {
				const body = JSON.parse(await request.text()) as { method: string };
				return HttpResponse.text(handler(body));
			},
			{ once: true },
		),
	);
}

function mockHealthyRpc(
	url: string,
	blockHex = "0x64",
	chainHex = "0x1",
	times = 2,
) {
	network.use(
		...rpcPostHandlers(
			url,
			(body) => {
				if (body.method === "eth_chainId") {
					return JSON.stringify({ jsonrpc: "2.0", id: 1, result: chainHex });
				}
				if (body.method === "eth_blockNumber") {
					return JSON.stringify({ jsonrpc: "2.0", id: 1, result: blockHex });
				}
				return JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x0" });
			},
			times,
		),
	);
}

function mockTimeoutRpc(url: string, times = 2) {
	const u = new URL(url);
	const target = `${u.origin}${u.pathname}`;
	network.use(
		...Array.from({ length: times }, () =>
			http.post(
				target,
				() => HttpResponse.text("gateway timeout", { status: 504 }),
				{ once: true },
			),
		),
	);
}

function mockAllHealthyProbes() {
	for (const ep of loadProbeEndpoints()) {
		mockHealthyRpc(ep.url, "0x64", "0x1", 2);
	}
}

function mockColoTrace() {
	network.use(
		http.get("https://pagerpete.com/cdn-cgi/trace", () =>
			HttpResponse.text("colo=DFW\n"),
		),
	);
}

async function countRows(): Promise<number> {
	const tables = ["rpc_hourly", "snapshots", "meta"];
	let total = 0;
	for (const t of tables) {
		const row = await env.DB.prepare(`SELECT COUNT(*) as c FROM ${t}`).first<{
			c: number;
		}>();
		total += row?.c ?? 0;
	}
	return total;
}

describe("probe integration", () => {
	beforeAll(async () => {
		await applyD1Migrations(env.DB, [
			{ name: "0001_init.sql", queries: INIT_MIGRATION_QUERIES },
		]);
	});

	it("writes at most 15 rows and serves contract v2 live JSON", async () => {
		mockAllHealthyProbes();
		mockColoTrace();

		const before = await countRows();
		const ctx = createExecutionContext();
		await worker.scheduled(
			{ cron: PROBE_CRON, scheduledTime: Date.now() } as ScheduledController,
			env,
			ctx,
		);
		await waitOnExecutionContext(ctx);
		const after = await countRows();
		expect(after - before).toBeLessThanOrEqual(
			ASSERTIONS.maxRowsWrittenProbeRun,
		);

		const live = await exports.default.fetch("https://example.com/api/live");
		expect(live.status).toBe(200);
		const body = (await live.json()) as {
			v: number;
			gas?: unknown;
			services: unknown[];
			summary: { total: number };
		};
		expect(body.v).toBe(2);
		expect(body.gas).toBeUndefined();
		expect(body.services.length).toBe(loadProbeEndpoints().length);
		expect(body.summary.total).toBe(loadProbeEndpoints().length);
	});

	it("runs the probe for an unknown cron instead of skipping silently", async () => {
		mockAllHealthyProbes();
		mockColoTrace();
		await env.DB.prepare("DELETE FROM meta WHERE job = 'probe'").run();

		const ctx = createExecutionContext();
		await worker.scheduled(
			{ cron: "*/2 * * * *", scheduledTime: Date.now() } as ScheduledController,
			env,
			ctx,
		);
		await waitOnExecutionContext(ctx);

		const row = await env.DB.prepare(
			"SELECT last_ok_at FROM meta WHERE job = 'probe'",
		).first<{ last_ok_at: string | null }>();
		expect(row?.last_ok_at).toBeTruthy();
	});

	it("classifies timeout, wrong chain, and lagging endpoints", async () => {
		for (const ep of loadProbeEndpoints()) {
			if (ep.id === "publicnode") {
				mockTimeoutRpc(ep.url, 2);
			} else if (ep.id === "drpc") {
				mockHealthyRpc(ep.url, "0x64", "0x2", 2);
			} else if (ep.id === "mevblocker") {
				mockHealthyRpc(ep.url, "0x61", "0x1", 2);
			} else if (ep.id === "flashbots_protect") {
				mockHealthyRpc(ep.url, "0x64", "0x1", 4);
			} else {
				mockHealthyRpc(ep.url, "0x64", "0x1", 2);
			}
		}
		mockColoTrace();

		const ctx = createExecutionContext();
		await worker.scheduled(
			{ cron: PROBE_CRON, scheduledTime: Date.now() } as ScheduledController,
			env,
			ctx,
		);
		await waitOnExecutionContext(ctx);

		const live = await exports.default.fetch("https://example.com/api/live");
		expect(live.status).toBe(200);
		const body = (await live.json()) as {
			services: {
				id: string;
				status: string;
				lag: number;
				chain_ok: boolean;
				err: string | null;
				block: number | null;
			}[];
		};
		const byId = new Map(body.services.map((s) => [s.id, s]));
		expect(byId.get("publicnode")?.status).toBe("down");
		expect(byId.get("publicnode")?.block).toBeNull();
		expect(byId.get("drpc")?.status).toBe("down");
		expect(byId.get("drpc")?.chain_ok).toBe(false);
		expect(byId.get("drpc")?.block).toBeNull();
		expect(byId.get("flashbots_protect")?.block).toBe(100);
		expect(byId.get("mevblocker")?.status).toBe("degraded");
		expect(byId.get("mevblocker")?.lag).toBeGreaterThanOrEqual(3);
		expect(byId.get("mevblocker")?.block).toBe(97);
	}, 30_000);
});

describe("www canonical redirect", () => {
	it("301s http to https before www canonicalization", async () => {
		const res = await exports.default.fetch("http://pagerpete.com/status/", {
			redirect: "manual",
			headers: { "cf-ray": "smoke-test-ray" },
		});
		expect(res.status).toBe(301);
		expect(res.headers.get("location")).toBe("https://pagerpete.com/status/");
		expect(res.headers.get("strict-transport-security")).toContain(
			"max-age=63072000",
		);
	});

	it("does not force https on custom domain without cf-ray (local dev)", async () => {
		const res = await exports.default.fetch("http://pagerpete.com/", {
			redirect: "manual",
		});
		expect(res.status).not.toBe(301);
	});

	it("301s www.pagerpete.com to the apex with the same path and query", async () => {
		const res = await exports.default.fetch(
			"https://www.pagerpete.com/status/?fixtures=1",
			{ redirect: "manual" },
		);
		expect(res.status).toBe(301);
		expect(res.headers.get("location")).toBe(
			"https://pagerpete.com/status/?fixtures=1",
		);
		expect(res.headers.get("strict-transport-security")).toContain(
			"max-age=63072000",
		);
	});

	it("still serves apex assets, _headers, and the 404 page", async () => {
		const home = await exports.default.fetch("https://pagerpete.com/");
		expect(home.status).toBe(200);
		expect(home.headers.get("x-content-type-options")).toBe("nosniff");

		const missing = await exports.default.fetch(
			"https://pagerpete.com/this-path-should-not-exist",
		);
		expect(missing.status).toBe(404);
		const body = await missing.text();
		expect(body).toContain("ERR 404");
		expect(body).toMatch(/no one is on call/i);
	});

	it("returns plain 404 for /dev/ on production hostname", async () => {
		const res = await exports.default.fetch(
			"https://pagerpete.com/dev/fixtures/live-ok.json",
		);
		expect(res.status).toBe(404);
		expect(await res.text()).toBe("Not found");
	});

	it("allows /dev/ fixtures on localhost", async () => {
		const res = await exports.default.fetch(
			"http://localhost:8787/dev/fixtures/live-ok.json",
		);
		expect(res.status).toBe(200);
	});
});

describe("api routes", () => {
	beforeAll(async () => {
		await applyD1Migrations(env.DB, [
			{ name: "0001_init.sql", queries: INIT_MIGRATION_QUERIES },
		]);
	});
	it("returns 503 stale when snapshot missing", async () => {
		await env.DB.prepare("DELETE FROM snapshots WHERE key = 'live'").run();
		const res = await exports.default.fetch("https://example.com/api/live");
		expect(res.status).toBe(503);
	});

	it("health reflects stale jobs", async () => {
		const res = await exports.default.fetch("https://example.com/api/health");
		const body = (await res.json()) as { ok: boolean; stale: boolean };
		expect(typeof body.stale).toBe("boolean");
		expect(res.headers.get("cache-control")).toBe("no-store");
		expect(res.headers.get("strict-transport-security")).toContain(
			"max-age=63072000",
		);
	});

	it("sanitizes job errors in health JSON", async () => {
		await env.DB.prepare(
			"INSERT OR REPLACE INTO meta (job, last_ok_at, last_err, duration_ms) VALUES ('probe', ?, ?, 1)",
		)
			.bind(new Date().toISOString(), "secret internal failure detail")
			.run();
		const res = await exports.default.fetch("https://example.com/api/health");
		const text = await res.text();
		expect(text).not.toContain("secret internal failure");
		const body = JSON.parse(text) as {
			jobs: { probe: { error: boolean; last_err?: string } };
		};
		expect(body.jobs.probe.error).toBe(true);
		expect(body.jobs.probe.last_err).toBeUndefined();
	});

	it("rejects POST with 405 and Allow GET, HEAD", async () => {
		const res = await exports.default.fetch("https://example.com/api/live", {
			method: "POST",
		});
		expect(res.status).toBe(405);
		expect(res.headers.get("allow")).toMatch(/GET/i);
		expect(res.headers.get("allow")).toMatch(/HEAD/i);
		expect(res.headers.get("x-content-type-options")).toBe("nosniff");
	});

	it("sets API security headers on live JSON", async () => {
		const res = await exports.default.fetch(
			"https://example.com/api/live?cachebust=1",
		);
		expect(res.headers.get("content-security-policy")).toBe(
			"default-src 'none'; frame-ancestors 'none'",
		);
		expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
	});
});

describe("dev assets stay off production", () => {
	it("404s /dev/fixtures/live-ok.json on pagerpete.com", async () => {
		const res = await exports.default.fetch(
			"https://pagerpete.com/dev/fixtures/live-ok.json",
		);
		expect(res.status).toBe(404);
		expect(res.headers.get("content-type") ?? "").toMatch(/text\/plain/i);
		expect(res.headers.get("x-content-type-options")).toBe("nosniff");
		expect(res.headers.get("strict-transport-security")).toContain(
			"max-age=63072000",
		);
		expect(res.headers.get("content-security-policy")).toBe(
			"default-src 'none'; frame-ancestors 'none'",
		);
		expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
		expect(res.headers.get("referrer-policy")).toBe(
			"strict-origin-when-cross-origin",
		);
		const body = await res.text();
		expect(body).toBe("Not found");
		expect(body).not.toContain("generated_at");
	});

	it("404s /dev/template.html on pagerpete.com", async () => {
		const res = await exports.default.fetch(
			"https://pagerpete.com/dev/template.html",
		);
		expect(res.status).toBe(404);
		expect(res.headers.get("content-type") ?? "").toMatch(/text\/plain/i);
		expect(res.headers.get("x-content-type-options")).toBe("nosniff");
		const body = await res.text();
		expect(body).toBe("Not found");
		expect(body).not.toContain("Template");
	});

	it("404s /dev and other /dev/* paths on pagerpete.com", async () => {
		const root = await exports.default.fetch("https://pagerpete.com/dev");
		expect(root.status).toBe(404);
		expect(root.headers.get("content-type") ?? "").toMatch(/text\/plain/i);
		expect(await root.text()).toBe("Not found");

		const nested = await exports.default.fetch(
			"https://pagerpete.com/dev/not-a-fixture.json",
		);
		expect(nested.status).toBe(404);
		expect(await nested.text()).toBe("Not found");
	});

	it("404s encoded, doubled-slash and upper-case /dev paths on pagerpete.com", async () => {
		for (const p of [
			"/%64ev/template.html",
			"//dev/template.html",
			"/DEV/template.html",
			"/%2Fdev/fixtures/live-ok.json",
			"/%E0%A4%A/dev",
		]) {
			const res = await exports.default.fetch(`https://pagerpete.com${p}`);
			expect(res.status, p).toBe(404);
			expect(await res.text(), p).toBe("Not found");
		}
	});

	it("does not treat /device as a dev asset", async () => {
		const res = await exports.default.fetch("https://pagerpete.com/device");
		const body = await res.text();
		expect(body).toContain("Page not found");
		expect(res.headers.get("content-type") ?? "").not.toMatch(/^text\/plain/i);
	});

	it("passes /dev/fixtures/live-ok.json through to ASSETS on localhost", async () => {
		const res = await exports.default.fetch(
			"http://localhost/dev/fixtures/live-ok.json",
		);
		expect(res.status).toBe(200);
		const body = await res.text();
		expect(body).toContain('"generated_at"');
		expect(body).toContain("21234567");
	});

	it("passes /dev/template.html through to ASSETS on localhost", async () => {
		const res = await exports.default.fetch(
			"http://localhost/dev/template.html",
		);
		expect(res.status).toBe(200);
		expect(await res.text()).toContain("Template — PagerPete");
	});

	it("passes /dev/template.html through to ASSETS on 127.0.0.1", async () => {
		const res = await exports.default.fetch(
			"http://127.0.0.1/dev/template.html",
		);
		expect(res.status).toBe(200);
		expect(await res.text()).toContain("Template — PagerPete");
	});
});

describe("daily job", () => {
	beforeAll(async () => {
		await applyD1Migrations(env.DB, [
			{ name: "0001_init.sql", queries: INIT_MIGRATION_QUERIES },
		]);
	});
	it("rolls up and prunes without external fetch", async () => {
		const ctx = createExecutionContext();
		await worker.scheduled(
			{ cron: "7 0 * * *", scheduledTime: Date.now() } as ScheduledController,
			env,
			ctx,
		);
		await waitOnExecutionContext(ctx);
		const meta = await env.DB.prepare(
			"SELECT last_ok_at FROM meta WHERE job = 'daily'",
		).first<{ last_ok_at: string }>();
		expect(meta?.last_ok_at).toBeTruthy();
	});
});

describe("method allowlist", () => {
	it("returns 405 with Allow for POST to static paths", async () => {
		const res = await exports.default.fetch("https://pagerpete.com/status/", {
			method: "POST",
		});
		expect(res.status).toBe(405);
		expect(res.headers.get("allow")).toBe("GET, HEAD");
		expect(res.headers.get("x-content-type-options")).toBe("nosniff");
	});

	it("returns 405 for OPTIONS on /api/health", async () => {
		const res = await exports.default.fetch("https://example.com/api/health", {
			method: "OPTIONS",
		});
		expect(res.status).toBe(405);
		expect(res.headers.get("allow")).toBe("GET, HEAD");
	});
});

describe("MTA-STS host routing", () => {
	it("301s http to https on mta-sts host when cf-ray is present", async () => {
		const res = await exports.default.fetch(
			"http://mta-sts.pagerpete.com/.well-known/mta-sts.txt",
			{
				redirect: "manual",
				headers: { "cf-ray": "test-ray" },
			},
		);
		expect(res.status).toBe(301);
		expect(res.headers.get("location")).toBe(
			"https://mta-sts.pagerpete.com/.well-known/mta-sts.txt",
		);
	});

	it("serves policy at /.well-known/mta-sts.txt with cache and headers", async () => {
		const res = await exports.default.fetch(
			"https://mta-sts.pagerpete.com/.well-known/mta-sts.txt",
		);
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toMatch(/text\/plain/i);
		expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
		const body = await res.text();
		expect(body).toContain("mode: enforce");
		expect(body).toContain("mail.protonmail.ch");
	});

	it("returns 404 text/plain for other paths on mta-sts host", async () => {
		const res = await exports.default.fetch("https://mta-sts.pagerpete.com/");
		expect(res.status).toBe(404);
		expect(await res.text()).toBe("Not found");
	});

	it("returns 405 for POST on mta-sts host", async () => {
		const res = await exports.default.fetch(
			"https://mta-sts.pagerpete.com/.well-known/mta-sts.txt",
			{ method: "POST" },
		);
		expect(res.status).toBe(405);
		expect(res.headers.get("allow")).toBe("GET, HEAD");
	});

	it("keeps apex /.well-known/mta-sts.txt as 404", async () => {
		const res = await exports.default.fetch(
			"https://pagerpete.com/.well-known/mta-sts.txt",
		);
		expect(res.status).toBe(404);
	});
});
