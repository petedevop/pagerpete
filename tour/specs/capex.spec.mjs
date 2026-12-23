// @ts-check
import { expect, test } from "../lib/fixtures.mjs";

test.describe("capex case study", () => {
	test("live page, downloads, headline tiles @gate", async ({ page }) => {
		await page.goto("/case-studies/ai-datacentres/");
		await expect(page.locator("h1")).toContainText(/data centre/i);
		await expect(
			page.locator(".capex-tiles .capex-tile-v").first(),
		).not.toBeEmpty();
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

	test("reference folds open from the keyboard @gate", async ({ page }) => {
		await page.goto("/case-studies/ai-datacentres/");
		const folds = page.locator("details.capex-fold");
		await expect(folds).toHaveCount(3);
		const fold = folds.first();
		await expect(fold.locator("table").first()).toBeHidden();
		await fold.locator("summary").focus();
		await page.keyboard.press("Enter");
		await expect(fold.locator("table").first()).toBeVisible();
	});

	test("pipeline stages open, and the crawl log downloads @gate", async ({
		page,
	}) => {
		await page.goto("/case-studies/ai-datacentres/");
		const stages = page.locator("details.capex-stage");
		await expect(stages).toHaveCount(6);
		const last = stages.last();
		await expect(last.locator("table")).toBeHidden();
		await last.locator("summary").focus();
		await page.keyboard.press("Enter");
		await expect(last.locator("table")).toBeVisible();
		const res = await page.request.get(
			"/case-studies/ai-datacentres/data/pipeline.json",
		);
		expect(res.ok()).toBeTruthy();
		expect((await res.json()).pages.length).toBeGreaterThan(100);
	});

	test("a power row filters the map @gate", async ({ page }) => {
		test.setTimeout(120_000);
		await page.goto("/case-studies/ai-datacentres/");
		await page.waitForSelector("#capex-filter-state", { timeout: 90_000 });
		await page
			.locator('button.capex-power-key[data-capex-map-hash="#state=TX"]')
			.click();
		await expect(page.locator("#capex-filter-state")).toHaveValue("TX", {
			timeout: 15_000,
		});
	});

	test("hash ticker restores filter @gate", async ({ page }) => {
		test.setTimeout(120_000);
		await page.goto("/case-studies/ai-datacentres/#ticker=ORCL");
		await page.waitForSelector("#capex-filter-ticker", { timeout: 90_000 });
		await expect(page.locator("#capex-filter-ticker")).toHaveValue("ORCL", {
			timeout: 15_000,
		});
	});

	test("map labels, tour, build-out and layers @gate", async ({ page }) => {
		test.setTimeout(120_000);
		await page.goto("/case-studies/ai-datacentres/");
		await page.locator(".capex-globe-box").scrollIntoViewIfNeeded();
		const headline = page.locator(".capex-map-headline");
		await expect(headline).toContainText("campuses", { timeout: 90_000 });
		const all = await headline.textContent();

		await expect(
			page.locator(".capex-globe-box[data-globe-ready='true']"),
		).toBeAttached({
			timeout: 90_000,
		});
		const label = page.locator("button.capex-map-label:not([hidden])").first();
		await expect(label).toBeVisible({ timeout: 90_000 });
		await label.click({ force: true });
		await expect(page.locator(".capex-map-card")).toBeVisible({
			timeout: 15_000,
		});
		await page.locator(".capex-map-card button.capex-map-btn").click();
		await expect(page.locator(".capex-map-card")).toBeHidden({
			timeout: 15_000,
		});

		await page.getByRole("button", { name: "Tour the Biggest" }).click();
		await expect(page.locator(".capex-map-card")).toBeVisible({
			timeout: 90_000,
		});
		await page.getByRole("button", { name: "Stop Tour" }).click();

		await page.getByRole("button", { name: /Build-Out/ }).click();
		await expect(headline).not.toHaveText(String(all));
		await page.getByRole("button", { name: "Replay Fly-In" }).click();
		await expect(headline).toHaveText(String(all));

		await page.locator("#capex-layer-gas").uncheck();
		await page.locator("#capex-layer-nuclear").uncheck();
		await expect(page.locator("#capex-layer-gas")).not.toBeChecked();
	});
});
