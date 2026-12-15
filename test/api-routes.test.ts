import {
	applyD1Migrations,
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { LIVE_BROWSER_CACHE_CONTROL, liveCacheKey } from "../src/api/live.ts";
import { CRON_SCHEDULES } from "../src/budget.ts";
import { cronToJob, DAILY_CRON, PROBE_CRON } from "../src/cron.ts";
import * as queries from "../src/db/queries.ts";
import worker from "../src/index.ts";
import wranglerConfigText from "../wrangler.jsonc?raw";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";

const ORIGIN = "https://example.com";
const SITE = "https://pagerpete.com";

const API_SECURITY = {
	"x-content-type-options": "nosniff",
	"strict-transport-security": "max-age=63072000; includeSubDomains; preload",
	"content-security-policy": "default-src 'none'; frame-ancestors 'none'",
	"cross-origin-resource-policy": "same-origin",
	"referrer-policy": "strict-origin-when-cross-origin",
	"cross-origin-opener-policy": "same-origin",
} as const;

function expectSecurityHeaders(
	res: Response,
	extra: Record<string, string> = {},
): void {
	for (const [key, value] of Object.entries(API_SECURITY)) {
		expect(res.headers.get(key), key).toBe(value);
	}
	for (const [key, value] of Object.entries(extra)) {
		expect(res.headers.get(key), key).toBe(value);
	}
}

async function fetchRoute(
	path: string,
	init: RequestInit = {},
): Promise<Response> {
	return exports.default.fetch(`${ORIGIN}${path}`, init);
}

async function fetchSite(
	path: string,
	init: RequestInit = {},
): Promise<Response> {
	return exports.default.fetch(`${SITE}${path}`, init);
}

async function fetchWorker(
	url: string,
	init: RequestInit = {},
): Promise<Response> {
	const ctx = createExecutionContext();
	const res = await worker.fetch(new Request(url, init), env, ctx);
	await waitOnExecutionContext(ctx);
	return res;
}

/** Warm edge cache, then replace stored entry with a wide browser TTL (zone-style). */
async function poisonLiveEdgeCache(origin: string): Promise<string> {
	const url = `${origin}/api/live`;
	await fetchWorker(url);
	const cacheRequest = liveCacheKey(new Request(url));
	const cached = await caches.default.match(cacheRequest);
	if (!cached) throw new Error("expected /api/live in the edge cache");
	const etag = cached.headers.get("etag");
	expect(etag).toBeTruthy();
	const poisoned = new Response(await cached.clone().arrayBuffer(), {
		status: 200,
		headers: {
			"Content-Type":
				cached.headers.get("Content-Type") ?? "application/json; charset=utf-8",
			ETag: etag ?? "",
			"Cache-Control": "public, max-age=3600",
		},
	});
	await caches.default.put(cacheRequest, poisoned);
	return etag ?? "";
}

describe("HTTP route characterization", () => {
	beforeAll(async () => {
		await applyD1Migrations(env.DB, [
			{ name: "0001_init.sql", queries: INIT_MIGRATION_QUERIES },
		]);
		const ctx = createExecutionContext();
		await worker.scheduled(
			{ cron: PROBE_CRON, scheduledTime: Date.now() } as ScheduledController,
			env,
			ctx,
		);
		await waitOnExecutionContext(ctx);
	}, 120_000);

	afterEach(() => {
		vi.restoreAllMocks();
	});

	describe("GET and HEAD status + security headers", () => {
		for (const method of ["GET", "HEAD"] as const) {
			it(`${method} /api/live`, async () => {
				const res = await fetchRoute("/api/live?char=live", { method });
				expect(res.status).toBe(200);
				expectSecurityHeaders(res, {
					"content-type": "application/json",
					"cache-control": LIVE_BROWSER_CACHE_CONTROL,
				});
				expect(res.headers.get("etag")).toMatch(/^".+"$/);
				const text = await res.text();
				if (method === "HEAD") {
					expect(text).toBe("");
				} else {
					expect(text.length).toBeGreaterThan(0);
					expect(JSON.parse(text)).toHaveProperty("v");
				}
			});

			it(`${method} /api/health`, async () => {
				const res = await fetchRoute("/api/health", { method });
				expect(res.status).toBeGreaterThanOrEqual(200);
				expectSecurityHeaders(res, {
					"content-type": "application/json",
					"cache-control": "no-store",
				});
				const text = await res.text();
				if (method === "HEAD") {
					expect(text).toBe("");
				}
			});

			it(`${method} /api/unknown`, async () => {
				const res = await fetchRoute("/api/no-such-route", { method });
				expect(res.status).toBe(404);
				expectSecurityHeaders(res, { "content-type": "application/json" });
				const text = await res.text();
				if (method === "HEAD") {
					expect(text).toBe("");
				} else {
					expect(JSON.parse(text)).toEqual({ error: "not found" });
				}
			});
		}
	});

	describe("405 method not allowed", () => {
		for (const path of ["/api/live", "/api/health"]) {
			it(`POST ${path}`, async () => {
				const res = await fetchRoute(path, { method: "POST" });
				expect(res.status).toBe(405);
				expect(res.headers.get("allow")).toBe("GET, HEAD");
				expectSecurityHeaders(res);
				expect(await res.text()).toBe("");
			});
		}

		it("POST /status/", async () => {
			const res = await fetchSite("/status/", { method: "POST" });
			expect(res.status).toBe(405);
			expect(res.headers.get("allow")).toBe("GET, HEAD");
		});
	});

	describe("404 responses", () => {
		it("retired routes are gone: history API, badges, toy pages", async () => {
			const hist = await fetchRoute("/api/history?window=24h");
			expect(hist.status).toBe(404);
			expect(JSON.parse(await hist.text())).toEqual({ error: "not found" });
			for (const path of ["/badge/uptime.svg", "/toys/race"]) {
				const res = await fetchSite(path);
				expect(res.status).toBe(404);
			}
		});

		it("retired runbook, postmortems, and /status redirect to /sre/", async () => {
			for (const path of [
				"/runbook/",
				"/postmortems/",
				"/status/",
				"/status",
			]) {
				const res = await fetchSite(path, { redirect: "manual" });
				expect(res.status).toBe(301);
				expect(new URL(res.headers.get("location") ?? "").pathname).toBe(
					"/sre/",
				);
			}
		});

		it("GET /dev on production hostname", async () => {
			const res = await fetchSite("/dev/fixtures/live-ok.json");
			expect(res.status).toBe(404);
			expectSecurityHeaders(res, {
				"content-type": "text/plain; charset=utf-8",
			});
			expect(await res.text()).toBe("Not found");
		});
	});

	describe("500 fetch error handling", () => {
		it("GET /api/health when D1 throws", async () => {
			vi.spyOn(queries, "getMeta").mockRejectedValue(new Error("db down"));
			const res = await fetchRoute("/api/health");
			expect(res.status).toBe(500);
			expectSecurityHeaders(res, { "cache-control": "no-store" });
			const body = JSON.parse(await res.text()) as { error: string };
			expect(body.error).toBe("internal");
		});
	});

	describe("/api/live conditional GET (304)", () => {
		it("returns 304 when If-None-Match matches ETag on cache miss", async () => {
			const seed = await fetchRoute("/api/live?etag-seed");
			const etag = seed.headers.get("etag");
			expect(etag).toBeTruthy();
			const origin = `https://inm-${crypto.randomUUID()}.example.com`;
			const res = await exports.default.fetch(`${origin}/api/live`, {
				headers: { "If-None-Match": etag ?? "" },
			});
			expect(res.status).toBe(304);
			expect(await res.text()).toBe("");
			const warm = await exports.default.fetch(`${origin}/api/live`);
			expect(warm.status).toBe(200);
		});

		it("returns 304 for weak If-None-Match W/ prefix", async () => {
			const origin = `https://weak-${crypto.randomUUID()}.example.com`;
			const seed = await exports.default.fetch(`${origin}/api/live`);
			const etag = seed.headers.get("etag");
			expect(etag).toBeTruthy();
			const weak = etag?.startsWith('"')
				? `W/${etag}`
				: `W/"${etag?.replace(/^"|"$/g, "")}"`;
			const res = await exports.default.fetch(`${origin}/api/live`, {
				headers: { "If-None-Match": weak },
			});
			expect(res.status).toBe(304);
		});

		it("returns 304 when If-None-Match is *", async () => {
			const origin = `https://star-${crypto.randomUUID()}.example.com`;
			await exports.default.fetch(`${origin}/api/live`);
			const res = await exports.default.fetch(`${origin}/api/live`, {
				headers: { "If-None-Match": "*" },
			});
			expect(res.status).toBe(304);
		});

		it("returns 304 when If-None-Match matches on edge-cached path", async () => {
			const origin = `https://cache304-${crypto.randomUUID()}.example.com`;
			const url = `${origin}/api/live`;
			const etag = await poisonLiveEdgeCache(origin);
			const res = await fetchWorker(url, {
				headers: { "If-None-Match": etag },
			});
			expect(res.status).toBe(304);
			expect(await res.text()).toBe("");
			expect(res.headers.get("cache-control")).toBe(LIVE_BROWSER_CACHE_CONTROL);
		});

		it("HEAD returns 304 without body when ETag matches", async () => {
			const origin = `https://inmhead-${crypto.randomUUID()}.example.com`;
			const first = await exports.default.fetch(`${origin}/api/live`, {
				method: "HEAD",
			});
			const etag = first.headers.get("etag");
			const second = await exports.default.fetch(`${origin}/api/live`, {
				method: "HEAD",
				headers: { "If-None-Match": etag ?? "" },
			});
			expect(second.status).toBe(304);
			expect(await second.text()).toBe("");
		});

		it("overrides poisoned edge cache Cache-Control on GET HIT", async () => {
			const origin = `https://cctrl-${crypto.randomUUID()}.example.com`;
			await poisonLiveEdgeCache(origin);
			const res = await fetchWorker(`${origin}/api/live`);
			expect(res.status).toBe(200);
			expect(res.headers.get("cache-control")).toBe(LIVE_BROWSER_CACHE_CONTROL);
		});

		it("overrides poisoned edge cache Cache-Control on HEAD HIT", async () => {
			const origin = `https://cctrl-head-${crypto.randomUUID()}.example.com`;
			await poisonLiveEdgeCache(origin);
			const res = await fetchWorker(`${origin}/api/live`, { method: "HEAD" });
			expect(res.status).toBe(200);
			expect(await res.text()).toBe("");
			expect(res.headers.get("cache-control")).toBe(LIVE_BROWSER_CACHE_CONTROL);
		});

		it("overrides poisoned edge cache Cache-Control on 304", async () => {
			const origin = `https://cctrl304-${crypto.randomUUID()}.example.com`;
			const etag = await poisonLiveEdgeCache(origin);
			const res = await fetchWorker(`${origin}/api/live`, {
				headers: { "If-None-Match": etag },
			});
			expect(res.status).toBe(304);
			expect(res.headers.get("cache-control")).toBe(LIVE_BROWSER_CACHE_CONTROL);
		});
	});

	describe("/api/live stale snapshot", () => {
		it("GET returns 503 JSON when live snapshot missing", async () => {
			await env.DB.prepare("DELETE FROM snapshots WHERE key = 'live'").run();
			const res = await fetchRoute("/api/live?nostale=1");
			expect(res.status).toBe(503);
			expectSecurityHeaders(res);
			const body = JSON.parse(await res.text()) as { stale: boolean };
			expect(body.stale).toBe(true);
		});

		it("HEAD returns empty body on 503 stale", async () => {
			await env.DB.prepare("DELETE FROM snapshots WHERE key = 'live'").run();
			const res = await fetchRoute("/api/live?nostale=2", { method: "HEAD" });
			expect(res.status).toBe(503);
			expect(await res.text()).toBe("");
		});
	});
});

describe("cron schedule agreement", () => {
	it("matches wrangler.jsonc triggers and budget.ts CRON_SCHEDULES", () => {
		expect(CRON_SCHEDULES).toEqual(["*/1 * * * *", "7 0 * * *"]);
		expect(PROBE_CRON).toBe(CRON_SCHEDULES[0]);
		expect(DAILY_CRON).toBe(CRON_SCHEDULES[1]);
		for (const schedule of CRON_SCHEDULES) {
			expect(wranglerConfigText).toContain(schedule);
			expect(cronToJob(schedule)).not.toBeNull();
		}
	});

	it("documents selective run_worker_first (HTML/API via Worker; static assets direct)", () => {
		expect(wranglerConfigText).toContain('"!/css/*"');
		expect(wranglerConfigText).toContain('"!/js/*"');
	});
});
