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
		assert.match(html, /href="#page">Request a sample</);
		assert.match(html, /class="hero-previously meta"/);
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

describe("training-data sample dataset", () => {
	const dir = path.join(ROOT, "public/training-data/sample");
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
			assert.ok(html.includes(`href="/training-data/sample/${f}"`), f);
	});
});
