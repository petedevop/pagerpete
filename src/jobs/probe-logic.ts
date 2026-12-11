import { probeAnswered } from "../collectors/status.ts";
import type {
	LiveService,
	LiveSnapshot,
	ServiceStatus,
	SummaryStatus,
} from "../contract.ts";
import type { HourlyRow } from "../db/rows.ts";
import { estimatePercentileFromBuckets, mergedHourlyBuckets } from "../slo.ts";
import type { RpcEndpointConfig } from "../upstreams.ts";
import { hostFromUrl } from "../upstreams.ts";

/**
 * Rate-limited endpoints are unmeasured, not failing: they neither count as up nor
 * pull the summary to "degraded"/"major" on their own.
 */
export function buildSummaryStatus(
	endpointCount: number,
	upCount: number,
	limitedCount = 0,
): SummaryStatus {
	let summaryStatus: SummaryStatus = "operational";
	const measured = endpointCount - limitedCount;
	if (measured === 0 && limitedCount > 0 && endpointCount > 0) {
		summaryStatus = "degraded";
	} else if (upCount < measured) summaryStatus = "degraded";
	if (measured > 0 && upCount <= measured / 2) summaryStatus = "major";
	return summaryStatus;
}

export function buildLiveSnapshotBody(params: {
	nowIso: string;
	colo: string;
	head: LiveSnapshot["head"];
	summaryStatus: SummaryStatus;
	upCount: number;
	endpointCount: number;
	services: LiveService[];
	pipeline: LiveSnapshot["pipeline"];
}): LiveSnapshot {
	return {
		v: 2,
		generated_at: params.nowIso,
		colo: params.colo,
		head: params.head,
		summary: {
			status: params.summaryStatus,
			up: params.upCount,
			total: params.endpointCount,
		},
		services: params.services,
		pipeline: params.pipeline,
	};
}

export function appendProbeRecent(
	prevRecent: [number, number | null][] | undefined,
	answered: boolean,
	latencyMs: number,
): [number, number | null][] {
	const recent = prevRecent ?? [];
	return [
		...(recent.slice(-29) as [number, number | null][]),
		[answered ? 1 : 0, answered && latencyMs > 0 ? latencyMs : null],
	];
}

/**
 * Race form: median latency of answered probes across hourly rollup rows (last ~24h),
 * estimated from latency buckets. Null when there are no bucketed probes.
 */
export function form24hMs(rows: readonly HourlyRow[]): number | null {
	const { buckets, total } = mergedHourlyBuckets(rows);
	if (total <= 0) return null;
	return Math.round(estimatePercentileFromBuckets(buckets, total, 0.5));
}

/**
 * Daily rollup rows → the 90-day strip. A day with no probes recorded (prober outage) is a
 * gap (null), never 100% uptime.
 */
export function serviceDaysFromDaily(
	daily: readonly { day: string; n: number; ok_n: number; p95_ms: number }[],
): LiveService["days"] {
	return [...daily]
		.sort((a, b) => a.day.localeCompare(b.day))
		.slice(-90)
		.map((d) => ({
			d: d.day,
			// p95 stays in rpc_daily; the status strip only paints ok_pct.
			ok_pct: d.n ? Math.round((d.ok_n / d.n) * 1000) / 10 : null,
		}));
}

/** Hour keys for the same UTC hour on each of the previous `days` days. */
export function sameHourKeys(now: Date, days = 7): string[] {
	const keys: string[] = [];
	for (let i = 1; i <= days; i++) {
		keys.push(
			new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 13),
		);
	}
	return keys;
}

export type ServiceBuildInput = {
	ep: RpcEndpointConfig;
	raw: {
		ok: boolean;
		chainOk: boolean;
		block: number;
		latencyMs: number;
		err: string | null;
	};
	meta: { lag: number; block: number | null } | undefined;
	status: ServiceStatus;
	prevRecent: [number, number | null][] | undefined;
	uptimePct: number;
	dayRows: LiveService["days"];
	formMs?: number | null;
	hourMs?: number | null;
};

export function buildLiveService(input: ServiceBuildInput): LiveService {
	const { ep, raw, meta, status, dayRows } = input;
	const answered = probeAnswered(status);
	// Rate-limited: unmeasured; keep the prior recent strip as it was.
	const newRecent =
		status === "limited"
			? (input.prevRecent ?? [])
			: appendProbeRecent(input.prevRecent, answered, raw.latencyMs);
	const epBlock =
		status === "down" ||
		status === "limited" ||
		!raw.chainOk ||
		!raw.ok ||
		raw.block <= 0
			? null
			: (meta?.block ?? null);
	return {
		id: ep.id,
		name: ep.name,
		host: hostFromUrl(ep.url),
		status,
		latency_ms: answered ? raw.latencyMs : 0,
		lag: meta?.lag ?? 0,
		chain_ok: raw.chainOk,
		err: raw.err,
		uptime_pct: input.uptimePct,
		days: dayRows,
		recent: newRecent,
		form_ms: input.formMs ?? null,
		hour_ms: input.hourMs ?? null,
		block: epBlock,
	};
}
