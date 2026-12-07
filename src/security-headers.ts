export const HSTS_VALUE = "max-age=63072000; includeSubDomains; preload";

export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

export const ALLOWED_HTTP_METHODS = "GET, HEAD";

export const X_CONTENT_TYPE_OPTIONS = "nosniff";

export const REFERRER_POLICY = "strict-origin-when-cross-origin";

export const COOP_VALUE = "same-origin";

export const PERMISSIONS_POLICY =
	"camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()";

/** Security headers for Worker-generated responses (JSON, redirects). */
export function workerSecurityHeaders(
	extra: Record<string, string> = {},
): Record<string, string> {
	return {
		"Strict-Transport-Security": HSTS_VALUE,
		"X-Content-Type-Options": X_CONTENT_TYPE_OPTIONS,
		"Content-Security-Policy": API_CSP,
		"Cross-Origin-Opener-Policy": COOP_VALUE,
		"Cross-Origin-Resource-Policy": "same-origin",
		"Referrer-Policy": REFERRER_POLICY,
		"Permissions-Policy": PERMISSIONS_POLICY,
		...extra,
	};
}

export function redirectResponse(location: string, status = 301): Response {
	return new Response(null, {
		status,
		headers: workerSecurityHeaders({ Location: location }),
	});
}
