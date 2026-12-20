#!/usr/bin/env node
/**
 * Bake content/capex into the AI datacentres case study page.
 * Usage: node scripts/prerender-capex.mjs [--check]
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	changesHtml,
	constructionChartSvg,
	contextCards,
	domainArchitectureHtml,
	downloadsHtml,
	findingsHtml,
	funnelHtml,
	globeTrimData,
	headlineTiles,
	methodologyHtml,
	quantEstateHtml,
	secCapexHtml,
	sitesIndexHtml,
	spotlightsHtml,
	stateLeaderboardHtml,
	stressEventsHtml,
	tickerExposureHtml,
	top10Html,
	waterRiskHtml,
} from "../public/js/capex-render.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = path.join(ROOT, "public/case-studies/ai-datacentres/index.html");
const SRC_DIR = path.join(ROOT, "content/capex");
const DATA_JSON = path.join(SRC_DIR, "capex-map.json");
const OUT_DATA = path.join(ROOT, "public/case-studies/ai-datacentres/data");

/** @type {[string, (data: import("../public/js/capex-render.js").CapexMapData) => string][]} */
const SECTIONS = [
	["HEADLINE_TILES", headlineTiles],
	["QUANT_ESTATE", quantEstateHtml],
	["CONTEXT_MONEY", (d) => contextCards(d, "money")],
	["SEC_CAPEX", secCapexHtml],
	["CONTEXT_GRID", (d) => contextCards(d, "grid")],
	["WATER_RISK", waterRiskHtml],
	["FUNNEL", funnelHtml],
	["SITES_INDEX", sitesIndexHtml],
	["TOP10", top10Html],
	["TICKER_EXPOSURE", tickerExposureHtml],
	["STATE_LEADERBOARD", stateLeaderboardHtml],
	["SPOTLIGHTS", spotlightsHtml],
	["STRESS_EVENTS", stressEventsHtml],
	["CHANGES", changesHtml],
	["CONSTRUCTION_CHART", constructionChartSvg],
	["FINDINGS", findingsHtml],
	["DOWNLOADS", downloadsHtml],
	["DOMAIN_ARCH", () => domainArchitectureHtml()],
	["METHODOLOGY", methodologyHtml],
];

/**
 * @param {string} html
 * @param {import("../public/js/capex-render.js").CapexMapData} data
 */
export function bake(html, data) {
	let out = html;
	for (const [key, render] of SECTIONS) {
		const rx = new RegExp(
			`(<!-- CAPEX:${key} -->)[\\s\\S]*?(<!-- /CAPEX:${key} -->)`,
		);
		const inner = render(data);
		if (!rx.test(out))
			throw new Error(`prerender-capex: marker missing: ${key}`);
		out = out.replace(rx, (_m, open, close) => `${open}\n${inner}\n${close}`);
	}
	return out;
}

/** @param {import("../public/js/capex-render.js").CapexMapData} data */
export function syncDataFiles(data) {
	mkdirSync(OUT_DATA, { recursive: true });
	cpSync(SRC_DIR, OUT_DATA, { recursive: true, force: true });
	const globe = globeTrimData(data);
	writeFileSync(
		path.join(OUT_DATA, "capex-globe.json"),
		`${JSON.stringify(globe)}\n`,
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const data = JSON.parse(readFileSync(DATA_JSON, "utf8"));
	const html = readFileSync(PAGE, "utf8");
	const baked = bake(html, data);
	if (process.argv.includes("--check")) {
		if (baked !== html) {
			console.error(
				"prerender-capex: page is out of date; run node scripts/prerender-capex.mjs",
			);
			process.exit(1);
		}
		const globePath = path.join(OUT_DATA, "capex-globe.json");
		const want = `${JSON.stringify(globeTrimData(data))}\n`;
		const have = readFileSync(globePath, "utf8");
		if (have !== want) {
			console.error("prerender-capex: capex-globe.json is out of date");
			process.exit(1);
		}
	} else {
		writeFileSync(PAGE, baked);
		syncDataFiles(data);
	}
}
