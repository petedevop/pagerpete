import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { computeStamps } from "../scripts/stamp-assets.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const RECRUITERS_HTML = path.join(ROOT, "public/recruiters/index.html");
const SITEMAP = path.join(ROOT, "public/sitemap.xml");

const html = readFileSync(RECRUITERS_HTML, "utf8");
const sitemap = readFileSync(SITEMAP, "utf8");

describe("recruiters page", () => {
	it("loads the tap.js module", async () => {
		const stamps = await computeStamps();
		const tapV = stamps.get("js/tap.js");
		const scripts = [...html.matchAll(/<script\b[^>]*>/gi)]
			.map((m) => m[0])
			.filter((t) => !/type="application\/ld\+json"/.test(t));
		assert.equal(scripts.length, 1);
		assert.match(scripts[0], /type="module"/);
		assert.match(scripts[0], new RegExp(`src="/js/tap\\.js\\?v=${tapV}"`));
	});

	it("has no img, iframe, or style attributes", () => {
		assert.doesNotMatch(html, /<img\b/i);
		assert.doesNotMatch(html, /<iframe\b/i);
		assert.doesNotMatch(html, /\sstyle="/i);
	});

	it("canonical is stable without query params", () => {
		assert.match(
			html,
			/<link rel="canonical" href="https:\/\/pagerpete\.com\/recruiters\/">/,
		);
		assert.doesNotMatch(html, /canonical[^>]+[?&]ref=/);
	});

	it("states the Mexico City location and publishes no rate numbers", () => {
		assert.match(html, /based in Mexico City/);
		assert.doesNotMatch(html, /living in Mexico/i);
		assert.doesNotMatch(html, /\$[0-9]/);
	});

	it("links CV PDF like the home page", () => {
		assert.match(html, /href="\/cv\/Peter-Gilham-CV\.pdf"/);
	});

	it("is noindex and kept out of sitemap.xml", () => {
		assert.match(html, /<meta name="robots" content="noindex/);
		assert.doesNotMatch(sitemap, /recruiters/);
	});
});
