// @ts-check
/**
 * Copy fit on the home and training-data pages, measured in a real browser at
 * every project size:
 *
 *   - boxes in a group that sit side by side wrap to the same number of lines
 *   - no body ends on a stub line (a word or two hanging off the bottom)
 *   - hero title lines fit their box (the “on cal” clip)
 *
 * The static stand-in (character counts) lives in scripts/checks/check-service-cards.mjs
 * and runs in `make check`. This spec is the real rule: `make tour-copy`.
 * /ai/ is gated (@gate): one sweep of every text block across
 * TRAINING_MATRIX, so copy edits fail the push, not the reader's screen.
 */
import { expect, test } from "../lib/fixtures.mjs";

/** Last line must be at least this share of the box's text width. */
const MIN_LAST_LINE = 0.5;

/**
 * Groups as Pete defined them. `rows` splits a selector into fixed-size groups
 * (the on-call list is two pairs). `gate: true` groups are clean at every
 * size and also run in the push / CI gate (@gate); the rest stay soft.
 * @type {{ label: string, sel: string, rows?: number, gate?: boolean }[]}
 */
const GROUPS = [
	{ label: "track record", sel: ".proof-item .proof-text" },
	{ label: "race info", sel: ".race-info-card p" },
];

/** /ai/: every three-up row of cards. */
const TRAINING_GROUPS = [
	{ label: "contract", sel: "#contract .td-feature-text", rows: 3 },
	{ label: "crawler", sel: "#crawler .proof-text", rows: 3 },
	{ label: "pipeline", sel: "#pipeline .proof-text", rows: 3 },
];

/**
 * /ai/ gate: every prose block, at phone to wide desktop, and at a
 * 125% browser text size (readers who raise the default font; the page's
 * column is in rem so lines break as at 100%). [viewport width, text size %]
 */
const TRAINING_MATRIX = [
	[390, 100],
	[768, 100],
	[1024, 100],
	[1280, 100],
	[1440, 100],
	[1920, 100],
	[1440, 125],
];
const TRAINING_PROSE =
	".hero-lede, .td-lede, .td-cta-text, .faq-a, .td-feature-text, .proof-text";
/** A block or row may miss at this many matrix sizes; only a wider miss fails.
 * Copy is written for readers, not bent until every width is perfect. */
const MAX_MISSES = 2;
/** A last line needs this many words and this share of the width. */
const PROSE_MIN_WORDS = 3;
const PROSE_MIN_FILL = 1 / 3;

/**
 * Per element: line count, last-line fill, box top (to tell side-by-side from stacked).
 * @param {import('@playwright/test').Page} page
 * @param {string} sel
 */
function measure(page, sel) {
	return page.$$eval(sel, (els) =>
		els.map((el) => {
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
				} else
					lines.push({
						top: r.top,
						bottom: r.bottom,
						left: r.left,
						right: r.right,
					});
			}
			lines.sort((a, b) => a.top - b.top);
			const cs = getComputedStyle(el);
			const width =
				el.clientWidth -
				parseFloat(cs.paddingLeft) -
				parseFloat(cs.paddingRight);
			const last = lines.at(-1);
			const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
			return {
				name: text.slice(0, 32),
				lines: lines.length,
				fill: last && width > 0 ? (last.right - last.left) / width : 1,
				top: Math.round(el.getBoundingClientRect().top + scrollY),
				tail: text.split(" ").slice(-3).join(" "),
			};
		}),
	);
}

/**
 * Per visible element: line count, last-line fill and the words on it.
 * @param {import('@playwright/test').Page} page
 * @param {string} sel
 */
function lastLines(page, sel) {
	return page.$$eval(sel, (els) =>
		els
			.filter((el) => el.getClientRects().length > 0)
			.map((el) => {
				const range = document.createRange();
				range.selectNodeContents(el);
				/** @type {{ top: number, bottom: number, left: number, right: number }[]} */
				const lines = [];
				for (const r of range.getClientRects()) {
					if (r.width <= 0.5) continue;
					const mid = (r.top + r.bottom) / 2;
					const line = lines.find((l) => mid > l.top && mid < l.bottom);
					if (line) {
						line.left = Math.min(line.left, r.left);
						line.right = Math.max(line.right, r.right);
					} else
						lines.push({
							top: r.top,
							bottom: r.bottom,
							left: r.left,
							right: r.right,
						});
				}
				lines.sort((a, b) => a.top - b.top);
				const last = lines.at(-1);
				/** @type {string[]} */
				const words = [];
				const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
				for (let t = walker.nextNode(); t; t = walker.nextNode()) {
					const text = /** @type {Text} */ (t);
					for (const m of text.data.matchAll(/\S+/g)) {
						const r = document.createRange();
						r.setStart(text, m.index ?? 0);
						r.setEnd(text, (m.index ?? 0) + m[0].length);
						const box = r.getBoundingClientRect();
						const mid = (box.top + box.bottom) / 2;
						if (last && mid >= last.top - 2 && mid <= last.bottom + 2)
							words.push(m[0]);
					}
				}
				const cs = getComputedStyle(el);
				const width =
					el.clientWidth -
					parseFloat(cs.paddingLeft) -
					parseFloat(cs.paddingRight);
				return {
					name: (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 32),
					lines: lines.length,
					fill: last && width > 0 ? (last.right - last.left) / width : 1,
					words: words.length,
					last: words.join(" "),
				};
			}),
	);
}

