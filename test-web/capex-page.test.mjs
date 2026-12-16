import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { globeTrimData } from "../public/js/capex-render.js";
import { bake, syncDataFiles } from "../scripts/prerender-capex.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = path.join(ROOT, "public/case-studies/ai-datacentres/index.html");
const DATA = path.join(ROOT, "content/capex/capex-map.json");

const html = readFileSync(PAGE, "utf8");
const data = JSON.parse(readFileSync(DATA, "utf8"));

describe("capex case study page", () => {
	it("is noindex and loads capex-page module", () => {
		assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
		assert.match(
			html,
			/<script type="module" src="\/js\/capex-page\.js(?:\?v=[a-f0-9]+)?"><\/script>/,
		);
	});

	it("has globe poster before WebGL", () => {
		assert.match(html, /class="capex-globe-poster"/);
		assert.match(html, /globe-poster\.webp/);
		assert.match(html, /id="capex-globe-mount"/);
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
});
