import {
	applyD1Migrations,
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { recordEvent, recordPageView, sanitizeUtm } from "../src/analytics.ts";
import { handleEventRequest, parseEventBody } from "../src/api/event.ts";
import { parseLead } from "../src/api/lead.ts";
import { VISITOR_WRITES } from "../src/budget.ts";
import worker from "../src/index.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";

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

function postEvent(
	body: unknown,
	headers: Record<string, string> = {},
): Promise<Response> {
	return fetchWorker(`${SITE}/api/event`, {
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

describe("sanitizeUtm", () => {
	it("lowercases and allows safe slugs", () => {
		expect(sanitizeUtm("LinkedIn")).toBe("linkedin");
		expect(sanitizeUtm("spring_26")).toBe("spring_26");
	});
	it("rejects empty and invalid", () => {
		expect(sanitizeUtm("")).toBe("");
		expect(sanitizeUtm("a".repeat(41))).toBe("");
		expect(sanitizeUtm("bad space")).toBe("");
	});
});

describe("parseEventBody", () => {
	it("allowlists conversion names only", () => {
		expect(parseEventBody({ name: "book_click" })).toMatchObject({
			name: "book_click",
		});
		expect(parseEventBody({ name: "cv_download" })).toMatchObject({
			name: "cv_download",
		});
		expect(parseEventBody({ name: "lead_ok" })).toBeNull();
		expect(parseEventBody({ name: "x" })).toBeNull();
	});
	it("sanitises utm fields", () => {
		expect(
			parseEventBody({
				name: "book_click",
				utm_source: "GOOGLE",
				utm_campaign: "oops!",
			}),
		).toEqual({
			name: "book_click",
			utm_source: "google",
			utm_campaign: "",
		});
	});
});

describe("POST /api/event", () => {
	it("records book_click and cv_download", async () => {
		const res = await postEvent(
			{ name: "book_click", utm_source: "li" },
			{ "user-agent": BROWSER_UA },
		);
		expect(res.status).toBe(204);
		const rows = await env.DB.prepare("SELECT * FROM events").all();
		expect(rows.results).toHaveLength(1);
		expect(rows.results[0]).toMatchObject({
			name: "book_click",
			utm_source: "li",
			n: 1,
		});
	});

	it("ignores bots and tour traffic with 204", async () => {
		await postEvent({ name: "book_click" }, { "user-agent": "Googlebot/2.1" });
		await postEvent(
			{ name: "book_click", utm_source: "x" },
			{ "user-agent": BROWSER_UA, "x-pp-tour": "1" },
		);
		const rows = await env.DB.prepare(
			"SELECT COUNT(*) AS n FROM events",
		).first<{
			n: number;
		}>();
		expect(Number(rows?.n)).toBe(0);
	});

	it("rejects cross-origin, non-JSON, oversized and malformed bodies", async () => {
		const ua = { "user-agent": BROWSER_UA };
		const cases: [unknown, Record<string, string>, number][] = [
			[
				{ name: "book_click" },
				{ ...ua, Origin: "https://elsewhere.example" },
				403,
			],
			[{ name: "book_click" }, { ...ua, "Content-Type": "text/plain" }, 415],
			[{ name: "book_click" }, { ...ua, "content-length": "513" }, 413],
			["x".repeat(513), ua, 413],
			["{not json", ua, 400],
			[{ name: "lead_ok" }, ua, 204],
		];
		for (const [body, headers, status] of cases) {
			expect((await postEvent(body, headers)).status).toBe(status);
		}
		const rows = await env.DB.prepare("SELECT * FROM events").all();
		expect(rows.results).toHaveLength(0);
	});

	it("still answers 204 and logs when the write fails", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		const db = {
			prepare: () => {
				throw new TypeError("no database");
			},
		} as unknown as D1Database;
		const ctx = createExecutionContext();
		const res = await handleEventRequest(
			new Request(`${SITE}/api/event`, {
				method: "POST",
				headers: {
					Origin: SITE,
					"Content-Type": "application/json",
					"user-agent": BROWSER_UA,
				},
				body: JSON.stringify({ name: "book_click" }),
			}),
			{ ...env, DB: db },
			ctx,
		);
		await waitOnExecutionContext(ctx);
		expect(res.status).toBe(204);
		expect(log).toHaveBeenCalledWith(
			JSON.stringify({ event: "conversion_event_error", name: "TypeError" }),
		);
		log.mockRestore();
	});

	it("shares the daily visitor write cap with page views", async () => {
		const now = new Date("2026-11-06T12:00:00Z");
		await env.DB.prepare(
			"INSERT INTO page_views (day, path, source, n) VALUES (?, '/', 'direct', ?)",
		)
			.bind("2026-11-06", VISITOR_WRITES.pageViewsPerDayMax)
			.run();
		expect(await recordEvent(env.DB, "book_click", "", "", now)).toBe(false);
		expect(await recordPageView(env.DB, "/", "direct", now)).toBe(false);
	});
});

describe("lead utm storage", () => {
	it("stores sanitised utm on leads and counts lead_ok", async () => {
		const res = await fetchWorker(`${SITE}/api/lead`, {
			method: "POST",
			headers: {
				Origin: SITE,
				"Content-Type": "application/json",
				"cf-connecting-ip": "203.0.113.2",
			},
			body: JSON.stringify({
				need: "hire",
				contact: "a@b.co",
				utm_source: "NewsLetter",
				utm_campaign: "q1-2026",
			}),
		});
		expect(res.status).toBe(201);
		const lead = await env.DB.prepare(
			"SELECT utm_source, utm_campaign FROM leads LIMIT 1",
		).first<{ utm_source: string; utm_campaign: string }>();
		expect(lead).toEqual({
			utm_source: "newsletter",
			utm_campaign: "q1-2026",
		});
		const ev = await env.DB.prepare(
			"SELECT name, utm_source, utm_campaign, n FROM events WHERE name = 'lead_ok'",
		).first<{
			name: string;
			utm_source: string;
			utm_campaign: string;
			n: number;
		}>();
		expect(ev).toMatchObject({
			name: "lead_ok",
			utm_source: "newsletter",
			utm_campaign: "q1-2026",
			n: 1,
		});
	});

	it("parses utm in parseLead", () => {
		const p = parseLead({
			need: "x",
			contact: "a@b.co",
			utm_source: "x",
			utm_campaign: "y",
		});
		expect(p.ok && p.lead).toMatchObject({
			utm_source: "x",
			utm_campaign: "y",
		});
	});
});
