/**
 * Cloudflare free-tier limits (re-checked 2026-11-01 against Workers/D1 docs).
 * Values unchanged from v1 plan table.
 */
import { EXPECTED_RUNS_24H, PROBE_INTERVAL_MIN } from "./contract.ts";
import { loadProbeEndpoints } from "./upstreams.ts";

export const LIMITS = {
	workersRequestsPerDay: 100_000,
	workersCpuMsPerInvocation: 10,
	workersSubrequestsPerInvocation: 50,
	cronTriggersPerAccount: 5,
	cronWallTimeMinutes: 15,
	d1RowsReadPerDay: 5_000_000,
	d1RowsWrittenPerDay: 100_000,
	d1StorageMbPerDb: 500,
	workersLogsEventsPerDay: 200_000,
} as const;

/** HetrixTools free monitors: 4×1/min on /api/health + 4×every 5 min on / ≈ 7,200 req/day. */
export const UPTIME_MONITOR_REQUESTS_PER_DAY = 7_200;

/** Cron schedules in this Worker (must stay ≤ 2). */
export const CRON_SCHEDULES = [
	`*/${PROBE_INTERVAL_MIN} * * * *`,
	"7 0 * * *",
] as const;

export const PROBE_RUNS_PER_DAY = EXPECTED_RUNS_24H;

export function probeEndpointCount(): number {
	return loadProbeEndpoints().length;
}

/** Hourly upserts + live snapshot + meta. */
export function probeWritesPerRun(): number {
	const n = probeEndpointCount();
	return n + 1 + 1;
}

export function probeWritesPerDay(): number {
	return probeWritesPerRun() * PROBE_RUNS_PER_DAY;
}

export function probeSubrequestsPerRun(): number {
	const n = probeEndpointCount();
	return 1 + 2 * n + 2;
}

export const DAILY_JOB = {
	get rollupWrites(): number {
		return probeEndpointCount();
	},
	snapshotWrites: 0,
	metaWrites: 1,
	// Includes lead_blocks prune (≤1 DELETE / day).
	pruneWrites: 181,
	get writesPerDay(): number {
		return (
			this.rollupWrites +
			this.snapshotWrites +
			this.metaWrites +
			this.pruneWrites
		);
	},
	subrequestsPerRun: 4,
} as const;

export const ASSERTIONS = {
	/**
	 * Self-imposed: 30% of the 100k/day free tier, leaving headroom for manual ops and
	 * retries. Tables are WITHOUT ROWID with no secondary indexes, so D1 rows_written should track this model closely.
	 * Re-check against the D1 dashboard before adding RPC endpoints.
	 */
	maxWritesPerDay: 30_000,
	maxReadsPerDay: 1_000_000,
	maxSubrequestsPerJob: 30,
	maxCrons: 2,
	maxRowsWrittenProbeRun: 15,
} as const;

/** Visitor-driven writes. Page views stay hard-capped; leads use per-IP limits. */
export const VISITOR_WRITES = {
	pageViewsPerDayMax: 3_000,
	/** Planning estimate only; not enforced (per-IP limits in src/api/lead-guard.ts). */
	leadsPerDayEstimate: 50,
	get writesPerDay(): number {
		// Estimate includes lead_blocks rows (same ballpark as leads).
		return this.pageViewsPerDayMax + this.leadsPerDayEstimate * 2;
	},
} as const;

export function projectedWritesPerDay(): number {
	return (
		probeWritesPerDay() + DAILY_JOB.writesPerDay + VISITOR_WRITES.writesPerDay
	);
}

export function projectedReadsPerDay(): number {
	const probeReadsPerRun = 175;
	return probeReadsPerRun * PROBE_RUNS_PER_DAY + 100_000;
}

export function maxSubrequestsPerJob(): number {
	return Math.max(probeSubrequestsPerRun(), DAILY_JOB.subrequestsPerRun);
}
