import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { computeStamps } from "../scripts/stamp-assets.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(ROOT, "public/data/index.html"), "utf8");
const sitemap = readFileSync(path.join(ROOT, "public/sitemap.xml"), "utf8");

describe("training-data page", () => {
	it("loads tap.js, the pay tooltip and the composer module", async () => {
		const stamps = await computeStamps();
		const scripts = [...html.matchAll(/<script\b[^>]*>/gi)]
			.map((m) => m[0])
			.filter((t) => !/type="application\/ld\+json"/.test(t));
		const want = [
			"js/tap.js",
			"js/payments-tip.js",
			"js/training.js",
			"js/home-proof.js",
		];
		assert.equal(scripts.length, want.length);
		want.forEach((f, i) => {
			const v = stamps.get(f);
			assert.match(
				scripts[i],
				new RegExp(`src="/${f.replace(".", "\\.")}\\?v=${v}"`),
			);
		});
	});

	it("has the Page Pete composer, tagged as a training-data lead", () => {
		assert.match(html, /id="page"/);
		assert.match(html, /<form id="compose-form"/);
		assert.match(
			html,
			/<input type="hidden" id="compose-service" name="service" value="training">/,
		);
		assert.match(
			html,
			/placeholder="What signal are you researching\?&#10;Ask about a plan\."/,
		);
		assert.match(html, /id="prev-tip-btn"[^>]*aria-describedby="prev-tip"/);
		assert.match(
			html,
			/id="prev-tip"[^>]*>[\s\S]*Barclays Capital[\s\S]*Paradigm/,
		);
		assert.match(
			html,
			/id="face-sre-career"[^>]*href="\/sre\/"[^>]*>Track Record</,
		);
		assert.match(
			html,
			/id="face-cv" href="\/cv\/Peter-Gilham-CV\.pdf" data-cv/,
		);
		assert.match(
			html,
			/id="any-data-tip-btn"[^>]*aria-describedby="any-data-tip"[^>]*>Sourcing</,
		);
		assert.match(
			html,
			/id="any-data-tip"[^>]*>[\s\S]*Public web[\s\S]*One contract/,
		);
		assert.match(
			html,
			/id="delivery-tip-btn"[^>]*aria-describedby="delivery-tip"[^>]*>Delivery</,
		);
		assert.match(
			html,
			/id="delivery-tip"[^>]*>[\s\S]*S3[\s\S]*Snowflake[\s\S]*Excel[\s\S]*MCP/,
		);
		assert.doesNotMatch(html, /Monitored 24\/7/);
		assert.match(html, /any-data-tip-btn[\s\S]*delivery-tip-btn/);
	});

	it("uses the home page layout", () => {
		assert.match(html, /<body class="page-home page-shell page-training">/);
		assert.match(html, /class="scene scene-hero"/);
		assert.match(html, /class="faq-item"/);
	});

	it("lets face-pay tip ledgers paint past the hero hairline", () => {
		const css = readFileSync(
			path.join(ROOT, "public/css/training.css"),
			"utf8",
		);
		// Home's .scene-hero uses overflow:clip; tall /ai/ tips must escape it
		// downwards and stack above the stats band so they are not cut at the
		// border, while the page itself never scrolls sideways.
		assert.match(
			css,
			/\.page-training\s+\.scene-hero\s*\{[^}]*overflow-y:\s*visible/,
		);
		assert.match(
			css,
			/\.page-training\s+\.scene-hero\s*\{[^}]*overflow-x:\s*clip/,
		);
		assert.match(
			css,
			/\.page-training\s+\.scene-hero\s*\{[^}]*z-index:\s*[1-9]/,
		);
	});

	it("keeps monitored infrastructure copy without paging me on the pricing cards", () => {
		assert.match(
			html,
			/Monitored · Yours to Keep<\/span>[\s\S]*?watch around the clock/,
		);
		assert.doesNotMatch(html, /Your SRE<\/h3>/);
	});

	it("sells Feeds I Build with example categories, not a fixed card catalogue", () => {
		assert.match(html, /id="feeds-title"[^>]*>Feeds I Build</);
		assert.match(
			html,
			/aria-label="Example data categories"[\s\S]*?>Filings<[\s\S]*?>Fund Documents<[\s\S]*?>Digital Assets</,
		);
		const feedsBlock = html.match(/id="feeds"[\s\S]*?id="how-it-works"/)[0];
		assert.doesNotMatch(feedsBlock, /proof-item/);
		assert.match(feedsBlock, /If the data exists/);
	});

	it("fixed prices, flexible hosting, no salary figures, accurate compliance", () => {
		assert.doesNotMatch(html, /\bfrom \$\d/);
		assert.doesNotMatch(html, /minPrice/);
		assert.doesNotMatch(html, /\$2\d\dk/i);
		assert.doesNotMatch(
			html,
			/Public Pages Only|home-plan-standard|home-ops-detail|td-pit-/,
		);
		assert.match(html, /on my infrastructure/);
		assert.match(html, /Public, Licensed or Yours/);
	});

	it("orders homepage sections hero through FAQ", () => {
		const ids = [
			"screen-hero",
			"why",
			"feeds",
			"how-it-works",
			"case-study",
			"pricing",
			"compliance",
			"faq",
		];
		let last = -1;
		for (const id of ids) {
			const i = html.indexOf(`id="${id}"`);
			assert.ok(i > last, `${id} should follow previous section`);
			last = i;
		}
	});

	it("keeps the six value-box subtexts to one line each", () => {
		const labels = [...html.matchAll(/class="td-stat-label">([^<]+)</g)].map(
			(m) => m[1],
		);
		assert.deepEqual(labels, [
			"Nothing to hire, nothing to host",
			"Built for you, never resold",
			"Data and alerts tuned together",
			"DDQ and sourcing statements",
			"Tickers, CIKs, LEIs and FIGIs",
			"As published, revisions kept",
		]);
		// Desktop 3-up cells wrap past ~39 glyphs; keep every subtext at or
		// under the longest one-line label (38).
		for (const l of labels) assert.ok(l.length <= 38, l);
	});

	it("is indexable, canonical and in sitemap.xml", () => {
		assert.match(
			html,
			/<link rel="canonical" href="https:\/\/pagerpete\.com\/data\/">/,
		);
		assert.doesNotMatch(html, /name="robots" content="noindex/);
		assert.match(sitemap, /https:\/\/pagerpete\.com\/data\//);
		assert.match(sitemap, /https:\/\/pagerpete\.com\/sre\//);
		assert.doesNotMatch(sitemap, /https:\/\/pagerpete\.com\/ai\//);
	});

	it("has no inline styles and keeps the three day shapes without fees", () => {
		assert.doesNotMatch(html, /\sstyle="/i);
		assert.match(html, /One Day a Week/);
		assert.match(html, /Two Days a Week/);
		assert.match(html, /Five Days a Week/);
		assert.doesNotMatch(html, /\$3,950|\$7,950|\$19,500/);
		assert.doesNotMatch(
			html,
			/"price":\s*3950|"price":\s*7950|"price":\s*19500/,
		);
		assert.doesNotMatch(html, /<a href="#pricing"[^>]*>Pricing<\/a>/);
		assert.doesNotMatch(
			html,
			/\bpilot\b|free trial|\bhours? a (week|month)\b/i,
		);
		assert.doesNotMatch(html, /high-frequency/i);
	});

	it("links the case study in nav and shows the proof band before pricing", () => {
		assert.match(
			html,
			/<h2 id="pricing-title" class="services-subtitle">Ways to Work Together<\/h2>/,
		);
		assert.match(
			html,
			/<a href="\/case-studies\/ai-datacentres\/"[^>]*>Case Study<\/a>/,
		);
		assert.match(html, /id="case-study"[\s\S]*home-map-dark\.webp/);
		assert.equal(
			[...html.matchAll(/class="home-proof-stat-v"/g)].length,
			3,
			"three baked headline figures",
		);
		assert.match(
			html,
			/footer class="site-footer"[\s\S]*\/case-studies\/ai-datacentres\//,
		);
		assert.doesNotMatch(html, /id="point-in-time"|id="contract"|id="beyond"/);
		assert.doesNotMatch(html, /td-sample-pick|id="td-industry"/);
	});
});

describe("training-data sample dataset", () => {
	const dir = path.join(ROOT, "public/ai/sample");
	const file = "kubernetes-concepts-sample.jsonl";
	const raw = readFileSync(path.join(dir, file), "utf8");
	const rows = raw
		.trimEnd()
		.split("\n")
		.map((l) => JSON.parse(l));

	it("every row parses and carries provenance", () => {
		assert.ok(rows.length >= 20, `only ${rows.length} rows`);
		const ids = new Set();
		for (const r of rows) {
			for (const k of [
				"id",
				"text",
				"source_url",
				"license",
				"attribution",
				"robots_txt",
				"ai_opt_out",
				"collected_week",
				"quality_score",
				"sha256",
				"pipeline_version",
			])
				assert.ok(r[k] !== undefined && r[k] !== "", `${r.id} lacks ${k}`);
			assert.match(r.source_url, /^https:\/\/kubernetes\.io\/docs\//);
			assert.equal(r.license, "CC-BY-4.0");
			assert.equal(r.robots_txt, "allowed");
			assert.ok(r.quality_score >= 0 && r.quality_score <= 1);
			assert.ok(!ids.has(r.id), `duplicate id ${r.id}`);
			ids.add(r.id);
		}
	});

	it("Croissant and funnel report match the file", async () => {
		const { createHash } = await import("node:crypto");
		const sha = createHash("sha256").update(raw).digest("hex");
		const cr = JSON.parse(
			readFileSync(path.join(dir, "croissant.jsonld"), "utf8"),
		);
		assert.equal(cr.distribution[0].sha256, sha);
		const report = JSON.parse(
			readFileSync(path.join(dir, "funnel-report.jsonl"), "utf8"),
		);
		assert.equal(report.file.sha256, sha);
		assert.equal(report.funnel_documents.delivered, rows.length);
		const card = readFileSync(path.join(dir, "DATACARD.md"), "utf8");
		assert.ok(card.includes(sha), "data card names the file checksum");
	});
});
