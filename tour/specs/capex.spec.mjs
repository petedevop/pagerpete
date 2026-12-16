// @ts-check
import { expect, test } from "../lib/fixtures.mjs";

test.describe("capex case study", () => {
	test("fixture page, noindex, downloads @gate", async ({ page }) => {
		await page.goto("/case-studies/ai-datacentres/");
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
			"content",
			/noindex/,
		);
		await expect(page.locator("h1")).toContainText(/datacentre/i);
		const res = await page.request.get(
			"/case-studies/ai-datacentres/data/capex-map.json",
		);
		expect(res.ok()).toBeTruthy();
		expect(res.headers()["content-type"]).toMatch(/json/);
	});

	test("globe canvas after lazy load @gate", async ({ page }) => {
		test.setTimeout(120_000);
		await page.goto("/case-studies/ai-datacentres/");
		await page.waitForSelector(".capex-globe-poster", { state: "visible" });
		await page.waitForSelector("#capex-globe-mount canvas", {
			timeout: 90_000,
		});
		await expect(page.locator("#capex-globe-mount canvas")).toBeVisible();
	});

	test("hash ticker restores filter @gate", async ({ page }) => {
		test.setTimeout(120_000);
		await page.goto("/case-studies/ai-datacentres/#ticker=ORCL");
		await page.waitForSelector("#capex-filter-ticker", { timeout: 90_000 });
		await expect(page.locator("#capex-filter-ticker")).toHaveValue("ORCL", {
			timeout: 15_000,
		});
	});
});
