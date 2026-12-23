import { describe, expect, it } from "vitest";
import { EXPECTED_RUNS_24H } from "../src/contract.ts";
import {
	computePipelineSlo,
	computeUptimePct,
	estimatePercentileFromBuckets,
	estimatePercentilesFromBuckets,
	healthyProbeCountFromHourly,
	latencyBucket,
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
					b0: 50,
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
		expect(fromN.p95).toBeGreaterThan(0);
		expect(fromBuckets.p95).toBe(75);
	});

	it("healthyProbeCountFromHourly uses buckets and max_lag", () => {
		const row = {
			hour: "2026-01-01T00",
			endpoint_id: "a",
			n: 10,
			ok_n: 10,
			sum_ms: 0,
			max_lag: 0,
			b0: 8,
			b8: 2,
		};
		expect(healthyProbeCountFromHourly(row)).toBe(8);
		expect(healthyProbeCountFromHourly({ ...row, max_lag: 3 })).toBe(0);
	});

	it("interpolates percentiles within buckets", () => {
		const buckets = [10, 0, 0, 0, 0, 0, 0, 0, 0, 0];
		expect(estimatePercentileFromBuckets(buckets, 10, 0.5)).toBe(25);
	});

	it("retention cutoffs", () => {
		const c = retentionCutoffs(new Date("2026-11-01T12:00:00.000Z"));
		expect(c.hourlyBefore).toBe("2026-10-24T12");
		expect(c.dailyBefore).toBe("2026-08-03");
	});
});

describe("latency buckets", () => {
	it.each([
		[50, 0],
		[51, 1],
		[200, 2],
		[300, 3],
		[500, 4],
		[750, 5],
		[1000, 6],
		[1500, 7],
		[3000, 8],
		[3001, 9],
	])("puts %i ms in bucket %i", (ms, bucket) => {
		expect(latencyBucket(ms)).toBe(bucket);
	});

	const row = {
		hour: "2026-11-02T10",
		endpoint_id: "a",
		n: 10,
		ok_n: 7,
		sum_ms: 0,
		max_lag: 0,
	};

	it("falls back to ok_n for rows written without bucket counts", () => {
		expect(healthyProbeCountFromHourly(row)).toBe(7);
	});

	it("counts nothing as healthy in an hour that lagged", () => {
		expect(healthyProbeCountFromHourly({ ...row, max_lag: 3, b0: 9 })).toBe(0);
	});
});
