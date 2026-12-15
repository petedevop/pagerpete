// @ts-check
/**
 * Motion policy: running animations and transitions may only move transform /
 * opacity / offset-* (compositor-only), at rest, with every fold open, under
 * reduced motion and in forced-colours mode. Ported from the old sweep's
 * assertAnimationsPolicy, plus the reduced-motion / forced-colours passes.
 */
import { expect, test } from "../lib/fixtures.mjs";
import { horizontalOverflow, ROUTES } from "../lib/site.mjs";

/** @param {import('@playwright/test').Page} page */
async function offendingAnimations(page) {
	return page.evaluate(() => {
		const allowed = new Set([
			"transform",
			"opacity",
			"offsetDistance",
			"offsetPath",
			"offsetRotate",
			"offsetAnchor",
		]);
		const skip = new Set(["composite", "easing", "offset", "computedOffset"]);
		/** @type {string[]} */
		const out = [];
		for (const a of document.getAnimations()) {
			const target = /** @type {KeyframeEffect | null} */ (a.effect)?.target;
			const where = target
				? `${target.tagName.toLowerCase()}.${String(target.className).split(" ")[0]}`
				: "?";
			for (const k of a.effect?.getKeyframes?.() ?? []) {
				for (const prop of Object.keys(k)) {
					if (skip.has(prop) || prop.endsWith("Offset") || allowed.has(prop))
						continue;
					out.push(`${prop} on ${where}`);
				}
			}
		}
		return [...new Set(out)];
	});
}

for (const route of ROUTES) {
	test(`only compositor-friendly motion on ${route} @gate`, async ({
		page,
	}) => {
		await page.goto(route.includes("?") ? route : `${route}?fixtures=ok`);
		await page.waitForLoadState("networkidle");
		expect(await offendingAnimations(page), "at rest").toEqual([]);
		await page.evaluate(() => {
			for (const d of document.querySelectorAll("details")) d.open = true;
		});
		expect(await offendingAnimations(page), "after opening every fold").toEqual(
			[],
		);
	});
}

for (const mode of ["reduced motion", "forced colours"]) {
	test(`home under ${mode}: no sideways scroll, motion policy holds`, async ({
		page,
	}) => {
		await page.emulateMedia(
			mode === "reduced motion"
				? { reducedMotion: "reduce" }
				: { forcedColors: "active" },
		);
		await page.goto("/sre/");
		await page.waitForLoadState("networkidle");
		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
		expect(await offendingAnimations(page)).toEqual([]);
	});
}
