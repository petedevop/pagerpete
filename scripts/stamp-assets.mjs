#!/usr/bin/env node
/**
 * Content-hash ?v= stamping for public JS/CSS/HTML.
 */
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");

export const STAMP_LEN = 12;
const V_QUERY = /\?v=[a-f0-9]+/gi;

/** @param {string} buf */
export function shortHash(buf) {
	return createHash("sha256").update(buf).digest("hex").slice(0, STAMP_LEN);
}

/** @param {string} sitePath */
export function isDotV1Path(sitePath) {
	return /\.v1\.(png|svg|jpe?g|webp|woff2)/i.test(sitePath);
}

/** @param {string} text */
export function stripVersionQueries(text) {
	return text.replace(V_QUERY, "");
}

/**
 * @param {string} relPath path under public/ e.g. js/main.js
 * @param {string} text
 * @param {Map<string, string>} stamps
 */
export function applyJsStamps(relPath, text, stamps) {
	let out = text.replace(
		/from\s+["'](\.\.?\/[^"']+\.js)(?:\?v=[^"']+)?["']/g,
		(_m, imp) => {
			const dep = resolveJsImport(relPath, imp);
			const st = stamps.get(dep);
			return st ? `from "${imp}?v=${st}"` : `from "${imp}"`;
		},
	);
	out = out.replace(
		/import\s*\(\s*`(\.\.?\/[^`]+?\.js)(?:\?v=[^`]+)?(\$\{[^}]+\}[^`]*)`"\s*\)/g,
		(_m, imp, tail) => {
			const dep = resolveJsImport(relPath, imp);
			const st = stamps.get(dep);
			return st
				? `import(\`${imp}?v=${st}${tail}\`)`
				: `import(\`${imp}${tail}\`)`;
		},
	);
	out = out.replace(
		/import\s*\(\s*`(\.\.?\/[^`]+?\.js)(?:\?v=[^`]+)?(\$\{[^}]+\}[^`]*)`\s*\)/g,
		(_m, imp, tail) => {
			const dep = resolveJsImport(relPath, imp);
			const st = stamps.get(dep);
			return st
				? `import(\`${imp}?v=${st}${tail}\`)`
				: `import(\`${imp}${tail}\`)`;
		},
	);
	out = out.replace(
		/import\s*\(\s*['"](\.\.?\/[^'"]+\.js)(?:\?v=[^'"]+)?['"]\s*\)/g,
		(_m, imp) => {
			const dep = resolveJsImport(relPath, imp);
			const st = stamps.get(dep);
			return st ? `import("${imp}?v=${st}")` : `import("${imp}")`;
		},
	);
	out = out.replace(
		/@typedef\s+\{import\(['"](\.\.?\/[^'"]+\.js)(?:\?v=[^'"]+)?['"]\)/g,
		(_m, imp) => {
			return `@typedef {import("${imp}")`;
		},
	);
	// JSDoc type imports (`import("./x.js").Type`) stay unversioned; runtime
	// dynamic imports keep their ?v= stamp from the rule above — including
	// promise chains like `import("./x.js").catch(...)`.
	out = out.replace(
		/import\(['"](\.\.?\/[^'"]+\.js)(?:\?v=[^'"]+)?['"]\)(?=\.(?!then\b|catch\b|finally\b))/g,
		(_m, imp) => {
			return `import("${imp}")`;
		},
	);
	out = out.replace(/import\s+\{([^}]*)\}\s+from\s+/g, (_m, spec) => {
		const parts = spec
			.split(",")
			.map((s) => s.trim())
			.filter((s) => s && s !== "ASSET_V" && !s.startsWith("ASSET_V "));
		if (!parts.length) return "import {} from ";
		return `import { ${parts.join(", ")} } from `;
	});
	return out;
}

/**
 * @param {string} relPath
 * @param {string} imp
 */
function resolveJsImport(relPath, imp) {
	const dir = path.posix.dirname(relPath.replace(/\\/g, "/"));
	return path.posix.normalize(path.posix.join(dir, imp.replace(/\?v=.*/, "")));
}

/**
 * @param {string} jsRel e.g. js/foo.js
 * @param {string} text
 */
export function jsDependencies(jsRel, text) {
	const deps = new Set();
	const rel = jsRel.replace(/\\/g, "/");
	for (const m of text.matchAll(
		/from\s+["'](\.\.?\/[^"']+\.js)(?:\?v=[^"']+)?["']/g,
	)) {
		deps.add(resolveJsImport(rel, m[1]));
	}
	for (const m of text.matchAll(
		/import\s*\(\s*[`'"](\.\.?\/[^`'"]+\.js)(?:\?v=[^`'"]+)?/g,
	)) {
		deps.add(resolveJsImport(rel, m[1]));
	}
	return [...deps];
}

/**
 * @param {{ publicDir?: string }} [opts]
 * @returns {Promise<Map<string, string>>} keys like js/main.js
 */
export async function computeStamps(opts = {}) {
	const publicDir = opts.publicDir ?? PUBLIC;
	const jsDir = path.join(publicDir, "js");
	const jsFiles = (await readdir(jsDir)).filter((f) => f.endsWith(".js"));
	const cssFiles = (await readdir(path.join(publicDir, "css"))).filter((f) =>
		f.endsWith(".css"),
	);
	const assetRels = [
		...jsFiles.map((f) => `js/${f}`),
		...cssFiles.map((f) => `css/${f}`),
	];
	const raw = new Map();
	for (const rel of assetRels) {
		raw.set(rel, (await readFile(path.join(publicDir, rel))).toString("utf8"));
	}
	const graph = new Map();
	for (const rel of jsFiles.map((f) => `js/${f}`)) {
		graph.set(rel, jsDependencies(rel, raw.get(rel) ?? ""));
	}
	for (const rel of cssFiles.map((f) => `css/${f}`)) {
		graph.set(rel, []);
	}
	const stamps = new Map();
	const pending = new Set(assetRels);
	let guard = 0;
	while (pending.size && guard++ < assetRels.length * 3) {
		for (const rel of [...pending]) {
			const deps = graph.get(rel) ?? [];
			if (deps.some((d) => pending.has(d))) continue;
			let body = raw.get(rel) ?? "";
			if (rel.startsWith("js/")) {
				body = applyJsStamps(rel, stripVersionQueries(body), stamps);
			} else {
				body = stripVersionQueries(body);
			}
			stamps.set(rel, shortHash(body));
			pending.delete(rel);
		}
	}
	if (pending.size) {
		throw new Error(`stamp cycle or missing deps: ${[...pending].join(", ")}`);
	}
	return stamps;
}

/**
 * @param {string} html
 * @param {Map<string, string>} stamps
 */
export function applyHtmlStamps(html, stamps) {
	let out = html;
	out = out.replace(
		/(\s(?:src|href)=["'])(\/(?:js|css)\/[^"'?]+)(\?v=[^"']+)?(["'])/gi,
		(_m, pre, assetPath, _vq, post) => {
			if (isDotV1Path(assetPath)) return `${pre}${assetPath}${post}`;
			const rel = assetPath.slice(1);
			const st = stamps.get(rel);
			if (!st) return `${pre}${assetPath}${post}`;
			return `${pre}${assetPath}?v=${st}${post}`;
		},
	);
	out = out.replace(
		/(\ssrc=["'])(\/img\/[^"']+\.v1\.[^"']+)\?v=[^"']+(["'])/gi,
		(_m, pre, assetPath, post) => `${pre}${assetPath}${post}`,
	);
	return out;
}

/** The weekly index and one page per issue, so a CSS change restamps them all. */
async function weeklyPages(publicDir) {
	try {
		const entries = await readdir(path.join(publicDir, "weekly"), {
			recursive: true,
		});
		return entries
			.filter((f) => f.endsWith("index.html"))
			.map((f) => `weekly/${f.replaceAll("\\", "/")}`);
	} catch {
		return [];
	}
}

/**
 * @param {{ publicDir?: string }} [opts]
 * @returns {Promise<{ stamps: Map<string, string>, files: Map<string, string> }>}
 */
export async function buildStampedFiles(opts = {}) {
	const publicDir = opts.publicDir ?? PUBLIC;
	const stamps = await computeStamps({ publicDir });
	const files = new Map();

	for (const rel of [...stamps.keys()]) {
		const raw = (await readFile(path.join(publicDir, rel))).toString("utf8");
		if (rel.startsWith("js/")) {
			let next = applyJsStamps(rel, stripVersionQueries(raw), stamps);
			if (rel === "js/contact.js") {
				next = next
					.replace(/^\/\*\* Bump with every deploy[\s\S]*?\*\/\n/m, "")
					.replace(/export const ASSET_V = "[^"]+";\n\n?/m, "")
					.replace(
						/\n\/\*\* @param \{string\} rel @param \{string\} \[v\][\s\S]*?export function assetUrl[\s\S]*?\n\}/m,
						"\n",
					);
			}
			files.set(rel, next);
		} else {
			files.set(rel, stripVersionQueries(raw));
		}
	}

	const htmlTargets = [
		"index.html",
		"404.html",
		"security/index.html",
		"case-studies/ai-datacentres/index.html",
		"case-studies/ai-datacentres/data-room/index.html",
		"recruiters/index.html",
		"startups/index.html",
		"sre/index.html",
		"data/index.html",
		"dev/template.html",
		...(await weeklyPages(publicDir)),
	];
	for (const rel of htmlTargets) {
		const raw = (await readFile(path.join(publicDir, rel))).toString("utf8");
		files.set(rel, applyHtmlStamps(raw, stamps));
	}
	return { stamps, files };
}

/**
 * @param {{ publicDir?: string }} [opts]
 */
export async function verifyStamps(opts = {}) {
	const publicDir = opts.publicDir ?? PUBLIC;
	const { stamps, files: expected } = await buildStampedFiles({ publicDir });
	const errors = [];

	const readRel = async (rel) =>
		(await readFile(path.join(publicDir, rel))).toString("utf8");

	for (const [rel, want] of expected) {
		const have = await readRel(rel);
		if (have !== want)
			errors.push(`${rel} stale or drifted (re-run stamp-assets.mjs)`);
	}

	for (const rel of [...stamps.keys()]) {
		const disk = await readRel(rel);
		const fileStamp = stamps.get(rel);
		if (rel.startsWith("js/") || rel.startsWith("css/")) {
			const selfPat = new RegExp(
				`${rel.replace("/", "\\/")}\\?v=([a-f0-9]+)`,
				"i",
			);
			const selfM = disk.match(selfPat);
			if (selfM && selfM[1] !== fileStamp) {
				errors.push(`${rel} self-ref ?v=${selfM[1]} !== stamp ${fileStamp}`);
			}
		}
	}

	return errors;
}

async function writeAll() {
	const { files } = await buildStampedFiles();
	for (const [rel, content] of files) {
		await writeFile(path.join(PUBLIC, rel), content, "utf8");
	}
	console.log(`stamped ${files.size} files under public/`);
}

async function main() {
	const check = process.argv.includes("--check");
	if (check) {
		const errors = await verifyStamps();
		if (errors.length) {
			for (const e of errors) console.error(`FAIL: ${e}`);
			process.exit(1);
		}
		console.log("stamp-assets: ok");
		return;
	}
	await writeAll();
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
