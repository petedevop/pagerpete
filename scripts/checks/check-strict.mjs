import { readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC, walk } from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkStrict(ctx) {
	if (!ctx.strict) return;
	for (const f of await walk(PUBLIC, [], { skipDev: true })) {
		const c = await readFile(f, "utf8");
		const vis = c
			.replace(/<!--[\s\S]*?-->/g, "")
			.replace(/<[^>]*\shidden(?=[\s>])[^>]*>[\s\S]*?<\/[^>]+>/gi, "");
		if (/TODO\s*\(\s*Pete\s*\)/i.test(vis))
			ctx.fail(`TODO(Pete) visible in ${path.relative(PUBLIC, f)}`);
	}
	const todos = [];
	for (const f of await walk(PUBLIC, [], { skipDev: true })) {
		if (!f.endsWith(".html")) continue;
		const c = await readFile(f, "utf8");
		const re = /<[^>]*\sdata-todo(?=[\s>])[^>]*>([^<]+)/gi;
		let m;
		while ((m = re.exec(c)))
			todos.push(`${path.relative(PUBLIC, f)}: ${m[1].trim()}`);
	}
	for (const t of todos) console.log(`data-todo: ${t}`);
	ctx.ok("strict gate");
}
