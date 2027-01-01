// @ts-check
import { expect, test } from "../lib/fixtures.mjs";

const READY = '#home-proof[data-ready="true"]';

test.describe("home case study map", () => {
	test("loads only when the visitor scrolls near it @gate", async ({
		page,
	}) => {
		/** @type {string[]} */
		const asked = [];
		page.on("request", (r) => asked.push(new URL(r.url()).pathname));
		const loaded = () =>
			asked.filter((p) => /proof-map\.js|home-map\.json/.test(p)).length;
		await page.goto("/?fixtures=ok");
		await page.waitForLoadState("networkidle");
		expect(loaded()).toBe(0);
		await page.locator("#home-proof").scrollIntoViewIfNeeded();
		await expect(page.locator(READY)).toBeAttached({ timeout: 15_000 });
		expect(loaded()).toBe(2);
	});

	test("next, previous, pause and drag drive the record @gate", async ({
		page,
		isMobile,
	}) => {
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.goto("/?fixtures=ok");
		await page.locator("#home-proof").scrollIntoViewIfNeeded();
		await expect(page.locator(READY)).toBeAttached({ timeout: 15_000 });
		const name = page.locator(".home-proof-record h3");
		const [prev, pause, next] = await page.locator(".home-proof-btn").all();
		await expect(pause).toHaveAttribute("aria-label", "Pause");
		await pause.click();
		await expect(pause).toHaveAttribute("aria-label", "Play");
		const first = String(await name.textContent());
		await next.click();
		await expect(name).not.toHaveText(first);
		await prev.click();
		await expect(name).toHaveText(first);
		await expect(page.locator(".home-proof-power strong")).toHaveText(
			/[\d.]+ [GM]W/,
		);

		if (isMobile) return;
		await pause.click();
		await expect(pause).toHaveAttribute("aria-label", "Pause");
		const box = await page.locator(".home-proof-canvas").boundingBox();
		if (!box) throw new Error("no map canvas");
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2, {
			steps: 6,
		});
		await page.mouse.up();
		await expect(pause).toHaveAttribute("aria-label", "Play");
	});

	test("reduced motion holds still and hides pause @gate", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.goto("/?fixtures=ok");
		await page.locator("#home-proof").scrollIntoViewIfNeeded();
		await expect(page.locator(READY)).toBeAttached({ timeout: 15_000 });
		await expect(page.locator(".home-proof-btn").nth(1)).toBeHidden();
	});
});
