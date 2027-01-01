/** Permanent redirects for retired pages (GET/HEAD only). */
const LEGACY_REDIRECTS: Readonly<Record<string, string>> = {
	"/cv": "/sre/#cv",
	"/status": "/sre/",
	// Incident-era pages, retired 2026-11-30.
	"/runbook": "/sre/",
	"/postmortems": "/sre/",
	// Data for Funds marketing page moved from /ai/ to /data/.
	"/ai": "/data/",
	// FDE is now the homepage.
	"/fde": "/",
	// Optional caps path people type by hand.
	"/SRE": "/sre/",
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
	const legacy = LEGACY_REDIRECTS[p];
	if (legacy) return legacy;
	// Bare /sre only (not /sre/ or /sre/index.html — those are the live page).
	if (pathname === "/sre") return "/sre/";
	if (pathname === "/data") return "/data/";
	// Older training-data path was /training-data/; page is now at /data/.
	if (p === "/training-data") return "/data/";
	// Sample (and other) assets under /training-data/… still live under /ai/….
	if (pathname.startsWith("/training-data/")) {
		return `/ai/${pathname.slice("/training-data/".length)}`;
	}
	return null;
}
