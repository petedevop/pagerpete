// @ts-check
/**
 * Tooltips: the home "How to Pay" tip (hover, focus, tap, Escape, outside click,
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

for (const route of ["/data/", "/sre/"]) {
	test.describe(`pay tip on ${route}`, () => {
		test.beforeEach(async ({ page }) => {
			await page.goto(route);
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
			// Hero meta pills (incl. How to Pay) are display:none under 600px.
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
}

for (const route of ["/", "/sre/"]) {
	test.describe(`previously-at tip on ${route}`, () => {
		test.beforeEach(async ({ page }) => {
			await page.goto(route);
			await jumpTo(page, "#prev-tip-btn");
		});

		test("focus shows the firms, Escape hides them; click toggles @gate", async ({
			page,
			isMobile,
		}) => {
			// Hero meta pills are display:none under 600px, as on home.
			test.skip(
				isMobile,
				"previously-at lives in desktop/tablet hero meta pills",
			);
			const btn = page.locator("#prev-tip-btn");
			const tip = page.locator("#prev-tip");
			await expect(tip).toBeHidden();
			await btn.focus();
			await expect(tip).toBeVisible();
			await expect(tip).toContainText("Paradigm");
			await expect(tip).toContainText("Barclays Capital");
			await page.keyboard.press("Escape");
			await expect(tip).toBeHidden();
			await expect(btn).toBeFocused();
			await btn.blur();
			await btn.click();
			await expect(btn).toHaveAttribute("aria-expanded", "true");
			await expect(tip).toBeVisible();
			expect(await insideViewport(tip, page)).toBe("");
			await page.locator("#hero-title").click();
			await expect(tip).toBeHidden();
		});
	});
}

test.describe("any-data tip on /data/", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto("/data/");
		await jumpTo(page, "#any-data-tip-btn");
	});

	test("focus shows the scope beats, Escape hides them; click toggles @gate", async ({
		page,
		isMobile,
	}) => {
		test.skip(isMobile, "any-data lives in desktop/tablet hero meta pills");
		const btn = page.locator("#any-data-tip-btn");
		const tip = page.locator("#any-data-tip");
		await expect(tip).toBeHidden();
		await btn.focus();
		await expect(tip).toBeVisible();
		for (const t of [
			"Public web",
			"Filings",
			"One contract",
			"Delivered to your stack",
		]) {
			await expect(tip).toContainText(t);
		}
		// Last beat sits below the hero hairline; must still paint (not clipped).
		const paint = await page.evaluate(() => {
			const tipEl = document.getElementById("any-data-tip");
			const hero = document.querySelector(".page-training .scene-hero");
			if (!(tipEl instanceof HTMLElement) || !(hero instanceof HTMLElement)) {
				return { ok: false, why: "missing tip or hero" };
			}
			const last = tipEl.querySelector(".face-prev-col > span:last-child");
			if (!(last instanceof HTMLElement)) {
				return { ok: false, why: "missing last beat" };
			}
			const r = last.getBoundingClientRect();
			const hit = document.elementFromPoint(
				r.left + r.width / 2,
				r.top + r.height / 2,
			);
			return {
				ok: tipEl.contains(hit),
				why: tipEl.contains(hit)
					? ""
					: `hit ${hit?.tagName ?? "null"} instead of tip`,
				overflow: getComputedStyle(hero).overflow,
			};
		});
		expect(paint, paint.why || "tip clipped at hero hairline").toMatchObject({
			ok: true,
		});
		await page.keyboard.press("Escape");
		await expect(tip).toBeHidden();
		await expect(btn).toBeFocused();
		await btn.blur();
		await btn.click();
		await expect(btn).toHaveAttribute("aria-expanded", "true");
		await expect(tip).toBeVisible();
		expect(await insideViewport(tip, page)).toBe("");
		await page.locator("#hero-title").click();
		await expect(tip).toBeHidden();
	});
});

test.describe("delivered-your-way tip on /data/", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto("/data/");
		await jumpTo(page, "#delivery-tip-btn");
	});

	test("focus shows the targets, Escape hides them; click toggles @gate", async ({
		page,
		isMobile,
	}) => {
		test.skip(
			isMobile,
			"delivered-your-way lives in desktop/tablet hero meta pills",
		);
		const btn = page.locator("#delivery-tip-btn");
		const tip = page.locator("#delivery-tip");
		await expect(tip).toBeHidden();
		await btn.focus();
		await expect(tip).toBeVisible();
		for (const t of [
			"S3",
			"GCS",
			"Azure Blob",
			"REST API",
			"MCP",
			"Snowflake",
			"Excel",
		]) {
			await expect(tip).toContainText(t);
		}
		await page.keyboard.press("Escape");
		await expect(tip).toBeHidden();
		await expect(btn).toBeFocused();
		await btn.blur();
		await btn.click();
		await expect(btn).toHaveAttribute("aria-expanded", "true");
		await expect(tip).toBeVisible();
		expect(await insideViewport(tip, page)).toBe("");
		await page.locator("#hero-title").click();
		await expect(tip).toBeHidden();
	});
});

test("pay pill never glows (hover, focus, tap)", async ({ page, isMobile }) => {
	test.skip(isMobile, "pay tip glow check is pointer/hover desktop");
	await page.goto("/data/");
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
		await page.goto("/sre/?fixtures=ok");
		await page
			.locator("#race-game .race-track .race-lane")
			.first()
			.waitFor({ timeout: 20_000 });
		await jumpTo(page, "#race-game .race-track");
	});

	test("selected runner form card is visible beside the track on load", async ({
		page,
	}) => {
		const pill = page.locator(".race-back-pointer");
		await expect(pill).toBeVisible({ timeout: 20_000 });
		const runner = await pill.getAttribute("data-runner");
		const lane = page.locator(`#race-game .race-lane[data-runner="${runner}"]`);
		const name = (
			(await lane.locator(".race-lane-name").textContent()) ?? ""
		).trim();
		const form = page.locator(".race-runner-form");
		await expect(form).toBeVisible();
		await expect(form).toHaveAttribute("data-runner", runner ?? "");
		await expect(form).toContainText(name);
		await expect(form).toContainText(/Form|p50\/95\/99|Fresh/);
		await form.evaluate((el) =>
			el.scrollIntoView({ block: "nearest", behavior: "instant" }),
		);
		expect(await insideViewport(form, page)).toBe("");
	});
});

test("form card row tips use the fixed tooltip, not native title", async ({
	page,
	isMobile,
}) => {
	await page.goto("/sre/?fixtures=ok");
	await page.waitForLoadState("networkidle");
	await page
		.locator(".race-runner-form")
		.waitFor({ state: "visible", timeout: 20_000 });
	const explain = page
		.locator(".race-runner-form .race-card-k.race-card-explain")
		.first();
	await explain.waitFor({ state: "attached", timeout: 10_000 });
	await expect(explain).not.toHaveAttribute("title", /.+/);
	const custom = page.locator("#race-form-row-tip");
	await expect(custom).toBeAttached();
	if (!isMobile) {
		await explain.hover();
		await expect(custom).toBeVisible();
		expect(await insideViewport(custom, page)).toBe("");
		await page.mouse.move(2, 2);
		await expect(custom).toBeHidden();
	} else {
		await explain.tap();
		await expect(custom).toBeVisible();
		expect(await insideViewport(custom, page)).toBe("");
		await page.keyboard.press("Escape");
		await expect(custom).toBeHidden();
	}
});

test("native title tips elsewhere are present and meaningful", async ({
	page,
}) => {
	await page.goto("/sre/?fixtures=ok");
	await page.waitForLoadState("networkidle");
	await page
		.locator(".race-runner-form")
		.waitFor({ state: "visible", timeout: 20_000 });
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
	// The form card's title and host lines can be cut off with an ellipsis;
	// their native title keeps the full string on hover.
	for (const cls of [".race-card-title", ".race-card-host"]) {
		const line = page.locator(`.race-runner-form ${cls}`).first();
		await expect(line, cls).toBeAttached();
		expect(await line.getAttribute("title"), cls).toBe(
			((await line.textContent()) ?? "").trim(),
		);
	}
});
