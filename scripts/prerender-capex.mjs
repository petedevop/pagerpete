#!/usr/bin/env node
/**
 * Bake content/capex into the AI datacentres case study page.
 * Usage: node scripts/prerender-capex.mjs [--check]
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	asOfHtml,
	changesHtml,
	computeHeadlineTiles,
	constructionChartSvg,
	contextCards,
	domainArchitectureHtml,
	downloadsHtml,
	findingsHtml,
	formatGw,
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
} from "../public/js/capex-render.js";
import { escapeHtml } from "../public/js/escape.js";
import { ROOM_SECTIONS } from "./lib/capex-data-room.mjs";
import {
	homeMapData,
	homeRecordHtml,
	homeStatsHtml,
} from "./lib/capex-home.mjs";
import { pipelineHtml } from "./lib/capex-pipeline.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = path.join(ROOT, "public/case-studies/ai-datacentres/index.html");
const ROOM = path.join(
	ROOT,
	"public/case-studies/ai-datacentres/data-room/index.html",
);
/** Pages that carry the spinning map block. The FDE page shows the record card without the totals. */
const HOMES = [
	{
		file: path.join(ROOT, "public/index.html"),
		keys: ["HOME_RECORD", "HOME_STATS"],
	},
	{ file: path.join(ROOT, "public/fde/index.html"), keys: ["HOME_RECORD"] },
];
const DOTS_JSON = path.join(ROOT, "content/capex-dots.json");
const SRC_DIR = path.join(ROOT, "content/capex");
const DATA_JSON = path.join(SRC_DIR, "capex-map.json");
const PIPELINE_JSON = path.join(SRC_DIR, "pipeline.json");
const OUT_DATA = path.join(ROOT, "public/case-studies/ai-datacentres/data");

/** @type {[string, (data: import("../public/js/capex-render.js").CapexMapData) => string][]} */
const SECTIONS = [
	["HEADLINE_TILES", headlineTiles],
	["QUANT_ESTATE", quantEstateHtml],
	["CONTEXT_MONEY", (d) => contextCards(d, "money")],
	["SEC_CAPEX", secCapexHtml],
	["CONTEXT_GRID", (d) => contextCards(d, "grid")],
	["AS_OF", asOfHtml],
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
	[
		"PIPELINE",
		() => pipelineHtml(JSON.parse(readFileSync(PIPELINE_JSON, "utf8"))),
	],
];

/** Homepage case study block: same data, so its figures cannot drift from the page it links to. */
const HOME_SECTIONS = [
	["HOME_RECORD", homeRecordHtml],
	["HOME_STATS", homeStatsHtml],
];

/**
 * @param {string} html
 * @param {import("../public/js/capex-render.js").CapexMapData} data
 */
export function bakeHome(html, data, sections = HOME_SECTIONS) {
	return bake(html, data, sections);
}

/**
 * The case study's share and search descriptions carry headline figures too.
 * @param {string} html
 * @param {import("../public/js/capex-render.js").CapexMapData} data
 */
export function bakeMeta(html, data) {
	const t = computeHeadlineTiles(data);
	const figures = `${formatGw(t.operatingMw)} live of ${formatGw(t.plannedMw)} planned`;
	const spent = `$${Math.round(t.totalCapexBn)}bn spent so far`;
	const short = `${data.sites.length} US campuses, ${figures} and ${spent}, with sources on every row.`;
	const texts = [
		[
			'name="description"',
			`US AI data centres on one map: ${data.sites.length} campuses, ${figures}, and ${spent}. Every row has its sources, and the data is free to download.`,
		],
		['property="og:description"', short],
		['name="twitter:description"', short],
	];
	return texts.reduce((out, [attr, text]) => {
		const rx = new RegExp(`(<meta ${attr} content=")[^"]*(">)`);
		if (!rx.test(out)) throw new Error(`prerender-capex: no meta ${attr}`);
		return out.replace(rx, (_m, a, b) => `${a}${escapeHtml(text)}${b}`);
	}, html);
}

/** @param {string} html */
export function bakeRoom(html) {
	const tables = path.join(SRC_DIR, "tables");
	const pkg = JSON.parse(
		readFileSync(path.join(tables, "datapackage.json"), "utf8"),
	);
	const { texas } = JSON.parse(readFileSync(PIPELINE_JSON, "utf8"));
	const first = readFileSync(path.join(tables, pkg.resources[0].path), "utf8");
	return bake(html, { ...pkg, texas, first }, ROOM_SECTIONS);
}

/** @param {import("../public/js/capex-render.js").CapexMapData} data */
export function homeMapJson(data) {
	return `${JSON.stringify(homeMapData(data, JSON.parse(readFileSync(DOTS_JSON, "utf8"))))}\n`;
}

/**
 * @param {string} html
 * @param {import("../public/js/capex-render.js").CapexMapData} data
 */
export function bake(html, data, sections = SECTIONS) {
	let out = html;
	for (const [key, render] of sections) {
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
	writeFileSync(path.join(OUT_DATA, "home-map.json"), homeMapJson(data));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const data = JSON.parse(readFileSync(DATA_JSON, "utf8"));
	const html = readFileSync(PAGE, "utf8");
	const baked = bakeMeta(bake(html, data), data);
	const homes = HOMES.map(({ file, keys }) => {
		const now = readFileSync(file, "utf8");
		const sections = HOME_SECTIONS.filter(([key]) => keys.includes(key));
		return { file, now, baked: bakeHome(now, data, sections) };
	});
	const room = readFileSync(ROOM, "utf8");
	const bakedRoom = bakeRoom(room);
	if (process.argv.includes("--check")) {
		if (
			baked !== html ||
			homes.some((h) => h.baked !== h.now) ||
			bakedRoom !== room
		) {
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
		if (
			readFileSync(path.join(OUT_DATA, "home-map.json"), "utf8") !==
			homeMapJson(data)
		) {
			console.error("prerender-capex: home-map.json is out of date");
			process.exit(1);
		}
	} else {
		writeFileSync(PAGE, baked);
		for (const h of homes) writeFileSync(h.file, h.baked);
		writeFileSync(ROOM, bakedRoom);
		syncDataFiles(data);
	}
}
