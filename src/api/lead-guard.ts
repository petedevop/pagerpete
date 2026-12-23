/**
 * Per-IP lead rate limits + editable blocklist (config/lead-blocklist.json).
 * Hashes are salted SHA-256 prefixes — raw IPs never land in D1.
 */
import blocklistJson from "../../config/lead-blocklist.json" with {
	type: "json",
};
import type { Env } from "../contract.ts";
import { notifyTelegram, oneLine } from "../telegram.ts";

export const LEAD_RATE = { perIp10Min: 3, perIpDay: 10 } as const;

/** Marks stored attempts whose contact could not be replied to. */
export const UNREACHABLE_CONTACT_TAG = "unreachable-contact";

export type LeadBlockReason =
	| "blocklist-ip"
	| "blocklist-country"
	| "rate-10min"
	| "rate-day";

export type LeadBlocklist = {
	ips: string[];
	countries: string[];
};

/** Validate blocklist shape (unit tests feed fixtures here). */
export function parseLeadBlocklist(raw: unknown): LeadBlocklist {
	if (!raw || typeof raw !== "object") {
		throw new Error("lead-blocklist: root must be an object");
	}
	const o = raw as Record<string, unknown>;
	if (!Array.isArray(o.ips) || !Array.isArray(o.countries)) {
		throw new Error("lead-blocklist: ips and countries must be arrays");
	}
	const ips: string[] = [];
	for (const v of o.ips) {
		if (typeof v !== "string" || !isValidIpOrCidr(v)) {
			throw new Error(`lead-blocklist: bad ip entry ${String(v)}`);
		}
		ips.push(v);
	}
	const countries: string[] = [];
	for (const v of o.countries) {
		if (typeof v !== "string" || !/^[A-Z]{2}$/.test(v)) {
			throw new Error(`lead-blocklist: bad country ${String(v)}`);
		}
		countries.push(v);
	}
	return { ips, countries };
}

const leadBlocklist = parseLeadBlocklist(blocklistJson);

/** Test-only override; null restores the bundled file. */
let blocklistOverride: LeadBlocklist | null = null;

export function setLeadBlocklistForTests(list: LeadBlocklist | null): void {
	blocklistOverride = list;
}

function activeBlocklist(): LeadBlocklist {
	return blocklistOverride ?? leadBlocklist;
}

export function clientIp(request: Request): string {
	const ip = request.headers.get("cf-connecting-ip")?.trim() ?? "";
	return ip || "unknown";
}

/** First 64 bits of an IPv6 address ("2001:db8:1:2"), or null if not plain IPv6. */
function ipv6Prefix64(ip: string): string | null {
	const addr = (ip.split("%")[0] ?? "").toLowerCase();
	if (!isIpv6(addr)) return null;
	const halves = addr.split("::");
	if (halves.length > 2) return null;
	const head = halves[0] ? halves[0].split(":") : [];
	const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
	const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
	if (fill < 0) return null;
	const parts = [...head, ...Array(fill).fill("0"), ...tail];
	if (parts.length !== 8) return null;
	return parts
		.slice(0, 4)
		.map((p) => p.replace(/^0+(?=.)/, "") || "0")
		.join(":");
}

/** Rate-limit / hash key: IPv4 as-is, IPv6 collapsed to its /64. */
export function rateKey(ip: string): string {
	const p = ipv6Prefix64(ip);
	return p ? `${p}::/64` : ip;
}

export async function ipHash(ip: string): Promise<string> {
	const data = new TextEncoder().encode(`pagerpete-lead-v1:${ip}`);
	const digest = await crypto.subtle.digest("SHA-256", data);
	return [...new Uint8Array(digest)]
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("")
		.slice(0, 16);
}

export function blockReason(
	ip: string,
	country: string,
	list: LeadBlocklist = activeBlocklist(),
): "blocklist-ip" | "blocklist-country" | null {
	if (list.ips.some((entry) => ipMatches(entry, ip))) return "blocklist-ip";
	const cc = country.trim().toUpperCase();
	if (cc && list.countries.includes(cc)) return "blocklist-country";
	return null;
}

/** Local wrangler / Playwright share one loopback IP; production CF never sends these. */
function isLocalDevIp(ip: string): boolean {
	return ip === "unknown" || ip === "127.0.0.1" || ip === "::1";
}

