import type { DailyRollupBucketRow, DailyRow, HourlyRow } from "./rows.ts";

export function dailyJobReadBatch(
	db: D1Database,
	hourStart: string,
	hourEnd: string,
): D1PreparedStatement[] {
	return [
		db
			.prepare(
				`SELECT hour, endpoint_id, n, ok_n, sum_ms, max_lag, b0,b1,b2,b3,b4,b5,b6,b7,b8,b9
         FROM rpc_hourly WHERE hour >= ? AND hour <= ?`,
			)
			.bind(hourStart, hourEnd),
	];
}

export function buildDailyRollupUpsert(
	db: D1Database,
	yDay: string,
	endpointId: string,
	n: number,
	ok: number,
	p50: number,
	p95: number,
	maxLag: number,
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO rpc_daily (day, endpoint_id, n, ok_n, p50_ms, p95_ms, max_lag)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(day, endpoint_id) DO UPDATE SET
             n = excluded.n, ok_n = excluded.ok_n, p50_ms = excluded.p50_ms,
             p95_ms = excluded.p95_ms, max_lag = excluded.max_lag`,
		)
		.bind(yDay, endpointId, n, ok, p50, p95, maxLag);
}

export function retentionDeleteStatements(
	db: D1Database,
	cut: {
		hourlyBefore: string;
		dailyBefore: string;
		pageViewsBefore: string;
		leadBlocksBefore: string;
	},
): D1PreparedStatement[] {
	return [
		db.prepare("DELETE FROM rpc_hourly WHERE hour < ?").bind(cut.hourlyBefore),
		db.prepare("DELETE FROM rpc_daily WHERE day < ?").bind(cut.dailyBefore),
		db
			.prepare("DELETE FROM page_views WHERE day < ?")
			.bind(cut.pageViewsBefore),
		db
			.prepare("DELETE FROM lead_blocks WHERE day < ?")
			.bind(cut.leadBlocksBefore),
	];
}

export function parseDailyJobReadBatch(results: D1Result[]): {
	dayHourly: DailyRollupBucketRow[];
} {
	return {
		dayHourly: (results[0].results ?? []) as DailyRollupBucketRow[],
	};
}

export function probeJobReadBatch(
	db: D1Database,
	liveKey: string,
	hourlySince: string,
	sinceDay: string,
	sameHourKeys: readonly string[] = [],
): D1PreparedStatement[] {
	return [
		db
			.prepare("SELECT json, generated_at FROM snapshots WHERE key = ?")
			.bind(liveKey),
		db
			.prepare(
				`SELECT hour, endpoint_id, n, ok_n, sum_ms, max_lag, b0,b1,b2,b3,b4,b5,b6,b7,b8,b9
         FROM rpc_hourly WHERE hour >= ?`,
			)
			.bind(hourlySince),
		db
			.prepare(
				`SELECT day, endpoint_id, n, ok_n, p50_ms, p95_ms, max_lag FROM rpc_daily WHERE day >= ?`,
			)
			.bind(sinceDay),
		// Same UTC hour on previous days: primary-key lookups, ~1 row per endpoint per day.
		db
			.prepare(
				`SELECT endpoint_id, ok_n, sum_ms, max_lag, b0,b1,b2,b3,b4,b5,b6,b7,b8,b9
         FROM rpc_hourly WHERE hour IN (${sameHourKeys.map(() => "?").join(",") || "NULL"})`,
			)
			.bind(...sameHourKeys),
	];
}

export type ProbeJobReadResult = {
	prevLiveRow: { json: string; generated_at: string } | undefined;
	hourly: HourlyRow[];
	daily: DailyRow[];
	sameHour: HourlyRow[];
};

export function parseProbeJobReadBatch(
	results: D1Result[],
): ProbeJobReadResult {
	return {
		prevLiveRow: results[0].results?.[0] as ProbeJobReadResult["prevLiveRow"],
		hourly: (results[1].results ?? []) as HourlyRow[],
		daily: (results[2].results ?? []) as DailyRow[],
		sameHour: (results[3]?.results ?? []) as ProbeJobReadResult["sameHour"],
	};
}
