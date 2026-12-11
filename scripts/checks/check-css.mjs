import { readFile } from "node:fs/promises";
import path from "node:path";
import {
	cssHexTokenViolations,
	tokensCssPolicyViolations,
} from "../css-token-policy.mjs";
import { PUBLIC, walk } from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkCssPolicy(ctx) {
	const cssFiles = (await walk(path.join(PUBLIC, "css"), [])).filter((f) =>
		f.endsWith(".css"),
	);
	for (const abs of cssFiles) {
		const rel = path.relative(PUBLIC, abs).replace(/\\/g, "/");
		const css = await readFile(abs, "utf8");
		if (rel === "css/tokens.css") {
			const tokErr = tokensCssPolicyViolations(css);
			if (tokErr) ctx.fail(tokErr);
		}
		if (rel === "css/site.css") {
			if (/https?:\/\//i.test(css))
				ctx.fail("site.css must not contain http(s) URLs");
		}
		const hexErr = cssHexTokenViolations(css, rel);
		if (hexErr) ctx.fail(`css hex token policy: ${hexErr}`);
	}
	ctx.ok("css token policy");
}
