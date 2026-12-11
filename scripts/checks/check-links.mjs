import { readFile } from "node:fs/promises";
import { PUBLIC, REQUIRED_LINKS, walk } from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkLinks(ctx) {
	const files = await walk(PUBLIC, [], { skipDev: true });
	let blob = "";
	for (const f of files) {
		if (/\.(html|js)$/i.test(f)) blob += await readFile(f, "utf8");
	}
	for (const link of REQUIRED_LINKS) {
		if (!blob.includes(link)) ctx.fail(`missing link ${link}`);
		else ctx.ok(`link ${link}`);
	}
}
