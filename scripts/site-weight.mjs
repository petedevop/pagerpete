/**
 * Per-page gzip weight from static asset import graphs (no side effects on import).
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { servedBytes } from "./build-dist.mjs";

const DEFAULT_ROOT = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);

/**
 * Budgets measure gzip of the bytes we deploy (build-dist minified), not the
 * readable source. Re-baselined 2026-12-06 at served size + small headroom.
 */
export const PAGE_GZIP_BUDGET = 45 * 1024;
/** Owner-approved extra headroom on home-layout pages (portrait, home.css, CV). */
export const HOME_PAGE_GZIP_BUDGET = 83 * 1024;
/** Pages built on the home layout (portrait + home.css). */
export const HOME_LAYOUT_PAGES = new Set([
	"index.html",
	"sre/index.html",
	"data/index.html",
]);

/**
 * A weekly issue is a research page: fonts and CSS take about 41 KB, which left
 * too little of the standard 45 KB for a week's tables.
 */
const WEEKLY_ISSUE_PAGE = /^weekly\/\d{4}-\d{2}-\d{2}\/index\.html$/;

/** @param {string} pageRel */
export function pageGzipBudget(pageRel) {
	if (HOME_LAYOUT_PAGES.has(pageRel)) return HOME_PAGE_GZIP_BUDGET;
	if (RESEARCH_LAYOUT_PAGES.has(pageRel) || WEEKLY_ISSUE_PAGE.test(pageRel))
		return RESEARCH_PAGE_GZIP_BUDGET;
	return PAGE_GZIP_BUDGET;
}
/**
 * Total gzip of shipped scripts under public/js/ (see check-site.mjs).
 * Raised from 40 KB on 2026-12-22 for the data room viewer, which only its own page loads.
 */
export const JS_GZIP_BUDGET = 42.5 * 1024;
/**
 * Prerendered research pages (full campus index + SEC tables for SR access).
 * Raised from 59 KB on 2026-12-30: the case study had under 100 B spare before it
 * gained the weekly report's short version.
 */
export const RESEARCH_PAGE_GZIP_BUDGET = 60 * 1024;
export const RESEARCH_LAYOUT_PAGES = new Set([
	"case-studies/ai-datacentres/index.html",
	"case-studies/ai-datacentres/data-room/index.html",
]);
/** Bundled elsewhere (lazy vendor chunk); do not double-count source entry. */
export const JS_BUNDLED_SOURCES = new Set([
	"capex-globe.js",
	"capex-render.js",
	"capex-model.js",
	"capex-compute.js",
	"capex-sections.js",
]);
/** Lazy 3D map bundle + capex imagery (gzip, separate from page graph). */
export const CAPEX_GLOBE_GZIP_BUDGET = 380 * 1024;
export const CAPEX_GLOBE_IMAGE_BUDGET = 500 * 1024;

/**
 * Gzip weight of lazy globe vendor bundle + public/img/capex/* (excluding counted elsewhere).
 * @param {{ publicDir?: string }} [opts]
 */
export async function capexGlobeGzipTotal(opts = {}) {
	const publicDir = opts.publicDir ?? path.join(DEFAULT_ROOT, "public");
	let total = 0;
	try {
		total += gzSize(
			await readServed(publicDir, "js/vendor/capex-globe.bundle.js"),
		);
	} catch {
		return 0;
	}
	for (const rel of [
		"img/capex/us-night.webp",
		"img/capex/globe-poster.webp",
	]) {
		try {
			total += gzSize(await readPublic(publicDir, rel));
		} catch {
			/* optional */
		}
	}
	return total;
}

/** @param {Buffer} buf */
export function gzSize(buf) {
	return gzipSync(buf).length;
}

/** Brotli (what Cloudflare usually serves); reported, not budgeted. @param {Buffer} buf */
export function brSize(buf) {
	return brotliCompressSync(buf, {
		params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
	}).length;
}

/** @type {Map<string, Buffer>} */
const servedCache = new Map();

/**
 * Minified bytes as deployed (build-dist transform), cached per file.
 * @param {string} publicDir
 * @param {string} rel
 */
export async function readServed(publicDir, rel) {
	const key = path.join(publicDir, rel);
	const hit = servedCache.get(key);
	if (hit) return hit;
	const out = await servedBytes(
		rel.replace(/\\/g, "/"),
		await readPublic(publicDir, rel),
	);
	servedCache.set(key, out);
	return out;
}

/**
 * @param {string} publicDir
 * @param {string} rel
 */
async function readPublic(publicDir, rel) {
	return readFile(path.join(publicDir, rel));
}

/** @param {string} html */
function pagePreloadFontRel(html) {
	const m = html.match(/href="(\/fonts\/[^"]+\.woff2)"/);
	return m ? m[1].slice(1) : null;
}

