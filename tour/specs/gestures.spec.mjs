// @ts-check
/**
 * Long press and drag: the copy-email button (click copies quietly, a 480 ms
 * hold copies with a toast, and the click that ends a hold does not copy twice)
 * and the race PICK pill (drag between runners, tap raises, arrows move,
 * Delete takes the bet back).
 */
import { expect, test } from "../lib/fixtures.mjs";
import { jumpTo } from "../lib/site.mjs";

const EMAIL = "pete@pagerpete.com";

/** Record clipboard writes (WebKit can't grant clipboard permissions to tests). */
/** @param {import('@playwright/test').BrowserContext} context */
async function stubClipboard(context) {
	await context.addInitScript(() => {
		const w = /** @type {any} */ (window);
		w.__copied = [];
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: {
				writeText: async (/** @type {string} */ t) => {
					w.__copied.push(t);
				},
			},
		});
	});
}

/** @param {import('@playwright/test').Page} page @returns {Promise<string[]>} */
const copies = (page) =>
	page.evaluate(() => /** @type {any} */ (window).__copied);

for (const route of ["/", "/security/"]) {
	test.describe(`copy email on ${route}`, () => {
		test.beforeEach(async ({ page, context }) => {
			await stubClipboard(context);
			await page.clock.install();
			await page.goto(route);
			await jumpTo(page, "[data-copy-email]");
		});

		const btn = (/** @type {import('@playwright/test').Page} */ page) =>
			page.locator("[data-copy-email]").first();

		test("click copies once, says Copied, no toast, then resets @gate", async ({
			page,
		}) => {
			await btn(page).click();
			await expect.poll(() => copies(page)).toEqual([EMAIL]);
			await expect(btn(page)).toHaveText("Copied");
			await expect(btn(page)).toBeDisabled();
			await expect(page.locator(".toast")).toHaveCount(0);
			await page.clock.runFor(2_100);
			await expect(btn(page)).toHaveText("Copy");
			await expect(btn(page)).toBeEnabled();
		});

		test("long press (500 ms) copies once with a toast that clears", async ({
			page,
			isMobile,
		}) => {
			test.skip(isMobile, "mouse press; touch long-press is the next test");
			const box = await btn(page).boundingBox();
			if (!box) throw new Error("no copy button box");
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			await page.mouse.down();
			await page.clock.runFor(500);
			await expect(page.locator(".toast")).toHaveText("Copied");
			await page.mouse.up();
			await expect.poll(() => copies(page)).toEqual([EMAIL]);
			await page.clock.runFor(1_900);
			await expect(page.locator(".toast")).toHaveCount(0);
		});

		test("release before 480 ms is a plain click (no toast)", async ({
			page,
			isMobile,
		}) => {
			test.skip(isMobile, "mouse press");
			const box = await btn(page).boundingBox();
			if (!box) throw new Error("no copy button box");
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			await page.mouse.down();
			await page.clock.runFor(400);
			await page.mouse.up();
			await expect.poll(() => copies(page)).toEqual([EMAIL]);
			await expect(page.locator(".toast")).toHaveCount(0);
		});

		test("sliding off mid-hold or right-clicking copies nothing", async ({
			page,
			isMobile,
		}) => {
			test.skip(isMobile, "mouse press");
			const box = await btn(page).boundingBox();
			if (!box) throw new Error("no copy button box");
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			await page.mouse.down();
			await page.clock.runFor(200);
			await page.mouse.move(box.x + box.width / 2, box.y - 120);
			await page.clock.runFor(600);
			await page.mouse.up();
			await btn(page).click({ button: "right" });
			await page.clock.runFor(600);
			expect(await copies(page)).toEqual([]);
		});

		test("touch long press copies once with a toast", async ({
			page,
			isMobile,
			browserName,
		}) => {
			test.skip(
				!isMobile || browserName !== "chromium",
				"CDP touch events are Chromium-only",
			);
			const box = await btn(page).boundingBox();
			if (!box) throw new Error("no copy button box");
			const cdp = await page.context().newCDPSession(page);
			const pt = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			await cdp.send("Input.dispatchTouchEvent", {
				type: "touchStart",
				touchPoints: [pt],
			});
			await page.clock.runFor(520);
			await cdp.send("Input.dispatchTouchEvent", {
				type: "touchEnd",
				touchPoints: [],
			});
			await expect(page.locator(".toast")).toHaveText("Copied");
			await page.clock.runFor(300);
			expect(await copies(page)).toEqual([EMAIL]);
		});
	});
}

test("real clipboard gets the address (Chromium)", async ({
	page,
	context,
	browserName,
}) => {
	test.skip(
		browserName !== "chromium",
		"clipboard permissions are Chromium-only in Playwright",
	);
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await page.goto("/security/");
	await page.locator("[data-copy-email]").first().click();
	await expect
		.poll(() => page.evaluate(() => navigator.clipboard.readText()))
		.toBe(EMAIL);
});

test.describe("race leader highlight", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto("/?fixtures=ok");
		await page.waitForSelector("#race-game[data-stage='OPEN']", {
			timeout: 20_000,
		});
		await jumpTo(page, "#race-game .race-track");
	});

	test("gold frame marks the leader and form matches; no betting chrome", async ({
		page,
	}) => {
		const frame = page.locator(".race-leader-frame");
		await expect(frame).toBeVisible();
		await expect(frame).toHaveAttribute("aria-hidden", "true");
		await expect(
			page.locator(".race-bank-amount, .race-credits-num"),
		).toHaveCount(0);
		await expect(page.locator(".race-lane-stake.has-stake")).toHaveCount(0);
		const leader = await frame.getAttribute("data-runner");
		expect(leader).toBeTruthy();
		const form = page.locator(".race-runner-form");
		await expect(form).toBeVisible();
		await expect(form).toHaveAttribute("data-runner", leader ?? "");
		await expect(form).toContainText("p50/95/99");
	});
});
