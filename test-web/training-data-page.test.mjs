import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { computeStamps } from "../scripts/stamp-assets.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(ROOT, "public/index.html"), "utf8");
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
			"js/home-capex-globe.js",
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

	it("sells Feeds I Build with category range and six example cards", () => {
		assert.match(html, /id="feeds-title"[^>]*>Feeds I Build</);
		assert.match(
			html,
			/aria-label="Data categories"[\s\S]*?>Filings<[\s\S]*?>Fund Documents<[\s\S]*?>Digital Assets</,
		);
		const feedsBlock = html.match(/id="feeds"[\s\S]*?id="pricing"/)[0];
		const cards = [
			...feedsBlock.matchAll(
				/<span>([^<]+)<\/span><span class="td-card-num">0([1-6])<\/span><\/h3><p class="proof-text">([^<]+)<\/p>/g,
			),
		].map((m) => [m[1], m[3]]);
		assert.deepEqual(cards, [
			[
				"Filings and Fund Documents",
				"SEC and global filings, factsheets and investor letters, parsed to your schema and dated as first published.",
			],
			[
				"Hiring and Headcount",
				"Job ads from company career pages, by role and city, each dated when it appears and when it&#39;s gone.",
			],
			[
				"Private Markets",
				"Portfolio pages, funding rounds, Form D filings and launches, matched to one record per company.",
			],
			[
				"Prices and Stock",
				"Prices, discounts and stock levels from retailers&#39; own pages, SKU by SKU.",
			],
			[
				"Regulation and Enforcement",
				"Actions, rule proposals and approvals from the SEC, CFTC, FCA and others, linked to the company and the source.",
			],
			[
				"Digital Assets",
				"Treasury-company holdings, tokenised funds and protocol disclosures, joined to on-chain data.",
			],
		]);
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
			/<link rel="canonical" href="https:\/\/pagerpete\.com\/">/,
		);
		assert.doesNotMatch(html, /name="robots" content="noindex/);
		assert.match(sitemap, /https:\/\/pagerpete\.com\/</);
		assert.match(sitemap, /https:\/\/pagerpete\.com\/sre\//);
		assert.doesNotMatch(sitemap, /https:\/\/pagerpete\.com\/ai\//);
	});

	it("has no inline styles and publishes the three monthly plans", () => {
		assert.doesNotMatch(html, /\sstyle="/i);
		assert.match(html, />\$3,950 <span class="td-price-unit">/);
		assert.match(html, />\$7,950 <span class="td-price-unit">/);
		assert.match(html, /prices are negotiable/i);
		assert.match(html, /\$19,500 <span class="td-price-unit">/);
		assert.doesNotMatch(
			html,
			/\bpilot\b|free trial|\bhours? a (week|month)\b/i,
		);
		assert.doesNotMatch(html, /high-frequency/i);
	});

	it("links the case study in nav and shows the proof band above pricing", () => {
		assert.match(
			html,
			/<h2 id="pricing-title" class="services-subtitle">One Contract · Three Monthly Plans<\/h2>/,
		);
		assert.match(
			html,
			/<a href="\/case-studies\/ai-datacentres\/"[^>]*>Case Study<\/a>/,
		);
		assert.match(html, /id="case-study"[\s\S]*globe-poster\.webp/);
		assert.match(html, /home-proof-stat-v">9\.19 GW<\/span> IT tracked/);
		assert.match(
			html,
			/home-proof-stat-v">132<\/span> SEC quarterly CapEx rows/,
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
