import { trackPageView } from "./analytics.ts";
import { handleEventRequest } from "./api/event.ts";
import { handleLeadRequest } from "./api/lead.ts";
import { handleApiRequest } from "./api/routes.ts";
import type { Env } from "./contract.ts";
import { cronToJob } from "./cron.ts";
import { methodNotAllowed } from "./http/responses.ts";
import { runDailyJobSafe } from "./jobs/daily.ts";
import { runProbeJobSafe } from "./jobs/probe.ts";
import { handleMtaStsRequest } from "./mta-sts.ts";
import { lookupLegacyRedirect } from "./redirects.ts";
import {
	CAPEX_PAGE_CSP,
	redirectResponse,
	workerSecurityHeaders,
} from "./security-headers.ts";

function shouldRedirectHttpToHttps(request: Request, url: URL): boolean {
	if (url.protocol !== "http:") return false;
	if (
		url.hostname !== "pagerpete.com" &&
		url.hostname !== "www.pagerpete.com" &&
		url.hostname !== "mta-sts.pagerpete.com"
	) {
		return false;
	}
	// Wrangler dev uses production hostnames without Cloudflare edge headers.
	if (!request.headers.has("cf-ray")) return false;
	return true;
}

/**
 * Cloudflare preview URLs (`<version>-pagerpete.<acct>.workers.dev`) share the
 * production D1, so previews never record leads or page views, and ask not to
 * be indexed.
 */
export function isPreviewHost(url: URL): boolean {
	return url.hostname.endsWith(".workers.dev");
}

function withNoindex(res: Response): Response {
	const out = new Response(res.body, res);
	out.headers.set("X-Robots-Tag", "noindex, nofollow");
	return out;
}

/** Dev fixtures and the page template are for wrangler dev only. */
function devAssetBlocked(url: URL): boolean {
	if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
		return false;
	}
	let p: string;
	try {
		p = decodeURIComponent(url.pathname);
	} catch {
		return true;
	}
	p = p.toLowerCase().replace(/[\\/]+/g, "/");
	return p === "/dev" || p.startsWith("/dev/");
}

function fetchErrorResponse(url: URL): Response {
	const headers = workerSecurityHeaders({
		"Cache-Control": "no-store",
	});
	if (url.pathname.startsWith("/api/")) {
		return new Response(JSON.stringify({ error: "internal" }), {
			status: 500,
			headers: {
				...headers,
				"Content-Type": "application/json",
			},
		});
	}
	return new Response("Internal error", {
		status: 500,
		headers: {
			...headers,
			"Content-Type": "text/plain; charset=utf-8",
		},
	});
}

async function handleFetch(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
): Promise<Response> {
	const url = new URL(request.url);
	if (shouldRedirectHttpToHttps(request, url)) {
		url.protocol = "https:";
		url.port = "";
		return redirectResponse(url.toString(), 301);
	}
	if (url.hostname === "www.pagerpete.com") {
		url.protocol = "https:";
		url.hostname = "pagerpete.com";
		url.port = "";
		return redirectResponse(url.toString(), 301);
	}

	const mtaSts = handleMtaStsRequest(request, url);
	if (mtaSts) return mtaSts;

	const method = request.method.toUpperCase();
	const preview = isPreviewHost(url);
	if (url.pathname === "/api/lead" || url.pathname === "/api/event") {
		if (method === "POST" && preview) {
			return new Response(JSON.stringify({ error: "preview" }), {
				status: 403,
				headers: workerSecurityHeaders({
					"Cache-Control": "no-store",
					"Content-Type": "application/json",
				}),
			});
		}
		if (url.pathname === "/api/lead" && method === "POST") {
			return await handleLeadRequest(request, env, ctx);
		}
		if (url.pathname === "/api/event" && method === "POST") {
			return await handleEventRequest(request, env, ctx);
		}
		return new Response(null, {
			status: 405,
			headers: workerSecurityHeaders({ Allow: "POST" }),
		});
	}
	if (method !== "GET" && method !== "HEAD") {
		return methodNotAllowed();
	}

	const legacyRedirect = lookupLegacyRedirect(url.pathname, request.method);
	if (legacyRedirect) {
		const dest = new URL(legacyRedirect, url.origin);
		dest.search = url.search;
		return redirectResponse(dest.toString(), 301);
	}
	if (url.pathname.startsWith("/api/")) {
		return await handleApiRequest(request, env, ctx);
	}
	if (devAssetBlocked(url)) {
		return new Response("Not found", {
			status: 404,
			headers: workerSecurityHeaders({
				"Content-Type": "text/plain; charset=utf-8",
			}),
		});
	}
	if (!preview) trackPageView(request, url, env.DB, ctx);
	const assetRes = await env.ASSETS.fetch(request);
	if (url.pathname.startsWith("/case-studies/ai-datacentres/") && assetRes.ok) {
		const headers = new Headers(assetRes.headers);
		headers.set("Content-Security-Policy", CAPEX_PAGE_CSP);
		return new Response(assetRes.body, {
			status: assetRes.status,
			statusText: assetRes.statusText,
			headers,
		});
	}
	return assetRes;
}

export default {
	fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const preview = isPreviewHost(new URL(request.url));
		return handleFetch(request, env, ctx)
			.then((res) => (preview ? withNoindex(res) : res))
			.catch((err) => {
				const url = new URL(request.url);
				const name = err instanceof Error ? err.name : "Error";
				console.error(
					JSON.stringify({
						event: "fetch_error",
						name,
						path: url.pathname,
					}),
				);
				return fetchErrorResponse(url);
			});
	},

	async scheduled(
		controller: ScheduledController,
		env: Env,
		_ctx: ExecutionContext,
	): Promise<void> {
		try {
			let job = cronToJob(controller.cron);
			if (job === null) {
				// Deploy config drifted from CRON_SCHEDULES (e.g. */2 vs */1). Run the
				// probe anyway so a cadence mismatch degrades instead of going silent.
				console.error(
					JSON.stringify({ event: "unknown_cron", cron: controller.cron }),
				);
				job = "probe";
			}
			if (job === "probe") {
				await runProbeJobSafe(env.DB, new Request("https://pagerpete.com/"));
			} else if (job === "daily") {
				await runDailyJobSafe(env.DB);
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			console.error(
				JSON.stringify({
					event: "scheduled_failed",
					cron: controller.cron,
					error: msg,
				}),
			);
			throw err;
		}
	},
} satisfies ExportedHandler<Env>;
