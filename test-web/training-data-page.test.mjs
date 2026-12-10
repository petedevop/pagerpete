import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { computeStamps } from "../scripts/stamp-assets.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(
	path.join(ROOT, "public/training-data/index.html"),
	"utf8",
);
const sitemap = readFileSync(path.join(ROOT, "public/sitemap.xml"), "utf8");

describe("training-data page", () => {
	it("loads only the tap.js module", async () => {
		const tapV = (await computeStamps()).get("js/tap.js");
		const scripts = [...html.matchAll(/<script\b[^>]*>/gi)]
			.map((m) => m[0])
			.filter((t) => !/type="application\/ld\+json"/.test(t));
		assert.equal(scripts.length, 1);
		assert.match(scripts[0], new RegExp(`src="/js/tap\\.js\\?v=${tapV}"`));
	});

	it("uses the home page layout", () => {
		assert.match(html, /<body class="page-home page-shell page-training">/);
		assert.match(html, /class="scene scene-hero"/);
		assert.match(html, /class="faq-item"/);
	});

	it("is indexable, canonical and in sitemap.xml", () => {
		assert.match(
			html,
			/<link rel="canonical" href="https:\/\/pagerpete\.com\/training-data\/">/,
		);
		assert.doesNotMatch(html, /name="robots" content="noindex/);
		assert.match(sitemap, /https:\/\/pagerpete\.com\/training-data\//);
	});

	it("has no inline styles and publishes no prices", () => {
		assert.doesNotMatch(html, /\sstyle="/i);
		assert.doesNotMatch(html, /\$[0-9]/);
	});
});
