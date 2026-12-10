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
 * Not in @gate yet — promote once the copy is clean.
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

/** /training-data/: every three-up row of cards. Clean at every size, so gated. */
const TRAINING_GROUPS = [
	{ label: "crawled data", sel: "#crawled .td-feature-text", gate: true },
	{ label: "partner data", sel: "#partner .td-feature-text", gate: true },
	{ label: "pipeline", sel: "#pipeline .proof-text", gate: true },
	{ label: "delivery", sel: "#delivery .proof-text", gate: true },
];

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
		await page.goto("/?fixtures=ok");
		await page.waitForLoadState("networkidle");
		await page.evaluate(() => document.fonts.ready);
		// The race info cards are closed by default; open them to measure.
		await page.evaluate(() => {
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

test.describe("copy fit /training-data/", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto("/training-data/");
		await page.waitForLoadState("networkidle");
		await page.evaluate(() => document.fonts.ready);
	});

	groupTests(TRAINING_GROUPS);
});
