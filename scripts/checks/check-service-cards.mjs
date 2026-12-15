import { readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC } from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkServiceCards(ctx) {
	const html = await readFile(path.join(PUBLIC, "sre", "index.html"), "utf8");

	const drift = raceInfoDrift(html);
	if (drift) ctx.fail(`race info: ${drift}`);
	else ctx.ok("race info grid present on home");

	const groupWarns = copyGroupWarnings(html);
	for (const w of groupWarns) ctx.warn(`copy balance: ${w}`);
	if (!groupWarns.length) ctx.ok("home card groups level (char count)");
}

/**
 * Every other home box group Pete wants level. Warn-only: character count is a
 * stand-in for line count; the real line count is measured in the browser by
 * tour/specs/copy-fit.spec.mjs (`make tour-copy`).
 * Warn when the shortest body is more than COPY_GROUP_WARN_RATIO shorter than
 * the longest in its group (≈ a third of a line at card width).
 */
export const COPY_GROUP_WARN_RATIO = 0.12;

/** @param {string} s */
function plain(s) {
	return s
		.replace(/<[^>]+>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&amp;/g, "&")
		.replace(/&[a-z]+;|&#\d+;/g, "x")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * @param {string} html
 * @param {RegExp} re  group 1 = label, group 2 = body
 */
function grab(html, re) {
	return [...html.matchAll(re)].map((m) => ({
		title: plain(m[1]) || plain(m[2]).slice(0, 24),
		body: plain(m[2]),
	}));
}

/**
 * Groups as Pete defined them (2026-12-09: offers and how-it-works dropped).
 * @param {string} html
 * @returns {{ label: string, expected: number, cards: { title: string, body: string }[] }[]}
 */
export function copyGroups(html) {
	return [
		{
			label: "race info",
			expected: 3,
			cards: grab(
				html,
				/class="race-info-title">([\s\S]*?)<\/h3>\s*<p>([\s\S]*?)<\/p>/g,
			),
		},
		{
			label: "track record",
			expected: 3,
			cards: grab(
				html,
				/<p class="proof-text">([\s\S]*?)<\/p><p class="proof-src[^"]*">([\s\S]*?)<\/p>/g,
			).map((c) => ({ title: c.body, body: c.title })),
		},
	];
}

/**
 * @param {string} html
 * @returns {string[]}
 */
export function copyGroupWarnings(html) {
	const warns = [];
	for (const g of copyGroups(html)) {
		if (g.cards.length !== g.expected) {
			warns.push(
				`${g.label}: expected ${g.expected} boxes, found ${g.cards.length}`,
			);
			continue;
		}
		const lengths = g.cards.map((c) => c.body.length);
		const max = Math.max(...lengths);
		const min = Math.min(...lengths);
		if (max - min > max * COPY_GROUP_WARN_RATIO) {
			const detail = g.cards
				.map((c) => `${c.title}: ${c.body.length}`)
				.join("; ");
			warns.push(`${g.label} uneven (${min}–${max} chars): ${detail}`);
		}
	}
	return warns;
}

/** @param {string} html */
function raceInfoBlock(html) {
	const m = html.match(/<div class="race-info-grid">([\s\S]*?)<\/div>/);
	return m ? m[1].replace(/\s+/g, " ").trim() : "";
}

/**
 * Home must ship the race explainer cards for the Derby board.
 * @param {string} homeHtml
 * @returns {string | null}
 */
export function raceInfoDrift(homeHtml) {
	const home = raceInfoBlock(homeHtml);
	if (!home) return "race-info-grid missing on home";
	return null;
}
