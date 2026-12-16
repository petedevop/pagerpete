import { readFile } from "node:fs/promises";
import path from "node:path";
import {
	GITHUB_RE,
	GITHUB_URL_ALLOWED,
	LINKEDIN_RE,
	LINKEDIN_URL_ALLOWED,
	PUBLIC,
	T_ME_RE,
	TELEGRAM_URL_ALLOWED,
	walk,
} from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkTelegramPolicy(ctx) {
	const contact = await readFile(path.join(PUBLIC, "js/contact.js"), "utf8");
	const m = contact.match(/export const TELEGRAM_URL = "([^"]+)"/);
	if (!m || m[1] !== TELEGRAM_URL_ALLOWED) {
		ctx.fail("TELEGRAM_URL must be https://t.me/pagerpete in contact.js");
		return;
	}
	let sectionFailed = false;
	const files = await walk(PUBLIC, []);
	for (const f of files) {
		if (!/\.(html|txt|js|css|json|svg)$/i.test(f)) continue;
		const content = await readFile(f, "utf8");
		T_ME_RE.lastIndex = 0;
		let match;
		while ((match = T_ME_RE.exec(content))) {
			if (match[0] !== TELEGRAM_URL_ALLOWED) {
				ctx.fail(
					`Telegram URL must be ${TELEGRAM_URL_ALLOWED} (${path.relative(PUBLIC, f)}: ${match[0]})`,
				);
				sectionFailed = true;
			}
		}
	}
	if (!sectionFailed) ctx.ok("Telegram t.me/pagerpete only");
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkLinkedInPolicy(ctx) {
	const contact = await readFile(path.join(PUBLIC, "js/contact.js"), "utf8");
	const m = contact.match(/export const LINKEDIN = "([^"]+)"/);
	if (!m || m[1] !== LINKEDIN_URL_ALLOWED) {
		ctx.fail(`LINKEDIN must be ${LINKEDIN_URL_ALLOWED} in contact.js`);
		return;
	}
	let sectionFailed = false;
	const files = await walk(PUBLIC, []);
	for (const f of files) {
		if (!/\.(html|txt|js|css|json|svg)$/i.test(f)) continue;
		const content = await readFile(f, "utf8");
		LINKEDIN_RE.lastIndex = 0;
		let match;
		while ((match = LINKEDIN_RE.exec(content))) {
			if (match[0] !== LINKEDIN_URL_ALLOWED) {
				ctx.fail(
					`LinkedIn URL must be ${LINKEDIN_URL_ALLOWED} (${path.relative(PUBLIC, f)}: ${match[0]})`,
				);
				sectionFailed = true;
			}
		}
	}
	if (!sectionFailed) ctx.ok("LinkedIn profile URL only");
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkGitHubPolicy(ctx) {
	const contact = await readFile(path.join(PUBLIC, "js/contact.js"), "utf8");
	const m = contact.match(/export const GITHUB = "([^"]+)"/);
	if (!m || m[1] !== GITHUB_URL_ALLOWED) {
		ctx.fail(`GITHUB must be ${GITHUB_URL_ALLOWED} in contact.js`);
		return;
	}
	let sectionFailed = false;
	const files = await walk(PUBLIC, []);
	for (const f of files) {
		const rel = path.relative(PUBLIC, f).replace(/\\/g, "/");
		if (rel.startsWith("fonts/licenses/")) continue;
		// Dataset sample rows cite their sources (advisories, textbook repos): data, not profile links.
		if (rel.startsWith("ai/sample/")) continue;
		if (rel.startsWith("js/vendor/")) continue;
		if (!/\.(html|txt|js|css|json|svg)$/i.test(f)) continue;
		const content = await readFile(f, "utf8");
		GITHUB_RE.lastIndex = 0;
		let match;
		while ((match = GITHUB_RE.exec(content))) {
			if (match[0] !== GITHUB_URL_ALLOWED) {
				ctx.fail(
					`GitHub URL must be ${GITHUB_URL_ALLOWED} (${path.relative(PUBLIC, f)}: ${match[0]})`,
				);
				sectionFailed = true;
			}
		}
	}
	if (!sectionFailed) ctx.ok("GitHub profile URL only");
}
