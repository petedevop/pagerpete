import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { computeHeadlineTiles } from "../public/js/capex-compute.js";
import { globeTrimData } from "../public/js/capex-render.js";
import { homeRecordHtml, homeStatsHtml } from "../scripts/lib/capex-home.mjs";
import {
	bake,
	bakeHome,
	homeMapJson,
	syncDataFiles,
} from "../scripts/prerender-capex.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = path.join(ROOT, "public/case-studies/ai-datacentres/index.html");
const DATA = path.join(ROOT, "content/capex/capex-map.json");

const html = readFileSync(PAGE, "utf8");
const data = JSON.parse(readFileSync(DATA, "utf8"));

describe("capex case study page", () => {
	it("is indexable and loads capex-page module", () => {
		assert.doesNotMatch(html, /noindex/i);
		assert.match(
			html,
			/<script type="module" src="\/js\/capex-page\.js(?:\?v=[a-f0-9]+)?"><\/script>/,
		);
	});

	it("has globe poster before WebGL", () => {
		assert.match(html, /class="capex-globe-poster"/);
		assert.match(html, /globe-poster\.webp/);
		assert.match(
			html,
			/id="capex-globe-mount"[^>]*aria-describedby="capex-globe-desc"/,
		);
	});

	it("meets visibility and accessibility hooks", () => {
		assert.match(html, /<a class="skip-link" href="#main">/);
		assert.match(html, /<main id="main"/);
		assert.match(html, /name="twitter:title"/);
		assert.match(html, /aria-current="page">CapEx Map</);
		assert.match(html, /class="capex-table-scroll"[^>]*tabindex="0"/);
		assert.match(html, /capex-sites-index/);
		assert.match(html, /class="capex-funnel"[^>]*role="group"/);
		assert.match(html, /id="capex-spend-h"/);
		assert.match(html, /Money vs Concrete/);
		assert.doesNotMatch(html, /The Desk Lens|Flags and Notices|What Changed/);
	});

	it("prerender bake fills markers", () => {
		const shell = readFileSync(PAGE, "utf8").replace(
			/<!-- CAPEX:HEADLINE_TILES -->[\s\S]*?<!-- \/CAPEX:HEADLINE_TILES -->/,
			"<!-- CAPEX:HEADLINE_TILES -->\n<!-- /CAPEX:HEADLINE_TILES -->",
		);
		const baked = bake(shell, data);
		assert.doesNotMatch(
			baked,
			/<!-- CAPEX:HEADLINE_TILES -->\s*<!-- \/CAPEX:HEADLINE_TILES -->/,
		);
		assert.match(baked, /capex-tiles/);
	});

	it("prerender --check passes on baked page", () => {
		const baked = bake(html, data);
		assert.equal(baked, html);
		syncDataFiles(data);
		const globePath = path.join(
			ROOT,
			"public/case-studies/ai-datacentres/data/capex-globe.json",
		);
		const want = `${JSON.stringify(globeTrimData(data))}\n`;
		assert.equal(readFileSync(globePath, "utf8"), want);
	});

	it("hand-written descriptions match the data", () => {
		const t = computeHeadlineTiles(data);
		const facts = [
			`${t.siteCount} (US )?campuses`,
			`\\$${Math.round(t.totalCapexBn)}bn`,
			`${(t.operatingMw / 1000).toFixed(1)} GW live of ${(t.plannedMw / 1000).toFixed(1)} GW planned`,
		];
		const metas = [
			...html.matchAll(/<meta (?:name|property)="[a-z:]*description"[^>]*>/g),
		].map((m) => m[0]);
		assert.equal(metas.length, 3);
		for (const meta of metas)
			for (const f of facts) assert.match(meta, new RegExp(f));
	});

	it("homepage figures, record and map file are current", () => {
		const fde = readFileSync(path.join(ROOT, "public/index.html"), "utf8");
		assert.equal(bakeHome(fde, data, [["HOME_RECORD", homeRecordHtml]]), fde);
		const dataPage = readFileSync(
			path.join(ROOT, "public/data/index.html"),
			"utf8",
		);
		assert.equal(
			bakeHome(dataPage, data, [
				["HOME_RECORD", homeRecordHtml],
				["HOME_STATS", homeStatsHtml],
			]),
			dataPage,
		);
		const map = path.join(
			ROOT,
			"public/case-studies/ai-datacentres/data/home-map.json",
		);
		assert.equal(readFileSync(map, "utf8"), homeMapJson(data));
	});
});
