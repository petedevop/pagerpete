import { describe, expect, it } from "vitest";
import { EXPECTED_RUNS_24H } from "../src/contract.ts";
import {
	computePipelineSlo,
	computeUptimePct,
	estimatePercentilesFromBuckets,
	pipelineHourKeys,
	retentionCutoffs,
} from "../src/slo.ts";

describe("uptime and pipeline math", () => {
	it("uptime counts today's hourly rows and completed days", () => {
		const now = new Date("2026-11-02T12:00:00.000Z");
		const pct = computeUptimePct(
			[
				{
					hour: "2026-11-02T10",
					endpoint_id: "a",
					n: 100,
					ok_n: 50,
					sum_ms: 0,
					max_lag: 0,
				},
			],
			[
				{
					day: "2026-11-01",
					endpoint_id: "a",
					n: 100,
					ok_n: 100,
					p50_ms: 100,
					p95_ms: 200,
					max_lag: 0,
				},
			],
			now,
		);
		expect(pct).toBe(75);
		expect(computeUptimePct([], [], now)).toBe(100);
	});

	it("30-day uptime does not double-count yesterday hourly rows", () => {
		const now = new Date("2026-11-02T12:00:00.000Z");
		const dailyOnly = computeUptimePct(
			[],
			[
				{
					day: "2026-11-01",
					endpoint_id: "a",
					n: EXPECTED_RUNS_24H,
					ok_n: EXPECTED_RUNS_24H,
					p50_ms: 100,
					p95_ms: 200,
					max_lag: 0,
				},
			],
			now,
		);
		const withStaleHourly = computeUptimePct(
			[
				{
					hour: "2026-11-01T10",
					endpoint_id: "a",
					n: 30,
					ok_n: 0,
					sum_ms: 0,
					max_lag: 0,
				},
			],
			[
				{
					day: "2026-11-01",
					endpoint_id: "a",
					n: EXPECTED_RUNS_24H,
					ok_n: EXPECTED_RUNS_24H,
					p50_ms: 100,
					p95_ms: 200,
					max_lag: 0,
				},
			],
			now,
		);
		expect(withStaleHourly).toBe(dailyOnly);
		expect(dailyOnly).toBe(100);
	});

	it("pipeline SLO uses 24 completed UTC hours (excludes open hour)", () => {
		const now = new Date("2026-11-02T12:30:00.000Z");
		const keys = pipelineHourKeys(now);
		expect(keys).toHaveLength(24);
		expect(keys[keys.length - 1]).toBe("2026-11-02T11");
		expect(keys).not.toContain("2026-11-02T12");

		const completed = keys.map((hour) => ({
			hour,
			endpoint_id: "a",
			n: 60,
			ok_n: 60,
			sum_ms: 0,
			max_lag: 0,
		}));
		const withOpenAndOlder = [
			...completed,
			{
				hour: "2026-11-02T12",
				endpoint_id: "a",
				n: 30,
				ok_n: 30,
				sum_ms: 0,
				max_lag: 0,
			},
			{
				hour: "2026-11-01T11",
				endpoint_id: "a",
				n: 60,
				ok_n: 60,
				sum_ms: 0,
				max_lag: 0,
			},
		];
		const full = computePipelineSlo(withOpenAndOlder, now, now.toISOString());
		expect(full.runs_ok_24h).toBe(EXPECTED_RUNS_24H);
		expect(full.runs_expected_24h).toBe(EXPECTED_RUNS_24H);

		const missing = completed.slice(1);
		const partial = computePipelineSlo(missing, now, now.toISOString());
		expect(partial.runs_ok_24h).toBe(1380);
	});

	it("daily p95 uses bucket sum not probe count n", () => {
		const buckets = [18, 2, 0, 0, 0, 0, 0, 0, 0, 0];
		const fromN = estimatePercentilesFromBuckets(buckets, 30);
		const fromBuckets = estimatePercentilesFromBuckets(buckets, 20);
		expect(fromN.p95).toBe(0);
		expect(fromBuckets.p95).toBe(100);
	});

	it("retention cutoffs", () => {
		const c = retentionCutoffs(new Date("2026-11-01T12:00:00.000Z"));
		expect(c.hourlyBefore).toBe("2026-10-24T12");
		expect(c.dailyBefore).toBe("2026-08-03");
	});
});
