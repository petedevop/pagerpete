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

	it("points at the same day shapes as the data page, with no fees", () => {
		assert.match(html, /One day a week, two days, or a full week/);
		assert.doesNotMatch(html, /\$3,950|\$7,950|\$19,500|>Pricing</);
		assert.match(read("data/index.html"), /One Day a Week/);
		assert.doesNotMatch(read("data/index.html"), /\$3,950|\$7,950|\$19,500/);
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
