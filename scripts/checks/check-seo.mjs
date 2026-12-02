import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC, readPublic, walk } from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkSeoAssets(ctx) {
	const robots = (await readPublic("robots.txt")).toString("utf8");
	if (!/Allow:\s*\//.test(robots)) ctx.fail("robots.txt must Allow /");
	if (!/Disallow:\s*\/dev\//.test(robots))
		ctx.fail("robots.txt must Disallow /dev/");
	if (!/Disallow:\s*\/api\//.test(robots))
		ctx.fail("robots.txt must Disallow /api/");
	if (!/Sitemap:\s*https:\/\/pagerpete\.com\/sitemap\.xml/.test(robots)) {
		ctx.fail("robots.txt missing Sitemap line");
	} else ctx.ok("robots.txt");

	const sitemap = (await readPublic("sitemap.xml")).toString("utf8");
	const mustUrls = [
		"https://pagerpete.com/",
		"https://pagerpete.com/status/",
		"https://pagerpete.com/security/",
		"https://pagerpete.com/recruiters/",
	];
	for (const u of mustUrls) {
		if (!sitemap.includes(u)) ctx.fail(`sitemap.xml missing ${u}`);
	}
	ctx.ok("sitemap.xml urls");

	try {
		const og = await readPublic("og.png");
		if (og.length > 150 * 1024) ctx.fail(`og.png ${og.length} B > 150KB`);
		else ctx.ok(`og.png ${og.length} B`);
	} catch {
		ctx.fail("missing public/og.png");
	}

	const notFound = (await readPublic("404.html")).toString("utf8");
	if (!/ERR 404/i.test(notFound)) ctx.fail("404.html missing ERR 404 copy");
	if (!/no one is on call/i.test(notFound))
		ctx.fail("404.html missing on-call copy");
	else ctx.ok("404.html pager copy");
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkPageSeo(ctx) {
	const htmlFiles = (await walk(PUBLIC, [], { skipDev: true })).filter((f) =>
		f.endsWith(".html"),
	);
	for (const f of htmlFiles) {
		const rel = path.relative(PUBLIC, f);
		if (rel.startsWith(`dev${path.sep}`)) continue;
		const c = await readFile(f, "utf8");
		if (!/<html[^>]*\slang="en"/i.test(c)) ctx.fail(`${rel} missing lang=en`);
		if (!/<title>[^<]+<\/title>/i.test(c)) ctx.fail(`${rel} missing title`);
		if (!/<meta\s+name="description"/i.test(c))
			ctx.fail(`${rel} missing meta description`);
		if (!/<link\s+rel="canonical"/i.test(c))
			ctx.fail(`${rel} missing canonical`);
		if (!/<meta\s+property="og:title"/i.test(c))
			ctx.fail(`${rel} missing og:title`);
		if (!/<meta\s+property="og:image"/i.test(c))
			ctx.fail(`${rel} missing og:image`);
		if (!/<meta\s+name="twitter:card"/i.test(c))
			ctx.fail(`${rel} missing twitter:card`);
	}
	ctx.ok("page SEO meta");
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkSitemapResolvable(ctx) {
	const sitemap = (await readPublic("sitemap.xml")).toString("utf8");
	for (const m of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
		const url = m[1];
		let p = url.replace(/^https:\/\/pagerpete\.com/, "") || "/";
		if (!p.endsWith("/")) p += "/";
		const rel = p === "/" ? "index.html" : `${p.slice(1)}index.html`;
		try {
			await access(path.join(PUBLIC, rel));
			ctx.ok(`sitemap resolves ${p}`);
		} catch {
			ctx.fail(`sitemap URL has no page: ${url} (${rel})`);
		}
	}
}
