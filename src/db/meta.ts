export async function getMeta(db: D1Database, job: string) {
	return db
		.prepare(
			"SELECT last_ok_at, last_err, last_err_at, duration_ms FROM meta WHERE job = ?",
		)
		.bind(job)
		.first<{
			last_ok_at: string | null;
			last_err: string | null;
			last_err_at: string | null;
			duration_ms: number | null;
		}>();
}

export function metaUpsert(
	db: D1Database,
	job: string,
	fields: {
		last_ok_at?: string;
		last_err?: string | null;
		last_err_at?: string | null;
		duration_ms?: number;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO meta (job, last_ok_at, last_err, last_err_at, duration_ms)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(job) DO UPDATE SET
         last_ok_at = COALESCE(excluded.last_ok_at, meta.last_ok_at),
         last_err = excluded.last_err,
         last_err_at = excluded.last_err_at,
         duration_ms = COALESCE(excluded.duration_ms, meta.duration_ms)`,
		)
		.bind(
			job,
			fields.last_ok_at ?? null,
			fields.last_err ?? null,
			fields.last_err_at ?? null,
			fields.duration_ms ?? null,
		);
}

export async function metaRecordJobError(
	db: D1Database,
	job: string,
	message: string,
	durationMs: number,
): Promise<void> {
	await db
		.prepare(
			`INSERT INTO meta (job, last_err, last_err_at, duration_ms) VALUES (?, ?, ?, ?)
       ON CONFLICT(job) DO UPDATE SET
         last_err = excluded.last_err,
         last_err_at = excluded.last_err_at,
         duration_ms = excluded.duration_ms`,
		)
		.bind(job, message, new Date().toISOString(), durationMs)
		.run();
}
