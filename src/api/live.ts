import { LIVE_SNAPSHOT_KEY, type LiveSnapshot } from "../contract.ts";
import { getSnapshot } from "../db/queries.ts";
import { jsonResponse, stripBody } from "../http/responses.ts";
import { workerSecurityHeaders } from "../security-headers.ts";
import { logApiError } from "./health.ts";

/** Browser-facing TTL; set on every response so zone cache rules cannot widen it. */
export const LIVE_BROWSER_CACHE_CONTROL = "public, max-age=60, must-revalidate";

function stripInternal(snap: LiveSnapshot): LiveSnapshot {
	const copy = { ...snap } as LiveSnapshot & { _state?: unknown };
	delete copy._state;
	return copy;
}

export function liveCacheKey(request: Request): Request {
	const url = new URL(request.url);
	url.search = "";
	return new Request(url.toString(), { method: "GET" });
}

function etagFromSnapshot(generatedAt: string): string {
	return `"${generatedAt}"`;
}

/** Weak comparison (RFC 9110 §13.1.2): `W/` prefixes are ignored. */
function normalizeEtagCandidate(raw: string): string {
	const s = raw.trim();
	return s.startsWith("W/") ? s.slice(2).trim() : s;
}

function ifNoneMatchMatches(request: Request, etag: string): boolean {
	const raw = request.headers.get("If-None-Match");
	if (!raw) return false;
	const target = normalizeEtagCandidate(etag);
	return raw
		.split(",")
		.map(normalizeEtagCandidate)
		.some((c) => c === "*" || c === target);
}

function withLiveBrowserCache(response: Response): Response {
	const headers = new Headers(response.headers);
	headers.set("Cache-Control", LIVE_BROWSER_CACHE_CONTROL);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

function notModifiedResponse(etag: string): Response {
	const headers = workerSecurityHeaders();
	headers.ETag = etag;
	headers["Cache-Control"] = LIVE_BROWSER_CACHE_CONTROL;
	return new Response(null, { status: 304, headers });
}

export async function handleLiveRequest(
	request: Request,
	db: D1Database,
	ctx: ExecutionContext,
	isHead: boolean,
): Promise<Response> {
	const cache = caches.default;
	const cacheRequest = liveCacheKey(request);
	const cached = await cache.match(cacheRequest);
	if (cached) {
		const etag = cached.headers.get("ETag");
		if (etag && ifNoneMatchMatches(request, etag)) {
			return notModifiedResponse(etag);
		}
		return withLiveBrowserCache(isHead ? stripBody(cached) : cached);
	}

	try {
		const row = await getSnapshot<LiveSnapshot>(db, LIVE_SNAPSHOT_KEY);
		if (!row) {
			return jsonResponse({ stale: true }, 503, {}, isHead);
		}
		const etag = etagFromSnapshot(row.generated_at);
		const body = stripInternal(row.json);
		const response = jsonResponse(body, 200, {
			"Cache-Control": LIVE_BROWSER_CACHE_CONTROL,
			ETag: etag,
		});
		ctx.waitUntil(cache.put(cacheRequest, response.clone()));
		if (ifNoneMatchMatches(request, etag)) return notModifiedResponse(etag);
		return isHead ? stripBody(response) : response;
	} catch (err) {
		logApiError("live_fetch_failed", err);
		throw err;
	}
}
