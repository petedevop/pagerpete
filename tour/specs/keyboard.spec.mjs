// @ts-check
/**
 * Keyboard and accessibility in motion: the skip link works, every Tab stop is
 * visible and shows a focus ring, no positive tabindex, and axe (WCAG 2.1 A/AA,
 * serious + critical — the same gate as the browser sweep) passes in the states
 * the static sweep never sees: dialog open, tooltip open, form error, race result,
 * every fold open.
 */

import { axeViolations } from "../lib/a11y.mjs";
import { expect, test } from "../lib/fixtures.mjs";
import { jumpTo, ROUTES } from "../lib/site.mjs";

/** Safari's Tab skips links by default; Option+Tab visits every item. */
/** @param {string} browserName */
const tabKey = (browserName) => (browserName === "webkit" ? "Alt+Tab" : "Tab");

test.describe("keyboard", () => {
	test.skip(({ isMobile }) => isMobile, "no hardware keyboard on mobile");

	for (const route of ROUTES) {
		test(`skip link and Tab stops on ${route}`, async ({
			page,
			browserName,
		}) => {
			const TAB = tabKey(browserName);
			// Instant scrolling, so a focused element is in view when we measure it.
			await page.emulateMedia({ reducedMotion: "reduce" });
			await page.goto(route);
			expect(
				await page
					.locator("[tabindex]:not([tabindex='0']):not([tabindex='-1'])")
					.count(),
				"positive tabindex",
			).toBe(0);

			await page.keyboard.press(TAB);
			const first = await page.evaluate(() =>
				document.activeElement?.getAttribute("href"),
			);
			expect(first, "first Tab stop is the skip link").toBe("#main");
			await expect(page.locator(":focus")).toBeVisible();

			/** @type {string[]} */
			const bad = [];
			const seen = new Set();
			for (let i = 0; i < 120; i++) {
				await page.keyboard.press(TAB);
				// WebKit scrolls focus into view a frame later.
				await page.evaluate(
					() =>
						new Promise((r) =>
							requestAnimationFrame(() => requestAnimationFrame(r)),
						),
				);
				const info = await page.evaluate(() => {
					const el = document.activeElement;
					if (!(el instanceof HTMLElement) || el === document.body) return null;
					const r = el.getBoundingClientRect();
					const cs = getComputedStyle(el);
					const ring =
						(cs.outlineStyle !== "none" &&
							Number.parseFloat(cs.outlineWidth) > 0) ||
						(cs.boxShadow && cs.boxShadow !== "none") ||
						el.matches(":focus-visible") === false;
					const id = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}"`;
					const onScreen =
						r.width > 0 &&
						r.height > 0 &&
						r.bottom > 0 &&
						r.top < innerHeight &&
						r.right > 0 &&
						r.left < innerWidth;
					return {
						id,
						key: `${id}@${Math.round(r.left)},${Math.round(r.top + scrollY)}`,
						ring,
						onScreen,
					};
				});
				if (!info) break;
				if (seen.has(info.key)) break;
				seen.add(info.key);
				if (!info.onScreen) bad.push(`${info.id} focused but off screen`);
				if (!info.ring) bad.push(`${info.id} has no visible focus ring`);
			}
			expect(seen.size, "reached some Tab stops").toBeGreaterThan(2);
			expect(bad, bad.join("\n")).toEqual([]);
		});
	}

	test("skip link moves focus into main", async ({ page, browserName }) => {
		const TAB = tabKey(browserName);
		await page.goto("/");
		await page.keyboard.press(TAB);
		await page.keyboard.press("Enter");
		await expect(page).toHaveURL(/#main$/);
		await expect(page.locator("#main")).toBeInViewport();
	});
});

test.describe("axe in interactive states", () => {
	test.skip(
		({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
		"axe once, desktop Chromium",
	);

	for (const scheme of /** @type {const} */ (["dark", "light"])) {
		test.beforeEach(async ({ page }) => {
			await page.emulateMedia({ colorScheme: scheme });
		});

		test(`${scheme}: shortcut dialog open`, async ({ page }) => {
			await page.goto("/");
			await page.locator("body").press("?");
			await expect(page.locator("#keys-help")).toHaveClass(/\bopen\b/);
			expect(await axeViolations(page, "keys dialog")).toEqual([]);
		});

		test(`${scheme}: pay tip open`, async ({ page }) => {
			await page.goto("/");
			await jumpTo(page, "#pay-tip-btn");
			await page.locator("#pay-tip-btn").click();
			await expect(page.locator("#pay-tip")).toBeVisible();
			expect(await axeViolations(page, "pay tip")).toEqual([]);
		});

		test(`${scheme}: message form error shown`, async ({ page }) => {
			await page.goto("/");
			await jumpTo(page, "#compose-send");
			await page.locator("#compose-send").click();
			await expect(page.locator("#compose-live")).toBeVisible();
			expect(await axeViolations(page, "form error")).toEqual([]);
		});

		test(`${scheme}: race result and every fold open`, async ({ page }) => {
			await page.goto("/status/?fixtures=ok");
			await page.waitForSelector("#race-game[data-stage='OPEN']", {
				timeout: 20_000,
			});
			await page.evaluate(() => {
				for (const d of document.querySelectorAll("details")) d.open = true;
			});
			await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
			const live = await page.evaluate(() =>
				fetch("/dev/fixtures/live-ok.json").then((r) => r.json()),
			);
			live.generated_at = new Date(Date.now() + 86_400_000).toISOString();
			await page.evaluate(
				(s) =>
					document.dispatchEvent(new CustomEvent("pp-live", { detail: s })),
				live,
			);
			await expect(page.locator("#race-game")).toHaveAttribute(
				"data-stage",
				"RESULT",
			);
			expect(await axeViolations(page, "race result")).toEqual([]);
		});
	}
});

for (const scheme of /** @type {const} */ (["dark", "light"])) {
	test(`every page passes axe at rest (${scheme}) @gate`, async ({
		page,
		browserName,
		isMobile,
		hygiene,
	}) => {
		test.skip(
			browserName !== "chromium" || isMobile,
			"axe once, desktop Chromium",
		);
		hygiene.allow({ status: /\/tour-no-such-page/ });
		await page.emulateMedia({ colorScheme: scheme });
		/** @type {string[]} */
		const bad = [];
		for (const route of [
			"/?fixtures=ok",
			"/status/?fixtures=ok",
			"/security/",
			"/tour-no-such-page",
		]) {
			await page.goto(route, { waitUntil: "networkidle" });
			bad.push(...(await axeViolations(page, `${scheme} ${route}`)));
		}
		expect(bad, bad.join("\n")).toEqual([]);
	});
}
