/** Static (no browser) docs-page contracts: main-text baseline and HTML rules. Used by security-page.test.mjs. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export const DOCS_ROUTES = ["/security/", "/recruiters/"];

/** Normalised main text of the docs pages (guards against accidental copy changes). */
export const DOCS_MAIN_TEXT_BASELINE = {
	"public/recruiters/index.html":
		"Recruiters Peter Gilham — available now for contract or permanent roles in SRE , DevOps and AI infrastructure . At a glance 20 years in production; in crypto since 2020 US Central time — overlap with US and workable overlap with Europe Rates on request (day rate, monthly on-call, or salary band) Download CV (PDF) Good fits Crypto and Web3 iGaming AI and AI datacentres Recent employers (shareable) Merkle (Paradigm) · Credit Suisse · NOSIS · Algorand (Meld Gold) · Barclays Capital · Sky · BAE · Royal Bank of Scotland Contact Email pete@pagerpete.com Copy — or the links in the footer.",
	"public/security/index.html":
		"Security Status board Check it yourself I do not publish scanner results as fixed text on this page. Run the checks you care about and read the reports yourself: Mozilla HTTP Observatory securityheaders.com Qualys SSL Labs HSTS preload status internet.nl (web) internet.nl (mail) What's in place Each item below is something you can verify independently — not a promise of a particular scanner label. TLS 1.3 only — SSL Labs or your browser's connection details for https://pagerpete.com . HSTS — check the Strict-Transport-Security response header on any HTML page (for example with your browser's network tools or curl -sI https://pagerpete.com/ ). Content Security Policy without executable inline scripts — view source; shipped pages use external stylesheets and JavaScript only. Each page may include one non-executing application/ld+json data block for structured data; everything executable is external. Inspect the live Content-Security-Policy response header the same way. DNSSEC — internet.nl mail/web tests or your registrar's DNSSEC status. SPF, DKIM, and DMARC ( p=reject ) — internet.nl mail test or DNS lookups on the domain's TXT records. CI gates before deploy — every change runs lint, TypeScript checks, tests, and site/security checks in continuous integration before production deploy. security.txt — /.well-known/security.txt . How the site treats visitors Pages load first-party CSS and JavaScript only. I do not embed analytics scripts, advertising beacons, or other third-party page tags. The server keeps light, cookie-free visit counts: one tally per day, page and referring site (for example \"google\" or \"linkedin\"). It stores no IP addresses, cookies or browser details. If you send a message with the home page form, your message, the reply contact you give, your time zone and country are stored so I can answer you; nothing else. Cloudflare sits in front of the site on the free plan. They terminate TLS, apply my security headers on static assets, and process normal request metadata (IP address, user agent, and similar) as part of operating the edge — the same kind of visibility any reverse proxy has. What I don't claim No formal certification, audit, or penetration test report — this page is my own disclosure. One operator (me), not a 24/7 security operations center. Hosting on Cloudflare's free tier, with the limits that implies. Availability: the live 30-day uptime numbers on the status board , not five-nines marketing. Reporting a problem Email pete@pagerpete.com Copy with enough detail to reproduce the issue. The machine-readable contact file is at /.well-known/security.txt . For live uptime, see the status board .",
};

const DOCS_HTML = [
	"public/security/index.html",
	"public/recruiters/index.html",
];

const RETRO_CLASS_RE =
	/\b(pixel-type-|doc-section-icon|doc-icon-rows|sev-sprite|zx-|btn-phos)\b/;

/** @param {string} rel path under repo root */
export function extractMainText(rel) {
	const html = readFileSync(path.join(ROOT, rel), "utf8");
	const m = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
	assert.ok(m, `missing <main> in ${rel}`);
	return m[1]
		.replace(/<script[\s\S]*?<\/script>/gi, "")
		.replace(/<style[\s\S]*?<\/style>/gi, "")
		.replace(/<[^>]+>/g, " ")
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, "&")
		.replace(/&gt;/g, ">")
		.replace(/&lt;/g, "<")
		.replace(/\s+/g, " ")
		.trim();
}

/** Static HTML contract for the security page body. */
export function assertDocsHtmlStatic() {
	for (const rel of DOCS_HTML) {
		const html = readFileSync(path.join(ROOT, rel), "utf8");
		const mainStart = html.indexOf("<main");
		const mainEnd = html.indexOf("</main>", mainStart);
		const main = html.slice(mainStart, mainEnd);
		assert.doesNotMatch(main, /<img\b/i, `${rel} must not contain img`);
		assert.doesNotMatch(
			main,
			RETRO_CLASS_RE,
			`${rel} must not use retro doc classes`,
		);
		assert.doesNotMatch(main, /crispEdges/i, `${rel} must not use crispEdges`);
		assert.doesNotMatch(
			main,
			/shape-rendering/i,
			`${rel} must not inline SVG chrome`,
		);
	}
}
