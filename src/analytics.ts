/**
 * Light, cookie-free page-view tallies. One D1 row per UTC day x page x
 * traffic-source bucket. Nothing identifying is stored: no IP, no user agent,
 * no full referrer URL. Writes stop for the day once the cap is reached.
 */
import { VISITOR_WRITES } from "./budget.ts";

/** Pages worth counting; anything else is ignored (bounds row cardinality). */
const COUNTED_PATHS = new Set([
	"/",
	"/security/",
	"/recruiters/",
	"/startups/",
	"/sre/",
	"/data/",
	"/fde/",
	"/weekly/",
	"/case-studies/ai-datacentres/",
	"/case-studies/ai-datacentres/data-room/",
]);

const RECRUITER_REF_RE = /^[a-z0-9-]{1,40}$/;

/** Normalise ?ref= on /recruiters/ for page-view bucketing (agency slug). */
export function sanitizeRecruiterRef(raw: string): string | null {
	const slug = raw.trim().toLowerCase();
	if (!slug || slug.length > 40) return null;
	return RECRUITER_REF_RE.test(slug) ? slug : null;
}

function pageViewSource(request: Request, url: URL, path: string): string {
	if (path === "/recruiters/") {
		const ref = url.searchParams.get("ref");
		if (ref) {
			const slug = sanitizeRecruiterRef(ref);
			if (slug) return `ref:${slug}`;
		}
	}
	return sourceBucket(request.headers.get("referer"), "pagerpete.com");
}

const SOURCE_RULES: ReadonlyArray<[string, RegExp]> = [
	["google", /(^|\.)google\./],
	["bing", /(^|\.)bing\.com$/],
	["duckduckgo", /(^|\.)duckduckgo\.com$/],
	["linkedin", /(^|\.)(linkedin\.com|lnkd\.in)$/],
	["x", /(^|\.)(x\.com|twitter\.com|t\.co)$/],
	["telegram", /(^|\.)(t\.me|telegram\.org)$/],
	["github", /(^|\.)github\.com$/],
	["reddit", /(^|\.)reddit\.com$/],
	["news.ycombinator", /(^|\.)news\.ycombinator\.com$/],
];

/** Sent by `make tour-live` so the owner's own test runs are not counted. */
export const TOUR_HEADER = "x-pp-tour";

// Known link-preview fetchers (plain name; not a banned copy token).
export const BOT_UA =
	/bot|crawl|spider|slurp|preview|fetch|monitor|uptime|hetrix|curl|wget|python|httpclient|headless|lighthouse|facebookexternalhit|embedly|whatsapp/i;

const UTM_RE = /^[a-z0-9_.-]{1,40}$/;

/** Normalise utm_source / utm_campaign from clients or landing URLs. */
export function sanitizeUtm(raw: string): string {
	const slug = raw.trim().toLowerCase();
	if (!slug || slug.length > 40) return "";
	return UTM_RE.test(slug) ? slug : "";
}

/** Skip bot, tour and empty user-agent traffic for conversion events. */
export function isSkippableAnalyticsClient(request: Request): boolean {
	const ua = request.headers.get("user-agent") ?? "";
	if (!ua || BOT_UA.test(ua)) return true;
	if (request.headers.has(TOUR_HEADER)) return true;
	return false;
}

const VISITOR_WRITE_CAP_SQL = `(SELECT COALESCE(SUM(n), 0) FROM page_views WHERE day = ?1)
			 + (SELECT COALESCE(SUM(n), 0) FROM events WHERE day = ?1)`;

/** Bucket a Referer header into a small fixed set of sources. */
export function sourceBucket(referer: string | null, siteHost: string): string {
	if (!referer) return "direct";
	let host: string;
	try {
		host = new URL(referer).hostname.toLowerCase();
	} catch {
		return "other";
	}
	if (host === siteHost || host === `www.${siteHost}`) return "internal";
	for (const [name, re] of SOURCE_RULES) {
		if (re.test(host)) return name;
	}
	return "other";
}

/** Normalise a request path to a counted page, or null to skip. */
export function countedPath(pathname: string): string | null {
	const full = pathname.endsWith("/") ? pathname : `${pathname}/`;
	// Every weekly issue counts as the report: one row, however many issues.
	const p = full.replace(/^\/weekly\/\d{4}-\d{2}-\d{2}\/$/, "/weekly/");
	if (pathname === "/" || pathname === "/index.html") return "/";
	return COUNTED_PATHS.has(p) ? p : null;
}

/** Should this request count as a human page view? */
export function isCountableView(request: Request, url: URL): string | null {
	if (request.method.toUpperCase() !== "GET") return null;
	const dest = request.headers.get("sec-fetch-dest");
	if (dest && dest !== "document") return null;
	const purpose =
		request.headers.get("sec-purpose") ?? request.headers.get("purpose");
	if (purpose && /prefetch|prerender/i.test(purpose)) return null;
	const ua = request.headers.get("user-agent") ?? "";
	if (!ua || BOT_UA.test(ua)) return null;
	if (url.searchParams.has("fixtures")) return null;
	if (request.headers.has(TOUR_HEADER)) return null;
	return countedPath(url.pathname);
}

function utcDay(now: Date = new Date()): string {
	return now.toISOString().slice(0, 10);
}

/** Upsert +1, but only while today's total is under the cap. */
export async function recordPageView(
	db: D1Database,
	path: string,
	source: string,
	now: Date = new Date(),
): Promise<boolean> {
	const day = utcDay(now);
	const res = await db
		.prepare(
			`INSERT INTO page_views (day, path, source, n)
			 SELECT ?1, ?2, ?3, 1
			 WHERE ${VISITOR_WRITE_CAP_SQL} < ?4
			 ON CONFLICT (day, path, source) DO UPDATE SET n = n + 1`,
		)
		.bind(day, path, source, VISITOR_WRITES.pageViewsPerDayMax)
		.run();
	return (res.meta.changes ?? 0) > 0;
}

/** Upsert +1 for a named conversion (book_click, cv_download, lead_ok, …). */
export async function recordEvent(
	db: D1Database,
	name: string,
	utmSource: string,
	utmCampaign: string,
	now: Date = new Date(),
): Promise<boolean> {
	const day = utcDay(now);
	const res = await db
		.prepare(
			`INSERT INTO events (day, name, utm_source, utm_campaign, n)
			 SELECT ?1, ?2, ?3, ?4, 1
			 WHERE ${VISITOR_WRITE_CAP_SQL} < ?5
			 ON CONFLICT (day, name, utm_source, utm_campaign) DO UPDATE SET n = n + 1`,
		)
		.bind(day, name, utmSource, utmCampaign, VISITOR_WRITES.pageViewsPerDayMax)
		.run();
	return (res.meta.changes ?? 0) > 0;
}

/** Count a page view in the background; never affects the response. */
export function trackPageView(
	request: Request,
	url: URL,
	db: D1Database,
	ctx: ExecutionContext,
): void {
	const path = isCountableView(request, url);
	if (!path) return;
	const source = pageViewSource(request, url, path);
	ctx.waitUntil(
		recordPageView(db, path, source).catch((err) => {
			console.error(
				JSON.stringify({
					event: "page_view_error",
					name: err instanceof Error ? err.name : "Error",
				}),
			);
		}),
	);
}
