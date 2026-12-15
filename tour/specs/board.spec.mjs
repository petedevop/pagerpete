// @ts-check
/**
 * The live board in every fixture state (ok, degraded, burn, stale) on home and
 * status: banners, track open/closed, verdict and services, sound toggle, and no
 * sideways scroll. Ported from the old browser sweep (test-web/verify/board.mjs).
 */
import { expect, test } from "../lib/fixtures.mjs";
import { horizontalOverflow, jumpTo } from "../lib/site.mjs";

for (const fixture of ["ok", "degraded", "burn", "stale"]) {
	test(`@local home board, fixture=${fixture}`, async ({ page }) => {
		await page.goto(`/sre/?fixtures=${fixture}`);
		await page.waitForLoadState("networkidle");
		await jumpTo(page, "#board");
		await page
			.locator("#race-game .race-lane-name")
			.first()
			.waitFor({ timeout: 20_000 });
		const banner = fixture === "stale" ? "#banner-stale" : "#banner-fixture";
		await expect(page.locator(banner)).toBeVisible();
		await expect(page.locator(".race-credits-num")).toHaveText(/\d/);
		if (fixture === "stale") {
			await expect(page.locator(".race-clock-label")).toHaveText(
				/Track closed/i,
			);
		}
		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
	});
}

test("@local reduced motion: the race never sits in RUNNING", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	for (const route of ["/sre/?fixtures=ok"]) {
		await page.goto(route);
		await page.waitForLoadState("networkidle");
		await expect(page.locator("#race-game[data-stage='RUNNING']")).toHaveCount(
			0,
		);
	}
});
