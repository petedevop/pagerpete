#!/usr/bin/env node
/**
 * Bake content/incidents/*.md into public/index.html between
 * <!-- incidents:start --> / <!-- incidents:end -->.
 * One markdown file per incident, shown in filename order (prefix 01-, 02-, ...).
 * Renderer: scripts/lib/incident-render.mjs (build-time only; not shipped).
 * Usage: node scripts/prerender-incidents.mjs [--check]
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { incidentHtml, parseIncident } from "./lib/incident-render.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX = path.join(ROOT, "public/index.html");
const DIR = path.join(ROOT, "content/incidents");
const MARKERS = /(<!-- incidents:start -->)[\s\S]*?(<!-- incidents:end -->)/;

/** @param {string} html @param {string} dir */
export function withPrerenderedIncidents(html, dir = DIR) {
	if (!MARKERS.test(html))
		throw new Error("index.html missing incidents:start/incidents:end markers");
	const files = readdirSync(dir)
		.filter((f) => /^\d+-.*\.md$/.test(f))
		.sort();
	const seen = new Set();
	const items = files.map((f) => {
		const slug = f.replace(/^\d+-/, "").replace(/\.md$/, "");
		if (seen.has(slug)) throw new Error(`duplicate incident slug ${slug}`);
		seen.add(slug);
		return incidentHtml(
			parseIncident(readFileSync(path.join(dir, f), "utf8"), slug),
		);
	});
	return html.replace(MARKERS, (_m, a, b) => `${a}\n${items.join("\n")}\n${b}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const html = readFileSync(INDEX, "utf8");
	const next = withPrerenderedIncidents(html);
	if (process.argv.includes("--check")) {
		if (next !== html) {
			console.error(
				"prerender-incidents: index.html is stale, run make incidents",
			);
			process.exit(1);
		}
		console.log("prerender-incidents: ok");
	} else if (next !== html) {
		writeFileSync(INDEX, next);
		console.log("prerender-incidents: updated public/index.html");
	} else console.log("prerender-incidents: unchanged");
}
