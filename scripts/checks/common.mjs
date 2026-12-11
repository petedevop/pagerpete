import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);
export const PUBLIC = path.join(ROOT, "public");

export const REQUIRED_LINKS = [
	"mailto:pete@pagerpete.com?subject=Hello%20Pete",
	"https://t.me/pagerpete",
	"https://www.linkedin.com/in/peter-gilham/",
	"https://github.com/petedevop",
	"/cv/Peter-Gilham-CV.pdf",
	"#cv",
];

export const TELEGRAM_URL_ALLOWED = "https://t.me/pagerpete";
export const LINKEDIN_URL_ALLOWED = "https://www.linkedin.com/in/peter-gilham/";
export const GITHUB_URL_ALLOWED = "https://github.com/petedevop";
export const T_ME_RE = /https?:\/\/t\.me\/[A-Za-z0-9_]+/gi;
export const LINKEDIN_RE = /https?:\/\/(?:www\.)?linkedin\.com\/[^\s"'<>]+/gi;
export const GITHUB_RE = /https?:\/\/github\.com\/[^\s"'<>]+/gi;

export const ALLOWED_SCRIPT_ORIGINS = [];
export const PHONE_RE = /\+?\d[\d\s().-]{8,}\d/g;
export const TEN_DIGITS_RE = /\d{10,}/g;

export const REDIRECT_ONLY_PATHS = new Set(["/cv", "/runbook", "/postmortems"]);

/**
 * @param {{ strict?: boolean }} [opts]
 */
export function createCheckContext(opts = {}) {
	let failed = false;
	let warned = false;
	const strict = opts.strict ?? false;
	/** @param {string} msg */
	const fail = (msg) => {
		console.error(`FAIL: ${msg}`);
		failed = true;
	};
	/** Soft signal — does not fail the run (unless a later check fails). */
	/** @param {string} msg */
	const warn = (msg) => {
		console.warn(`WARN: ${msg}`);
		warned = true;
	};
	/** @param {string} msg */
	const ok = (msg) => {
		console.log(`ok: ${msg}`);
	};
	return {
		fail,
		warn,
		ok,
		strict,
		get failed() {
			return failed;
		},
		get warned() {
			return warned;
		},
	};
}

/**
 * @param {string} dir
 * @param {{ skipDev?: boolean }} [opts]
 * @param {string[]} acc
 */
export async function walk(dir, acc = [], opts = {}) {
	for (const e of await readdir(dir, { withFileTypes: true })) {
		if (e.name === ".pagerpete") continue;
		const p = path.join(dir, e.name);
		if (opts.skipDev && e.name === "dev") continue;
		if (e.isDirectory()) await walk(p, acc, opts);
		else acc.push(p);
	}
	return acc;
}

/** @param {string} rel */
export async function readPublic(rel) {
	return readFile(path.join(PUBLIC, rel));
}

/** @param {string} pathname */
export function normalizeSitePath(pathname) {
	let p = pathname;
	if (p.endsWith("/index.html")) p = p.slice(0, -"/index.html".length) || "/";
	if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
	return p;
}

/** @param {string} href */
export function localRefsFromHtml(html) {
	const out = [];
	const re = /\s(?:src|href)=["'](\/[^"'#][^"']*)["']/gi;
	let m;
	while ((m = re.exec(html))) {
		const raw = m[1].split("#")[0].replace(/\?.*$/, "");
		if (raw) out.push(raw);
	}
	return out;
}

/** @param {string} sitePath path like /css/site.css */
export function sitePathToPublicRel(sitePath) {
	if (sitePath.endsWith("/")) return `${sitePath.slice(1)}index.html`;
	const base = sitePath.slice(1);
	if (/\.[a-z0-9]+$/i.test(base)) return base;
	return `${base}/index.html`;
}

/** @param {string} html */
export function visibleText(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<script[\s\S]*?<\/script>/gi, "")
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}
