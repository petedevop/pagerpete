import { readFile } from "node:fs/promises";
import path from "node:path";
import { computeStamps } from "../stamp-assets.mjs";
import { PUBLIC } from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkDevTemplate(ctx) {
	const stamps = await computeStamps();
	const siteStamp = stamps.get("css/site.css");
	const tokensStamp = stamps.get("css/tokens.css");
	const p = path.join(PUBLIC, "dev/template.html");
	const c = await readFile(p, "utf8");
	if (!tokensStamp || !c.includes(`tokens.css?v=${tokensStamp}`)) {
		ctx.fail(`dev/template.html must use tokens.css?v=${tokensStamp ?? "?"}`);
		return;
	}
	if (!siteStamp || !c.includes(`site.css?v=${siteStamp}`)) {
		ctx.fail(`dev/template.html must use site.css?v=${siteStamp ?? "?"}`);
		return;
	}
	if (!c.includes('href="/fonts/site-display-400.v1.woff2"')) {
		ctx.fail("dev/template.html must preload display font");
		return;
	}
	if (!c.includes('class="btn"') && !c.includes("class='btn'")) {
		ctx.fail("dev/template.html must use .btn");
		return;
	}
	if (!c.includes("row-list")) {
		ctx.fail("dev/template.html must use .row-list");
		return;
	}
	ctx.ok("dev/template.html skeleton");
}
