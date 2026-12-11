// @ts-check

/**
 * @typedef {{
 *   v: number;
 *   generated_at: string;
 *   colo: string;
 *   head: { block: number; agree: number };
 *   summary: { status: string; up: number; total: number };
 *   services: Array<{
 *     id: string; name: string; host: string;
 *     status: string; latency_ms: number; lag: number; chain_ok: boolean; err: string | null;
 *     uptime_pct: number;
 *     days: Array<{ d: string; ok_pct: number | null; p95_ms?: number | null }>;
 *     recent: Array<[number, number]>;
 *     form_ms?: number | null;
 *     hour_ms?: number | null;
 *   }>;
 *   pipeline: Record<string, number | string>;
 * }} LivePayload
 */

const POLL_MS = 60_000;
const STALE_RECHECK_MS = 60_000;
/** Cap hang time on /api/live or fixture fetch so the board never waits forever. */
export const FETCH_TIMEOUT_MS = 8_000;
const FIXTURE_MAP = {
	1: "ok",
	ok: "ok",
	degraded: "degraded",
	burn: "burn",
	stale: "stale",
	photo: "photo",
};

/** @type {LivePayload | null} */
let cache = null;
/** @type {string | null} */
let etag = null;
/** @type {((live: LivePayload | null) => void) | null} */
let listener = null;
let backoffMs = POLL_MS;
let timer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
/** @type {number | null} */
let nextPollAtMs = null;
/** @type {number | null} */
let lastHttpStatus = null;
let lastQuotaError = false;
let lastSnapshotStale = false;
let lastOffline = false;
let fixtureLoadSucceeded = false;

/**
 * @returns {string | null}
 */
export function fixtureNameFromQuery() {
	if (typeof location === "undefined") return null;
	const host = location.hostname;
	if (host !== "localhost" && host !== "127.0.0.1") return null;
	const q = new URLSearchParams(location.search);
	if (!q.has("fixtures")) return null;
	const raw = q.get("fixtures") || "1";
	const key = FIXTURE_MAP[/** @type {keyof typeof FIXTURE_MAP} */ (raw)] || "ok";
	return key;
}

/**
 * @returns {boolean}
 */
export function fixturesActive() {
	return fixtureNameFromQuery() != null;
}

/**
 * Show fixture banner only after fixture JSON successfully loaded.
 * @returns {boolean}
 */
export function shouldShowFixtureBanner() {
	return fixtureLoadSucceeded && fixturesActive();
}

function notify() {
	if (listener) listener(cache);
}

/**
 * @param {LivePayload | null} live
 * @returns {boolean}
 */
export function shouldShowStale(live) {
	if (lastOffline) return true;
	if (lastSnapshotStale) return true;
	if (live?.generated_at) {
		return isStaleGeneratedAt(live.generated_at);
	}
	return false;
}

/**
 * @returns {boolean}
 */
export function shouldShowQuota() {
	return lastQuotaError;
}

/**
 * @param {string} iso
 * @param {number} [nowMs]
 */
export function isStaleGeneratedAt(iso, nowMs = Date.now()) {
	const t = new Date(iso).getTime();
	if (Number.isNaN(t)) return true;
	return nowMs - t > 6 * 60 * 1000;
}

/**
 * @param {number} status
 * @returns {boolean}
 */
export function isQuotaStatus(status) {
	if (status == null) return false;
	if (status === 429) return true;
	if (status === 503 && lastSnapshotStale) return false;
	return status >= 500 && status < 600;
}

/**
 * @returns {Promise<LivePayload | null>}
 */
export async function fetchLive() {
	const fix = fixtureNameFromQuery();
	const url = fix ? `/dev/fixtures/live-${fix}.json` : "/api/live";
	const headers = etag && !fix ? /** @type {Record<string, string>} */ ({ "If-None-Match": etag }) : undefined;
	try {
		const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined;
		/** @type {RequestInit} */
		const init = {};
		if (headers) init.headers = headers;
		if (signal) init.signal = signal;
		const res = await fetch(url, init);
		lastHttpStatus = res.status;
		if (res.status === 304 && cache) {
			return cache;
		}
		if (!res.ok) {
			backoffMs = Math.min(backoffMs * 2, 10 * POLL_MS);
			lastOffline = false;
			lastQuotaError = false;
			lastSnapshotStale = false;
			if (fix) fixtureLoadSucceeded = false;
			if (res.status === 503) {
				try {
					const err = /** @type {{ stale?: boolean }} */ (await res.json());
					if (err?.stale) lastSnapshotStale = true;
					else lastQuotaError = true;
				} catch {
					lastQuotaError = true;
				}
			} else if (res.status === 429 || res.status >= 500) {
				lastQuotaError = true;
			}
			notify();
			return cache;
		}
		const data = /** @type {LivePayload} */ (await res.json());
		if (fix && fix !== "stale") {
			// Align fixture race identity to poll windows so cross-page navigation
			// within one cycle does not mint a newer generated_at and settle open bets.
			const bucket = Math.floor(Date.now() / POLL_MS) * POLL_MS;
			data.generated_at = new Date(bucket).toISOString();
		}
		const tag = res.headers.get("ETag");
		if (tag) etag = tag;
		cache = data;
		backoffMs = POLL_MS;
		lastQuotaError = false;
		lastSnapshotStale = false;
		lastOffline = false;
		fixtureLoadSucceeded = Boolean(fix);
		notify();
		return data;
	} catch {
		lastHttpStatus = 0;
		backoffMs = Math.min(backoffMs * 2, 10 * POLL_MS);
		lastQuotaError = false;
		lastOffline = true;
		if (fix) fixtureLoadSucceeded = false;
		notify();
		return cache;
	}
}

/**
 * @param {(live: LivePayload | null) => void} fn
 */
export function onLive(fn) {
	listener = fn;
}

/**
 * @returns {number | null}
 */
export function lastStatus() {
	return lastHttpStatus;
}

/**
 * @returns {LivePayload | null}
 */
export function getCachedLive() {
	return cache;
}

function schedule() {
	if (timer) clearTimeout(timer);
	if (document.hidden) {
		nextPollAtMs = null;
		return;
	}
	nextPollAtMs = Date.now() + backoffMs;
	timer = setTimeout(async () => {
		await fetchLive();
		schedule();
	}, backoffMs);
}

/**
 * Milliseconds since epoch when the next poll is scheduled, or null when paused.
 * @returns {number | null}
 */
export function nextPollAt() {
	return nextPollAtMs;
}

export function startPolling() {
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden) {
			fetchLive();
			schedule();
		} else if (timer) {
			clearTimeout(timer);
			timer = null;
		}
	});
	setInterval(() => notify(), STALE_RECHECK_MS);
	fetchLive();
	schedule();
}

/** Test hook: reset module state */
export function _resetApiStateForTests() {
	cache = null;
	etag = null;
	lastHttpStatus = null;
	lastQuotaError = false;
	lastSnapshotStale = false;
	lastOffline = false;
	fixtureLoadSucceeded = false;
	backoffMs = POLL_MS;
	nextPollAtMs = null;
}

/** @param {Partial<{ cache: LivePayload | null; etag: string | null; listener: typeof listener }>} o */
export function _setApiStateForTests(o) {
	if ("cache" in o) cache = o.cache ?? null;
	if ("etag" in o) etag = o.etag ?? null;
	if ("listener" in o) listener = o.listener ?? null;
}

export { notify as _notifyForTests };
