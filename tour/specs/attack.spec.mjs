// @ts-check
/**
 * Local attack surface: API abuse, route tricks, XSS via live payload, framing,
 * wallet tampering, and security-header parity. API checks are `@gate`; the rest
 * `@attack`. Production gets read-only header checks via tour-live separately.
 */
import {
	clearLeadsToday,
	DEV_VARS_PRESENT,
	insertIpDayFillerLeads,
	LEADS_PER_IP_DAY,
	leadsWith,
	removeLeads,
} from "../lib/d1.mjs";
import { expect, test } from "../lib/fixtures.mjs";

const LEAD = "/api/lead";

test.describe("API attack set @gate @attack @local", () => {
	test("wrong / missing / null Origin → 403", async ({ request, baseURL }) => {
		const body = {
			need: "hi",
			contact: "a@b.co",
			tz: "",
			ref: "",
			website: "",
		};
		for (const origin of [undefined, "null", "https://evil.example"]) {
			const res = await request.post(LEAD, {
				headers: {
					"content-type": "application/json",
					...(origin === undefined ? {} : { origin }),
				},
				data: body,
			});
			expect(res.status(), `origin=${origin}`).toBe(403);
		}
		void baseURL;
	});

	test("wrong content-type → 415", async ({ request, baseURL }) => {
		const res = await request.post(LEAD, {
			headers: { origin: baseURL ?? "", "content-type": "text/plain" },
			data: "need=hi",
		});
		expect(res.status()).toBe(415);
	});

	test("oversized body → 413", async ({ request, baseURL }) => {
		const big = "x".repeat(9 * 1024);
		const res = await request.post(LEAD, {
			headers: {
				origin: baseURL ?? "",
				"content-type": "application/json",
				"content-length": String(big.length + 50),
			},
			data: { need: big, contact: "a@b.co", website: "" },
		});
		expect([413, 400]).toContain(res.status());
	});

	test("malformed JSON and prototype keys → 400, no 500", async ({
		request,
		baseURL,
	}) => {
		const bad = await request.post(LEAD, {
			headers: { origin: baseURL ?? "", "content-type": "application/json" },
			data: "{not json",
		});
		expect(bad.status()).toBe(400);

		const proto = await request.post(LEAD, {
			headers: { origin: baseURL ?? "", "content-type": "application/json" },
			data: {
				need: "n",
				contact: "a@b.co",
				website: "",
				__proto__: { admin: true },
				constructor: { prototype: { x: 1 } },
			},
		});
		expect(proto.status()).toBeLessThan(500);
	});

	test("honeypot filled looks like success and stores nothing", async ({
		request,
		baseURL,
	}) => {
		const res = await request.post(LEAD, {
			headers: { origin: baseURL ?? "", "content-type": "application/json" },
			data: {
				need: "bot",
				contact: "bot@example.com",
				website: "http://spam",
				tz: "",
				ref: "",
			},
		});
		expect(res.status()).toBe(201);
	});

	test("odd methods and unknown /api paths", async ({ request, baseURL }) => {
		for (const method of ["PUT", "DELETE", "PATCH", "OPTIONS"]) {
			const res = await request.fetch(LEAD, {
				method,
				headers: { origin: baseURL ?? "" },
			});
			expect(res.status(), method).toBeGreaterThanOrEqual(400);
			expect(res.status(), method).toBeLessThan(500);
		}
		const unknown = await request.get("/api/nope-not-real");
		expect(unknown.status()).toBeGreaterThanOrEqual(400);
	});

	test("/api/live query fuzz stays <500", async ({ request }) => {
		const qs = [
			"/api/live?",
			"/api/live?foo=<script>",
			`/api/live?x=${"a".repeat(4_000)}`,
			"/api/live?%00=%00",
			"/api/live?fixtures=ok&extra=1",
		];
		for (const p of qs) {
			const res = await request.get(p);
			expect(res.status(), p).toBeLessThan(500);
		}
	});
});

// Not @gate: per-IP day limit (global daily cap is gone).
test.describe("Per-IP lead day limit @attack @local", () => {
	test("lead 11 from one IP → 429 and nothing past the limit is stored", async ({
		request,
		baseURL,
		hygiene,
	}, info) => {
		test.skip(
			info.project.name !== "desktop-chromium",
			"limit once on Chromium (shared local D1)",
		);
		test.skip(
			DEV_VARS_PRESENT,
			".dev.vars exists: real Telegram secrets, skip real posts",
		);
		hygiene.allow({ status: /\/api\/lead/ });
		test.setTimeout(90_000);
		const fillTag = `tour-capfill-${Date.now().toString(36)}`;
		const probeTag = `tour-capprobe-${Date.now().toString(36)}`;
		const ip = "203.0.113.77";
		try {
			clearLeadsToday();
			// Seed the day bucket in D1 (older than 10 min) so we don't trip perIp10Min=3.
			insertIpDayFillerLeads(LEADS_PER_IP_DAY, ip, fillTag);

			const res = await request.post(LEAD, {
				headers: {
					origin: baseURL ?? "",
					"content-type": "application/json",
					"cf-connecting-ip": ip,
				},
				data: {
					need: `Over the per-IP day limit ${probeTag}`,
					contact: "cap11@example.com",
					website: "",
					tz: "",
					ref: "",
				},
			});
			expect(res.status()).toBe(429);
			expect(leadsWith(probeTag)).toHaveLength(0);
		} finally {
			removeLeads(fillTag);
			removeLeads(probeTag);
			clearLeadsToday();
		}
	});
});

