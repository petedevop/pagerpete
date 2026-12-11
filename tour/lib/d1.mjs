// @ts-check
/**
 * Read/clean the LOCAL D1 the tour's wrangler dev uses (never --remote).
 * Tour leads carry a "tour-" nonce in their message so they can be found and removed.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
	"..",
);

/** @param {string} sql @returns {Record<string, unknown>[]} */
export function d1Local(sql) {
	const out = execFileSync(
		"npx",
		[
			"wrangler",
			"d1",
			"execute",
			"pagerpete",
			"--local",
			"--json",
			"--command",
			sql,
		],
		{
			cwd: ROOT,
			encoding: "utf8",
			env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
		},
	);
	const parsed = JSON.parse(out);
	return parsed?.[0]?.results ?? [];
}

/** @param {string} nonce */
export function leadsWith(nonce) {
	if (!/^tour-[a-z0-9-]+$/.test(nonce)) throw new Error("bad nonce");
	return d1Local(
		`SELECT contact, need, tz, source FROM leads WHERE need LIKE '%${nonce}%'`,
	);
}

/** @param {string} nonce */
export function removeLeads(nonce) {
	if (!/^tour-[a-z0-9-]+$/.test(nonce)) throw new Error("bad nonce");
	d1Local(`DELETE FROM leads WHERE need LIKE '%${nonce}%'`);
}

/** Legacy name kept for attack-spec fillers; global daily cap is gone (per-IP limits). */
export const LEADS_PER_DAY_MAX = 50;
/** Matches `LEAD_RATE.perIpDay` in `src/api/lead-guard.ts`. */
export const LEADS_PER_IP_DAY = 10;

/** Matches `ipHash(rateKey(ip))` in `src/api/lead-guard.ts` (IPv4 rate key is the IP). */
export function leadIpHash(ip) {
	return createHash("sha256")
		.update(`pagerpete-lead-v1:${ip}`)
		.digest("hex")
		.slice(0, 16);
}

/**
 * Seed `count` leads for an IP inside the 24h window but outside the 10-min
 * bucket, so attack specs can hit the day cap without tripping perIp10Min.
 * @param {number} count
 * @param {string} ip
 * @param {string} nonce
 */
export function insertIpDayFillerLeads(count, ip, nonce) {
	if (!/^tour-[a-z0-9-]+$/.test(nonce)) throw new Error("bad nonce");
	if (count <= 0) return;
	const hash = leadIpHash(ip);
	const now = Date.now();
	const values = Array.from({ length: count }, (_, i) => {
		// Spread back through the day, all older than 10 minutes.
		const created = new Date(now - (11 + i) * 60 * 60 * 1000).toISOString();
		return `('${created}', 'cap${i}@example.com', 'filler ${nonce} ${i}', '', 'direct', '', '${hash}')`;
	}).join(", ");
	d1Local(
		`INSERT INTO leads (created_at, contact, need, tz, source, country, ip_hash) VALUES ${values}`,
	);
}

/** How many leads are stored for the current UTC day (local D1). */
export function countLeadsToday() {
	const day = new Date().toISOString().slice(0, 10);
	const rows = d1Local(
		`SELECT COUNT(*) AS n FROM leads WHERE created_at >= '${day}T00:00:00.000Z'`,
	);
	return Number(rows[0]?.n ?? 0);
}

/**
 * Insert `count` tagged filler leads for today so the daily cap can be hit.
 * @param {number} count
 * @param {string} nonce
 */
export function insertFillerLeads(count, nonce) {
	if (!/^tour-[a-z0-9-]+$/.test(nonce)) throw new Error("bad nonce");
	if (count <= 0) return;
	const now = new Date().toISOString();
	const chunk = 25;
	for (let offset = 0; offset < count; offset += chunk) {
		const n = Math.min(chunk, count - offset);
		const values = Array.from({ length: n }, (_, i) => {
			const k = offset + i;
			return `('${now}', 'cap${k}@example.com', 'filler ${nonce} ${k}', '', 'direct', '', '')`;
		}).join(", ");
		d1Local(
			`INSERT INTO leads (created_at, contact, need, tz, source, country, ip_hash) VALUES ${values}`,
		);
	}
}

/**
 * Wipe today's local leads. Tour workers share one D1; leftover fuzz/cap
 * fillers otherwise leave the day at the 50-lead ceiling and flunk real posts.
 */
export function clearLeadsToday() {
	const day = new Date().toISOString().slice(0, 10);
	d1Local(`DELETE FROM leads WHERE created_at >= '${day}T00:00:00.000Z'`);
}

/**
 * Make room for `want` more leads today by deleting oldest rows if needed.
 * @param {number} want
 */
export function ensureLeadHeadroom(want = 8) {
	const have = countLeadsToday();
	const over = have + want - LEADS_PER_DAY_MAX;
	if (over <= 0) return;
	const day = new Date().toISOString().slice(0, 10);
	d1Local(
		`DELETE FROM leads WHERE rowid IN (
			SELECT rowid FROM leads WHERE created_at >= '${day}T00:00:00.000Z'
			ORDER BY created_at ASC LIMIT ${Math.min(over, LEADS_PER_DAY_MAX)}
		)`,
	);
}

/**
 * Local wrangler dev reads .dev.vars; if it exists it may hold real Telegram
 * secrets (the config also forces them empty with --var). Existence only — never read.
 */
export const DEV_VARS_PRESENT = existsSync(path.join(ROOT, ".dev.vars"));
