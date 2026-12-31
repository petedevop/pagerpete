#!/usr/bin/env node
/**
 * Bake content/weekly/issues into public/weekly, the case study's "This Week"
 * block and the sitemap. No network. PDF and share card: generate-weekly-assets.mjs.
 * Usage: node scripts/prerender-weekly.mjs [--check]
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	changesCsv,
	feedXml,
	indexHtml,
	issueHtml,
	issuePath,
	latestJson,
	SITE,
	thisWeekHtml,
} from "./lib/weekly.mjs";
import { applyHtmlStamps, computeStamps } from "./stamp-assets.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const ISSUES = path.join(ROOT, "content/weekly/issues");
const CASE = path.join(PUBLIC, "case-studies/ai-datacentres/index.html");
const SITEMAP = path.join(PUBLIC, "sitemap.xml");

/** Newest first. */
export function loadIssues() {
	return readdirSync(ISSUES)
		.filter((f) => f.endsWith(".json"))
		.sort()
		.reverse()
		.map((f) => JSON.parse(readFileSync(path.join(ISSUES, f), "utf8")));
}

/** @param {string} text @param {string} open @param {string} close @param {string} inner */
function between(text, open, close, inner) {
	const rx = new RegExp(`(${open})[\\s\\S]*?([ \\t]*${close})`);
	if (!rx.test(text)) throw new Error(`prerender-weekly: missing ${open}`);
	return text.replace(rx, (_m, a, b) => `${a}\n${inner}\n${b}`);
}

/** @returns {Promise<Map<string, string>>} file path to content */
export async function weeklyFiles() {
	const issues = loadIssues();
	const stamps = await computeStamps({ publicDir: PUBLIC });
	const out = new Map();
	const put = (rel, content) =>
		out.set(
			path.join(PUBLIC, rel),
			rel.endsWith(".html") ? applyHtmlStamps(content, stamps) : content,
		);
	put("weekly/index.html", indexHtml(issues));
	put("weekly/feed.xml", feedXml(issues));
	put("weekly/latest.json", latestJson(issues[0]));
	for (const issue of issues) {
		const dir = issuePath(issue).slice(1);
		put(`${dir}index.html`, issueHtml(issue));
		put(`${dir}issue.json`, `${JSON.stringify(issue, null, 1)}\n`);
		put(`${dir}changes.csv`, changesCsv(issue));
	}
	out.set(
		CASE,
		between(
			readFileSync(CASE, "utf8"),
			"<!-- WEEKLY:THIS_WEEK -->",
			"<!-- /WEEKLY:THIS_WEEK -->",
			thisWeekHtml(issues[0]),
		),
	);
	const urls = [
		["/weekly/", issues[0].id],
		...issues.map((i) => [issuePath(i), i.id]),
	]
		.map(
			([p, day]) =>
				`  <url><loc>${SITE}${p}</loc><lastmod>${day}</lastmod></url>`,
		)
		.join("\n");
	out.set(
		SITEMAP,
		between(
			readFileSync(SITEMAP, "utf8"),
			"<!-- WEEKLY -->",
			"<!-- /WEEKLY -->",
			urls,
		),
	);
	return out;
}

async function main() {
	const files = await weeklyFiles();
	if (process.argv.includes("--check")) {
		const stale = [...files].filter(([file, want]) => {
			try {
				return readFileSync(file, "utf8") !== want;
			} catch {
				return true;
			}
		});
		for (const [file] of stale)
			console.error(
				`prerender-weekly: ${path.relative(ROOT, file)} is out of date; run make weekly`,
			);
		if (stale.length) process.exit(1);
		return;
	}
	for (const [file, content] of files) {
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, content);
	}
	console.log(`prerender-weekly: wrote ${files.size} files`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
