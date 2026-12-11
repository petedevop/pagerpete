/** `ok` increments ok_n when the probe answered (valid result: up or degraded). */
export function buildHourlyUpsert(
	db: D1Database,
	hour: string,
	endpointId: string,
	ok: boolean,
	latencyMs: number,
	lag: number,
	bucket: number | null,
): D1PreparedStatement {
	const b = Array(10).fill(0);
	if (ok && bucket !== null) {
		b[bucket] = 1;
	}
	const sumMs = ok && latencyMs > 0 ? latencyMs : 0;
	return db
		.prepare(
			`INSERT INTO rpc_hourly (hour, endpoint_id, n, ok_n, sum_ms, max_lag, b0,b1,b2,b3,b4,b5,b6,b7,b8,b9)
       VALUES (?, ?, 1, ?, ?, ?, ?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(hour, endpoint_id) DO UPDATE SET
         n = n + 1,
         ok_n = ok_n + excluded.ok_n,
         sum_ms = sum_ms + excluded.sum_ms,
         max_lag = MAX(max_lag, excluded.max_lag),
         b0=b0+excluded.b0, b1=b1+excluded.b1, b2=b2+excluded.b2, b3=b3+excluded.b3,
         b4=b4+excluded.b4, b5=b5+excluded.b5, b6=b6+excluded.b6, b7=b7+excluded.b7,
         b8=b8+excluded.b8, b9=b9+excluded.b9`,
		)
		.bind(hour, endpointId, ok ? 1 : 0, sumMs, lag, ...b);
}
