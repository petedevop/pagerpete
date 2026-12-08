import { EXPECTED_RUNS_24H, PIPELINE_TARGET_PCT } from "./contract.ts";
import { dayKey, hourKey } from "./db/keys.ts";
import type { DailyRow, HourlyRow } from "./db/rows.ts";

export const RETENTION_HOURLY_DAYS = 8;
export const RETENTION_DAILY_DAYS = 90;
/** Page-view tallies: keep a bit over a year for year-on-year comparison. */
const RETENTION_PAGE_VIEWS_DAYS = 400;
/** Per-IP lead block notes: keep a month for spam review. */
const RETENTION_LEAD_BLOCKS_DAYS = 30;

export type { DailyRow, HourlyRow } from "./db/rows.ts";

export function latencyBucket(ms: number): number {
	if (ms <= 50) return 0;
	if (ms <= 100) return 1;
	if (ms <= 200) return 2;
	if (ms <= 300) return 3;
	if (ms <= 500) return 4;
	if (ms <= 750) return 5;
	if (ms <= 1000) return 6;
	if (ms <= 1500) return 7;
	if (ms <= 3000) return 8;
	return 9;
}

function computeSliFromCounts(total: number, good: number): number {
	if (total <= 0) return 100;
	return (good / total) * 100;
}

const BUCKET_LO = [0, 50, 100, 200, 300, 500, 750, 1000, 1500, 3000] as const;
const BUCKET_HI = [
	50, 100, 200, 300, 500, 750, 1000, 1500, 3000, 6000,
] as const;

function hourlyBucketArray(h: HourlyRow): number[] {
	return [
		h.b0 ?? 0,
		h.b1 ?? 0,
		h.b2 ?? 0,
		h.b3 ?? 0,
		h.b4 ?? 0,
		h.b5 ?? 0,
		h.b6 ?? 0,
		h.b7 ?? 0,
		h.b8 ?? 0,
		h.b9 ?? 0,
	];
}

/** Probes with latency ≤ 1500 ms (b0–b7). */
export function latencyHealthyProbeCount(buckets: readonly number[]): number {
	let n = 0;
	for (let i = 0; i < 8; i++) n += buckets[i] ?? 0;
	return n;
}

/**
 * Healthy probes in one hourly row: answered, ≤1500 ms, hour had no lag ≥ 3 blocks.
 * Uses buckets when present; falls back to ok_n for legacy rows without bucket counts.
 */
export function healthyProbeCountFromHourly(h: HourlyRow): number {
	if (h.max_lag >= 3) return 0;
	const buckets = hourlyBucketArray(h);
	const fromBuckets = latencyHealthyProbeCount(buckets);
	if (fromBuckets > 0) return fromBuckets;
	return h.ok_n;
}

/**
 * Completed-day rollup: no per-hour buckets in rpc_daily — approximate healthy probes
 * from ok_n (answered), p95, and max_lag (see uptime trade-off in release notes).
 */
function healthyProbeCountFromDaily(d: DailyRow): number {
	if (d.max_lag >= 3) return 0;
	if (d.p95_ms <= 1500) return d.ok_n;
	if (d.p50_ms <= 1500) return Math.round(d.ok_n * 0.5);
	return 0;
}

/**
 * Uptime over the rolling window: completed days from `rpc_daily` plus today's
 * hourly rows. One decimal; 100 when nothing has been measured yet.
 * Numerator is healthy probes (up at probe time), not merely answered.
 */
export function computeUptimePct(
	hourly: HourlyRow[],
	daily: DailyRow[],
	now: Date = new Date(),
): number {
	const today = dayKey(now);
	let total = 0;
	let good = 0;
	for (const d of daily) {
		if (d.day >= today) continue;
		total += d.n;
		good += healthyProbeCountFromDaily(d);
	}
	for (const h of hourly) {
		if (h.hour.slice(0, 10) !== today) continue;
		total += h.n;
		good += healthyProbeCountFromHourly(h);
	}
	return Math.round(computeSliFromCounts(total, good) * 10) / 10;
}

