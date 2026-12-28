#!/usr/bin/env node
/**
 * Copy public/ → dist/ with minified CSS, JS, and HTML.
 * Source public/ stays readable; deploy and dry-run use dist/.
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { minify as minifyHtml } from "html-minifier-terser";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const DIST = path.join(ROOT, "dist");

const CONSOLE_BANNER_MARK = "PAGERPETE";
const CONSOLE_BANNER_HIRING = "Hiring?";
const LD_JSON_RE =
	/<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi;

/** @param {string} rel posix path under public/ */
function isByteIdentical(rel) {
	const n = rel.replace(/\\/g, "/");
	if (n.startsWith(".well-known/")) return true;
	if (n === "robots.txt" || n === "oncall.txt" || n === "sitemap.xml")
		return true;
	return false;
}

/** @param {string} dir */
async function* walkFiles(dir) {
	for (const ent of await readdir(dir, { withFileTypes: true })) {
		const abs = path.join(dir, ent.name);
		if (ent.isDirectory()) yield* walkFiles(abs);
		else if (ent.isFile()) yield abs;
	}
}

/** @param {string} html */
async function minifyHtmlPreserveLdJson(html) {
	return minifyHtml(html, {
		collapseWhitespace: true,
		conservativeCollapse: true,
		removeComments: true,
		removeOptionalTags: false,
		removeRedundantAttributes: false,
		sortAttributes: false,
		sortClassName: false,
		minifyCSS: false,
		minifyJS: false,
		ignoreCustomFragments: [
			/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,
		],
	});
}

/** @param {string} input */
async function minifyCss(input) {
	const result = await esbuild.transform(input, {
		loader: "css",
		minify: true,
	});
	return result.code;
}

/** @param {string} input @param {string} rel */
async function minifyJs(input, rel) {
	const result = await esbuild.transform(input, {
		loader: "js",
		minify: true,
		legalComments: "none",
		format: "esm",
	});
	const out = result.code;
	if (
		rel === "js/main.js" &&
		(!out.includes(CONSOLE_BANNER_MARK) || !out.includes(CONSOLE_BANNER_HIRING))
	) {
		throw new Error("build-dist: main.js minify dropped console banner");
	}
	return out;
}

/**
 * Bytes as deployed: the same transform buildDist applies, in memory. Weight
 * budgets (scripts/site-weight.mjs) measure these, not the readable source.
 * @param {string} rel posix path under public/
 * @param {Buffer} buf
 * @returns {Promise<Buffer>}
 */
export async function servedBytes(rel, buf) {
	if (isByteIdentical(rel)) return buf;
	const ext = path.extname(rel).toLowerCase();
	const text = () => buf.toString("utf8");
	if (ext === ".css") return Buffer.from(await minifyCss(text()));
	if (ext === ".js") return Buffer.from(await minifyJs(text(), rel));
	if (ext === ".html")
		return Buffer.from(await minifyHtmlPreserveLdJson(text()));
	return buf;
}

/** Cloudflare ignores _headers rules past this many. */
const MAX_HEADER_RULES = 100;

/**
 * Turn each "/dir/*" rule marked immutable into one rule per file that exists.
 * Cloudflare applies _headers to 404s too, so the wildcard would let a browser
 * keep a missing file for a year (a visit in the middle of a deploy can hit one).
 * @param {string} text public/_headers
 * @param {string[]} files posix paths under public/
 */
export function expandImmutableRules(text, files) {
	const out = text
		.split(/\n{2,}/)
		.map((block) => {
			const [rule, ...headers] = block.trim().split("\n");
			if (!/^\/.+\/\*$/.test(rule) || !/\bimmutable\b/.test(block))
				return block;
			const dir = rule.slice(1, -1);
			return files
				.filter((f) => f.startsWith(dir))
				.sort()
				.map((f) => [`/${f}`, ...headers].join("\n"))
				.join("\n\n");
		})
		.filter(Boolean)
		.join("\n\n");
	const count = out.match(/^\//gm)?.length ?? 0;
	if (count > MAX_HEADER_RULES) {
		throw new Error(
			`build-dist: ${count} _headers rules, Cloudflare allows ${MAX_HEADER_RULES}`,
		);
	}
	return out;
}

/** @param {string} rel @param {Buffer} src */
async function copyBytes(rel, src) {
	const dest = path.join(DIST, rel);
	await mkdir(path.dirname(dest), { recursive: true });
	await writeFile(dest, src);
}

/** @param {string} rel @param {string} text */
async function writeText(rel, text) {
	const dest = path.join(DIST, rel);
	await mkdir(path.dirname(dest), { recursive: true });
	await writeFile(dest, text, "utf8");
}

export async function buildDist() {
	await rm(DIST, { recursive: true, force: true });
	await mkdir(DIST, { recursive: true });

	/** @type {{ rel: string, publicBytes: number, distBytes: number }[]} */
	const sized = [];

	/** @type {string[]} */
	const files = [];

	for await (const abs of walkFiles(PUBLIC)) {
		const rel = path.relative(PUBLIC, abs).replace(/\\/g, "/");
		files.push(rel);
		const buf = await readFile(abs);

		if (isByteIdentical(rel)) {
			await copyBytes(rel, buf);
			continue;
		}

		const ext = path.extname(rel).toLowerCase();
		if (ext === ".css") {
			const text = buf.toString("utf8");
			const out = await minifyCss(text);
			await writeText(rel, out);
			if (rel === "css/home.css" || rel === "css/race.css") {
				sized.push({
					rel,
					publicBytes: buf.length,
					distBytes: Buffer.byteLength(out, "utf8"),
				});
			}
			continue;
		}

		if (ext === ".js") {
			const text = buf.toString("utf8");
			const out = await minifyJs(text, rel);
			await writeText(rel, out);
			if (rel === "js/main.js") {
				sized.push({
					rel,
					publicBytes: buf.length,
					distBytes: Buffer.byteLength(out, "utf8"),
				});
			}
			continue;
		}

		if (ext === ".html") {
			const text = buf.toString("utf8");
			const pubLd = text.match(LD_JSON_RE) ?? [];
			const out = await minifyHtmlPreserveLdJson(text);
			const distLd = out.match(LD_JSON_RE) ?? [];
			if (pubLd.join("\n") !== distLd.join("\n")) {
				throw new Error(
					`build-dist: JSON-LD drift in ${rel} (blocks must stay byte-identical)`,
				);
			}
			await writeText(rel, out);
			continue;
		}

		await copyBytes(rel, buf);
	}

	const headers = await readFile(path.join(PUBLIC, "_headers"), "utf8");
	await writeText("_headers", expandImmutableRules(headers, files));

	const securityPub = await readFile(
		path.join(PUBLIC, ".well-known/security.txt"),
	);
	const securityDist = await readFile(
		path.join(DIST, ".well-known/security.txt"),
	);
	if (!securityPub.equals(securityDist)) {
		throw new Error("build-dist: security.txt not byte-identical");
	}

	for (const { rel, publicBytes, distBytes } of sized) {
		console.log(
			`build-dist: ${rel} ${publicBytes} B → ${distBytes} B (−${publicBytes - distBytes} B)`,
		);
	}

	console.log(`build-dist: wrote ${DIST}`);
	return sized;
}

async function main() {
	await buildDist();
}

if (
	process.argv[1] &&
	fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
	main().catch((e) => {
		console.error(e);
		process.exit(1);
	});
}
