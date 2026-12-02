import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { computeStamps } from "../scripts/stamp-assets.mjs";
import {
	assertDocsHtmlStatic,
	DOCS_MAIN_TEXT_BASELINE,
	extractMainText,
} from "./docs-static.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECURITY_HTML = path.join(ROOT, "public/security/index.html");
const SITEMAP = path.join(ROOT, "public/sitemap.xml");

const html = readFileSync(SECURITY_HTML, "utf8");
const sitemap = readFileSync(SITEMAP, "utf8");

describe("security page", () => {
	it("loads scroll-boot then tap.js module", async () => {
		const stamps = await computeStamps();
		const tapV = stamps.get("js/tap.js");
		const bootV = stamps.get("js/scroll-boot.js");
		const scripts = [...html.matchAll(/<script\b[^>]*>/gi)]
			.map((m) => m[0])
			.filter((t) => !/type="application\/ld\+json"/.test(t));
		assert.equal(scripts.length, 2);
		assert.match(
			scripts[0],
			new RegExp(`src="/js/scroll-boot\\.js\\?v=${bootV}"`),
		);
		assert.doesNotMatch(scripts[0], /type="module"/);
		assert.match(scripts[1], /type="module"/);
		assert.match(scripts[1], new RegExp(`src="/js/tap\\.js\\?v=${tapV}"`));
	});

	it("has no img, iframe, or style attributes", () => {
		assert.doesNotMatch(html, /<img\b/i);
		assert.doesNotMatch(html, /<iframe\b/i);
		assert.doesNotMatch(html, /\sstyle="/i);
	});

	it("uses external https links only inside anchor href in main content", () => {
		const mainStart = html.indexOf("<main");
		const mainEnd = html.indexOf("</main>", mainStart);
		const main = html
			.slice(mainStart, mainEnd)
			.replace(/<code>[\s\S]*?<\/code>/gi, "");
		const hrefRe = /\shref="([^"]+)"/gi;
		let m;
		while ((m = hrefRe.exec(main))) {
			const href = m[1];
			if (
				href.startsWith("/") ||
				href.startsWith("mailto:") ||
				href.startsWith("#")
			)
				continue;
			assert.match(href, /^https:\/\//, `external href must be https: ${href}`);
		}
		const offSite = [...main.matchAll(/https:\/\/[^\s"'<>]+/gi)].map(
			(x) => x[0],
		);
		for (const url of offSite) {
			const plain = url.replace(/&amp;/g, "&");
			const inHref =
				main.includes(`href="${url}"`) || main.includes(`href="${plain}"`);
			assert.ok(inHref, `external URL must appear only in href: ${url}`);
		}
	});

	it("is listed in sitemap.xml", () => {
		assert.match(sitemap, /https:\/\/pagerpete\.com\/security\//);
	});
});

describe("docs pages", () => {
	it("have no img or retro markup in main", () => {
		assertDocsHtmlStatic();
	});

	it("preserve extracted main text", () => {
		for (const [rel, before] of Object.entries(DOCS_MAIN_TEXT_BASELINE)) {
			const after = extractMainText(rel);
			assert.equal(after, before, `text changed for ${rel}`);
		}
	});
});
