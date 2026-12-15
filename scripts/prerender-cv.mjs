#!/usr/bin/env node
/**
 * Bake public/cv/cv.json into public/sre/index.html between the
 * <!-- cv:start --> / <!-- cv:end --> markers so the CV is in the HTML for
 * search engines and no-JS visitors (no fetch on load).
 * Renderer: scripts/lib/cv-render.mjs (build-time only; not shipped).
 * Usage: node scripts/prerender-cv.mjs [--check]
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cvPageHtml } from "./lib/cv-render.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX = path.join(ROOT, "public/sre/index.html");
const CV_JSON = path.join(ROOT, "public/cv/cv.json");
const MARKERS = /(<!-- cv:start -->)[\s\S]*?(<!-- cv:end -->)/;

/** @param {string} html @param {object} cv */
export function withPrerenderedCv(html, cv) {
	if (!MARKERS.test(html))
		throw new Error("sre/index.html missing cv:start/cv:end markers");
	return html.replace(MARKERS, (_m, a, b) => `${a}\n${cvPageHtml(cv)}\n${b}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const html = readFileSync(INDEX, "utf8");
	const next = withPrerenderedCv(
		html,
		JSON.parse(readFileSync(CV_JSON, "utf8")),
	);
	if (process.argv.includes("--check")) {
		if (next !== html) {
			console.error("prerender-cv: sre/index.html CV is stale — run make cv");
			process.exit(1);
		}
		console.log("prerender-cv: ok");
	} else if (next !== html) {
		writeFileSync(INDEX, next);
		console.log("prerender-cv: updated public/sre/index.html");
	} else console.log("prerender-cv: unchanged");
}
