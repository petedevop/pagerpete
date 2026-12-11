import { metaRecordJobError } from "../db/meta.ts";

export async function runJob(
	name: string,
	db: D1Database,
	fn: () => Promise<Record<string, unknown>>,
): Promise<void> {
	const started = Date.now();
	try {
		const fields = await fn();
		console.log(
			JSON.stringify({
				job: name,
				ok: true,
				duration_ms: Date.now() - started,
				...fields,
			}),
		);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		const duration_ms = Date.now() - started;
		await metaRecordJobError(db, name, msg, duration_ms);
		console.error(
			JSON.stringify({
				event: "job_failed",
				job: name,
				ok: false,
				duration_ms,
				error: msg,
			}),
		);
	}
}
