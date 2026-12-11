import { readFile } from "node:fs/promises";
import path from "node:path";
import { STAMP_LEN } from "../stamp-assets.mjs";
import { PUBLIC, walk } from "./common.mjs";

const HEX_V = new RegExp(`\\?v=([a-f0-9]{${STAMP_LEN}})`, "gi");
/** Plain numeric ?v=10 style: rejected, stamps must be content hashes. */
const LEGACY_NUM_V = /\?v=(\d{1,8})(?=["'#\s>]|$)/g;

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkAssetVersions(ctx) {
	const scanFiles = (await walk(PUBLIC, [], { skipDev: false })).filter(
		(f) =>
			f.endsWith(".html") ||
			f.endsWith(".js") ||
			f.endsWith(".css") ||
			f.endsWith(".mjs"),
	);
	const hexStamps = new Set();
	let sectionFailed = false;
	for (const f of scanFiles) {
		if (f.includes(`${path.sep}dev${path.sep}`)) continue;
		const relDir = path.relative(PUBLIC, f);
		const c = await readFile(f, "utf8");
		LEGACY_NUM_V.lastIndex = 0;
		let m;
		while ((m = LEGACY_NUM_V.exec(c))) {
			ctx.fail(
				`legacy numeric ?v=${m[1]} in ${relDir} (use content-hash stamps)`,
			);
			sectionFailed = true;
		}
		HEX_V.lastIndex = 0;
		while ((m = HEX_V.exec(c))) hexStamps.add(m[1]);
	}
	if (!sectionFailed)
		ctx.ok(`asset ?v= hex stamps (${hexStamps.size} distinct)`);
}
