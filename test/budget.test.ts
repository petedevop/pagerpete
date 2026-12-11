import { describe, expect, it } from "vitest";
import {
	ASSERTIONS,
	CRON_SCHEDULES,
	LIMITS,
	maxSubrequestsPerJob,
	PROBE_RUNS_PER_DAY,
	probeEndpointCount,
	probeWritesPerRun,
	projectedReadsPerDay,
	projectedWritesPerDay,
	UPTIME_MONITOR_REQUESTS_PER_DAY,
	VISITOR_WRITES,
} from "../src/budget.ts";

describe("budget model", () => {
	it("stays within free-tier assertion headroom", () => {
		expect(probeEndpointCount()).toBeGreaterThan(0);
		expect(probeWritesPerRun()).toBeLessThanOrEqual(
			ASSERTIONS.maxRowsWrittenProbeRun,
		);
		expect(projectedWritesPerDay()).toBeLessThan(ASSERTIONS.maxWritesPerDay);
		expect(projectedReadsPerDay()).toBeLessThan(ASSERTIONS.maxReadsPerDay);
		expect(maxSubrequestsPerJob()).toBeLessThan(
			ASSERTIONS.maxSubrequestsPerJob,
		);
		expect(CRON_SCHEDULES.length).toBeLessThanOrEqual(ASSERTIONS.maxCrons);
	});

	it("documents visitor write planning estimates", () => {
		expect(VISITOR_WRITES.pageViewsPerDayMax).toBe(3_000);
		expect(VISITOR_WRITES.leadsPerDayEstimate).toBe(50);
		expect(VISITOR_WRITES.writesPerDay).toBe(
			VISITOR_WRITES.pageViewsPerDayMax +
				VISITOR_WRITES.leadsPerDayEstimate * 2,
		);
	});

	it("keeps HetrixTools uptime monitors well under Workers request headroom", () => {
		expect(UPTIME_MONITOR_REQUESTS_PER_DAY).toBe(7_200);
		expect(UPTIME_MONITOR_REQUESTS_PER_DAY + PROBE_RUNS_PER_DAY).toBeLessThan(
			LIMITS.workersRequestsPerDay / 2,
		);
	});
});
