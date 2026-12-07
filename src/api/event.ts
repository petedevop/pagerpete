/**
 * POST /api/event — cookie-free conversion clicks (book, CV download).
 * Same-origin JSON only; no IP, user agent or cookies are stored.
 */
import {
	isSkippableAnalyticsClient,
	recordEvent,
	sanitizeUtm,
} from "../analytics.ts";
import type { Env } from "../contract.ts";
import { jsonResponse } from "../http/responses.ts";
import { originAllowed } from "./lead.ts";

const EVENT_LIMITS = { maxBodyBytes: 512 } as const;
const NO_STORE = { "Cache-Control": "no-store" };
const ALLOWED = new Set(["book_click", "cv_download"]);

export function parseEventBody(body: unknown): {
	name: string;
	utm_source: string;
	utm_campaign: string;
} | null {
	if (!body || typeof body !== "object") return null;
	const b = body as Record<string, unknown>;
	const name = typeof b.name === "string" ? b.name.trim() : "";
	if (!ALLOWED.has(name)) return null;
	return {
		name,
		utm_source: sanitizeUtm(
			typeof b.utm_source === "string" ? b.utm_source : "",
		),
		utm_campaign: sanitizeUtm(
			typeof b.utm_campaign === "string" ? b.utm_campaign : "",
		),
	};
}

export async function handleEventRequest(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
): Promise<Response> {
	if (!originAllowed(request.headers.get("origin"), request.url)) {
		return jsonResponse({ error: "forbidden" }, 403, NO_STORE);
	}
	if (
		!(request.headers.get("content-type") ?? "").includes("application/json")
	) {
		return new Response(null, { status: 415, headers: NO_STORE });
	}
	if (isSkippableAnalyticsClient(request)) {
		return new Response(null, { status: 204, headers: NO_STORE });
	}
	const declared = Number(request.headers.get("content-length") ?? "0");
	if (declared > EVENT_LIMITS.maxBodyBytes) {
		return new Response(null, { status: 413, headers: NO_STORE });
	}
	const raw = await request.text();
	if (raw.length > EVENT_LIMITS.maxBodyBytes) {
		return new Response(null, { status: 413, headers: NO_STORE });
	}
	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		return new Response(null, { status: 400, headers: NO_STORE });
	}
	const parsed = parseEventBody(body);
	if (!parsed) {
		return new Response(null, { status: 204, headers: NO_STORE });
	}
	ctx.waitUntil(
		recordEvent(
			env.DB,
			parsed.name,
			parsed.utm_source,
			parsed.utm_campaign,
		).catch((err) => {
			console.error(
				JSON.stringify({
					event: "conversion_event_error",
					name: err instanceof Error ? err.name : "Error",
				}),
			);
		}),
	);
	return new Response(null, { status: 204, headers: NO_STORE });
}
