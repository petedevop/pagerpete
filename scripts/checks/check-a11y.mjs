import { readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC, walk } from "./common.mjs";

/**
 * @param {string} html
 * @param {string} fileRel
 * @param {string} buttonTag
 * @param {ReturnType<import("./common.mjs").createCheckContext>} ctx
 */
function buttonHasName(html, fileRel, buttonTag, ctx) {
	if (/aria-label="/i.test(buttonTag)) return true;
	const labelled = buttonTag.match(/aria-labelledby="([^"]+)"/i);
	if (labelled) {
		const id = labelled[1];
		const ref = html.match(new RegExp(`id="${id}"[^>]*>([^<]+)`, "i"));
		if (ref?.[1]?.trim()) return true;
	}
	const idx = html.indexOf(buttonTag);
	const chunk = html.slice(idx, idx + 200);
	if (/>[^<\s][^<]{0,60}</.test(chunk)) return true;
	ctx.fail(`unnamed button in ${fileRel}: ${buttonTag.slice(0, 60)}`);
	return false;
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkA11y(ctx) {
	for (const f of await walk(PUBLIC, [], { skipDev: true })) {
		if (!f.endsWith(".html")) continue;
		const content = await readFile(f, "utf8");
		const rel = path.relative(PUBLIC, f);
		for (const b of content.match(/<button\b[^>]*>/gi) || []) {
			buttonHasName(content, rel, b, ctx);
		}
	}
	const css = await readFile(path.join(PUBLIC, "css/site.css"), "utf8");
	if (!css.includes("prefers-reduced-motion"))
		ctx.fail("missing prefers-reduced-motion");
	else ctx.ok("reduced-motion CSS");
}
