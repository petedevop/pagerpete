import { describe, expect, it } from "vitest";
import {
	appendProbeRecent,
	buildLiveService,
	buildLiveSnapshotBody,
	buildSummaryStatus,
	form24hMs,
	sameHourKeys,
	serviceDaysFromDaily,
} from "../src/jobs/probe-logic.ts";

describe("summary and snapshot", () => {
	it("rate-limited endpoints do not drag the summary to degraded", () => {
		expect(buildSummaryStatus(8, 6, 2)).toBe("operational");
		expect(buildSummaryStatus(8, 5, 2)).toBe("degraded");
		expect(buildSummaryStatus(8, 6)).toBe("degraded");
		expect(buildSummaryStatus(3, 0, 3)).toBe("degraded");
		expect(buildSummaryStatus(8, 4)).toBe("major");
	});

	it("live snapshot carries no incident, handoff or internal state", () => {
		const live = buildLiveSnapshotBody({
			nowIso: "2026-11-30T00:00:00.000Z",
			colo: "DFW",
			head: { block: 1, agree: 1 },
			summaryStatus: "operational",
			upCount: 1,
			endpointCount: 1,
			services: [],
			pipeline: {
				target_pct: 99,
				runs_expected_24h: 1440,
				runs_ok_24h: 1440,
				last_ok_at: "2026-11-30T00:00:00.000Z",
			},
		});
		expect(Object.keys(live).sort()).toEqual(
			[
				"colo",
				"generated_at",
				"head",
				"pipeline",
				"services",
				"summary",
				"v",
			].sort(),
		);
		expect(live.summary).toEqual({ status: "operational", up: 1, total: 1 });
	});

	it("appendProbeRecent keeps the last 30 probes", () => {
		let recent: [number, number | null][] = [];
		for (let i = 0; i < 40; i++)
			recent = appendProbeRecent(recent, true, i + 1);
		expect(recent).toHaveLength(30);
		expect(recent.at(-1)).toEqual([1, 40]);
		expect(appendProbeRecent([], false, 120)).toEqual([[0, null]]);
	});
});

const HOURLY_BASE = {
	hour: "2026-01-01T00",
	endpoint_id: "a",
	n: 10,
	ok_n: 10,
	sum_ms: 250,
	max_lag: 0,
	b0: 10,
	b1: 0,
	b2: 0,
	b3: 0,
	b4: 0,
	b5: 0,
	b6: 0,
	b7: 0,
	b8: 0,
	b9: 0,
};

describe("form24hMs", () => {
	it("is the median answered-probe latency from hourly buckets", () => {
		expect(form24hMs([HOURLY_BASE])).toBe(25);
		expect(form24hMs([{ ...HOURLY_BASE, b0: 0, b1: 10 }])).toBe(75);
	});

	it("is null with no bucketed probes", () => {
		expect(form24hMs([])).toBeNull();
		expect(
			form24hMs([
				{
					...HOURLY_BASE,
					ok_n: 0,
					b0: 0,
				},
			]),
		).toBeNull();
	});
});

describe("sameHourKeys", () => {
	it("lists the same UTC hour on each of the previous 7 days", () => {
		const keys = sameHourKeys(new Date("2026-03-08T14:59:00Z"));
		expect(keys).toHaveLength(7);
		expect(keys[0]).toBe("2026-03-07T14");
		expect(keys[6]).toBe("2026-03-01T14");
	});
});

describe("probe data accuracy", () => {
	it("days with no probes are gaps, not 100% uptime", () => {
		const days = serviceDaysFromDaily([
			{ day: "2026-11-06", n: 1440, ok_n: 1440, p95_ms: 200 },
			{ day: "2026-11-05", n: 0, ok_n: 0, p95_ms: 0 },
			{ day: "2026-11-04", n: 1000, ok_n: 900, p95_ms: 300 },
		]);
		expect(days.map((d) => d.d)).toEqual([
			"2026-11-04",
			"2026-11-05",
			"2026-11-06",
		]);
		expect(days[1]).toEqual({ d: "2026-11-05", ok_pct: null });
		expect(days[0].ok_pct).toBe(90);
		expect(days[2].ok_pct).toBe(100);
	});

	it("a rate-limited service has no latency, block or failing recent strip", () => {
		const svc = buildLiveService({
			ep: {
				id: "meowrpc",
				name: "MeowRPC",
				url: "https://eth.meowrpc.com",
			} as Parameters<typeof buildLiveService>[0]["ep"],
			raw: {
				ok: false,
				chainOk: true,
				block: 0,
				latencyMs: -1,
				err: "HTTP 429",
			},
			meta: { lag: 0, block: 1 },
			status: "limited",
			prevRecent: [
				[0, null],
				[0, null],
			],
			uptimePct: 97.5,
			dayRows: [],
		});
		expect(svc.status).toBe("limited");
		expect(svc.uptime_pct).toBe(97.5);
		expect(svc.latency_ms).toBe(0);
		expect(svc.block).toBeNull();
		expect(svc.recent).toEqual([
			[0, null],
			[0, null],
		]);
	});

	it("degraded probes keep latency in the live snapshot and recent strip", () => {
		const svc = buildLiveService({
			ep: {
				id: "slow",
				name: "Slow",
				url: "https://rpc.example/",
			} as Parameters<typeof buildLiveService>[0]["ep"],
			raw: {
				ok: true,
				chainOk: true,
				block: 99,
				latencyMs: 1800,
				err: null,
			},
			meta: { lag: 0, block: 99 },
			status: "degraded",
			prevRecent: [[1, 120]],
			uptimePct: 99,
			dayRows: [],
		});
		expect(svc.status).toBe("degraded");
		expect(svc.latency_ms).toBe(1800);
		expect(svc.recent).toEqual([
			[1, 120],
			[1, 1800],
		]);
	});
});
