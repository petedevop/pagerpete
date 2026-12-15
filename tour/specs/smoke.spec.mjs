// @ts-check
import { expect, test } from "../lib/fixtures.mjs";

test("home loads clean @gate", async ({ page }) => {
	await page.goto("/sre/");
	await expect(page.locator("main")).toBeVisible();
	await expect(page).toHaveTitle(/Pete/i);
});
