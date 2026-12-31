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

/**
 * Hex identifiers (sha256 digests, record ids like doc_22747335768b) can hold
 * long digit runs by chance. A hex token of 12+ chars with an a-f letter in it
 * is never a phone number, so drop those before the digit checks.
 * @param {string} s
 */
const stripHexIds = (s) =>
	s.replace(/(?<![0-9a-f])(?=[0-9a-f]*[a-f])[0-9a-f]{12,}(?![0-9a-f])/gi, "");

/**
 * Public record numbers and dollar figures that are long digit runs: Texas
 * filing numbers, SEC accession numbers and company ids, and money in JSON.
 * The weekly report also links to sources whose addresses carry long ids.
 * @param {string} s
 */
const stripRecordNumbers = (s, rel) =>
	(rel.startsWith("weekly/") ? s.replace(/https?:\/\/[^\s"'<>]+/g, "") : s)
		.replace(/TABS\d{10}/g, "")
		.replace(/\d{10}-\d{2}-\d{6}|(?<=\/)\d{18}(?=\/)|(?<=CIK=)\d{10}/g, "")
		.replace(/"(usd|now|prev|before|after)": ?\d+/g, "");

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkPhoneNumbers(ctx) {
	let sectionFailed = false;
	const files = await walk(PUBLIC, []);
	for (const f of files) {
		const rel = path.relative(PUBLIC, f).replace(/\\/g, "/");
		if (/\.codepoints\.json$/i.test(rel)) continue;
		// The public dataset sample is third-party text (byte counts, Unix times);
		// its build masks phone numbers itself (petedevop/training-data, python -m training_data.sample).
		if (rel.startsWith("ai/sample/")) continue;
		if (rel.startsWith("case-studies/ai-datacentres/")) continue;
		if (rel.startsWith("js/vendor/")) continue;
		if (!/\.(html|txt|js|json|css|svg)$/i.test(f)) continue;
		const content = await readFile(f, "utf8");
		const DATES = /\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?/g;
		let scrubbed = stripRecordNumbers(content, rel).replace(DATES, "");
		// Content-hash ?v= stamps are hex and can be all digits by chance.
		scrubbed = stripHexIds(scrubbed.replace(/\?v=[a-f0-9]+/gi, ""));
		for (const _seq of scrubbed.match(TEN_DIGITS_RE) || []) {
			ctx.fail(`10+ digit sequence in ${path.relative(PUBLIC, f)}`);
			sectionFailed = true;
			break;
		}
		if (/\.html$/i.test(f)) {
			const vis = stripHexIds(
				stripRecordNumbers(visibleText(content), rel).replace(DATES, ""),
			);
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
			!/\.(html|txt|js|mjs|json|jsonl|jsonld|css|svg|xml|webmanifest)$/i.test(
				f,
			) &&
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
