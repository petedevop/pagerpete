// @ts-check
/**
 * No sideways scroll at any width, in Chromium and WebKit. layout.spec checks
 * each project's own viewport; this one walks phone to wide desktop on every
 * page, and tries a sideways wheel the way a trackpad would.
 */
import { expect, test } from "../lib/fixtures.mjs";
import { horizontalOverflow, ROUTES } from "../lib/site.mjs";

const WIDTHS = [375, 768, 1280, 1600, 1920, 2560];

test("no sideways scroll from phone to wide desktop @gate", async ({
	page,
	isMobile,
}) => {
	test.setTimeout(ROUTES.length * 15_000);
	/** @type {string[]} */
	const bad = [];
	for (const route of ROUTES) {
		for (const width of WIDTHS) {
			await page.setViewportSize({ width, height: 1000 });
			await page.goto(`${route}?fixtures=ok`, { waitUntil: "load" });
			await page.evaluate(() => document.fonts.ready);
			// Scroll the page through so reveal animations have run.
			await page.evaluate(async () => {
				for (let y = 0; y < document.body.scrollHeight; y += innerHeight) {
					scrollTo({ top: y, behavior: "instant" });
					await new Promise((r) => setTimeout(r, 30));
				}
				scrollTo({ top: 0, behavior: "instant" });
				// Jump slow loops (the 60s hero drift) to their far end: a drift
				// that only widens the page after a minute still fails here.
				for (const a of document.getAnimations()) {
					if (a.timeline !== document.timeline) continue;
					a.pause();
					a.currentTime = 59_000;
				}
				await new Promise((r) => requestAnimationFrame(() => r(null)));
			});
			const over = await horizontalOverflow(page);
			// Phones have no wheel; the width check covers them.
			if (!isMobile) {
				await page.mouse.move(width / 2, 500);
				await page.mouse.wheel(600, 0);
				await page.waitForTimeout(100);
			}
			const scrollX = await page.evaluate(() => scrollX);
			if (over > 0 || scrollX !== 0)
				bad.push(`${route} @${width}px: ${over}px wider, scrollX ${scrollX}`);
		}
	}
	expect(bad, bad.join("\n")).toEqual([]);
});
