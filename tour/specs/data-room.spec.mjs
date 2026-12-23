// @ts-check
import { expect, test } from "../lib/fixtures.mjs";

const ROOM = "/case-studies/ai-datacentres/data-room/";

test.describe("data room", () => {
	test("tables open, sort, search and show more @gate", async ({ page }) => {
		await page.goto(ROOM);
		const count = page.locator("[data-room-count]");
		await expect(count).toContainText("of 79 rows");
		await page.locator('[data-table="generators"]').click();
		await expect(count).toContainText("Showing 100 of");
		await page.locator("button.room-more").click();
		await expect(count).toContainText("Showing 600 of");
		const mw = page.locator("th", { hasText: /^mw/ });
		await mw.locator("button.room-sort").click();
		await expect(mw).toHaveAttribute("aria-sort", "descending");
		await page.locator("[data-room-find]").fill("zzzz");
		await expect(count).toContainText("No rows match");
	});

	test("filings as they stood on a day @gate", async ({ page }) => {
		await page.goto(`${ROOM}#company_facts`);
		const count = page.locator("[data-room-count]");
		await expect(count).toContainText(/of 1,\d+ rows/);
		await page.locator("[data-room-day]").fill("2024-03-01");
		await expect(count).toContainText(/of \d{3} rows/);
	});

	test("example query opens and files download @gate", async ({ page }) => {
		await page.goto(ROOM);
		const query = page.locator("details.room-query").first();
		await query.locator("summary").click();
		await expect(query.locator("pre")).toBeVisible();
		for (const link of await page
			.locator(".room-about:visible .room-files a")
			.all()) {
			const href = await link.getAttribute("href");
			expect((await page.request.get(String(href))).ok()).toBeTruthy();
		}
	});
});
