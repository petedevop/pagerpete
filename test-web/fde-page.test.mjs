import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(ROOT, "public/index.html"), "utf8");
const sitemap = readFileSync(path.join(ROOT, "public/sitemap.xml"), "utf8");

describe("FDE homepage", () => {
	it("is the site root and points Data for Funds at /data/", () => {
		assert.match(
			html,
			/<body class="page-home page-shell page-training page-fde">/,
		);
		assert.match(
			html,
			/<link rel="canonical" href="https:\/\/pagerpete\.com\/">/,
		);
		assert.match(html, /From Discussion/);
		assert.match(html, /href="\/data\/">Data for Funds</);
		assert.match(sitemap, /https:\/\/pagerpete\.com\/</);
		assert.doesNotMatch(sitemap, /https:\/\/pagerpete\.com\/fde\//);
	});

	it("lists offers in the asked order, with work folded away", () => {
		const titles = [
			...html.matchAll(/<h3 class="td-feature-title">([^<]+)</g),
		].map((m) => m[1]);
		assert.deepEqual(titles.slice(0, 6), [
			"Private AI",
			"Apps and Websites",
			"Security, Infrastructure and Cloud",
			"Data Collection",
			"Databases and Warehouses",
			"Reports and Alerts",
		]);
		assert.match(html, /id="work-fold-btn"/);
		assert.match(html, /id="work-fold"[^>]*hidden/);
		assert.match(
			html,
			/data-incident-src="\/incidents\/fde\/argo-cd-deleted-production"/,
		);
		assert.doesNotMatch(
			html,
			/data-incident-src="\/incidents\/fde\/[^"]+\.html"/,
		);
		assert.doesNotMatch(html, /99\.9% uptime|Dungeons/);
		assert.match(html, /We talk as often as the work needs/);
	});

	it("offers one day, two days or five, without fees", () => {
		assert.match(html, /Ways to Work Together/);
		assert.match(html, /One Day a Week/);
		assert.match(html, /Two Days a Week/);
		assert.match(html, /Five Days a Week/);
		assert.match(html, /available when the work needs/);
		assert.match(html, /Fractional or full-time/);
		assert.doesNotMatch(html, /\$3,950|\$7,950|\$19,500|>Pricing</);
	});

	it("puts map controls in the record head", () => {
		assert.match(html, /class="home-proof-head"/);
		assert.match(
			html,
			/class="home-proof-controls"[\s\S]*aria-label="Previous campus"/,
		);
		assert.match(
			html,
			/class="home-proof-btn home-proof-play" aria-label="Pause"/,
		);
		assert.doesNotMatch(html, />Pause</);
	});
});
