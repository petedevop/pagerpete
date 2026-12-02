import { readFile } from "node:fs/promises";
import path from "node:path";
import {
	loadBannedHashes,
	noticeBannedSkipped,
} from "../lib/banned-hashes.mjs";
import { textMatchesMessagingBan } from "../lib/banned-word-scan.mjs";
import {
	PHONE_RE,
	PUBLIC,
	TEN_DIGITS_RE,
	visibleText,
	walk,
} from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkPhoneNumbers(ctx) {
	let sectionFailed = false;
	const files = await walk(PUBLIC, []);
	for (const f of files) {
		const rel = path.relative(PUBLIC, f).replace(/\\/g, "/");
		if (/\.codepoints\.json$/i.test(rel)) continue;
		if (!/\.(html|txt|js|json|css|svg)$/i.test(f)) continue;
		const content = await readFile(f, "utf8");
		let scrubbed = content.replace(/\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?/g, "");
		// Content-hash ?v= stamps are hex and can be all digits by chance.
		scrubbed = scrubbed.replace(/\?v=[a-f0-9]+/gi, "");
		for (const _seq of scrubbed.match(TEN_DIGITS_RE) || []) {
			ctx.fail(`10+ digit sequence in ${path.relative(PUBLIC, f)}`);
			sectionFailed = true;
			break;
		}
		if (/\.html$/i.test(f)) {
			const vis = visibleText(content);
			for (const p of vis.match(PHONE_RE) || []) {
				ctx.fail(
					`phone-like text in ${path.relative(PUBLIC, f)}: ${p.slice(0, 12)}…`,
				);
				sectionFailed = true;
			}
		}
	}
	if (!sectionFailed) ctx.ok("phone/long-number");
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkNoMessagingLinks(ctx) {
	const { hashes: wordHashes, skipped } = loadBannedHashes("word");
	if (skipped) {
		noticeBannedSkipped("messaging-link");
		ctx.ok("messaging-link (skipped — no word hashes)");
		return;
	}
	let sectionFailed = false;
	for (const f of await walk(PUBLIC, [])) {
		if (
			!/\.(html|txt|js|mjs|json|css|svg|xml|webmanifest)$/i.test(f) &&
			!f.endsWith("_headers")
		)
			continue;
		const text = (await readFile(f)).toString("latin1");
		if (textMatchesMessagingBan(text, wordHashes)) {
			ctx.fail(`messaging link pattern in ${path.relative(PUBLIC, f)}`);
			sectionFailed = true;
		}
	}
	if (!sectionFailed) ctx.ok("no messaging links under public/");
}
