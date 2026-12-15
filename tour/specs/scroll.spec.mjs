// @ts-check
/**
 * Scroll: a full top-to-bottom scroll of every page checking the sticky header
 * stays on top, lazy content mounts, and layout shift stays under 0.1. The site
 * does no scroll locking, snapping or automated scrolling.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "../lib/fixtures.mjs";
import { ROUTES } from "../lib/site.mjs";

const FIX_OK = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
	"..",
	"public/dev/fixtures/live-ok.json",
);

for (const route of ROUTES) {
	test(`layout shift on load of ${route} stays under 0.1 @gate`, async ({
		page,
		browserName,
	}) => {
		test.skip(
			browserName !== "chromium",
			"layout-shift entries are Chromium-only",
		);
		// A healthy, fresh board (production's normal state). Locally no cron probes,
		// so the real /api/live is always "stale" and shows a banner that isn't there live.
		const fresh = JSON.parse(readFileSync(FIX_OK, "utf8"));
		await page.route("**/api/live", (r) =>
			r.fulfill({
				contentType: "application/json",
				body: JSON.stringify({
					...fresh,
					generated_at: new Date().toISOString(),
				}),
			}),
		);
		await page.addInitScript(() => {
			const w = /** @type {any} */ (window);
			w.__cls = 0;
			new PerformanceObserver((list) => {
				for (const e of /** @type {any[]} */ (list.getEntries()))
					if (!e.hadRecentInput) w.__cls += e.value;
			}).observe({ type: "layout-shift", buffered: true });
		});
		await page.goto(route);
		await page.waitForLoadState("networkidle");
		await page.waitForTimeout(1_500);
		const cls = await page.evaluate(() => /** @type {any} */ (window).__cls);
		expect(cls, "cumulative layout shift").toBeLessThan(0.1);
	});

	test(`full scroll of ${route}: header stays on top, lazy content mounts`, async ({
		page,
	}) => {
		await page.goto(`${route}?fixtures=ok`);
		await page.waitForLoadState("networkidle");
		const vh = page.viewportSize()?.height ?? 800;
		/** @type {string[]} */
		const covered = [];
		for (let step = 0; step < 40; step++) {
			const y = await page.evaluate(() => scrollY);
			const max = await page.evaluate(
				() => document.documentElement.scrollHeight - innerHeight,
			);
			// Whatever is painted at the header's middle must belong to the header.
			const onTop = await page.evaluate(() => {
				const h = document.querySelector(".site-header");
				if (!h) return true;
				const pos = getComputedStyle(h).position;
				if (pos !== "sticky" && pos !== "fixed") return true;
				const r = h.getBoundingClientRect();
				if (r.bottom <= 0) return true;
				const el = document.elementFromPoint(
					r.left + r.width / 2,
					r.top + r.height / 2,
				);
				return !!el && h.contains(el);
			});
			if (!onTop) covered.push(`scrollY ${Math.round(y)}`);
			if (y >= max - 1) break;
			await page.evaluate(
				(d) => scrollBy({ top: d, behavior: "instant" }),
				Math.floor(vh * 0.8),
			);
			await page.waitForTimeout(120);
		}
		expect(
			covered,
			`content painted over the sticky header at ${covered.join(", ")}`,
		).toEqual([]);
		if (route === "/sre/")
			await expect(page.locator("#race-game .race-track")).toBeAttached({
				timeout: 15_000,
			});
	});
}
