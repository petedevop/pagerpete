/** Worker bindings (kept in sync with `wrangler types` → `Cloudflare.Env`). */
export interface Env {
	DB: D1Database;
	ASSETS: Fetcher;
	/** Optional secrets (`wrangler secret put`): lead alerts to Pete on Telegram. */
	TELEGRAM_BOT_TOKEN?: string;
	TELEGRAM_CHAT_ID?: string;
}

type _EnvParity =
	Pick<Env, "DB" | "ASSETS"> extends Pick<Cloudflare.Env, "DB" | "ASSETS">
		? Pick<Cloudflare.Env, "DB" | "ASSETS"> extends Pick<Env, "DB" | "ASSETS">
			? true
			: never
		: never;
const _envParityCheck: _EnvParity = true;

export const USER_AGENT = "pagerpete.com-scoreboard/1 (+https://pagerpete.com)";

/** Uptime is reported over this rolling window (days). */
export const UPTIME_WINDOW_D = 30;
export const PIPELINE_TARGET_PCT = 99;
/** Single source for probe cadence; crons, budgets, health and SLO derive from it. */
export const PROBE_INTERVAL_MIN = 1;
export const EXPECTED_RUNS_24H = (24 * 60) / PROBE_INTERVAL_MIN;
/** Probe is stale after this many missed intervals (5-minute floor). */
export const PROBE_STALE_MS = Math.max(3 * PROBE_INTERVAL_MIN, 5) * 60_000;

/** "limited": the provider rate-limited our probe (HTTP 429 / rate-limit error) — no measurement, not downtime. */
export type ServiceStatus = "up" | "degraded" | "down" | "limited";
export type SummaryStatus = "operational" | "degraded" | "major";

export interface LiveHead {
	block: number;
	agree: number;
}

export interface LiveSummary {
	status: SummaryStatus;
	up: number;
	total: number;
}

export interface ServiceDay {
	d: string;
	/** null when no probes were recorded that day (a gap, not 100% uptime). */
	ok_pct: number | null;
}

export interface LiveService {
	id: string;
	name: string;
	host: string;
	status: ServiceStatus;
	latency_ms: number;
	lag: number;
	chain_ok: boolean;
	err: string | null;
	/** Share of good probes over the last UPTIME_WINDOW_D days (one decimal). */
	uptime_pct: number;
	days: ServiceDay[];
	recent: [number, number | null][];
	/** Race form: median answered-probe latency over the last ~24h of rpc_hourly; null without data. */
	form_ms?: number | null;
	/** Median answered-probe latency at this UTC hour over the previous 7 days; null without data. */
	hour_ms?: number | null;
	/** Per-endpoint head block when answering; omitted on older snapshots. */
	block?: number | null;
}

export interface PipelineSlo {
	target_pct: number;
	runs_expected_24h: number;
	runs_ok_24h: number;
	last_ok_at: string;
}

export interface LiveSnapshot {
	v: 2;
	generated_at: string;
	colo: string;
	head: LiveHead;
	summary: LiveSummary;
	services: LiveService[];
	pipeline: PipelineSlo;
}

export interface HealthJobMeta {
	last_ok_at: string | null;
	/** True when the job recorded a failure message internally (not exposed). */
	error: boolean;
	duration_ms: number;
}

export interface HealthResponse {
	ok: boolean;
	stale: boolean;
	jobs: {
		probe: HealthJobMeta;
		daily: HealthJobMeta;
	};
}

export const LIVE_SNAPSHOT_KEY = "live";
