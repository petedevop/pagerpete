import {
	applyD1Migrations,
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	countedPath,
	isCountableView,
	recordPageView,
	sanitizeRecruiterRef,
	sourceBucket,
} from "../src/analytics.ts";
import {
	contactLooksReachable,
	originAllowed,
	parseLead,
	tagUnreachableSource,
} from "../src/api/lead.ts";
import { VISITOR_WRITES } from "../src/budget.ts";
import worker from "../src/index.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";
import { network } from "./network.ts";

const SITE = "https://pagerpete.com";
const BROWSER_UA =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

async function fetchWorker(
	url: string,
	init: RequestInit = {},
): Promise<Response> {
	const ctx = createExecutionContext();
	const res = await worker.fetch(new Request(url, init), env, ctx);
	await waitOnExecutionContext(ctx);
	return res;
}

function postLead(
	body: unknown,
	headers: Record<string, string> = {},
): Promise<Response> {
	return fetchWorker(`${SITE}/api/lead`, {
		method: "POST",
		headers: { Origin: SITE, "Content-Type": "application/json", ...headers },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

beforeAll(async () => {
	await applyD1Migrations(env.DB, [
		{ name: "init", queries: INIT_MIGRATION_QUERIES },
	]);
});

beforeEach(async () => {
	await env.DB.exec(
		"DELETE FROM leads; DELETE FROM page_views; DELETE FROM events; DELETE FROM lead_blocks;",
	);
	env.TELEGRAM_BOT_TOKEN = "";
	env.TELEGRAM_CHAT_ID = "";
});

describe("lead parsing", () => {
	it("accepts email, telegram handle, t.me link and phone", () => {
		for (const c of [
			"a@b.co",
			"@pagerpete",
			"t.me/pagerpete",
			"https://t.me/pagerpete",
			"+52 55 1234 5678",
		]) {
			expect(contactLooksReachable(c), c).toBe(true);
		}
	});

	it("rejects unreachable contacts", () => {
		for (const c of ["hello", "@ab", "a@b", "12"]) {
			expect(contactLooksReachable(c), c).toBe(false);
		}
	});

	it("requires need and contact; flags honeypot", () => {
		expect(parseLead({ need: "", contact: "a@b.co" })).toEqual({
			ok: false,
			error: "need",
		});
		expect(parseLead({ need: "x".repeat(1001), contact: "a@b.co" })).toEqual({
			ok: false,
			error: "need",
		});
		expect(parseLead({ need: "help", contact: "nope" })).toMatchObject({
			ok: false,
			error: "contact",
			spam: false,
			partial: {
				need: "help",
				contact: "nope",
				service: "",
				tz: "",
				ref: "",
				utm_source: "",
				utm_campaign: "",
			},
		});
		const spam = parseLead({
			need: "help",
			contact: "a@b.co",
			website: "http://spam",
		});
		expect(spam.ok && spam.spam).toBe(true);
	});
});

describe("originAllowed", () => {
	it("allows production and exact same-origin only", () => {
		expect(
			originAllowed("https://pagerpete.com", "https://pagerpete.com/api/lead"),
		).toBe(true);
		expect(
			originAllowed("http://localhost:8787", "http://localhost:8787/api/lead"),
		).toBe(true);
		expect(
			originAllowed("http://localhost:9999", "http://localhost:8787/api/lead"),
		).toBe(false);
		expect(
			originAllowed("https://evil.example", "https://pagerpete.com/api/lead"),
		).toBe(false);
		expect(originAllowed(null, "https://pagerpete.com/api/lead")).toBe(false);
	});
});

describe("POST /api/lead", () => {
	it("stores a valid lead and returns 201 no-store", async () => {
		const res = await postLead({
			need: "Our k8s cluster pages every night",
			contact: "cto@example.com",
			tz: "America/Mexico_City",
			ref: "https://www.linkedin.com/feed/",
		});
		expect(res.status).toBe(201);
		expect(res.headers.get("cache-control")).toBe("no-store");
		const row = await env.DB.prepare(
			"SELECT contact, need, tz, source FROM leads",
		).first();
		expect(row).toEqual({
			contact: "cto@example.com",
			need: "Our k8s cluster pages every night",
			tz: "America/Mexico_City",
			source: "linkedin",
		});
	});

	it("prefixes a known service onto the stored need and ignores unknown ones", async () => {
		expect(
			(
				await postLead({
					need: "audit us",
					contact: "a@b.co",
					service: "audit",
				})
			).status,
		).toBe(201);
		expect(
			(await postLead({ need: "odd", contact: "a@b.co", service: "toString" }))
				.status,
		).toBe(201);
		const rows = await env.DB.prepare(
			"SELECT need FROM leads ORDER BY id",
		).all();
		expect(rows.results.map((r) => r.need)).toEqual([
			"[Security, audit or recovery] audit us",
			"odd",
		]);
	});

	it("tags leads from /ai/ as AI training data", async () => {
		expect(
			(
				await postLead({
					need: "10B tokens of legal text",
					contact: "a@b.co",
					service: "training",
				})
			).status,
		).toBe(201);
		const rows = await env.DB.prepare("SELECT need FROM leads").all();
		expect(rows.results.map((r) => r.need)).toEqual([
			"[AI training data] 10B tokens of legal text",
		]);
	});

	it("drops honeypot submissions silently", async () => {
		const res = await postLead({
			need: "buy",
			contact: "x@spam.io",
			website: "spam.io",
		});
		expect(res.status).toBe(201);
		const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads").first(
			"n",
		);
		expect(n).toBe(0);
	});

	it("logs unreachable contacts with a valid need, notifies once, and still returns contact error", async () => {
		env.TELEGRAM_BOT_TOKEN = "test-token";
		env.TELEGRAM_CHAT_ID = "12345";
		const telegramBodies: string[] = [];
		network.use(
			http.post(
				"https://api.telegram.org/bottest-token/sendMessage",
				async ({ request }) => {
					const payload = (await request.json()) as { text: string };
					telegramBodies.push(payload.text);
					return HttpResponse.json({ ok: true });
				},
			),
		);
		const need = "We need an SRE for nightly paging";
		const bad = await postLead({ need, contact: "not-reachable" });
		expect(bad.status).toBe(400);
		expect(await bad.json()).toEqual({ error: "contact" });
		const row = await env.DB.prepare(
			"SELECT contact, need, source FROM leads",
		).first<{ contact: string; need: string; source: string }>();
		expect(row).toEqual({
			contact: "not-reachable",
			need,
			source: tagUnreachableSource("direct"),
		});
		expect(telegramBodies).toHaveLength(1);
		expect(telegramBodies[0]).toMatch(
			/^⚠ Unreachable contact \(visitor was asked to fix it\)/,
		);
		expect(telegramBodies[0]).toContain("not-reachable");
		expect(telegramBodies[0]).toContain(need);

		const again = await postLead({ need, contact: "not-reachable" });
		expect(again.status).toBe(400);
		const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads").first(
			"n",
		);
		expect(n).toBe(1);
		expect(telegramBodies).toHaveLength(1);
	});

	it("does not log empty or whitespace-only contacts", async () => {
		env.TELEGRAM_BOT_TOKEN = "test-token";
		env.TELEGRAM_CHAT_ID = "12345";
		const telegramBodies: string[] = [];
		network.use(
			http.post(
				"https://api.telegram.org/bottest-token/sendMessage",
				async ({ request }) => {
					const payload = (await request.json()) as { text: string };
					telegramBodies.push(payload.text);
					return HttpResponse.json({ ok: true });
				},
			),
		);
		for (const contact of ["", "   "]) {
			const res = await postLead({ need: "help", contact });
			expect(res.status).toBe(400);
			expect(await res.json()).toEqual({ error: "contact" });
		}
		const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads").first(
			"n",
		);
		expect(n).toBe(0);
		expect(telegramBodies).toHaveLength(0);
	});

	it("rejects cross-origin, missing origin, wrong content type, bad JSON and invalid contact", async () => {
		expect(
			(
				await postLead(
					{ need: "a", contact: "a@b.co" },
					{ Origin: "https://evil.example" },
				)
			).status,
		).toBe(403);
		const noOrigin = await fetchWorker(`${SITE}/api/lead`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{}",
		});
		expect(noOrigin.status).toBe(403);
		expect(
			(
				await postLead("need=a", {
					"Content-Type": "application/x-www-form-urlencoded",
				})
			).status,
		).toBe(415);
		expect((await postLead("{not json")).status).toBe(400);
		const bad = await postLead({ need: "help", contact: "hello" });
		expect(bad.status).toBe(400);
		expect(await bad.json()).toEqual({ error: "contact" });
	});

	it("rejects oversized bodies", async () => {
		const res = await postLead({ need: "x".repeat(9000), contact: "a@b.co" });
		expect(res.status).toBe(413);
	});

	it("GET is 405 with Allow: POST", async () => {
		const res = await fetchWorker(`${SITE}/api/lead`);
		expect(res.status).toBe(405);
		expect(res.headers.get("allow")).toBe("POST");
	});

	it("stores many leads from different IPs with no global daily cap", async () => {
		for (let i = 0; i < 60; i++) {
			const res = await postLead(
				{ need: `need-${i}`, contact: `u${i}@b.co` },
				{ "cf-connecting-ip": `203.0.113.${i}` },
			);
			expect(res.status, `lead ${i}`).toBe(201);
		}
		const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads").first<{
			n: number;
		}>();
		expect(Number(row?.n)).toBe(60);
	});
});

