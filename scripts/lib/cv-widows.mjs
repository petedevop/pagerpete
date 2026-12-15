// @ts-check
/**
 * CV last-line widow/stub detection for Playwright (home page CV block).
 * Shared by tour/specs/cv-widows.spec.mjs and scripts/cv-widows-*.mjs.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** @type {{ width: number, height: number, label: string }[]} */
export const CV_WIDOW_VIEWPORTS = [
	{ width: 1440, height: 900, label: "1440x900" },
	{ width: 1024, height: 768, label: "1024x768" },
	{ width: 390, height: 844, label: "390x844" },
];

export const MIN_LAST_LINE_FILL = 0.5;
export const MIN_LAST_LINE_WORDS = 4;

export const BASELINE_PATH = path.join(ROOT, "test-web/cv-widow-baseline.json");

export const CV_WIDOW_SELECTORS =
	".page-home .cv-highlights li, .page-home .cv-summary, .page-home .cv-edu-degree, .page-home .cv-edu-meta";

/**
 * Runs in the browser via page.evaluate(measureCvWidowsBrowser, { sel, minFill, minWords }).
 * @param {{ sel: string, minFill: number, minWords: number }} opts
 */
export function measureCvWidowsBrowser(opts) {
	const { sel, minFill, minWords } = opts;

	/**
	 * @param {Element} el
	 */
	function linesFor(el) {
		const range = document.createRange();
		range.selectNodeContents(el);
		const rects = [...range.getClientRects()].filter((r) => r.width > 0.5);
		/** @type {{ top: number, bottom: number, left: number, right: number }[]} */
		const lines = [];
		for (const r of rects) {
			const mid = (r.top + r.bottom) / 2;
			const line = lines.find((l) => mid > l.top && mid < l.bottom);
			if (line) {
				line.left = Math.min(line.left, r.left);
				line.right = Math.max(line.right, r.right);
				line.bottom = Math.max(line.bottom, r.bottom);
			} else {
				lines.push({
					top: r.top,
					bottom: r.bottom,
					left: r.left,
					right: r.right,
				});
			}
		}
		lines.sort((a, b) => a.top - b.top);
		return lines;
	}

	/**
	 * @param {Element} el
	 * @param {{ top: number, bottom: number }} last
	 */
	function lastLineWords(el, last) {
		const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		/** @type {string[]} */
		const lastText = [];
		/** @type {Text | null} */
		let t;
		while ((t = /** @type {Text | null} */ (walker.nextNode()))) {
			const re = /\S+/g;
			let m;
			while ((m = re.exec(t.data))) {
				const word = m[0];
				const i = m.index;
				const r = document.createRange();
				r.setStart(t, i);
				r.setEnd(t, i + word.length);
				const rect = r.getBoundingClientRect();
				const mid = (rect.top + rect.bottom) / 2;
				if (mid >= last.top - 2 && mid <= last.bottom + 2) {
					lastText.push(word);
				}
			}
		}
		return { words: lastText.length, text: lastText.join(" ") };
	}

	return [...document.querySelectorAll(sel)].map((el, index) => {
		const lines = linesFor(el);
		const cs = getComputedStyle(el);
		const width =
			el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
		const full = (el.textContent ?? "").replace(/\s+/g, " ").trim();
		const id =
			el.id || el.closest("[id]")?.id || `${el.tagName.toLowerCase()}-${index}`;
		if (lines.length < 2 || width <= 0) {
			return {
				id,
				text: full,
				lines: lines.length,
				fill: 1,
				lastLine: "",
				lastWords: 99,
				offender: false,
			};
		}
		const last = lines.at(-1);
		const fill = last ? (last.right - last.left) / width : 1;
		const { words, text: lastLine } = lastLineWords(el, last);
		const offender = fill < minFill || words < minWords;
		return {
			id,
			text: full,
			lines: lines.length,
			fill,
			lastLine,
			lastWords: words,
			offender,
		};
	});
}

/**
 * @param {string} text
 */
export function cvWidowTextKey(text) {
	const norm = text.replace(/\s+/g, " ").trim();
	return createHash("sha256").update(norm).digest("hex").slice(0, 16);
}

/**
 * @typedef {{ viewport: string, key: string, id: string, lastLine: string, fill: number }} CvWidowBaselineEntry
 * @typedef {{ entries: CvWidowBaselineEntry[] }} CvWidowBaseline
 */

/**
 * @typedef {{ id: string, text: string, lines: number, fill: number, lastLine: string, lastWords: number, offender: boolean }} CvWidowMeasure
 */

/** @returns {CvWidowBaseline} */
export function loadCvWidowBaseline() {
	try {
		return JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
	} catch {
		return { entries: [] };
	}
}

/** @param {CvWidowBaseline} baseline */
export function writeCvWidowBaseline(baseline) {
	writeFileSync(BASELINE_PATH, `${JSON.stringify(baseline, null, "\t")}\n`);
}

/**
 * @param {string} viewport
 * @param {CvWidowMeasure[]} measures
 * @param {CvWidowBaseline} baseline
 */
export function ratchetCvWidows(viewport, measures, baseline) {
	/** @type {CvWidowBaselineEntry[]} */
	const offenders = [];
	for (const m of measures) {
		if (!m.offender) continue;
		offenders.push({
			viewport,
			key: cvWidowTextKey(m.text),
			id: m.id,
			lastLine: m.lastLine,
			fill: Math.round(m.fill * 1000) / 1000,
			text: m.text,
		});
	}

	const allowed = new Set(
		baseline.entries.filter((e) => e.viewport === viewport).map((e) => e.key),
	);
	const currentKeys = new Set(offenders.map((o) => o.key));

	/** @type {string[]} */
	const errors = [];

	for (const o of offenders) {
		if (!allowed.has(o.key)) {
			errors.push(
				`NEW widow ${viewport} id=${o.id} fill=${Math.round(o.fill * 100)}% last="${o.lastLine}" text="${o.text.slice(0, 72)}…"`,
			);
		}
	}

	for (const e of baseline.entries.filter((x) => x.viewport === viewport)) {
		if (!currentKeys.has(e.key)) {
			errors.push(
				`stale baseline ${viewport} key=${e.key} id=${e.id} — run make cv-widows-update after fixing copy`,
			);
		}
	}

	return { offenders, errors };
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} [origin] Full site origin when Playwright has no baseURL.
 */
export async function prepareCvForWidowMeasure(page, origin) {
	const url = origin
		? `${origin.replace(/\/$/, "")}/sre/?fixtures=ok`
		: "/sre/?fixtures=ok";
	await page.goto(url);
	await page.waitForLoadState("networkidle");
	await page.evaluate(() => document.fonts.ready);
	await page.locator("#cv-root:not([aria-busy])").waitFor({ timeout: 15_000 });
	await page.evaluate(() => {
		for (const d of document.querySelectorAll(".cv-role-details"))
			d.open = true;
		for (const d of document.querySelectorAll(".cv-skill-tile")) d.open = true;
	});
	await page.evaluate(() => {
		document.getElementById("cv")?.scrollIntoView({ block: "start" });
	});
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ width: number, height: number }} viewport
 */
export async function measureCvWidowsAt(page, viewport) {
	await page.setViewportSize(viewport);
	await page.evaluate(() => document.fonts.ready);
	return /** @type {import('./cv-widows.mjs').CvWidowMeasure[]} */ (
		await page.evaluate(measureCvWidowsBrowser, {
			sel: CV_WIDOW_SELECTORS,
			minFill: MIN_LAST_LINE_FILL,
			minWords: MIN_LAST_LINE_WORDS,
		})
	);
}
