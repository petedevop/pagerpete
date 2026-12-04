import { EXPECTED_RUNS_24H, PIPELINE_TARGET_PCT } from "./contract.ts";
import { dayKey, hourKey } from "./db/keys.ts";
import type { DailyRow, HourlyRow } from "./db/rows.ts";

export const RETENTION_HOURLY_DAYS = 8;
export const RETENTION_DAILY_DAYS = 90;
/** Page-view tallies: keep a bit over a year for year-on-year comparison. */
export const RETENTION_PAGE_VIEWS_DAYS = 400;
/** Per-IP lead block notes: keep a month for spam review. */
export const RETENTION_LEAD_BLOCKS_DAYS = 30;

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

export function computeSliFromCounts(total: number, good: number): number {
	if (total <= 0) return 100;
	return (good / total) * 100;
}

/**
 * Uptime over the rolling window: completed days from `rpc_daily` plus today's
 * hourly rows. One decimal; 100 when nothing has been measured yet.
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
		good += d.ok_n;
	}
	for (const h of hourly) {
		if (h.hour.slice(0, 10) !== today) continue;
		total += h.n;
		good += h.ok_n;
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

export function estimatePercentilesFromBuckets(
	buckets: number[],
	total: number,
): { p50: number; p95: number } {
	if (total <= 0) return { p50: 0, p95: 0 };
	const edges = [
		50,
		100,
		200,
		300,
		500,
		750,
		1000,
		1500,
		3000,
		Number.POSITIVE_INFINITY,
	];
	let cum = 0;
	let p50 = 0;
	let p95 = 0;
	for (let i = 0; i < buckets.length; i++) {
		cum += buckets[i];
		const pct = cum / total;
		if (!p50 && pct >= 0.5) p50 = edges[i];
		if (!p95 && pct >= 0.95) p95 = edges[i];
	}
	return { p50, p95 };
}
