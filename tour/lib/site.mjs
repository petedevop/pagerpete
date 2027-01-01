// @ts-check
/** Shared site facts and small helpers for tour specs. */

/** Pages a visitor can reach (404 is tested separately). */
export const ROUTES = [
	"/",
	"/security/",
	"/sre/",
	"/data/",
	"/case-studies/ai-datacentres/",
	"/case-studies/ai-datacentres/data-room/",
	"/startups/",
	"/weekly/",
];

export const LIVE = process.env.TOUR_LIVE === "1";

/**
 * Run a project-independent test (HTTP-level checks) once, on desktop Chromium.
 * @param {import('@playwright/test').TestInfo} info
 */
export function onlyDesktopChromium(info) {
	return info.project.name !== "desktop-chromium";
}

/** @param {import('@playwright/test').TestInfo} info */
export function isMobile(info) {
	return Boolean(info.project.use.isMobile);
}

/**
 * Instant scroll (the site uses smooth scrolling, which never settles under page.clock).
 * @param {import('@playwright/test').Page} page @param {string} selector
 */
export async function jumpTo(page, selector) {
	await page.evaluate(
		(sel) =>
			document
				.querySelector(sel)
				?.scrollIntoView({ block: "center", behavior: "instant" }),
		selector,
	);
}

/** @param {import('@playwright/test').Page} page */
export async function horizontalOverflow(page) {
	return page.evaluate(
		() =>
			document.documentElement.scrollWidth -
			document.documentElement.clientWidth,
	);
}

/** Bottom edge of the sticky header (0 when it is not sticky/fixed). */
/** @param {import('@playwright/test').Page} page */
export async function stickyHeaderBottom(page) {
	return page.evaluate(() => {
		const h = document.querySelector(".site-header");
		if (!h) return 0;
		const pos = getComputedStyle(h).position;
		return pos === "sticky" || pos === "fixed"
			? h.getBoundingClientRect().bottom
			: 0;
	});
}

/**
 * Wait for smooth scrolling (and the home hero snap) to finish: scrollY must
 * hold still for several consecutive samples.
 * @param {import('@playwright/test').Page} page
 */
export async function settleScroll(page) {
	await page.waitForTimeout(150);
	let last = -1;
	let still = 0;
	for (let i = 0; i < 60 && still < 4; i++) {
		const y = await page.evaluate(() => Math.round(scrollY));
		still = y === last ? still + 1 : 0;
		last = y;
		await page.waitForTimeout(100);
	}
}
