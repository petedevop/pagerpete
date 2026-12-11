import {
	ALLOWED_HTTP_METHODS,
	workerSecurityHeaders,
} from "./security-headers.ts";

export const MTA_STS_HOST = "mta-sts.pagerpete.com";

export const MTA_STS_WELL_KNOWN = "/.well-known/mta-sts.txt";

/** Short cache while enforcement is new; senders re-fetch policy after one week. */
export const MTA_STS_MAX_AGE_SEC = 604800;

export const MTA_STS_POLICY = `version: STSv1
mode: enforce
mx: mail.protonmail.ch
mx: mailsec.protonmail.ch
max_age: ${MTA_STS_MAX_AGE_SEC}
`;

/**
 * MTA-STS host (`mta-sts.pagerpete.com`). Serves `/.well-known/mta-sts.txt` in Worker
 * code. Other paths on this host are not special-cased here; `/css/*`, `/js/*`, `/img/*`,
 * and `/fonts/*` are served as static assets on every custom domain via `run_worker_first`
 * exclusions in `wrangler.jsonc` (see docs/ARCHITECTURE.md).
 */
export function handleMtaStsRequest(
	request: Request,
	url: URL,
): Response | null {
	if (url.hostname !== MTA_STS_HOST) return null;

	const method = request.method.toUpperCase();
	if (method !== "GET" && method !== "HEAD") {
		return new Response(null, {
			status: 405,
			headers: workerSecurityHeaders({ Allow: ALLOWED_HTTP_METHODS }),
		});
	}

	if (url.pathname === MTA_STS_WELL_KNOWN) {
		return new Response(method === "HEAD" ? null : MTA_STS_POLICY, {
			status: 200,
			headers: workerSecurityHeaders({
				"Content-Type": "text/plain; charset=utf-8",
				"Cache-Control": "public, max-age=3600",
			}),
		});
	}

	return new Response("Not found", {
		status: 404,
		headers: workerSecurityHeaders({
			"Content-Type": "text/plain; charset=utf-8",
		}),
	});
}
