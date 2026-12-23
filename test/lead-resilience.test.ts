import {
	applyD1Migrations,
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { Env } from "../src/contract.ts";
import worker from "../src/index.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";
import { network } from "./network.ts";

const SITE = "https://pagerpete.com";
const TOKEN = "fake-token-000";
const TELEGRAM = `https://api.telegram.org/bot${TOKEN}/sendMessage`;
const CONTACT = "nobody@example.invalid";
const NEED = "FAKE-NEED-TEXT";
const IP = "203.0.113.201";

const fakeEnv = (over: Record<string, unknown> = {}): Env =>
	({
		DB: env.DB,
		ASSETS: (env as unknown as Env).ASSETS,
		TELEGRAM_BOT_TOKEN: TOKEN,
		TELEGRAM_CHAT_ID: "fake-chat-000",
		...over,
	}) as unknown as Env;

/** D1 that rejects any statement whose SQL matches. */
function failingDb(match: RegExp): D1Database {
	return {
		prepare(sql: string) {
			if (match.test(sql)) throw new Error("D1_ERROR: storage unavailable");
			return env.DB.prepare(sql);
		},
	} as unknown as D1Database;
}

let pings: string[] = [];
let logs: string[] = [];

async function send(body: BodyInit, e: Env = fakeEnv()) {
	const ctx = createExecutionContext();
	const res = await worker.fetch(
		new Request(`${SITE}/api/lead`, {
			method: "POST",
			headers: {
				Origin: SITE,
				"Content-Type": "application/json",
				"cf-connecting-ip": IP,
			},
			body,
			duplex: "half",
		} as RequestInit),
		e,
		ctx,
	);
	await waitOnExecutionContext(ctx);
	return { status: res.status, text: await res.text() };
}

const lead = (fields: Record<string, string> = {}, e?: Env) =>
	send(JSON.stringify({ need: NEED, contact: CONTACT, ...fields }), e);

const count = (table = "leads") =>
	env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n");

beforeAll(async () => {
	await applyD1Migrations(env.DB, [
		{ name: "init", queries: INIT_MIGRATION_QUERIES },
	]);
});

beforeEach(async () => {
	await env.DB.exec(
		"DELETE FROM leads; DELETE FROM events; DELETE FROM lead_blocks;",
	);
	pings = [];
	logs = [];
	vi.spyOn(console, "error").mockImplementation((line: unknown) => {
		logs.push(String(line));
	});
	network.use(
		http.post(TELEGRAM, async ({ request }) => {
			pings.push(((await request.json()) as { text: string }).text);
			return HttpResponse.json({ ok: true });
		}),
	);
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("mistyped contacts", () => {
	it("never block the corrected message", async () => {
		for (let i = 0; i < 3; i++) await lead({ contact: `typo${i}` });
		expect((await lead()).status).toBe(201);
	});

	it("are still limited when they flood", async () => {
		for (let i = 0; i < 3; i++) await lead({ contact: `typo${i}` });
		expect((await lead({ contact: "typo3" })).status).toBe(429);
		expect(await count()).toBe(3);
	});

	it("do not count as lead_ok", async () => {
		await lead({ contact: "typo" });
		expect(await count()).toBe(1);
		expect(await count("events")).toBe(0);
	});

	it("are still asked to fix the contact when D1 is down", async () => {
		const res = await lead(
			{ contact: "typo" },
			fakeEnv({ DB: failingDb(/./) }),
		);
		expect(res).toEqual({ status: 400, text: '{"error":"contact"}' });
	});
});

describe("D1 failure", () => {
	it.each([
		["the insert", /INTO leads/],
		["the rate-limit query", /FROM leads WHERE ip_hash/],
		["everything", /./],
	])("still delivers the message when %s fails", async (_n, match) => {
		const res = await lead({}, fakeEnv({ DB: failingDb(match) }));
		expect(res.status).toBe(201);
		expect(pings).toHaveLength(1);
		expect(pings[0]).toContain(NEED);
		expect(logs.join("\n")).not.toContain(CONTACT);
	});

	it.each([
		["Telegram refuses", () => new HttpResponse(null, { status: 500 }), {}],
		["Telegram is unreachable", () => HttpResponse.error(), {}],
		["Telegram is not set up", null, { TELEGRAM_BOT_TOKEN: "" }],
	])("answers 503 when %s too", async (_n, reply, over) => {
		if (reply) network.use(http.post(TELEGRAM, reply));
		const res = await lead(
			{},
			fakeEnv({ DB: failingDb(/INTO leads/), ...over }),
		);
		expect(res).toEqual({ status: 503, text: '{"error":"unavailable"}' });
		expect(logs.join("\n")).toContain('"event":"lead_store_error"');
		expect(logs.join("\n")).not.toContain(CONTACT);
	});
});

describe("telegram text", () => {
	const forged = "A\r\nReply to: fake\u2028B\u0000C\u202eD";

	it("keeps every field on its own line and the message, last, as written", async () => {
		await lead({ tz: forged, need: "First line\nSecond line" });
		expect(pings[0]).toContain("Time zone: A Reply to: fake B C D ·");
		expect(pings[0]?.split("\n").slice(4)).toEqual([
			"",
			"First line",
			"Second line",
		]);
	});

	it("does the same for an unreachable contact", async () => {
		await lead({ contact: forged });
		expect(pings[0]?.split("\n")).toHaveLength(5);
	});

	it("does the same in the rate-limit note", async () => {
		for (let i = 0; i < 3; i++) await lead();
		await lead({ need: forged, contact: CONTACT });
		expect(pings.at(-1)?.split("\n")).toHaveLength(5);
	});
});

describe("body without Content-Length", () => {
	it("stops reading once past the limit", async () => {
		let pulled = 0;
		const body = new ReadableStream<Uint8Array>(
			{
				pull(controller) {
					if (pulled === 100) return controller.close();
					pulled++;
					controller.enqueue(new Uint8Array(1024).fill(120));
				},
			},
			{ highWaterMark: 0 },
		);
		const res = await send(body);
		expect(res.status).toBe(413);
		expect(pulled).toBeLessThan(20);
	});
});
