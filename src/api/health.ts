import { type HealthResponse, PROBE_STALE_MS } from "../contract.ts";
import { getMeta } from "../db/queries.ts";
import { jsonResponse } from "../http/responses.ts";

const DAILY_STALE_MS = 3 * 24 * 3600_000;
const DAILY_GRACE_MS = 25 * 3600_000;

function publicJobMeta(
	meta: Awaited<ReturnType<typeof getMeta>>,
): HealthResponse["jobs"]["probe"] {
	return {
		last_ok_at: meta?.last_ok_at ?? null,
		error: Boolean(meta?.last_err),
		duration_ms: meta?.duration_ms ?? 0,
	};
}

export async function buildHealth(db: D1Database): Promise<HealthResponse> {
	const probe = await getMeta(db, "probe");
	const daily = await getMeta(db, "daily");
	const now = Date.now();

	const probeStale =
		!probe?.last_ok_at || now - Date.parse(probe.last_ok_at) > PROBE_STALE_MS;

	let dailyStale = false;
	if (daily?.last_ok_at) {
		dailyStale = now - Date.parse(daily.last_ok_at) > DAILY_STALE_MS;
	} else if (probe?.last_ok_at) {
		dailyStale = now - Date.parse(probe.last_ok_at) > DAILY_GRACE_MS;
	} else {
		dailyStale = true;
	}

	const stale = probeStale || dailyStale;
	return {
		ok: !stale,
		stale,
		jobs: {
			probe: publicJobMeta(probe),
			daily: publicJobMeta(daily),
		},
	};
}

export async function handleHealthRequest(
	db: D1Database,
	isHead: boolean,
): Promise<Response> {
	try {
		const health = await buildHealth(db);
		return jsonResponse(
			health,
			health.ok ? 200 : 503,
			{ "Cache-Control": "no-store" },
			isHead,
		);
	} catch (err) {
		logApiError("health_build_failed", err);
		throw err;
	}
}

export function logApiError(event: string, err: unknown): void {
	const name = err instanceof Error ? err.name : "Error";
	console.error(JSON.stringify({ event, name }));
}