export async function rateLimited(
	db: D1Database,
	hash: string,
	now: Date = new Date(),
	/** When CF-Connecting-IP is missing or loopback (local wrangler / unit tests). */
	ip = "",
	/** Each kind has its own count, so typos never use up a real message's. */
	unreachable = false,
): Promise<"rate-10min" | "rate-day" | null> {
	// Shared local bucket would brick the tour and Mac form; production always has a real CF IP.
	if (isLocalDevIp(ip)) return null;
	const t10 = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
	const tDay = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
	const row = await db
		.prepare(
			`SELECT
			  SUM(CASE WHEN created_at >= ?2 THEN 1 ELSE 0 END) AS n10,
			  SUM(CASE WHEN created_at >= ?3 THEN 1 ELSE 0 END) AS nDay
			 FROM leads WHERE ip_hash = ?1 AND (instr(source, ?4) > 0) = ?5`,
		)
		.bind(hash, t10, tDay, UNREACHABLE_CONTACT_TAG, unreachable ? 1 : 0)
		.first<{ n10: number | null; nDay: number | null }>();
	const n10 = Number(row?.n10 ?? 0);
	const nDay = Number(row?.nDay ?? 0);
	if (n10 >= LEAD_RATE.perIp10Min) return "rate-10min";
	if (nDay >= LEAD_RATE.perIpDay) return "rate-day";
	return null;
}

export async function noteBlocked(
	db: D1Database,
	env: Env,
	ctx: ExecutionContext,
	args: {
		hash: string;
		ip: string;
		country: string;
		reason: LeadBlockReason;
		lead: { contact: string; need: string };
		now?: Date;
	},
): Promise<void> {
	const now = args.now ?? new Date();
	const day = now.toISOString().slice(0, 10);
	const row = await db
		.prepare(
			`INSERT INTO lead_blocks (day, ip_hash, reason, n) VALUES (?1, ?2, ?3, 1)
			 ON CONFLICT (day, ip_hash) DO UPDATE SET n = n + 1 WHERE lead_blocks.n < 100
			 RETURNING n`,
		)
		.bind(day, args.hash, args.reason)
		.first<{ n: number }>();
	if (row?.n !== 1) return;

	const headline =
		args.reason === "blocklist-ip"
			? "🚫 Lead blocked (blocklist: IP)"
			: args.reason === "blocklist-country"
				? `🚫 Lead blocked (blocklist: country ${args.country || "??"})`
				: args.reason === "rate-10min"
					? "⏳ Lead rate-limited (4th in 10 min)"
					: "⏳ Lead rate-limited (11th today)";
	const contact = oneLine(args.lead.contact.slice(0, 80));
	const need = oneLine(args.lead.need.slice(0, 200));
	const text = [
		headline,
		`IP: ${args.ip} · Country: ${args.country || "-"}`,
		`Reply to: ${contact || "-"}`,
		need || "-",
		"Add the IP to config/lead-blocklist.json to block it for good.",
	].join("\n");
	ctx.waitUntil(
		notifyTelegram(env, text).catch((err) => {
			console.error(
				JSON.stringify({
					event: "lead_block_notify_error",
					name: err instanceof Error ? err.name : "Error",
				}),
			);
		}),
	);
}

function isValidIpOrCidr(v: string): boolean {
	if (v.includes("/")) {
		const [base, bits] = v.split("/");
		const n = Number(bits);
		if (base && bits === "64" && ipv6Prefix64(base)) return true;
		return Boolean(
			base && isIpv4(base) && Number.isInteger(n) && n >= 0 && n <= 32,
		);
	}
	return isIpv4(v) || isIpv6(v);
}

function isIpv4(ip: string): boolean {
	const parts = ip.split(".");
	if (parts.length !== 4) return false;
	return parts.every((p) => {
		if (!/^\d{1,3}$/.test(p)) return false;
		const n = Number(p);
		return n >= 0 && n <= 255;
	});
}

function isIpv6(ip: string): boolean {
	// Plain IPv6 shape check; v6 CIDR entries are /64 only (see ipMatches).
	return /^[0-9a-f:]+$/i.test(ip) && ip.includes(":");
}

function ipMatches(entry: string, ip: string): boolean {
	if (entry.includes("/")) {
		const [entryBase, entryBits] = entry.split("/");
		if (entryBits === "64" && entryBase && ipv6Prefix64(entryBase)) {
			const p = ipv6Prefix64(ip);
			return p !== null && p === ipv6Prefix64(entryBase);
		}
		if (!isIpv4(ip)) return false;
		const [base, bitsRaw] = entry.split("/");
		const bits = Number(bitsRaw);
		if (!base || !isIpv4(base) || !Number.isInteger(bits)) return false;
		const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
		return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
	}
	return entry === ip;
}

function ipv4ToInt(ip: string): number {
	const [a, b, c, d] = ip.split(".").map(Number);
	return (((a << 24) >>> 0) + (b << 16) + (c << 8) + d) >>> 0;
}
