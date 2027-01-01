#!/usr/bin/env node
/**
 * Bake content/incidents/*.md into public/sre/index.html between
 * <!-- incidents:start --> / <!-- incidents:end -->.
 * One markdown file per incident, shown in filename order (prefix 01-, 02-, ...).
 * The SRE page only gets each incident's summary card; the full write-up is
 * written to public/incidents/<slug>.html and fetched when the card is opened.
 * Renderer: scripts/lib/incident-render.mjs (build-time only; not shipped).
 * Usage: node scripts/prerender-incidents.mjs [--check]
 */
import {
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	incidentHead,
	incidentHtml,
	parseIncident,
	renderBody,
} from "./lib/incident-render.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX = path.join(ROOT, "public/sre/index.html");
const DIR = path.join(ROOT, "content/incidents");
const FRAG_DIR = path.join(ROOT, "public/incidents");
const MARKERS = /(<!-- incidents:start -->)[\s\S]*?(<!-- incidents:end -->)/;

/** slug.html -> full fragment document */
export const fragments = new Map();

const escHtml = (s) =>
	s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** @param {string} html @param {string} dir */
export function withPrerenderedIncidents(html, dir = DIR) {
	if (!MARKERS.test(html))
		throw new Error("index.html missing incidents:start/incidents:end markers");
	const files = readdirSync(dir)
		.filter((f) => /^\d+-.*\.md$/.test(f))
		.sort();
	const seen = new Set();
	const items = [];
	fragments.clear();
	for (const f of files) {
		const slug = f.replace(/^\d+-/, "").replace(/\.md$/, "");
		if (seen.has(slug)) throw new Error(`duplicate incident slug ${slug}`);
		seen.add(slug);
		const inc = parseIncident(readFileSync(path.join(dir, f), "utf8"), slug);
		items.push(incidentHtml(inc));
		const title = escHtml(inc.title);
		fragments.set(
			`${slug}.html`,
			`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="description" content="${title}: incident write-up by Peter Gilham.">
<link rel="canonical" href="https://pagerpete.com/sre/#incident-${slug}">
<meta property="og:title" content="${title}">
<meta property="og:image" content="https://pagerpete.com/og.png">
<meta name="twitter:card" content="summary_large_image">
<title>${title}</title>
<link rel="stylesheet" href="/css/site.css">
<link rel="stylesheet" href="/css/home.css">
</head>
<body class="page-home page-shell">
<main class="incident-fragment">
<p><a href="/sre/#incident-${slug}">Back to the incidents</a></p>
<h1>${title}</h1>
<div class="incident-body">
${incidentHead(inc)}
${renderBody(inc.body)}
</div>
</main>
</body>
</html>
`,
		);
	}
	return html.replace(MARKERS, (_m, a, b) => `${a}\n${items.join("\n")}\n${b}`);
}

/** Write fragments; with check=true only report whether they are current. */
function syncFragments(check) {
	let stale = false;
	const want = new Set(fragments.keys());
	let have = [];
	try {
		have = readdirSync(FRAG_DIR);
	} catch {}
	for (const [name, content] of fragments) {
		let cur = null;
		try {
			cur = readFileSync(path.join(FRAG_DIR, name), "utf8");
		} catch {}
		if (cur !== content) {
			stale = true;
			if (!check) {
				mkdirSync(FRAG_DIR, { recursive: true });
				writeFileSync(path.join(FRAG_DIR, name), content);
			}
		}
	}
	for (const name of have) {
		const p = path.join(FRAG_DIR, name);
		// FDE write-ups live in public/incidents/fde/; leave that folder alone.
		if (lstatSync(p).isDirectory()) continue;
		if (!want.has(name)) {
			stale = true;
			if (!check) rmSync(p);
		}
	}
	return stale;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const html = readFileSync(INDEX, "utf8");
	const next = withPrerenderedIncidents(html);
	if (process.argv.includes("--check")) {
		if (syncFragments(true)) {
			console.error(
				"prerender-incidents: public/incidents is stale, run make incidents",
			);
			process.exit(1);
		}
		if (next !== html) {
			console.error(
				"prerender-incidents: sre/index.html is stale, run make incidents",
			);
			process.exit(1);
		}
		console.log("prerender-incidents: ok");
	} else {
		syncFragments(false);
		if (next !== html) {
			writeFileSync(INDEX, next);
			console.log("prerender-incidents: updated public/sre/index.html");
		} else console.log("prerender-incidents: unchanged");
	}
}
