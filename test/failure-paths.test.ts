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
import { setLeadBlocklistForTests } from "../src/api/lead-guard.ts";
import { probeAll } from "../src/collectors/rpc.ts";
import type { Env } from "../src/contract.ts";
import worker from "../src/index.ts";
import { runProbeJob } from "../src/jobs/probe.ts";
import { runJob } from "../src/jobs/run.ts";
import { notifyTelegram } from "../src/telegram.ts";
import type { RpcEndpointConfig } from "../src/upstreams.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";
import { network } from "./network.ts";

const SITE = "https://pagerpete.com";
/** Obviously fake; the tests assert none of these reach a response or a log. */
const TOKEN = "fake-token-000";
const CHAT = "fake-chat-000";
const CONTACT = "nobody@example.invalid";
const NEED = "FAKE-NEED-TEXT";
const IP = "203.0.113.200";
const PRIVATE = [TOKEN, CHAT, CONTACT, NEED, IP];
const TELEGRAM = `https://api.telegram.org/bot${TOKEN}/sendMessage`;

const fakeEnv = (over: Record<string, unknown> = {}): Env =>
	({
		DB: env.DB,
		ASSETS: (env as unknown as Env).ASSETS,
		TELEGRAM_BOT_TOKEN: TOKEN,
		TELEGRAM_CHAT_ID: CHAT,
		...over,
	}) as unknown as Env;

/** D1 that rejects any statement whose SQL matches. */
function failingDb(match: RegExp): D1Database {
	return {
		prepare(sql: string) {
			if (match.test(sql)) throw new Error("D1_ERROR: storage unavailable");
			return env.DB.prepare(sql);
		},
		batch: (stmts: D1PreparedStatement[]) => env.DB.batch(stmts),
	} as unknown as D1Database;
}

async function send(request: Request, e: Env = fakeEnv()) {
	const ctx = createExecutionContext();
	const res = await worker.fetch(request, e, ctx);
	await waitOnExecutionContext(ctx);
	return { status: res.status, headers: res.headers, text: await res.text() };
}

function post(path: string, body: unknown, ip = IP): Request {
	return new Request(`${SITE}${path}`, {
		method: "POST",
		headers: {
			Origin: SITE,
			"Content-Type": "application/json",
			"User-Agent": "Mozilla/5.0 Safari/605.1.15",
			"cf-connecting-ip": ip,
		},
		body: JSON.stringify(body),
	});
}

const lead = (e?: Env, contact = CONTACT, need = NEED) =>
	send(post("/api/lead", { need, contact }), e);

const count = () =>
	env.DB.prepare("SELECT COUNT(*) AS n FROM leads").first("n");

let logs: string[] = [];

function expectNothingPrivate(...extra: string[]) {
	const seen = [...logs, ...extra].join("\n");
	for (const secret of PRIVATE) expect(seen).not.toContain(secret);
}

beforeAll(async () => {
	await applyD1Migrations(env.DB, [
		{ name: "init", queries: INIT_MIGRATION_QUERIES },
	]);
});

beforeEach(async () => {
	await env.DB.exec(
		"DELETE FROM leads; DELETE FROM events; DELETE FROM lead_blocks; DELETE FROM snapshots;",
	);
	setLeadBlocklistForTests(null);
	logs = [];
	for (const method of ["log", "error", "warn"] as const) {
		vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
			logs.push(args.map(String).join(" "));
		});
	}
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("telegram failures", () => {
	it("does nothing when either binding is missing", async () => {
		const spy = vi.spyOn(globalThis, "fetch");
		await notifyTelegram(fakeEnv({ TELEGRAM_BOT_TOKEN: "" }), "x");
		await notifyTelegram(fakeEnv({ TELEGRAM_CHAT_ID: undefined }), "x");
		expect(spy).not.toHaveBeenCalled();
	});

	it.each([429, 500])("logs only the status on HTTP %i", async (status) => {
		network.use(
			http.post(TELEGRAM, () => new HttpResponse(CONTACT, { status })),
		);
		const res = await lead();
		expect(res.status).toBe(201);
		expect(await count()).toBe(1);
		expect(logs).toContain(
			JSON.stringify({ event: "lead_notify_error", status }),
		);
		expectNothingPrivate(res.text);
	});

	it.each([
		["valid", CONTACT, 201],
		["unreachable", "not-reachable", 400],
	])(
		"keeps the %s lead when the ping times out",
		async (_n, contact, status) => {
			vi.stubGlobal("fetch", async () => {
				throw new DOMException(`timed out: ${TELEGRAM}`, "TimeoutError");
			});
			const res = await lead(fakeEnv(), contact);
			expect(res.status).toBe(status);
			expect(await count()).toBe(1);
			expect(logs).toContain(
				JSON.stringify({ event: "lead_notify_error", name: "TimeoutError" }),
			);
			expectNothingPrivate(res.text);
		},
	);

	it("still answers a blocked sender when the note cannot be sent", async () => {
		setLeadBlocklistForTests({ ips: [IP], countries: [] });
		vi.stubGlobal("fetch", async () => {
			throw new TypeError(TELEGRAM);
		});
		const res = await lead();
		expect(res.status).toBe(201);
		expect(await count()).toBe(0);
		expect(logs).toContain(
			JSON.stringify({ event: "lead_block_notify_error", name: "TypeError" }),
		);
		expectNothingPrivate(res.text);
	});
});

