// @ts-check
/**
 * Page contracts ported from the old browser sweep: the home building blocks,
 * profile links, hero pills, CV structure and styles, docs-page rules, header
 * and footer hairlines, and no legacy markup coming back.
 */
import { expect, test } from "../lib/fixtures.mjs";
import { ROUTES } from "../lib/site.mjs";

test.describe("home contract", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto("/sre/?fixtures=ok");
		await page.waitForLoadState("networkidle");
	});

	test("sections, CV timeline, no legacy UI @gate", async ({ page }) => {
		for (const sel of ["#screen-hero", "#page", "#cv", "#board"]) {
			await expect(page.locator(sel), sel).toHaveCount(1);
		}
		await expect(
			page.locator(".cv-timeline .cv-employer-heading").first(),
		).toBeAttached();
		expect(
			await page.locator("canvas[class*='trail']").count(),
			"mouse-trail canvas",
		).toBe(0);
		for (const legacy of [
			"[data-page-tier]",
			".bezel-label",
			".cv-cassette",
			".cv-shelf",
			"[data-tape]",
		]) {
			expect(await page.locator(legacy).count(), legacy).toBe(0);
		}
	});

	test("profile links appear once each in the hero pills", async ({ page }) => {
		for (const href of [
			"https://www.linkedin.com/in/peter-gilham/",
			"https://github.com/petedevop",
		]) {
			await expect(
				page.locator(`.compose-pills .hero-stat-link[href="${href}"]`),
			).toHaveCount(1);
		}
	});

	test("eight hero pills in the meta font, none overflowing", async ({
		page,
	}) => {
		const stats = await page.$$eval(
			".page-home .compose-pills .hero-stat",
			(els) =>
				els.map((el) => ({
					text: el.textContent?.trim() ?? "",
					overflow: el.scrollWidth > el.clientWidth + 1,
					font: getComputedStyle(el).fontFamily,
				})),
		);
		// Location, on call, English, How to Pay, Ships with AI, CV, LinkedIn, GitHub.
		expect(stats).toHaveLength(8);
		for (const s of stats) {
			expect(s.overflow, `${s.text} overflows`).toBe(false);
			expect(s.font, `${s.text} font`).toMatch(/Site Mono|Site Sans/i);
		}
	});

	test("CV: role rows, skills, degree, headings", async ({ page }) => {
		await page.locator("#cv-root:not([aria-busy])").waitFor();
		const cv = await page.evaluate(() => ({
			rows: document.querySelectorAll(".page-home .cv-timeline .cv-role-row")
				.length,
			headings: document.querySelectorAll(
				".page-home .cv-timeline .cv-employer-heading",
			).length,
			chipLists: [
				...document.querySelectorAll(".page-home .cv-skill-chips"),
			].map((l) => getComputedStyle(l).listStyleType),
			tiles: document.querySelectorAll(".page-home .cv-skill-tile").length,
			headline: document.querySelector(".cv-headline")?.textContent ?? "",
			degree: document.querySelector(".cv-edu-degree")?.textContent ?? "",
			toggle: document.querySelector(".cv-fold-toggle")?.textContent ?? "",
		}));
		expect(cv.rows).toBeGreaterThanOrEqual(2);
		expect(cv.headings).toBeGreaterThanOrEqual(2);
		expect(cv.chipLists.length).toBeGreaterThanOrEqual(2);
		for (const ls of cv.chipLists) expect(ls).toBe("none");
		// Six skill tiles since the 2026-12-07 CV truth pass.
		expect(cv.tiles).toBeGreaterThanOrEqual(6);
		expect(cv.headline).toBe("");
		expect(cv.toggle).toBe("");
		expect(cv.degree).toContain("MSc Physics · 1st (Hons)");
	});

	test("#page clears the sticky header and has a scroll margin", async ({
		page,
	}) => {
		const r = await page.evaluate(() => {
			const pageEl = document.getElementById("page");
			const minTop =
				Number.parseFloat(
					getComputedStyle(document.documentElement).getPropertyValue(
						"--header-height",
					),
				) ||
				(document.querySelector(".site-header")?.getBoundingClientRect()
					.bottom ??
					0);
			return {
				top: pageEl?.getBoundingClientRect().top ?? 0,
				minTop,
				margin: pageEl ? getComputedStyle(pageEl).scrollMarginTop : "",
			};
		});
		expect(r.top + 0.5).toBeGreaterThanOrEqual(r.minTop);
		expect(r.margin).not.toBe("0px");
	});

	test("hero title fits its box", async ({ page }) => {
		const over = await page.$eval(
			"#hero-title",
			(el) => el.scrollWidth - el.clientWidth,
		);
		expect(over).toBeLessThanOrEqual(1);
	});
});

for (const route of ["/security/"]) {
	test(`docs page ${route}: display-font title, no images, readable width, hairline panels`, async ({
		page,
	}) => {
		await page.goto(route);
		const r = await page.evaluate(() => {
			const main = document.querySelector("main");
			if (!main) return null;
			const cls = `${main.className} ${[...main.querySelectorAll("[class]")].map((el) => el.className).join(" ")}`;
			const panel = main.querySelector(".doc-panel");
			let hairline = true;
			if (panel?.querySelector("summary")) {
				const bb =
					Number.parseFloat(
						getComputedStyle(
							/** @type {Element} */ (panel.querySelector("summary")),
						).borderBottomWidth,
					) || 0;
				const own =
					Number.parseFloat(getComputedStyle(panel).borderBottomWidth) || 0;
				const parentTop =
					Number.parseFloat(
						getComputedStyle(panel.parentElement ?? panel).borderTopWidth,
					) || 0;
				hairline = bb >= 0.5 || own >= 0.5 || parentTop >= 0.5;
			}
			return {
				img: !!main.querySelector("img"),
				retro:
					/\bpixel-type-|\bdoc-section-icon|\bdoc-icon-rows|\bsev-sprite|\bzx-|\bbtn-phos\b/.test(
						cls,
					),
				h1Font: getComputedStyle(
					/** @type {Element} */ (main.querySelector("h1")),
				).fontFamily,
				maxWidth: Number.parseFloat(getComputedStyle(main).maxWidth),
				hairline,
			};
		});
		expect(r).not.toBeNull();
		expect(r?.img, "img in main").toBe(false);
		expect(r?.retro, "retro class in main").toBe(false);
		expect(r?.h1Font.toLowerCase()).toContain("site display");
		expect(r?.maxWidth).toBeGreaterThanOrEqual(40 * 16);
		expect(r?.hairline, "doc panel hairline").toBe(true);
	});
}

for (const route of ROUTES) {
	test(`hairline header and footer on ${route}`, async ({ page }) => {
		await page.goto(route);
		const r = await page.evaluate(() => {
			const h = document.querySelector(".site-header");
			const f = document.querySelector(".site-footer");
			return {
				afterH: h
					? Number.parseFloat(getComputedStyle(h, "::after").height) || 0
					: -1,
				headerBorder: h
					? Number.parseFloat(getComputedStyle(h).borderBottomWidth) || 0
					: -1,
				footerBorder: f
					? Number.parseFloat(getComputedStyle(f).borderTopWidth) || 0
					: -1,
			};
		});
		expect(
			r.afterH,
			"header ::after is a hairline, not a stripe",
		).toBeLessThanOrEqual(1);
		expect(r.headerBorder).toBeGreaterThanOrEqual(0.5);
		expect(r.footerBorder).toBeGreaterThanOrEqual(0.5);
	});
}
