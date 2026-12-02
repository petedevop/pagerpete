import { readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC } from "./common.mjs";

/**
 * Keep the offer (3) card bodies visually level.
 * Same font/width means character length is a durable stand-in for card height:
 * soft WARN when copy starts to drift; FAIL when the grids look lopsided.
 */
export const OFFER_BODY_WARN_DELTA = 36;
export const OFFER_BODY_MAX_DELTA = 60;

/**
 * @param {string} html
 * @param {string} liClass
 * @param {string} titleClass
 * @param {string} bodyClass
 * @returns {{ title: string, body: string }[]}
 */
function parseCards(html, liClass, titleClass, bodyClass) {
	const cards = [];
	const re = new RegExp(
		`<li class="${liClass}[^"]*">[\\s\\S]*?<h3 class="${titleClass}">([\\s\\S]*?)<\\/h3>[\\s\\S]*?<p class="${bodyClass}">([\\s\\S]*?)<\\/p>`,
		"g",
	);
	for (const m of html.matchAll(re)) {
		cards.push({
			title: m[1].replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(),
			body: m[2].replace(/\s+/g, " ").trim(),
		});
	}
	return cards;
}

/**
 * @param {string} html
 * @returns {{ title: string, body: string }[]}
 */
export function parseOfferCards(html) {
	return parseCards(html, "offer-card", "offer-title", "offer-body");
}

/**
 * @param {{ title: string, body: string }[]} cards
 * @param {number} expected
 * @param {number} maxDelta
 * @param {string} label
 * @returns {{ errs: string[], warns: string[] }}
 */
function balanceIssues(cards, expected, maxDelta, warnDelta, label) {
	const errs = [];
	const warns = [];
	if (cards.length !== expected) {
		errs.push(`expected ${expected} ${label}, found ${cards.length}`);
		return { errs, warns };
	}
	const lengths = cards.map((c) => c.body.length);
	const max = Math.max(...lengths);
	const min = Math.min(...lengths);
	const delta = max - min;
	const detail = cards
		.map((c) => `${c.title}: ${c.body.length} chars`)
		.join("; ");
	if (delta > maxDelta) {
		errs.push(
			`${label} lengths uneven (delta ${delta} > ${maxDelta}): ${detail}`,
		);
	} else if (delta > warnDelta) {
		warns.push(
			`${label} lengths drifting (delta ${delta} > ${warnDelta}): ${detail}`,
		);
	}
	return { errs, warns };
}

/**
 * @param {string} html
 * @returns {string[]}
 */
export function offerCardBalanceViolations(html) {
	return balanceIssues(
		parseOfferCards(html),
		3,
		OFFER_BODY_MAX_DELTA,
		OFFER_BODY_WARN_DELTA,
		"offer-body",
	).errs;
}

/**
 * @param {string} html
 * @returns {string[]}
 */
export function offerCardBalanceWarnings(html) {
	return balanceIssues(
		parseOfferCards(html),
		3,
		OFFER_BODY_MAX_DELTA,
		OFFER_BODY_WARN_DELTA,
		"offer-body",
	).warns;
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkServiceCards(ctx) {
	const html = await readFile(path.join(PUBLIC, "index.html"), "utf8");
	const offerErrs = offerCardBalanceViolations(html);
	const offerWarns = offerCardBalanceWarnings(html);
	for (const err of offerErrs) ctx.fail(`offer cards: ${err}`);
	for (const w of offerWarns) ctx.warn(`offer cards: ${w}`);
	if (!offerErrs.length && !offerWarns.length) {
		ctx.ok("offer card body lengths level");
	}

	const statusHtml = await readFile(
		path.join(PUBLIC, "status", "index.html"),
		"utf8",
	);
	const drift = raceInfoDrift(html, statusHtml);
	if (drift) ctx.fail(`race info: ${drift}`);
	else ctx.ok("race info copy matches on / and /status/");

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
 * Groups as Pete defined them (2026-12-01). Pairs in “How on-call works” are the
 * rows of its two-column list.
 * @param {string} html
 * @returns {{ label: string, expected: number, cards: { title: string, body: string }[] }[]}
 */
export function copyGroups(html) {
	const oncall = grab(html, /<dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g);
	return [
		{ label: "on-call row 1", expected: 2, cards: oncall.slice(0, 2) },
		{ label: "on-call row 2", expected: 2, cards: oncall.slice(2, 4) },
		{
			label: "how it works",
			expected: 3,
			cards: grab(
				html,
				/<p class="step-title">([\s\S]*?)<\/p><p class="step-body">([\s\S]*?)<\/p>/g,
			),
		},
		{
			label: "race info",
			expected: 4,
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
 * The race info cards live in two pages; they must say the same thing.
 * @param {string} homeHtml
 * @param {string} statusHtml
 * @returns {string | null}
 */
export function raceInfoDrift(homeHtml, statusHtml) {
	const home = raceInfoBlock(homeHtml);
	const status = raceInfoBlock(statusHtml);
	if (!home || !status) return "race-info-grid missing on / or /status/";
	return home === status
		? null
		: "cards differ between public/index.html and public/status/index.html";
}
