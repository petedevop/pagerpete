#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = path.join(ROOT, "public/case-studies/ai-datacentres/index.html");
const KEYS = [
	"HEADLINE_TILES",
	"CONTEXT_MONEY",
	"CONTEXT_GRID",
	"CONTEXT_MARKET",
	"FUNNEL",
	"TOP10",
	"TICKER_EXPOSURE",
	"STATE_LEADERBOARD",
	"SPOTLIGHTS",
	"STRESS_EVENTS",
	"CHANGES",
	"CONSTRUCTION_CHART",
	"FINDINGS",
	"DOWNLOADS",
	"METHODOLOGY",
];

let html = readFileSync(PAGE, "utf8");
for (const key of KEYS) {
	const rx = new RegExp(
		`(<!-- CAPEX:${key} -->)[\\s\\S]*?(<!-- /CAPEX:${key} -->)`,
		"g",
	);
	html = html.replace(rx, `<!-- CAPEX:${key} -->\n<!-- /CAPEX:${key} -->`);
}
html = html.replace(/img\/globe-poster\.svg/g, "/img/capex/globe-poster.webp");
writeFileSync(PAGE, html);
console.log("reset capex section markers");
