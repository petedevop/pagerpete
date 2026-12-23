import { computeHead } from "../collectors/head.ts";
import { fetchColoFromRequest, probeAll } from "../collectors/rpc.ts";
import { classifyProbe, probeAnswered } from "../collectors/status.ts";
import {
	LIVE_SNAPSHOT_KEY,
	type LiveService,
	type LiveSnapshot,
	UPTIME_WINDOW_D,
} from "../contract.ts";
import { parseProbeJobReadBatch, probeJobReadBatch } from "../db/jobs-sql.ts";
import { dayKey, hourKey, metaUpsert, snapshotUpsert } from "../db/queries.ts";
import { buildHourlyUpsert } from "../db/rollup.ts";
import {
	computePipelineSlo,
	computeUptimePct,
	latencyBucket,
	pipelineHourKeys,
} from "../slo.ts";
import { loadProbeEndpoints } from "../upstreams.ts";
import {
	buildLiveService,
	buildLiveSnapshotBody,
	buildSummaryStatus,
	form24hMs,
	sameHourKeys,
	serviceDaysFromDaily,
} from "./probe-logic.ts";
import { runJob } from "./run.ts";

export interface ProbeJobResult {
	ok: boolean;
	duration_ms: number;
	endpoints_ok: number;
	rows_written: number;
}

/** A damaged stored snapshot must not stop the run that would overwrite it. */
function parsePrevLive(json: string): LiveSnapshot | null {
	try {
		return JSON.parse(json) as LiveSnapshot | null;
	} catch {
		console.error(JSON.stringify({ event: "bad_live_snapshot" }));
		return null;
	}
}

export async function runProbeJob(
	db: D1Database,
	request: Request,
): Promise<ProbeJobResult> {
	const start = Date.now();
	const now = new Date();
	const nowIso = now.toISOString();
	const hour = hourKey(now);
	const colo = await fetchColoFromRequest(request);
	const endpoints = loadProbeEndpoints();

	const sinceDay = new Date(now);
	sinceDay.setUTCDate(sinceDay.getUTCDate() - UPTIME_WINDOW_D);
	const hourlySince = pipelineHourKeys(now)[0];

	const readResults = await db.batch(
		probeJobReadBatch(
			db,
			LIVE_SNAPSHOT_KEY,
			hourlySince,
			dayKey(sinceDay),
			sameHourKeys(now),
		),
	);
	const { prevLiveRow, hourly, daily, sameHour } =
		parseProbeJobReadBatch(readResults);
	const prevLive = prevLiveRow ? parsePrevLive(prevLiveRow.json) : null;

	const probeResults = await probeAll(endpoints);
	const head = computeHead(probeResults);

	const services: LiveService[] = [];
	let upCount = 0;
	let limitedCount = 0;
	const writeStmts: D1PreparedStatement[] = [];

	for (const ep of endpoints) {
		const raw = probeResults.get(ep.id);
		if (!raw) continue;
		const meta = head.byEndpoint.get(ep.id);
		const lag = meta?.lag ?? 0;
		const status = classifyProbe(raw, lag);
		if (status === "up") upCount++;
		const answered = probeAnswered(status);
		// Rate-limited probes are not measurements: keep them out of the rollups.
		const limited = status === "limited";
		if (limited) limitedCount++;

		const epHourly = hourly.filter((h) => h.endpoint_id === ep.id);
		const epDaily = daily.filter((d) => d.endpoint_id === ep.id);

		if (!limited) {
			const bucket =
				answered && raw.latencyMs > 0 ? latencyBucket(raw.latencyMs) : null;
			writeStmts.push(
				buildHourlyUpsert(
					db,
					hour,
					ep.id,
					answered,
					answered ? raw.latencyMs : 0,
					lag,
					bucket,
				),
			);
		}

		services.push(
			buildLiveService({
				ep,
				raw,
				meta: meta ? { lag, block: meta.block } : undefined,
				status,
				prevRecent: prevLive?.services?.find((s) => s.id === ep.id)?.recent,
				uptimePct: computeUptimePct(epHourly, epDaily, now),
				dayRows: serviceDaysFromDaily(epDaily),
				formMs: form24hMs(epHourly),
				hourMs: form24hMs(sameHour.filter((h) => h.endpoint_id === ep.id)),
			}),
		);
	}

	const live = buildLiveSnapshotBody({
		nowIso,
		colo,
		head: { block: head.headBlock, agree: head.agree },
		summaryStatus: buildSummaryStatus(endpoints.length, upCount, limitedCount),
		upCount,
		endpointCount: endpoints.length,
		services,
		pipeline: computePipelineSlo(hourly, now, nowIso),
	});

	writeStmts.push(snapshotUpsert(db, LIVE_SNAPSHOT_KEY, live, nowIso));
	writeStmts.push(
		metaUpsert(db, "probe", {
			last_ok_at: nowIso,
			last_err: null,
			duration_ms: Date.now() - start,
		}),
	);

	await db.batch(writeStmts);

	return {
		ok: true,
		duration_ms: Date.now() - start,
		endpoints_ok: upCount,
		rows_written: writeStmts.length,
	};
}

export async function runProbeJobSafe(
	db: D1Database,
	request: Request,
): Promise<void> {
	await runJob("probe", db, async () => {
		const result = await runProbeJob(db, request);
		return {
			endpoints_ok: result.endpoints_ok,
			rows_written: result.rows_written,
		};
	});
}