describe("unreachable contact guard rails", () => {
	beforeEach(() => {
		network.use(http.post(TELEGRAM, () => HttpResponse.json({ ok: true })));
	});

	it("drops a blocklisted sender without saying so", async () => {
		setLeadBlocklistForTests({ ips: [IP], countries: [] });
		const res = await lead(fakeEnv(), "not-reachable");
		expect(res.status).toBe(201);
		expect(await count()).toBe(0);
	});

	it("rate-limits the fourth attempt in ten minutes", async () => {
		for (let i = 0; i < 3; i++) await lead(fakeEnv(), "bad", `n${i}`);
		const res = await lead(fakeEnv(), "bad", "n3");
		expect(res.status).toBe(429);
		expect(res.headers.get("Retry-After")).toBe("600");
		expect(await count()).toBe(3);
	});

	it("counts the body limit in bytes, not characters", async () => {
		const res = await lead(fakeEnv(), CONTACT, "€".repeat(3000));
		expect(res.status).toBe(413);
	});
});

describe("storage and binding failures", () => {
	it.each([
		["D1 rejects the insert", { DB: failingDb(/INTO leads/) }],
		["the DB binding is missing", { DB: undefined }],
	])("answers a generic 503 when %s and nobody is told", async (_n, over) => {
		const res = await lead(fakeEnv({ ...over, TELEGRAM_BOT_TOKEN: "" }));
		expect(res.status).toBe(503);
		expect(res.text).toBe('{"error":"unavailable"}');
		expectNothingPrivate(res.text);
	});

	it("still accepts the lead when the conversion count fails", async () => {
		const res = await lead(
			fakeEnv({ DB: failingDb(/INTO events/), TELEGRAM_BOT_TOKEN: "" }),
		);
		expect(res.status).toBe(201);
		expect(await count()).toBe(1);
		expect(logs).toContain(
			JSON.stringify({ event: "lead_ok_event_error", name: "Error" }),
		);
		expectNothingPrivate(res.text);
	});

	it("never fails a click beacon on a storage error", async () => {
		const res = await send(
			post("/api/event", { name: "book_click" }),
			fakeEnv({ DB: failingDb(/INTO events/) }),
		);
		expect(res.status).toBe(204);
		expect(logs).toContain(
			JSON.stringify({ event: "conversion_event_error", name: "Error" }),
		);
		expectNothingPrivate();
	});

	it.each(["/api/health", "/api/live"])(
		"hides D1 errors on %s",
		async (path) => {
			await caches.default.delete(new Request(`${SITE}${path}`));
			const res = await send(
				new Request(`${SITE}${path}`),
				fakeEnv({ DB: failingDb(/./) }),
			);
			expect(res.status).toBe(500);
			expect(res.text).toBe('{"error":"internal"}');
			expect(logs.join("\n")).not.toContain("storage unavailable");
		},
	);

	it("answers plain text when the assets binding is missing", async () => {
		const res = await send(
			new Request(`${SITE}/`),
			fakeEnv({ ASSETS: undefined }),
		);
		expect(res.status).toBe(500);
		expect(res.text).toBe("Internal error");
	});

	it("logs the job failure even when D1 cannot record it", async () => {
		await runJob("daily", failingDb(/./), async () => {
			throw new Error("boom");
		});
		expect(logs.join("\n")).toContain('"event":"job_failed"');
		expect(logs.join("\n")).toContain('"event":"job_meta_failed"');
	});
});

describe("bad upstream replies", () => {
	const endpoint = {
		id: "fake",
		name: "Fake",
		url: "https://rpc.example.invalid/",
	} as RpcEndpointConfig;

	const reply = (block: () => Response) =>
		vi.stubGlobal("fetch", async (_url: string, init: RequestInit) =>
			String(init.body).includes("eth_chainId")
				? Response.json({ result: "0x1" })
				: block(),
		);

	it.each([
		["a non-hex block", () => Response.json({ result: "latest" })],
		["a zero block", () => Response.json({ result: "0x0" })],
		["a numeric block", () => Response.json({ result: 100 })],
		["no result", () => Response.json({})],
		["invalid JSON", () => new Response("<html>")],
		["a JSON null", () => new Response("null")],
		["an rpc error without text", () => Response.json({ error: {} })],
		["HTTP 429", () => new Response("", { status: 429 })],
	])("does not count %s as a measurement", async (_n, block) => {
		reply(block);
		const result = (await probeAll([endpoint])).get("fake");
		expect(result?.ok).toBe(false);
		expect(result?.latencyMs).toBe(-1);
		expect(result?.err).toBeTruthy();
	});

	it.each(["{not json", "{}", "null"])(
		"overwrites a damaged live snapshot (%s)",
		async (stored) => {
			await env.DB.prepare(
				"INSERT INTO snapshots (key, json, generated_at) VALUES ('live', ?1, ?2)",
			)
				.bind(stored, "2026-11-01T00:00:00.000Z")
				.run();
			vi.stubGlobal("fetch", async () => Response.json({ result: "0x1" }));
			const out = await runProbeJob(env.DB, new Request(`${SITE}/`));
			expect(out.ok).toBe(true);
			const row = await env.DB.prepare(
				"SELECT json FROM snapshots WHERE key = 'live'",
			).first<{ json: string }>();
			expect(JSON.parse(row?.json ?? "{}").services.length).toBeGreaterThan(0);
		},
	);
});