/** Last 24 completed UTC hour keys before the current open hour. */
export function pipelineHourKeys(now: Date): string[] {
	const keys: string[] = [];
	const floor = new Date(now);
	floor.setUTCMinutes(0, 0, 0);
	for (let i = 24; i >= 1; i--) {
		const d = new Date(floor);
		d.setUTCHours(d.getUTCHours() - i);
		keys.push(hourKey(d));
	}
	return keys;
}

export function computePipelineSlo(
	hourlyAll: HourlyRow[],
	now: Date,
	lastOkAt: string,
): {
	target_pct: number;
	runs_expected_24h: number;
	runs_ok_24h: number;
	last_ok_at: string;
} {
	const keys = pipelineHourKeys(now);
	const maxByHour = new Map<string, number>(keys.map((k) => [k, 0]));
	for (const row of hourlyAll) {
		if (maxByHour.has(row.hour)) {
			maxByHour.set(row.hour, Math.max(maxByHour.get(row.hour) ?? 0, row.n));
		}
	}
	let runsOk = 0;
	for (const k of keys) {
		runsOk += maxByHour.get(k) ?? 0;
	}
	return {
		target_pct: PIPELINE_TARGET_PCT,
		runs_expected_24h: EXPECTED_RUNS_24H,
		runs_ok_24h: runsOk,
		last_ok_at: lastOkAt,
	};
}

export function retentionCutoffs(now = new Date()): {
	hourlyBefore: string;
	dailyBefore: string;
	pageViewsBefore: string;
	leadBlocksBefore: string;
} {
	const d = new Date(now);
	const hourly = new Date(d);
	hourly.setUTCDate(hourly.getUTCDate() - RETENTION_HOURLY_DAYS);
	const daily = new Date(d);
	daily.setUTCDate(daily.getUTCDate() - RETENTION_DAILY_DAYS);
	const views = new Date(d);
	views.setUTCDate(views.getUTCDate() - RETENTION_PAGE_VIEWS_DAYS);
	const blocks = new Date(d);
	blocks.setUTCDate(blocks.getUTCDate() - RETENTION_LEAD_BLOCKS_DAYS);
	return {
		hourlyBefore: hourly.toISOString().slice(0, 13),
		dailyBefore: daily.toISOString().slice(0, 10),
		pageViewsBefore: views.toISOString().slice(0, 10),
		leadBlocksBefore: blocks.toISOString().slice(0, 10),
	};
}

/**
 * Interpolated percentile within latency buckets (linear in each bucket).
 * @param p fraction in (0, 1], e.g. 0.5 for median
 */
export function estimatePercentileFromBuckets(
	buckets: readonly number[],
	total: number,
	p: number,
): number {
	if (total <= 0 || p <= 0) return 0;
	const target = total * p;
	let cum = 0;
	for (let i = 0; i < buckets.length; i++) {
		const count = buckets[i] ?? 0;
		if (count <= 0) continue;
		if (cum + count >= target) {
			const frac = (target - cum) / count;
			const lo = BUCKET_LO[i] ?? 0;
			const hi = BUCKET_HI[i] ?? lo;
			return lo + frac * (hi - lo);
		}
		cum += count;
	}
	return BUCKET_HI[BUCKET_HI.length - 2] ?? 3000;
}

export function estimatePercentilesFromBuckets(
	buckets: number[],
	total: number,
): { p50: number; p95: number } {
	return {
		p50: estimatePercentileFromBuckets(buckets, total, 0.5),
		p95: estimatePercentileFromBuckets(buckets, total, 0.95),
	};
}

export function mergedHourlyBuckets(rows: readonly HourlyRow[]): {
	buckets: number[];
	total: number;
} {
	const buckets = Array(10).fill(0);
	for (const r of rows) {
		const b = hourlyBucketArray(r);
		for (let i = 0; i < 10; i++) buckets[i] += b[i];
	}
	const total = buckets.reduce((a, x) => a + x, 0);
	return { buckets, total };
}
