// @ts-check
/**
 * Visual regression (@visual, full tour only — never CI). Full-page screenshots
 * per page × colour scheme × project, compared to local baselines in
 * .browser-verify/tour/baselines (gitignored, one set, replaced by
 * `make tour-shots-update`). Live numbers and the race are masked; the clock
 * is pinned and fixtures are used so the rest is deterministic.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "../lib/fixtures.mjs";
import { ROUTES } from "../lib/site.mjs";

const MASK = [
	"#race-game",
	"#status-verdict",
	"#status-caption",
	"#svc-rows",
	"#how-it-works",
	"#home-proof-map-panel",
	"time",
	".hero-stat",
	"#banner-fixture",
];

for (const scheme of /** @type {const} */ (["dark", "light"])) {
	for (const route of ROUTES) {
		test(`${route} ${scheme} @visual`, async ({ page, hygiene }, info) => {
			// Playwright's screenshot injects a <style> (caret/animation freeze);
			// the site's strict CSP blocks it in WebKit. Harness noise, not a site bug.
			hygiene.allow({ console: /style-src|stylesheet because its hash/ });
			await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
			await page.clock.install({ time: new Date("2026-06-01T12:00:00.000Z") });
			await page.goto(`${route}?fixtures=ok`);
			await page.waitForLoadState("networkidle");
			await page.evaluate(() => document.fonts.ready);
			// Mount lazy content (race board) so the page height is stable, then back to top.
			await page.evaluate(async () => {
				for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
					scrollTo({ top: y, behavior: "instant" });
					await new Promise((r) => setTimeout(r, 40));
				}
				scrollTo({ top: 0, behavior: "instant" });
			});
			if (await page.locator("#race-game").count())
				await page
					.locator("#race-game .race-lane")
					.first()
					.waitFor({ timeout: 15_000 });
			await page.waitForLoadState("networkidle");
			const slug = route.replace(/^\/|\/$/g, "") || "home";
			const name = `${slug}-${scheme}.png`;
			const mask = MASK.map((sel) => page.locator(sel));
			const baseline = info.snapshotPath(name);
			if (!existsSync(baseline)) {
				// First run on this machine: the current look becomes the baseline.
				mkdirSync(path.dirname(baseline), { recursive: true });
				await page.screenshot({
					path: baseline,
					fullPage: true,
					mask,
					animations: "disabled",
					caret: "hide",
					scale: "css",
				});
				info.annotations.push({
					type: "visual baseline created",
					description: name,
				});
				return;
			}
			await expect(page).toHaveScreenshot(name, {
				fullPage: true,
				mask,
			});
		});
	}
}
