#!/usr/bin/env node
/**
 * Bake public/training-data/sample/industries.json into /training-data/:
 * the picker's options in file order, and the first industry's record, file
 * name and caption as the panel's no-JS content (so nothing swaps on load).
 * Usage: node scripts/prerender-td-samples.mjs [--check]
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml } from "../public/js/escape.js";
import {
	downloadsHtml,
	optionsHtml,
	recordHtml,
} from "../public/js/td-samples.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = path.join(ROOT, "public/training-data/index.html");
const DATA = path.join(ROOT, "public/training-data/sample/industries.json");

/** @param {string} html @param {{ id: string, label: string, file: string, caption: string, record: object, real?: boolean, downloads?: import("../public/js/td-samples.js").Download[] }[]} items */
export function bake(html, items) {
	const [first] = items;
	const options = optionsHtml(items);
	/** @type {[RegExp, string][]} */
	const swaps = [
		[/(<select id="td-industry">)[\s\S]*?(<\/select>)/, options],
		[
			/(<div class="td-sample-bar" id="td-sample-file" aria-hidden="true">)[\s\S]*?(<\/div>)/,
			escapeHtml(first.file),
		],
		[
			/(<code id="td-sample-code">)[\s\S]*?(<\/code>)/,
			recordHtml(first.record),
		],
		[
			/(<figcaption id="td-sample-caption">)[\s\S]*?(<\/figcaption>)/,
			escapeHtml(first.caption),
		],
		[
			/(<ul class="td-downloads" id="td-sample-downloads">)[\s\S]*?(<\/ul>)/,
			downloadsHtml(first.downloads ?? []),
		],
	];
	let out = html;
	for (const [rx, inner] of swaps) {
		if (!rx.test(out))
			throw new Error(`prerender-td-samples: marker missing: ${rx}`);
		out = out.replace(rx, (_, open, close) => `${open}${inner}${close}`);
	}
	return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const html = readFileSync(PAGE, "utf8");
	const out = bake(html, JSON.parse(readFileSync(DATA, "utf8")).industries);
	if (process.argv.includes("--check")) {
		if (out !== html) {
			console.error(
				"prerender-td-samples: /training-data/ is out of date; run make td-samples",
			);
			process.exit(1);
		}
	} else writeFileSync(PAGE, out);
}
