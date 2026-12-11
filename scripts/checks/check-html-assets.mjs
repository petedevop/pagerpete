import { access, readFile } from "node:fs/promises";
import path from "node:path";
import {
	localRefsFromHtml,
	normalizeSitePath,
	PUBLIC,
	REDIRECT_ONLY_PATHS,
	readPublic,
	sitePathToPublicRel,
	walk,
} from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkHtmlAssetRefs(ctx) {
	let sectionFailed = false;
	const htmlFiles = (await walk(PUBLIC, [], { skipDev: true })).filter((f) =>
		f.endsWith(".html"),
	);
	for (const abs of htmlFiles) {
		const pageRel = path.relative(PUBLIC, abs);
		const html = await readFile(abs, "utf8");
		for (const ref of localRefsFromHtml(html)) {
			const url = new URL(ref, "https://pagerpete.com/");
			if (url.hash && (url.pathname === "/" || url.pathname === "")) continue;
			const norm = normalizeSitePath(url.pathname);
			if (REDIRECT_ONLY_PATHS.has(norm)) continue;
			const rel = sitePathToPublicRel(url.pathname);
			try {
				await access(path.join(PUBLIC, rel));
			} catch {
				ctx.fail(`${pageRel} broken local ref ${ref} (expected public/${rel})`);
				sectionFailed = true;
			}
		}
	}
	if (!sectionFailed) ctx.ok("html local src/href resolve");
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkCoreAssetPaths(ctx) {
	for (const rel of ["css/site.css", "css/pages.css", "js/tap.js"]) {
		try {
			await readPublic(rel);
		} catch {
			ctx.fail(`missing required asset public/${rel}`);
			return;
		}
	}
	ctx.ok("core asset paths (/css/site.css, /css/pages.css, /js/tap.js)");
}
