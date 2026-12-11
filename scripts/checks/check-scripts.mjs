import { readFile } from "node:fs/promises";
import path from "node:path";
import { ALLOWED_SCRIPT_ORIGINS, PUBLIC, walk } from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkScripts(ctx) {
	for (const f of await walk(PUBLIC, [], { skipDev: true })) {
		if (!f.endsWith(".html")) continue;
		const content = (await readFile(f, "utf8")).replace(/<!--[\s\S]*?-->/g, "");
		if (
			/<script(?![^>]*type="application\/ld\+json")(?:\s[^>]*)?>[^<]+/i.test(
				content,
			)
		)
			ctx.fail(`inline script in ${path.relative(PUBLIC, f)}`);
		const srcs = [
			...(content.match(/\ssrc="(https?:\/\/[^"]+)"/gi) || []),
			...(content.match(/\ssrc="(\/\/[^"]+)"/gi) || []),
		];
		for (const raw of srcs) {
			const url = raw.replace(/^\ssrc="/i, "").replace(/"$/, "");
			if (url.startsWith("//")) {
				ctx.fail(`protocol-relative script ${url}`);
				continue;
			}
			if (!ALLOWED_SCRIPT_ORIGINS.some((o) => url.startsWith(o)))
				ctx.fail(`script origin ${url}`);
		}
	}
	ctx.ok("script origins");
}
