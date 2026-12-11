import {
	applyD1Migrations,
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	blockReason,
	ipHash,
	LEAD_RATE,
	noteBlocked,
	parseLeadBlocklist,
	rateKey,
	setLeadBlocklistForTests,
} from "../src/api/lead-guard.ts";
import worker from "../src/index.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";
import { network } from "./network.ts";

const SITE = "https://pagerpete.com";

async function fetchWorker(
	url: string,
	init: RequestInit = {},
): Promise<Response> {
	const ctx = createExecutionContext();
	const req = new Request(url, init);
	const cf = (init as { cf?: { country?: string } }).cf;
	if (cf) Object.defineProperty(req, "cf", { value: cf, enumerable: true });
	const res = await worker.fetch(req, env, ctx);
	await waitOnExecutionContext(ctx);
	return res;
}

function postLead(
	body: unknown,
	headers: Record<string, string> = {},
	cf?: { country?: string },
): Promise<Response> {
	return fetchWorker(`${SITE}/api/lead`, {
		method: "POST",
		headers: {
			Origin: SITE,
			"Content-Type": "application/json",
			...headers,
		},
		body: typeof body === "string" ? body : JSON.stringify(body),
		cf,
	} as RequestInit & { cf?: { country?: string } });
}

beforeAll(async () => {
	await applyD1Migrations(env.DB, [
		{ name: "init", queries: INIT_MIGRATION_QUERIES },
	]);
});

beforeEach(async () => {
	await env.DB.exec(
		"DELETE FROM leads; DELETE FROM page_views; DELETE FROM lead_blocks;",
	);
	env.TELEGRAM_BOT_TOKEN = "";
	env.TELEGRAM_CHAT_ID = "";
	setLeadBlocklistForTests(null);
});

describe("lead blocklist shape", () => {
	it("accepts empty lists", () => {
		expect(parseLeadBlocklist({ ips: [], countries: [] })).toEqual({
			ips: [],
			countries: [],
		});
	});

	it("rejects malformed fixtures", () => {
		expect(() => parseLeadBlocklist({ ips: "nope", countries: [] })).toThrow(
			/arrays/,
		);
		expect(() =>
			parseLeadBlocklist({ ips: ["999.1.1.1"], countries: [] }),
		).toThrow(/bad ip/);
		expect(() => parseLeadBlocklist({ ips: [], countries: ["us"] })).toThrow(
			/bad country/,
		);
	});

	it("matches exact IP and IPv4 CIDR", () => {
		const list = {
			ips: ["203.0.113.7", "198.51.100.0/24"],
			countries: ["XX"],
		};
		expect(blockReason("203.0.113.7", "US", list)).toBe("blocklist-ip");
		expect(blockReason("198.51.100.42", "US", list)).toBe("blocklist-ip");
		expect(blockReason("198.51.101.42", "US", list)).toBe(null);
		expect(blockReason("8.8.8.8", "XX", list)).toBe("blocklist-country");
	});
});

