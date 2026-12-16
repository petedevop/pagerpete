import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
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
		const want = ["js/tap.js", "js/payments-tip.js", "js/training.js"];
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

	it("keeps Your SRE on the monitored-around-the-clock line without paging me", () => {
		assert.match(
			html,
			/Your SRE<\/h3><p class="td-feature-text">Crawlers and pipelines run on hardened infrastructure, so your data keeps arriving\. They&#39;re monitored around the clock by me\.<\/p>/,
		);
		assert.doesNotMatch(html, /failed run pages me/);
	});

	it("sells Feeds I Build with category range and six example cards", () => {
		assert.match(html, /id="feeds-title"[^>]*>Feeds I Build</);
		assert.match(
			html,
			/aria-label="Data categories"[\s\S]*?>Filings<[\s\S]*?>Fund Documents<[\s\S]*?>Digital Assets</,
		);
		const feedsBlock = html.match(/id="feeds"[\s\S]*?id="beyond"/)[0];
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
			"As published, revisions kept",
			"Tickers, CIKs, LEIs and FIGIs",
			"Built for you, never resold",
			"DDQ and sourcing statements",
			"Nothing to hire, nothing to host",
			"Data and alerts tuned weekly",
		]);
		// Desktop 3-up cells wrap past ~39 glyphs; keep the two that were
		// wrapping at or under the longest one-line neighbour (38).
		assert.ok(labels[2].length <= 38);
		assert.ok(labels[4].length <= 38);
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
		assert.match(html, /from \$4,750 <span class="td-price-unit">/);
		assert.match(html, /from \$9,500 <span class="td-price-unit">/);
		assert.match(html, /\$19,500 <span class="td-price-unit">/);
		assert.doesNotMatch(
			html,
			/\bpilot\b|free trial|\bhours? a (week|month)\b/i,
		);
		assert.doesNotMatch(html, /high-frequency/i);
	});

	it("uses section-title treatment for Sample Data and the contract line", () => {
		assert.match(
			html,
			/<h3 class="services-subtitle" id="td-sample-heading">Sample Data<\/h3>/,
		);
		assert.match(
			html,
			/<h2 id="contract-title" class="services-subtitle">One Contract · Data Delivered End to End<\/h2>/,
		);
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

	it("the page links every sample file", () => {
		for (const f of [
			file,
			"DATACARD.md",
			"funnel-report.jsonl",
			"croissant.jsonld",
		])
			assert.ok(html.includes(`href="/ai/sample/${f}"`), f);
	});
});

describe("training-data industry samples", async () => {
	const { recordHtml } = await import("../public/js/td-samples.js");
	const data = JSON.parse(
		readFileSync(path.join(ROOT, "public/ai/sample/industries.json"), "utf8"),
	);
	const items = data.industries;

	it("lists only real industries, each an option in the picker", () => {
		assert.ok(items.length >= 5 && items.length <= 12, `${items.length}`);
		assert.ok(
			items.every((i) => i.real),
			"no illustrative examples",
		);
		assert.equal(new Set(items.map((i) => i.id)).size, items.length);
		for (const i of items) {
			const label = i.label.replace(/&/g, "&amp;");
			assert.ok(
				html.includes(`<option value="${i.id}">${label}</option>`),
				i.id,
			);
		}
	});

	it("real records come from their own sample files, with downloads that exist", () => {
		const real = items.filter((i) => i.real);
		assert.deepEqual(
			real.map((i) => i.id),
			["software", "security", "research", "education", "public-sector"],
		);
		assert.ok(items[0].real, "the baked first record is real");
		for (const i of real) {
			const jsonl = readFileSync(path.join(ROOT, "public/ai", i.file), "utf8");
			assert.ok(
				jsonl.includes(`"id": "${i.record.id}"`) ||
					jsonl.includes(`"id":"${i.record.id}"`),
				i.id,
			);
			assert.ok(i.downloads.length >= 4, i.id);
			for (const d of i.downloads)
				assert.ok(
					existsSync(path.join(ROOT, "public/ai/sample", d.href)),
					d.href,
				);
			assert.doesNotMatch(i.caption, /illustrative/, i.id);
		}
	});

	it("each real sample ships a gzip of the full set and a manifest that counts it", async () => {
		const { gunzipSync } = await import("node:zlib");
		for (const i of items.filter((x) => x.real && x.id !== "software")) {
			const dir = path.dirname(path.join(ROOT, "public/ai", i.file));
			const ind = path.basename(dir);
			const full = gunzipSync(
				readFileSync(path.join(dir, `${ind}-full.jsonl.gz`)),
			)
				.toString("utf8")
				.trimEnd()
				.split("\n");
			const man = JSON.parse(
				readFileSync(path.join(dir, `${ind}-manifest.json`), "utf8"),
			);
			assert.equal(full.length, man.documents_full, ind);
			for (const r of full.map((l) => JSON.parse(l)))
				for (const k of [
					"id",
					"text",
					"url",
					"license",
					"ai_opt_out",
					"quality_score",
				])
					assert.ok(
						r[k] !== undefined && r[k] !== "",
						`${ind} ${r.id} lacks ${k}`,
					);
		}
	});

	it("the page has the picker order and first record baked in (make td-samples)", async () => {
		const { bake } = await import("../scripts/prerender-td-samples.mjs");
		assert.equal(bake(html, items), html);
	});

	it("the real row shows the enrichment fields the data card documents", () => {
		const real = items.find((i) => i.id === "software").record;
		for (const k of [
			"docs_version",
			"upstream_commit",
			"feature_states",
			"split",
		])
			assert.ok(real[k] !== undefined, k);
	});

	it("renders each record as highlighted JSON that parses back", () => {
		for (const i of items) {
			const out = recordHtml(i.record)
				.replace(/<[^>]+>/g, "")
				.replace(/&quot;/g, '"')
				.replace(/&#39;/g, "'")
				.replace(/&lt;/g, "<")
				.replace(/&gt;/g, ">")
				.replace(/&amp;/g, "&");
			assert.deepEqual(JSON.parse(out), i.record, i.id);
		}
		assert.match(recordHtml({ x: "<b>" }), /&lt;b&gt;/);
	});
});