/** @param {string} css */
function woff2FromCss(css) {
	const out = new Set();
	for (const m of css.matchAll(/url\(["']?(\/fonts\/[^"')]+\.woff2)["']?\)/g)) {
		out.add(m[1].slice(1));
	}
	return [...out];
}

/** @param {string} html */
function linkedStylesheets(html) {
	const out = new Set();
	for (const m of html.matchAll(
		/<link[^>]+rel=["']stylesheet["'][^>]+href=["'](\/[^"']+)["']/gi,
	)) {
		out.add(m[1].slice(1).replace(/\?v=[^"']+/, ""));
	}
	for (const m of html.matchAll(
		/href=["'](\/css\/[^"']+\.css(?:\?v=[^"']+)?)["'][^>]+rel=["']stylesheet["']/gi,
	)) {
		out.add(m[1].slice(1).replace(/\?v=[^"']+/, ""));
	}
	return [...out];
}

/** @param {string} html */
function scriptEntrypoints(html) {
	const out = new Set();
	for (const m of html.matchAll(
		/<script[^>]+src=["'](\/[^"']+\.js(?:\?v=[^"']+)?)["']/gi,
	)) {
		out.add(m[1].slice(1).replace(/\?v=[^"']+/, ""));
	}
	return [...out];
}

/**
 * @param {string} publicDir
 * @param {string} entryRel path under public/
 * @param {Set<string>} seen
 */
async function collectJsGraph(publicDir, entryRel, seen = new Set()) {
	const norm = entryRel.replace(/^\//, "").replace(/\?v=[^"']+/, "");
	if (seen.has(norm)) return seen;
	seen.add(norm);
	let text;
	try {
		text = (await readPublic(publicDir, norm)).toString("utf8");
	} catch {
		return seen;
	}
	for (const m of text.matchAll(
		/from\s+["'](\.\.?\/[^"']+\.js)(?:\?v=[^"']+)?["']/g,
	)) {
		const resolved = path.posix.normalize(
			path.posix.join(path.posix.dirname(norm), m[1].replace(/\?v=.*/, "")),
		);
		await collectJsGraph(publicDir, resolved, seen);
	}
	return seen;
}

/**
 * @param {string} pageRel
 * @param {{ publicDir?: string, onMissing?: (msg: string) => void }} [opts]
 */
export async function pageGzipFromGraph(pageRel, opts = {}) {
	const publicDir = opts.publicDir ?? path.join(DEFAULT_ROOT, "public");
	const onMissing = opts.onMissing ?? (() => {});
	const htmlBuf = await readPublic(publicDir, pageRel);
	const html = htmlBuf.toString("utf8");
	let total = gzSize(await readServed(publicDir, pageRel));
	const counted = new Set();
	const addFile = async (rel) => {
		const key = rel.replace(/\?v=[^"']+/, "");
		if (counted.has(key)) return;
		counted.add(key);
		try {
			total += gzSize(await readServed(publicDir, key));
		} catch {
			onMissing(`missing asset ${key} referenced from ${pageRel}`);
		}
	};
	for (const css of linkedStylesheets(html)) {
		await addFile(css);
		const cssText = (await readPublic(publicDir, css)).toString("utf8");
		for (const font of woff2FromCss(cssText)) await addFile(font);
	}
	const fontRel = pagePreloadFontRel(html);
	if (fontRel) await addFile(fontRel);
	for (const entry of scriptEntrypoints(html)) {
		const graph = await collectJsGraph(publicDir, entry);
		for (const j of graph) await addFile(j);
	}
	return total;
}

/**
 * @param {{ publicDir?: string, skipDev?: boolean }} [opts]
 */
export async function listHtmlPages(opts = {}) {
	const publicDir = opts.publicDir ?? path.join(DEFAULT_ROOT, "public");
	const skipDev = opts.skipDev ?? true;
	/** @param {string} dir @param {string[]} acc */
	async function walk(dir, acc = []) {
		for (const e of await readdir(dir, { withFileTypes: true })) {
			const p = path.join(dir, e.name);
			if (skipDev && e.name === "dev") continue;
			if (e.isDirectory()) await walk(p, acc);
			else if (e.name.endsWith(".html")) acc.push(path.relative(publicDir, p));
		}
		return acc;
	}
	return walk(publicDir);
}

/**
 * @param {{ publicDir?: string }} [opts]
 */
export async function jsGzipTotal(opts = {}) {
	const publicDir = opts.publicDir ?? path.join(DEFAULT_ROOT, "public");
	let jsTotal = 0;
	for (const f of await readdir(path.join(publicDir, "js"))) {
		if (!f.endsWith(".js") || JS_BUNDLED_SOURCES.has(f)) continue;
		jsTotal += gzSize(await readServed(publicDir, `js/${f}`));
	}
	return jsTotal;
}