describe("page-view analytics", () => {
	it("buckets referrers into a fixed set", () => {
		expect(sourceBucket(null, "pagerpete.com")).toBe("direct");
		expect(
			sourceBucket("https://www.google.com/search?q=sre", "pagerpete.com"),
		).toBe("google");
		expect(sourceBucket("https://www.linkedin.com/in/x", "pagerpete.com")).toBe(
			"linkedin",
		);
		expect(sourceBucket("https://pagerpete.com/status/", "pagerpete.com")).toBe(
			"internal",
		);
		expect(
			sourceBucket("https://some-blog.example/post", "pagerpete.com"),
		).toBe("other");
		expect(sourceBucket("not a url", "pagerpete.com")).toBe("other");
	});

	it("counts only known pages", () => {
		expect(countedPath("/")).toBe("/");
		expect(countedPath("/data")).toBe("/data/");
		expect(countedPath("/data/")).toBe("/data/");
		expect(countedPath("/sre")).toBe("/sre/");
		expect(countedPath("/sre/")).toBe("/sre/");
		expect(countedPath("/weekly")).toBe("/weekly/");
		expect(countedPath("/weekly/2026-12-31/")).toBe("/weekly/");
		expect(countedPath("/weekly/2026-12-31/x.pdf")).toBeNull();
		expect(countedPath("/ai/")).toBeNull();
		expect(countedPath("/status")).toBeNull();
		expect(countedPath("/recruiters")).toBe("/recruiters/");
		expect(countedPath("/css/home.css")).toBeNull();
		expect(countedPath("/wp-admin/")).toBeNull();
	});

	it("sanitises recruiter ref slugs", () => {
		expect(sanitizeRecruiterRef("Acme-Staffing")).toBe("acme-staffing");
		expect(sanitizeRecruiterRef("ok123")).toBe("ok123");
		expect(sanitizeRecruiterRef("a".repeat(41))).toBeNull();
		expect(sanitizeRecruiterRef("bad_slug")).toBeNull();
		expect(sanitizeRecruiterRef("../evil")).toBeNull();
	});

	it("skips bots, prefetch, non-documents and non-GET", () => {
		const url = new URL(`${SITE}/`);
		const req = (headers: Record<string, string>, method = "GET") =>
			new Request(url, {
				method,
				headers: { "user-agent": BROWSER_UA, ...headers },
			});
		expect(isCountableView(req({}), url)).toBe("/");
		expect(
			isCountableView(req({ "user-agent": "Googlebot/2.1" }), url),
		).toBeNull();
		expect(
			isCountableView(
				req({ "user-agent": "HetrixTools Uptime Monitoring Bot" }),
				url,
			),
		).toBeNull();
		expect(isCountableView(req({ "sec-fetch-dest": "image" }), url)).toBeNull();
		expect(isCountableView(req({ "sec-purpose": "prefetch" }), url)).toBeNull();
		expect(isCountableView(req({}, "HEAD"), url)).toBeNull();
		expect(isCountableView(req({ "x-pp-tour": "1" }), url)).toBeNull();
	});

	it("buckets /recruiters/?ref= as ref slug source", async () => {
		const res = await fetchWorker(`${SITE}/recruiters/?ref=acme-staffing`, {
			headers: {
				"user-agent": BROWSER_UA,
				"sec-fetch-dest": "document",
				"cf-connecting-ip": "203.0.113.8",
			},
		});
		expect(res.status).toBe(200);
		const rows = await env.DB.prepare("SELECT * FROM page_views").all();
		expect(rows.results).toHaveLength(1);
		expect(rows.results[0]).toMatchObject({
			path: "/recruiters/",
			source: "ref:acme-staffing",
			n: 1,
		});
	});

	it("records a browser page view with its source, without IP or UA", async () => {
		const res = await fetchWorker(`${SITE}/`, {
			headers: {
				"user-agent": BROWSER_UA,
				"sec-fetch-dest": "document",
				referer: "https://t.me/pagerpete",
				"cf-connecting-ip": "203.0.113.9",
			},
		});
		expect(res.status).toBe(200);
		const rows = await env.DB.prepare("SELECT * FROM page_views").all();
		expect(rows.results).toHaveLength(1);
		expect(rows.results[0]).toMatchObject({
			path: "/",
			source: "telegram",
			n: 1,
		});
		expect(Object.keys(rows.results[0] ?? {}).sort()).toEqual([
			"day",
			"n",
			"path",
			"source",
		]);
	});

	it("caps total daily writes", async () => {
		const now = new Date("2026-11-06T12:00:00Z");
		await env.DB.prepare(
			"INSERT INTO page_views (day, path, source, n) VALUES (?, '/', 'direct', ?)",
		)
			.bind("2026-11-06", VISITOR_WRITES.pageViewsPerDayMax)
			.run();
		expect(await recordPageView(env.DB, "/", "direct", now)).toBe(false);
		expect(await recordPageView(env.DB, "/status/", "google", now)).toBe(false);
		expect(
			await recordPageView(
				env.DB,
				"/",
				"direct",
				new Date("2026-11-07T00:00:00Z"),
			),
		).toBe(true);
	});
});
