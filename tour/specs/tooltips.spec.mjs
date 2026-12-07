// @ts-check
/**
 * Tooltips: the home "How to pay" tip (hover, focus, tap, Escape, outside click,
 * stays inside the viewport), the race form card (hover pop on wide screens,
 * tap peek on touch, keyboard focus, Escape), and native title tips.
 */
import { expect, test } from "../lib/fixtures.mjs";
import { jumpTo } from "../lib/site.mjs";

/** @param {import('@playwright/test').Locator} loc @param {import('@playwright/test').Page} page */
async function insideViewport(loc, page) {
	const box = await loc.boundingBox();
	const vp = page.viewportSize();
	if (!box || !vp) return "no box";
	const bad = [];
	if (box.x < -1) bad.push(`left ${Math.round(box.x)}`);
	if (box.x + box.width > vp.width + 1)
		bad.push(`right ${Math.round(box.x + box.width - vp.width)}px over`);
	if (box.y < -1) bad.push(`top ${Math.round(box.y)}`);
	if (box.y + box.height > vp.height + 1)
		bad.push(`bottom ${Math.round(box.y + box.height - vp.height)}px over`);
	return bad.join(", ");
}

test.describe("pay tip", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto("/");
		await jumpTo(page, "#pay-tip-btn");
	});

	test("hover shows it, leaving hides it", async ({ page, isMobile }) => {
		test.skip(isMobile, "no hover on touch");
		const tip = page.locator("#pay-tip");
		await expect(tip).toBeHidden();
		await page.locator("#pay-tip-btn").hover();
		await expect(tip).toBeVisible();
		expect(await insideViewport(tip, page)).toBe("");
		await page.mouse.move(2, 2);
		await expect(tip).toBeHidden();
	});

	test("keyboard focus shows it; Escape hides it and keeps focus @gate", async ({
		page,
		isMobile,
	}) => {
		test.skip(isMobile, "no hardware keyboard on mobile");
		const btn = page.locator("#pay-tip-btn");
		const tip = page.locator("#pay-tip");
		await btn.focus();
		await expect(tip).toBeVisible();
		await expect(btn).toHaveAttribute("aria-describedby", "pay-tip");
		await page.keyboard.press("Escape");
		await expect(tip).toBeHidden();
		await expect(btn).toBeFocused();
		await expect(btn).toHaveAttribute("aria-expanded", "false");
	});

	test("tap/click toggles it; outside click closes it; it stays on screen @gate", async ({
		page,
		isMobile,
	}) => {
		// Hero meta pills (incl. How to pay) are display:none under 600px.
		test.skip(isMobile, "pay tip lives in desktop/tablet hero meta pills");
		const btn = page.locator("#pay-tip-btn");
		const tip = page.locator("#pay-tip");
		await btn.click();
		await expect(btn).toHaveAttribute("aria-expanded", "true");
		await expect(tip).toBeVisible();
		expect(await insideViewport(tip, page)).toBe("");
		await btn.click();
		await expect(btn).toHaveAttribute("aria-expanded", "false");
		await btn.click();
		await expect(tip).toBeVisible();
		await page.locator("#hero-title").click();
		await expect(btn).toHaveAttribute("aria-expanded", "false");
		await expect(tip).toBeHidden();
	});
});

test("pay pill never glows (hover, focus, tap)", async ({ page, isMobile }) => {
	test.skip(isMobile, "pay tip glow check is pointer/hover desktop");
	await page.goto("/");
	await jumpTo(page, "#pay-tip-btn");
	const reset = () =>
		page.evaluate(() => {
			const btn = document.getElementById("pay-tip-btn");
			btn
				?.closest(".face-pay")
				?.classList.remove(
					"is-dismissed",
					"is-open",
					"is-pointer-hover",
					"is-keyboard-focus",
				);
			btn?.blur();
		});
	const glow = () =>
		page.$eval("#pay-tip-btn", (btn) => {
			const s = getComputedStyle(btn);
			return [s.boxShadow, s.filter, s.textShadow]
				.filter((v) => v && v !== "none")
				.join(" | ");
		});
	await reset();
	if (!isMobile) {
		await page.locator("#pay-tip-btn").hover();
		expect(await glow(), "hover").toBe("");
		await reset();
		await page.mouse.move(0, 0);
		await page.locator("#pay-tip-btn").focus();
		expect(await glow(), "focus").toBe("");
		await reset();
	}
	await page.locator("#pay-tip-btn").click();
	expect(await glow(), "open").toBe("");
});

test.describe("race form card", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto("/?fixtures=ok");
		await page
			.locator("#race-game .race-track .race-lane")
			.first()
			.waitFor({ timeout: 20_000 });
		await jumpTo(page, "#race-game .race-track");
	});

	test("selecting a runner shows its form; form follows the pick", async ({
		page,
	}) => {
		const lane = page.locator("#race-game .race-lane-pick").first();
		await expect(lane).toBeVisible({ timeout: 20_000 });
		const runner = await lane.getAttribute("data-runner");
		const name = (
			(await lane.locator(".race-lane-name").textContent()) ?? ""
		).trim();
		await lane.click();
		const form = page.locator(".race-runner-form");
		await expect(form).toBeVisible();
		await expect(form).toHaveAttribute("data-runner", runner ?? "");
		await expect(form).toContainText(name);
		await expect(form).toContainText(/Now|Form/);
		// On phones the form sits under the track (may start below the fold);
		// bring it on screen without page-jumping during play.
		await form.evaluate((el) =>
			el.scrollIntoView({ block: "nearest", behavior: "instant" }),
		);
		expect(await insideViewport(form, page)).toBe("");
	});

	test("every pickable runner can drive the form card", async ({ page }) => {
		const lanes = page.locator("#race-game .race-lane-pick");
		const n = await lanes.count();
		expect(n).toBeGreaterThan(3);
		const form = page.locator(".race-runner-form");
		for (let i = 0; i < n; i++) {
			const lane = lanes.nth(i);
			const name = (
				(await lane.locator(".race-lane-name").textContent()) ?? ""
			).trim();
			await lane.click();
			await expect(form).toBeVisible();
			await expect(form).toContainText(name);
			await expect(form).toContainText(/Now|Form/);
		}
	});
});

test("native title tips are present and meaningful", async ({ page }) => {
	await page.goto("/?fixtures=ok");
	await page.waitForLoadState("networkidle");
	await page
		.locator("#race-game .race-lane-pick")
		.first()
		.waitFor({ timeout: 20_000 });
	await page.locator("#race-game .race-lane-pick").first().click();
	await page
		.locator(".race-runner-form .race-card-explain[title]")
		.first()
		.waitFor({ state: "attached", timeout: 10_000 });
	await page.evaluate(() => {
		for (const d of document.querySelectorAll("details")) d.open = true;
	});
	const titles = await page.$$eval("[title]", (els) =>
		els.map((e) => ({
			cls: e.className,
			title: e.getAttribute("title") ?? "",
		})),
	);
	expect(titles.length).toBeGreaterThan(0);
	const bad = titles.filter((t) => t.title.trim().length < 3);
	expect(bad, JSON.stringify(bad.slice(0, 5))).toEqual([]);
	// Explain-tips in a race card: the key and its value carry the same reason.
	const pairs = await page.$$eval(".race-card-k.race-card-explain", (ks) =>
		ks.map((k) => [
			k.getAttribute("title"),
			k.nextElementSibling?.getAttribute("title"),
		]),
	);
	for (const [k, v] of pairs) expect(v).toBe(k);
});