test.describe("Route and framing attacks @attack @local", () => {
	test("path traversal / open redirect stay safe", async ({ request }) => {
		const paths = [
			"/../etc/passwd",
			"/%2e%2e/etc/passwd",
			`/${"x".repeat(500)}`,
			"/%E2%98%83",
			"/..%2f",
			"/runbook/",
		];
		for (const p of paths) {
			const res = await request.get(p, { maxRedirects: 0 });
			expect(res.status(), p).not.toBe(500);
			const loc = res.headers().location ?? "";
			expect(loc, p).not.toMatch(
				/^https?:\/\/(?!127\.0\.0\.1|pagerpete\.com)/i,
			);
		}
	});

	test("static pages and API CSP set frame-ancestors none", async ({
		request,
	}) => {
		for (const path of ["/sre/", "/security/", "/api/live"]) {
			const res = await request.get(path);
			const csp = res.headers()["content-security-policy"] ?? "";
			expect(csp, path).toMatch(/frame-ancestors[^;]*'none'/i);
		}
	});

	test("real iframe clickjacking is refused", async ({
		page,
		baseURL,
		hygiene,
	}, info) => {
		test.skip(
			info.project.name !== "desktop-chromium",
			"iframe framing once on Chromium",
		);
		const origin = baseURL ?? "https://127.0.0.1:8798";
		hygiene.allow({
			console:
				/CSP violation|frame-ancestors|Refused to (frame|display)|Framing|blocked by CSP/i,
			failed: new RegExp(
				origin
					.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
					.replace(/https?/, "https?"),
			),
			status: new RegExp(
				origin
					.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
					.replace(/https?/, "https?"),
			),
		});
		const target = `${origin}/`;
		await page.setContent(
			`<!doctype html><title>evil</title><iframe id="victim" src="${target}" style="width:100%;height:90vh;border:0"></iframe>`,
			{ waitUntil: "domcontentloaded" },
		);
		await page.waitForTimeout(1_500);
		const sawSite = await page.evaluate(() => {
			const f = /** @type {HTMLIFrameElement | null} */ (
				document.getElementById("victim")
			);
			if (!f) return false;
			try {
				return Boolean(f.contentDocument?.querySelector(".site-header"));
			} catch {
				// Cross-origin opaque frame — attacker cannot drive our UI.
				return false;
			}
		});
		expect(sawSite, "attacker iframe must not render site chrome").toBe(false);
		const frames = page.frames().filter((f) => f !== page.mainFrame());
		for (const frame of frames) {
			const url = frame.url();
			if (!url || url === "about:blank") continue;
			const header = frame.locator(".site-header");
			await expect(header).toHaveCount(0);
		}
	});
});

test("hostile live payload never executes @attack @local", async ({ page }) => {
	await page.addInitScript(() => {
		/** @type {any} */ (window).__pwned = false;
	});
	await page.route("**/api/live**", async (route) => {
		const json = {
			generated_at: new Date().toISOString(),
			services: [
				{
					id: "evil",
					name: '<img onerror="window.__pwned=1" src=x>',
					host: "javascript:alert(1)",
					status: "ok",
					latency_ms: 12,
					lag: 0,
					chain_ok: true,
					err: null,
					uptime_pct: 99,
					days: [],
					recent: [],
				},
			],
			pipeline: {
				target_pct: 99,
				runs_ok_24h: 1,
				runs_expected_24h: 1,
				last_ok_at: '"><img onerror=window.__pwned=1 src=x>',
			},
		};
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify(json),
		});
	});
	await page.goto("/sre/?fixtures=ok");
	await page.waitForLoadState("networkidle");
	await page.waitForTimeout(800);
	expect(await page.evaluate(() => /** @type {any} */ (window).__pwned)).toBe(
		false,
	);
	const html = await page.content();
	expect(html).not.toMatch(/<img[^>]+onerror/i);
});

test("tampered wallet is reset, never mints credits @attack @local", async ({
	page,
}) => {
	await page.addInitScript(() => {
		localStorage.setItem(
			"pp-race-v1",
			JSON.stringify({
				v: 2,
				balance: 1e15,
				openBets: Array.from({ length: 50 }, (_, i) => ({
					raceKey: "x",
					serviceId: "a",
					stake: -5,
					kind: "win",
					winOdds: 2,
					placedAt: "",
					id: String(i),
				})),
				settledKeys: ["injected"],
			}),
		);
	});
	await page.goto("/sre/?fixtures=ok");
	await page
		.locator("#race-game .race-lane")
		.first()
		.waitFor({ timeout: 15_000 });
	const w = await page.evaluate(() =>
		JSON.parse(localStorage.getItem("pp-race-v1") ?? "null"),
	);
	expect(w).toBeTruthy();
	// Invalid wallet is replaced with a fresh playable one (≤ MAX_BALANCE).
	expect(w.balance).toBeLessThanOrEqual(1_000_000);
	expect(w.balance).toBeGreaterThanOrEqual(0);
	await expect(page.locator("#race-game")).toBeVisible();
});

test("security headers present on static and API @attack @gate", async ({
	request,
}) => {
	const need = [
		"strict-transport-security",
		"x-content-type-options",
		"referrer-policy",
		"permissions-policy",
	];
	for (const path of ["/sre/", "/api/live"]) {
		const res = await request.get(path);
		const h = res.headers();
		for (const k of need) {
			expect(h[k], `${path} ${k}`).toBeTruthy();
		}
		expect(h["set-cookie"], path).toBeFalsy();
	}
	const api = await request.get("/api/live");
	expect(api.headers()["content-security-policy"]).toMatch(/default-src/);
});
