// @ts-check
/**
 * Open / close things: every <details> on every page (mouse + keyboard), the
 * keyboard-shortcut dialog and every shortcut it lists, the status Sound toggle,
 * and the race info arrow.
 */
import { expect, test } from "../lib/fixtures.mjs";
import { horizontalOverflow, jumpTo, ROUTES } from "../lib/site.mjs";

/** Open every ancestor <details> of each summary so nested folds are reachable. */
/** @param {import('@playwright/test').Page} page */
async function revealAll(page) {
	await page.evaluate(() => {
		for (const s of document.querySelectorAll("details > summary")) {
			for (
				let d = s.parentElement?.parentElement?.closest("details");
				d;
				d = d.parentElement?.closest("details") ?? null
			)
				d.open = true;
		}
	});
}

/** @param {import('@playwright/test').Page} page @param {number} i */
async function isOpen(page, i) {
	return page.evaluate(
		(n) =>
			/** @type {HTMLDetailsElement} */ (
				document.querySelectorAll("details")[n]
			).open,
		i,
	);
}

for (const route of ROUTES) {
	test(`every <details> on ${route} toggles by click and keyboard`, async ({
		page,
		isMobile,
	}) => {
		await page.goto(route.includes("?") ? route : `${route}?fixtures=ok`);
		await page.waitForLoadState("networkidle");
		const n = await page.locator("details").count();
		test.skip(n === 0, "no <details> on this page");
		for (let i = 0; i < n; i++) {
			await revealAll(page);
			const det = page.locator("details").nth(i);
			const summary = det.locator(":scope > summary");
			if (!(await summary.isVisible())) continue;
			await summary.evaluate((s) =>
				s.scrollIntoView({ block: "center", behavior: "instant" }),
			);
			const label = `${route} details[${i}] "${((await summary.textContent()) || "").trim().slice(0, 40)}"`;
			const before = await isOpen(page, i);
			// Click near the summary's start: some summaries also hold a link (CV PDF pill) on the right.
			await summary.click({ position: { x: 6, y: 6 } });
			await expect.poll(() => isOpen(page, i), label).toBe(!before);
			if (!before) {
				const body = await det.evaluate((d) => {
					const kids = [...d.children].filter((c) => c.tagName !== "SUMMARY");
					return kids.some((c) => c.getBoundingClientRect().height > 0);
				});
				expect(body, `${label}: open but nothing shows`).toBe(true);
			}
			await summary.click({ position: { x: 6, y: 6 } });
			await expect.poll(() => isOpen(page, i), label).toBe(before);
			if (!isMobile) {
				await summary.focus();
				await page.keyboard.press("Enter");
				await expect
					.poll(() => isOpen(page, i), `${label} Enter`)
					.toBe(!before);
				await page.keyboard.press("Space");
				await expect.poll(() => isOpen(page, i), `${label} Space`).toBe(before);
			}
		}
		await page.evaluate(() => {
			for (const d of document.querySelectorAll("details")) d.open = true;
		});
		expect(
			await horizontalOverflow(page),
			"horizontal scroll with everything open",
		).toBeLessThanOrEqual(0);
	});
}

