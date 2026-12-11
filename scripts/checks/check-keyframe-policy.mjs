import { readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC, walk } from "./common.mjs";

/** @param {string} css */
export function extractKeyframeBlocks(css) {
	const out = [];
	let i = 0;
	while (i < css.length) {
		const head = css.slice(i).match(/@keyframes\s+([^{\s]+)\s*\{/);
		if (!head) break;
		const name = head[1];
		let j = i + head.index + head[0].length;
		let depth = 1;
		const bodyStart = j;
		while (j < css.length && depth > 0) {
			const ch = css[j];
			if (ch === "{") depth++;
			else if (ch === "}") depth--;
			j++;
		}
		out.push({ name, body: css.slice(bodyStart, j - 1) });
		i = j;
	}
	return out;
}

/** @param {string} body */
export function keyframeBodyViolations(body) {
	const violations = [];
	for (const prop of body.matchAll(/([a-z-]+)\s*:/gi)) {
		const p = prop[1].toLowerCase();
		if (p === "from" || p === "to") continue;
		if (p === "transform" || p === "opacity" || p === "webkit-transform")
			continue;
		violations.push(p);
	}
	return violations;
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkKeyframePolicy(ctx) {
	const cssFiles = (await walk(path.join(PUBLIC, "css"), [])).filter((f) =>
		f.endsWith(".css"),
	);
	const violations = [];
	for (const f of cssFiles) {
		const css = await readFile(f, "utf8");
		for (const { name, body } of extractKeyframeBlocks(css)) {
			for (const prop of keyframeBodyViolations(body)) {
				violations.push(
					`${path.relative(PUBLIC, f)} @keyframes ${name}: ${prop}`,
				);
			}
		}
	}
	const negative = [
		[
			"bad-color",
			"@keyframes bad-color { 0% { opacity: 1; } 100% { color: red; } }",
		],
		[
			"bad-bgpos",
			"@keyframes bad-bgpos { from { opacity: 0; } to { background-position: 0 8px; } }",
		],
	];
	for (const [label, sample] of negative) {
		const [{ body }] = extractKeyframeBlocks(sample);
		if (!keyframeBodyViolations(body).length)
			ctx.fail(`keyframe policy negative test missed ${label}`);
	}
	if (violations.length) ctx.fail(`keyframes policy: ${violations.join("; ")}`);
	else ctx.ok("keyframes transform/opacity only");
}
