// @ts-check
import { readFileSync } from "node:fs";
import { axeViolations } from "../lib/a11y.mjs";
import { expect, test } from "../lib/fixtures.mjs";
import { horizontalOverflow } from "../lib/site.mjs";

const latest = JSON.parse(
	readFileSync(
		new URL("../../public/weekly/latest.json", import.meta.url),
		"utf8",
	),
);
const ISSUE = `/weekly/${latest.id}/`;

test.describe("weekly report", () => {
	test("weekly index leads to the latest issue @gate", async ({ page }) => {
		await page.goto("/weekly/");
		await expect(page.locator(".wk-short li")).toHaveCount(
			latest.short_version.length,
		);
		await page.getByRole("link", { name: "Read the Full Issue" }).click();
		await expect(page).toHaveURL(new RegExp(`${ISSUE}$`));
		await expect(page.locator("h1")).toHaveText("AI Data Centre Weekly");
	});

	test("weekly issue fits a phone, bars draw, files download @gate", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(ISSUE);
		expect(await horizontalOverflow(page)).toBe(0);
		expect(
			await page.evaluate(
				() => document.body.scrollWidth - document.body.clientWidth,
			),
		).toBe(0);
		await expect(page.locator(".wk-bars rect")).toHaveCount(52);
		const amber = page.locator(".wk-bars rect.is-new").first();
		expect((await amber.boundingBox())?.height).toBeGreaterThan(0);
		await expect(page.locator("script")).toHaveCount(0);
		for (const link of await page.locator(".wk-downloads a").all()) {
			const href = await link.getAttribute("href");
			expect((await page.request.get(String(href))).ok(), String(href)).toBe(
				true,
			);
		}
	});

	test("weekly issue prints black on white without the nav @gate", async ({
		page,
	}) => {
		await page.emulateMedia({ media: "print" });
		await page.goto(ISSUE);
		await expect(page.locator(".site-header")).toBeHidden();
		await expect(page.locator("body")).toHaveCSS(
			"background-color",
			"rgb(255, 255, 255)",
		);
		await expect(page.locator("body")).toHaveCSS("color", "rgb(0, 0, 0)");
	});

	for (const colorScheme of /** @type {const} */ (["dark", "light"])) {
		test(`weekly issue passes axe in ${colorScheme} @gate`, async ({
			page,
		}) => {
			await page.emulateMedia({ colorScheme });
			await page.goto(ISSUE);
			expect(await axeViolations(page, ISSUE)).toEqual([]);
		});
	}
});