test.describe("keyboard shortcuts", () => {
	test.skip(({ isMobile }) => isMobile, "no hardware keyboard on mobile");

	for (const route of ["/", "/status/"]) {
		test(`? opens and Close / ? closes the shortcut dialog on ${route} @gate`, async ({
			page,
		}) => {
			await page.goto(route);
			const dlg = page.locator("#keys-help");
			await expect(dlg).not.toHaveClass(/\bopen\b/);
			await page.locator("body").press("?");
			await expect(dlg).toHaveClass(/\bopen\b/);
			await expect(dlg).toBeVisible();
			await expect(dlg.getByRole("button", { name: "Close" })).toBeVisible();
			await dlg.getByRole("button", { name: "Close" }).click();
			await expect(dlg).not.toHaveClass(/\bopen\b/);
			await page.locator("body").press("?");
			await expect(dlg).toHaveClass(/\bopen\b/);
			await page.locator("body").press("?");
			await expect(dlg).not.toHaveClass(/\bopen\b/);
		});

		test(`Escape closes the shortcut dialog and focus returns on ${route}`, async ({
			page,
		}) => {
			await page.goto(route);
			await page.locator("a[href='#main']").focus();
			await page.keyboard.press("?");
			// Focus moves into the dialog, Escape closes it and focus comes back.
			await expect(page.locator("#keys-help .keys-close")).toBeFocused();
			await page.keyboard.press("Escape");
			await expect(page.locator("a[href='#main']")).toBeFocused();
			await expect(page.locator("#keys-help")).not.toHaveClass(/\bopen\b/);
		});
	}

	test("home: p jumps to the message box and focuses it", async ({ page }) => {
		await page.goto("/");
		await page.locator("body").press("p");
		await expect(page).toHaveURL(/#page$/);
		await expect(page.locator("#compose-need")).toBeFocused();
	});

	test("typing ? or p in the message box is just text", async ({ page }) => {
		await page.goto("/");
		await jumpTo(page, "#compose-need");
		await page.locator("#compose-need").fill("");
		await page.locator("#compose-need").pressSequentially("?p");
		await expect(page.locator("#compose-need")).toHaveValue("?p");
		await expect(page.locator("#keys-help")).not.toHaveClass(/\bopen\b/);
	});

	test("g then s goes to the status page", async ({ page }) => {
		await page.goto("/");
		await page.locator("body").press("g");
		await page.locator("body").press("s");
		await expect(page).toHaveURL(/\/status\/$/);
	});

	test("status: p goes to the home message box; b toggles sound", async ({
		page,
	}) => {
		await page.goto("/status/");
		const beeps = page.locator("#toggle-beeps");
		await expect(beeps).toHaveAttribute("aria-pressed", "false");
		await page.locator("body").press("b");
		await expect(beeps).toHaveAttribute("aria-pressed", "true");
		await page.locator("body").press("b");
		await expect(beeps).toHaveAttribute("aria-pressed", "false");
		await page.locator("body").press("p");
		await expect(page).toHaveURL(/\/#page$/);
	});
});

test("status Sound toggle flips state, label, plays a beep and persists @gate", async ({
	page,
	context,
}) => {
	await context.addInitScript(() => {
		const w = /** @type {any} */ (window);
		w.__beeps = 0;
		const AC = window.AudioContext || w.webkitAudioContext;
		if (!AC) return;
		const orig = AC.prototype.createOscillator;
		AC.prototype.createOscillator = function (...args) {
			w.__beeps++;
			return orig.apply(this, args);
		};
	});
	await page.goto("/status/");
	const btn = page.locator("#toggle-beeps");
	await expect(btn).toHaveAttribute("aria-pressed", "false");
	await expect(btn).toHaveAttribute("aria-label", "Sound alert off");
	await btn.click();
	await expect(btn).toHaveAttribute("aria-pressed", "true");
	await expect(btn).toHaveAttribute("aria-label", "Sound alert on");
	await expect
		.poll(() => page.evaluate(() => /** @type {any} */ (window).__beeps))
		.toBeGreaterThan(0);
	await page.reload();
	await expect(page.locator("#toggle-beeps")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.locator("#toggle-beeps").click();
	await expect(page.locator("#toggle-beeps")).toHaveAttribute(
		"aria-pressed",
		"false",
	);
});

for (const route of ["/status/", "/"]) {
	test(`race info arrow opens and closes the explainer on ${route}`, async ({
		page,
	}) => {
		await page.goto(`${route}?fixtures=ok`);
		if (route === "/") {
			await jumpTo(page, "#board");
			await page.evaluate(() => {
				const d = document.querySelector("#board details.scene-fold");
				if (d instanceof HTMLDetailsElement) d.open = true;
			});
		}
		const toggle = page.locator("#race-info-toggle");
		await toggle.waitFor({ timeout: 20_000 });
		await jumpTo(page, "#race-info-toggle");
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		await toggle.click();
		await expect(toggle).toHaveAttribute("aria-expanded", "true");
		await expect(page.locator("#race-info")).toBeVisible();
		await toggle.click();
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		await expect(page.locator("#race-info")).toBeHidden();
		await toggle.click();
		await expect(page.locator("#race-info")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
	});
}
