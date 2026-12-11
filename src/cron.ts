import { CRON_SCHEDULES } from "./budget.ts";

/** Probe schedule (must match wrangler.jsonc triggers and CRON_SCHEDULES[0]). */
export const PROBE_CRON = CRON_SCHEDULES[0];

/** Daily rollup schedule (must match wrangler.jsonc triggers and CRON_SCHEDULES[1]). */
export const DAILY_CRON = CRON_SCHEDULES[1];

export function cronToJob(cron: string): "probe" | "daily" | null {
	const normalized = cron.replace(/\s/g, " ");
	if (normalized === PROBE_CRON) return "probe";
	if (normalized === DAILY_CRON) return "daily";
	return null;
}
