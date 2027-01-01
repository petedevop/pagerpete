import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(path.join(ROOT, "public", file), "utf8");
const html = read("startups/index.html");

describe("startups page", () => {
	it("is indexable, canonical and in the sitemap", () => {
		assert.doesNotMatch(html, /noindex/);
		assert.match(
			html,
			/<link rel="canonical" href="https:\/\/pagerpete\.com\/startups\/">/,
		);
		assert.match(read("sitemap.xml"), /pagerpete\.com\/startups\//);
	});

	it("has no img, iframe, or style attributes", () => {
		assert.doesNotMatch(html, /<(?:img|iframe)\b/i);
		assert.doesNotMatch(html, /\sstyle="/i);
	});

	it("quotes the same starting plan as the home page", () => {
		assert.match(html, /From \$3,950 a month/);
		assert.match(read("data/index.html"), /Feed is \$3,950 a month/);
	});

	it("offers on-call cover and a call", () => {
		assert.match(html, /href="\/sre\/"/);
		assert.match(html, /href="https:\/\/cal\.com\/pagerpete\/chat"/);
	});
});

describe("privacy wording", () => {
	it("makes no promise that feeds hold no personal data", () => {
		assert.doesNotMatch(read("index.html"), /personal (?:data|fields)/i);
	});
});
