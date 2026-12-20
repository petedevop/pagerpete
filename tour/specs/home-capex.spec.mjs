// @ts-check
import { expect, test } from "../lib/fixtures.mjs";

test("home explore map opens the inline globe panel @gate", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "mobile uses a link to the full case study page");
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto("/?fixtures=ok");
	await page.locator("#home-explore-map").click();
	await expect(page.locator("#home-proof-map-panel")).toBeVisible();
	await expect(
		page.locator("#home-proof-map-panel #capex-globe-mount"),
	).toBeAttached();
});