/** @param {{ label: string, sel: string, rows?: number, gate?: boolean }[]} groups */
function groupTests(groups) {
	for (const g of groups) {
		const tags = g.gate ? "@copy @gate" : "@copy";
		test(`${g.label}: side-by-side boxes share a line count ${tags}`, async ({
			page,
		}) => {
			const all = await measure(page, g.sel);
			expect(all.length, `${g.sel} found`).toBeGreaterThan(1);
			const size = g.rows ?? all.length;
			for (let i = 0; i < all.length; i += size) {
				const set = all.slice(i, i + size);
				// Stacked in one column (phones): heights don't sit side by side.
				const tops = new Set(set.map((b) => b.top));
				if (tops.size === set.length) continue;
				const detail = set.map((b) => `“${b.name}…” ${b.lines}`).join(" · ");
				expect
					.soft(
						new Set(set.map((b) => b.lines)).size,
						`${g.label} lines: ${detail}`,
					)
					.toBe(1);
			}
		});

		test(`${g.label}: no stub last line ${tags}`, async ({ page }) => {
			const all = await measure(page, g.sel);
			for (const b of all) {
				if (b.lines < 2) continue;
				expect
					.soft(
						b.fill,
						`${g.label} “${b.name}…” ends on a stub: “…${b.tail}” fills ${Math.round(b.fill * 100)}%`,
					)
					.toBeGreaterThanOrEqual(MIN_LAST_LINE);
			}
		});
	}
}

test.describe("copy fit /", () => {
	test.beforeEach(async ({ page }) => {
		// Line breaks depend on the OS text stack: the stub rules and baselines
		// are tuned on macOS Chromium. CI runs these in the macOS `line-breaks`
		// job; Linux wraps a few words differently, so it skips them.
		test.skip(process.platform !== "darwin", "line-break checks run on macOS");
		await page.goto("/?fixtures=ok");
		await page.waitForLoadState("networkidle");
		await page.evaluate(() => document.fonts.ready);
		// The race info cards are closed by default; open them to measure.
		// Their stylesheet loads lazily, so switch it on first, as a visitor
		// reaching the board would have it.
		await page.evaluate(async () => {
			for (const link of document.querySelectorAll("link[data-lazy-css]")) {
				if (!(link instanceof HTMLLinkElement)) continue;
				link.media = "all";
				if (!link.sheet)
					await new Promise((done) => link.addEventListener("load", done));
			}
			const info = document.getElementById("race-info");
			if (info) info.hidden = false;
		});
	});

	groupTests(GROUPS);

	test("hero title lines fit their box @copy", async ({ page }) => {
		const over = await page.$$eval(".hero-title-line", (els) =>
			els.map((el) => {
				const range = document.createRange();
				range.selectNodeContents(el);
				const text = range.getBoundingClientRect();
				// The nearest ancestor that clips is where the glyphs get cut off.
				let clip = el.parentElement;
				while (clip && getComputedStyle(clip).overflowX === "visible")
					clip = clip.parentElement;
				const box = (clip ?? document.documentElement).getBoundingClientRect();
				const own = el.getBoundingClientRect();
				return {
					line: (el.textContent ?? "").trim(),
					px: Math.max(
						text.right - own.right,
						own.left - text.left,
						text.right - box.right,
						box.left - text.left,
					),
				};
			}),
		);
		for (const o of over)
			expect
				.soft(o.px, `hero “${o.line}” overflows by ${o.px.toFixed(1)}px`)
				.toBeLessThanOrEqual(0.5);
	});
});

test.describe("copy fit /ai/", () => {
	test.beforeEach(async ({ page }) => {
		// Line breaks depend on the OS text stack: the stub rules and baselines
		// are tuned on macOS Chromium. CI runs these in the macOS `line-breaks`
		// job; Linux wraps a few words differently, so it skips them.
		test.skip(process.platform !== "darwin", "line-break checks run on macOS");
		await page.goto("/ai/");
		await page.waitForLoadState("networkidle");
		await page.evaluate(() => document.fonts.ready);
	});

	groupTests(TRAINING_GROUPS);

	test("every text block and card row, across widths and text sizes @copy @gate", async ({
		page,
	}, info) => {
		test.skip(
			info.project.name !== "desktop-chromium",
			"sweeps its own viewports; one engine is enough for the gate",
		);
		await page.evaluate(() => {
			for (const d of document.querySelectorAll("details")) d.open = true;
		});
		/** @type {Map<string, string[]>} block or card row -> sizes it misses at */
		const misses = new Map();
		const miss = (/** @type {string} */ what, /** @type {string} */ at) =>
			misses.set(what, [...(misses.get(what) ?? []), at]);
		for (const [width, pct] of TRAINING_MATRIX) {
			await page.setViewportSize({ width, height: 900 });
			const at = `${width}px${pct === 100 ? "" : ` @ ${pct}% text`}`;
			await page.evaluate((p) => {
				document.documentElement.style.fontSize = `${p}%`;
			}, pct);
			const prose = await lastLines(page, TRAINING_PROSE);
			for (const b of prose) {
				if (b.lines < 2) continue;
				if (b.words < PROSE_MIN_WORDS || b.fill < PROSE_MIN_FILL)
					miss(`“${b.name}…” ends on a stub`, `${at} “${b.last}”`);
			}
			for (const g of TRAINING_GROUPS) {
				const all = await measure(page, g.sel);
				const size = g.rows ?? all.length;
				for (let i = 0; i < all.length; i += size) {
					const row = all.slice(i, i + size);
					if (new Set(row.map((b) => b.top)).size === row.length) continue;
					if (new Set(row.map((b) => b.lines)).size > 1)
						miss(
							`${g.label} cards from “${row[0].name}…” wrap unevenly`,
							`${at} ${row.map((b) => b.lines).join("/")}`,
						);
				}
			}
		}
		for (const [what, at] of misses)
			expect
				.soft(at.length, `${what} at ${at.join(", ")}`)
				.toBeLessThanOrEqual(MAX_MISSES);
	});
});
