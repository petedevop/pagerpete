/** Permanent redirects for retired pages (GET/HEAD only). */
const LEGACY_REDIRECTS: Readonly<Record<string, string>> = {
	"/cv": "/#cv",
	"/status": "/",
	// Incident-era pages, retired 2026-11-30.
	"/runbook": "/",
	"/postmortems": "/",
};

/**
 * @param pathname Request pathname (may include /index.html).
 * @param method HTTP method.
 * @returns Target path (with trailing slash where applicable) or null.
 */
export function lookupLegacyRedirect(
	pathname: string,
	method: string,
): string | null {
	if (method !== "GET" && method !== "HEAD") return null;
	let p = pathname;
	if (p.endsWith("/index.html")) {
		p = p.slice(0, -"/index.html".length);
	}
	if (p.length > 1 && p.endsWith("/")) {
		p = p.slice(0, -1);
	}
	return LEGACY_REDIRECTS[p] ?? null;
}
