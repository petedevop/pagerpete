import {
	buildDailyRollupUpsert,
	dailyJobReadBatch,
	parseDailyJobReadBatch,
	retentionDeleteStatements,
} from "../db/jobs-sql.ts";
import { dayKey, hourKey, metaUpsert } from "../db/queries.ts";
import { estimatePercentilesFromBuckets, retentionCutoffs } from "../slo.ts";
import { loadProbeEndpoints } from "../upstreams.ts";
import { runJob } from "./run.ts";

export async function runDailyJob(db: D1Database): Promise<number> {
	const start = Date.now();
	const now = new Date();
	const yesterday = new Date(now);
	yesterday.setUTCDate(yesterday.getUTCDate() - 1);
	const yDay = dayKey(yesterday);
	const dayStart = new Date(yesterday);
	dayStart.setUTCHours(0, 0, 0, 0);
	const dayEnd = new Date(yesterday);
	dayEnd.setUTCHours(23, 0, 0, 0);
	const hourStart = hourKey(dayStart);
	const hourEnd = hourKey(dayEnd);

	const readResults = await db.batch(dailyJobReadBatch(db, hourStart, hourEnd));
	const { dayHourly } = parseDailyJobReadBatch(readResults);

	const endpoints = loadProbeEndpoints();
	const stmts: D1PreparedStatement[] = [];

	for (const ep of endpoints) {
		const rows = dayHourly.filter((r) => r.endpoint_id === ep.id);
		let n = 0;
		let ok = 0;
		let maxLag = 0;
		const buckets = Array(10).fill(0);
		for (const r of rows) {
			n += r.n;
			ok += r.ok_n;
			maxLag = Math.max(maxLag, r.max_lag);
			buckets[0] += r.b0;
			buckets[1] += r.b1;
			buckets[2] += r.b2;
			buckets[3] += r.b3;
			buckets[4] += r.b4;
			buckets[5] += r.b5;
			buckets[6] += r.b6;
			buckets[7] += r.b7;
			buckets[8] += r.b8;
			buckets[9] += r.b9;
		}
		const bucketTotal = buckets.reduce((a, b) => a + b, 0);
		const latencyDenom = bucketTotal > 0 ? bucketTotal : ok;
		const { p50, p95 } = estimatePercentilesFromBuckets(buckets, latencyDenom);
		stmts.push(
			buildDailyRollupUpsert(db, yDay, ep.id, n, ok, p50, p95, maxLag),
		);
	}

	stmts.push(
		metaUpsert(db, "daily", {
			last_ok_at: now.toISOString(),
			last_err: null,
			duration_ms: Date.now() - start,
		}),
	);

	const cut = retentionCutoffs();
	stmts.push(...retentionDeleteStatements(db, cut));

	await db.batch(stmts);
	return stmts.length;
}

export async function runDailyJobSafe(db: D1Database): Promise<void> {
	await runJob("daily", db, async () => {
		const rows = await runDailyJob(db);
		return { rows_written: rows };
	});
}