describe("lead per-IP limits and blocklist", () => {
	it(`allows ${LEAD_RATE.perIp10Min} then 429 with one Telegram note`, async () => {
		const notes: string[] = [];
		env.TELEGRAM_BOT_TOKEN = "tok";
		env.TELEGRAM_CHAT_ID = "1";
		network.use(
			http.post(
				"https://api.telegram.org/bottok/sendMessage",
				async ({ request }) => {
					const body = (await request.json()) as { text: string };
					notes.push(body.text);
					return HttpResponse.json({ ok: true });
				},
			),
		);
		const ip = "203.0.113.10";
		for (let i = 0; i < LEAD_RATE.perIp10Min; i++) {
			const res = await postLead(
				{ need: `n${i}`, contact: "a@b.co" },
				{ "cf-connecting-ip": ip },
			);
			expect(res.status).toBe(201);
		}
		const fourth = await postLead(
			{ need: "n3", contact: "a@b.co" },
			{ "cf-connecting-ip": ip },
		);
		expect(fourth.status).toBe(429);
		expect(await fourth.json()).toEqual({ error: "busy" });
		expect(fourth.headers.get("Retry-After")).toBe("600");
		const limitedNotes = notes.filter((t) => /rate-limited/.test(t));
		expect(limitedNotes).toHaveLength(1);
		expect(limitedNotes[0]).toMatch(/rate-limited \(4th in 10 min\)/);

		const fifth = await postLead(
			{ need: "n4", contact: "a@b.co" },
			{ "cf-connecting-ip": ip },
		);
		expect(fifth.status).toBe(429);
		expect(notes.filter((t) => /rate-limited/.test(t))).toHaveLength(1);
	});

	it("rate-limits the 11th lead in 24h", async () => {
		const ip = "203.0.113.11";
		const hash = await ipHash(rateKey(ip));
		const now = Date.now();
		for (let i = 0; i < LEAD_RATE.perIpDay; i++) {
			const created = new Date(
				now - (LEAD_RATE.perIpDay - i) * 60 * 60 * 1000,
			).toISOString();
			await env.DB.prepare(
				`INSERT INTO leads (created_at, contact, need, tz, source, country, ip_hash)
				 VALUES (?1, ?2, ?3, '', 'direct', '', ?4)`,
			)
				.bind(created, "a@b.co", `old-${i}`, hash)
				.run();
		}
		const res = await postLead(
			{ need: "fresh", contact: "a@b.co" },
			{ "cf-connecting-ip": ip },
		);
		expect(res.status).toBe(429);
		expect(res.headers.get("Retry-After")).toBe("3600");
	});

	it("silently drops a blocklisted IP (incl. CIDR) with one note and no leads row", async () => {
		const notes: string[] = [];
		env.TELEGRAM_BOT_TOKEN = "tok";
		env.TELEGRAM_CHAT_ID = "1";
		network.use(
			http.post(
				"https://api.telegram.org/bottok/sendMessage",
				async ({ request }) => {
					const body = (await request.json()) as { text: string };
					notes.push(body.text);
					return HttpResponse.json({ ok: true });
				},
			),
		);
		setLeadBlocklistForTests({
			ips: ["198.51.100.0/24"],
			countries: [],
		});
		const blocked = await postLead(
			{ need: "help me", contact: "spam@b.co" },
			{ "cf-connecting-ip": "198.51.100.42" },
		);
		expect(blocked.status).toBe(201);
		const outside = await postLead(
			{ need: "ok", contact: "ok@b.co" },
			{ "cf-connecting-ip": "198.51.101.42" },
		);
		expect(outside.status).toBe(201);
		const leads = await env.DB.prepare(
			"SELECT contact FROM leads ORDER BY id",
		).all<{ contact: string }>();
		expect(leads.results?.map((r) => r.contact)).toEqual(["ok@b.co"]);
		const blocks = await env.DB.prepare(
			"SELECT n, reason FROM lead_blocks",
		).all<{ n: number; reason: string }>();
		expect(blocks.results).toHaveLength(1);
		expect(blocks.results?.[0]).toMatchObject({ n: 1, reason: "blocklist-ip" });
		const blockNotes = notes.filter((t) => /blocklist: IP/.test(t));
		expect(blockNotes).toHaveLength(1);

		const again = await postLead(
			{ need: "again", contact: "spam@b.co" },
			{ "cf-connecting-ip": "198.51.100.42" },
		);
		expect(again.status).toBe(201);
		expect(notes.filter((t) => /blocklist: IP/.test(t))).toHaveLength(1);
	});

	it("silently drops a blocklisted country", async () => {
		const notes: string[] = [];
		env.TELEGRAM_BOT_TOKEN = "tok";
		env.TELEGRAM_CHAT_ID = "1";
		network.use(
			http.post(
				"https://api.telegram.org/bottok/sendMessage",
				async ({ request }) => {
					const body = (await request.json()) as { text: string };
					notes.push(body.text);
					return HttpResponse.json({ ok: true });
				},
			),
		);
		setLeadBlocklistForTests({ ips: [], countries: ["XX"] });
		const blocked = await postLead(
			{ need: "from xx", contact: "x@b.co" },
			{ "cf-connecting-ip": "203.0.113.9" },
			{ country: "XX" },
		);
		expect(blocked.status).toBe(201);
		const ok = await postLead(
			{ need: "from us", contact: "u@b.co" },
			{ "cf-connecting-ip": "203.0.113.8" },
			{ country: "US" },
		);
		expect(ok.status).toBe(201);
		const leads = await env.DB.prepare("SELECT contact FROM leads").all<{
			contact: string;
		}>();
		expect(leads.results?.map((r) => r.contact)).toEqual(["u@b.co"]);
		expect(notes.filter((t) => /blocklist: country XX/.test(t))).toHaveLength(
			1,
		);
	});

	it("stores ip_hash as 16 hex chars and never the raw IP", async () => {
		const ip = "198.51.100.9";
		const res = await postLead(
			{ need: "hash me", contact: "a@b.co" },
			{ "cf-connecting-ip": ip },
		);
		expect(res.status).toBe(201);
		const row = await env.DB.prepare(
			"SELECT ip_hash, contact, need FROM leads LIMIT 1",
		).first<{ ip_hash: string; contact: string; need: string }>();
		expect(row?.ip_hash).toMatch(/^[a-f0-9]{16}$/);
		expect(row?.ip_hash).toBe(await ipHash(rateKey(ip)));
		const dump = JSON.stringify(
			await env.DB.prepare("SELECT * FROM leads").all(),
		);
		expect(dump).not.toContain(ip);
	});

	it("honeypot still returns 201 with nothing stored", async () => {
		const res = await postLead({
			need: "x",
			contact: "a@b.co",
			website: "http://spam.example",
		});
		expect(res.status).toBe(201);
		const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads").first<{
			n: number;
		}>();
		expect(Number(row?.n)).toBe(0);
	});

	it("does not rate-limit loopback or missing CF-Connecting-IP (local wrangler)", async () => {
		const cases: Record<string, string>[] = [
			{},
			{ "cf-connecting-ip": "127.0.0.1" },
		];
		for (const headers of cases) {
			for (let i = 0; i < LEAD_RATE.perIp10Min + 2; i++) {
				const res = await postLead(
					{ need: `local ${i}`, contact: `l${i}@b.co` },
					headers,
				);
				expect(res.status, `headers=${JSON.stringify(headers)} i=${i}`).toBe(
					201,
				);
			}
		}
	});

	it("collapses IPv6 rate keys to /64", () => {
		expect(rateKey("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
		expect(rateKey("2001:0db8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2::/64");
		expect(rateKey("203.0.113.7")).toBe("203.0.113.7");
		expect(() => rateKey("::ffff:203.0.113.7")).not.toThrow();
	});

	it("rate-limits two IPv6 addresses in the same /64 together", async () => {
		const a = "2001:db8:1:2:aaaa::1";
		const b = "2001:db8:1:2:bbbb::2";
		const other = "2001:db8:1:3::1";
		for (const ip of [a, b, a]) {
			const res = await postLead(
				{ need: `same64 ${ip}`, contact: "a@b.co" },
				{ "cf-connecting-ip": ip },
			);
			expect(res.status).toBe(201);
		}
		const fourth = await postLead(
			{ need: "fourth", contact: "a@b.co" },
			{ "cf-connecting-ip": b },
		);
		expect(fourth.status).toBe(429);
		const otherRes = await postLead(
			{ need: "other64", contact: "a@b.co" },
			{ "cf-connecting-ip": other },
		);
		expect(otherRes.status).toBe(201);
	});

	it("accepts IPv6 /64 blocklist entries and rejects /48", () => {
		expect(
			parseLeadBlocklist({ ips: ["2001:db8:1:2::/64"], countries: [] }).ips,
		).toEqual(["2001:db8:1:2::/64"]);
		expect(() =>
			parseLeadBlocklist({ ips: ["2001:db8::/48"], countries: [] }),
		).toThrow(/bad ip/);
		const list = { ips: ["2001:db8:1:2::/64"], countries: [] };
		expect(blockReason("2001:db8:1:2:abcd::1", "US", list)).toBe(
			"blocklist-ip",
		);
		expect(blockReason("2001:db8:1:3::1", "US", list)).toBe(null);
	});

	it("caps lead_blocks.n at 100 with one Telegram note", async () => {
		const notes: string[] = [];
		env.TELEGRAM_BOT_TOKEN = "tok";
		env.TELEGRAM_CHAT_ID = "1";
		network.use(
			http.post(
				"https://api.telegram.org/bottok/sendMessage",
				async ({ request }) => {
					const body = (await request.json()) as { text: string };
					notes.push(body.text);
					return HttpResponse.json({ ok: true });
				},
			),
		);
		const ip = "203.0.113.99";
		const hash = await ipHash(rateKey(ip));
		const ctx = createExecutionContext();
		for (let i = 0; i < 150; i++) {
			await noteBlocked(env.DB, env, ctx, {
				hash,
				ip,
				country: "US",
				reason: "blocklist-ip",
				lead: { contact: "spam@b.co", need: "spam" },
			});
		}
		await waitOnExecutionContext(ctx);
		const row = await env.DB.prepare(
			"SELECT n FROM lead_blocks WHERE ip_hash = ?1",
		)
			.bind(hash)
			.first<{ n: number }>();
		expect(row?.n).toBe(100);
		expect(notes.filter((t) => /blocklist: IP/.test(t))).toHaveLength(1);
	});
});
