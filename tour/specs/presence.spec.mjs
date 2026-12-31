// @ts-check
/**
 * Presence: head metadata, landmarks and required elements per route, plus the
 * interaction-inventory guard. Regenerate inventory keys (keeping coverage
 * notes; new keys get "TODO" and fail) with:
 *   TOUR_UPDATE_MANIFEST=1 make tour ARGS='presence --project=desktop-chromium'
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "../lib/fixtures.mjs";
import { collectInventory, openEverything } from "../lib/inventory.mjs";
import { onlyDesktopChromium, ROUTES } from "../lib/site.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = path.join(HERE, "..", "manifest.json");
/** The weekly share card moves with each issue. */
const { id: LATEST } = JSON.parse(
	readFileSync(path.join(HERE, "../../public/weekly/latest.json"), "utf8"),
);
/** @type {{ routes: Record<string, { title: string, noindex?: boolean, required: string[], inventory: Record<string, string> }> }} */
const MANIFEST = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));

for (const route of ROUTES) {
	const spec = MANIFEST.routes[route];

	test(`head metadata ${route} @gate`, async ({ page }, info) => {
		test.skip(onlyDesktopChromium(info), "HTML-level check, once");
		await page.goto(route);
		await expect(page).toHaveTitle(new RegExp(spec.title));
		const head = await page.evaluate(() => {
			const m = (/** @type {string} */ sel) =>
				document.querySelector(sel)?.getAttribute("content") ?? null;
			return {
				lang: document.documentElement.lang,
				description: m('meta[name="description"]'),
				canonical:
					document
						.querySelector('link[rel="canonical"]')
						?.getAttribute("href") ?? null,
				ogTitle: m('meta[property="og:title"]'),
				ogImage: m('meta[property="og:image"]'),
				ogUrl: m('meta[property="og:url"]'),
				robots: m('meta[name="robots"]'),
				viewport: m('meta[name="viewport"]'),
				h1: document.querySelectorAll("h1").length,
				jsonLd: [
					...document.querySelectorAll('script[type="application/ld+json"]'),
				].map((s) => s.textContent ?? ""),
			};
		});
		expect(head.lang).toBe("en");
		expect(head.description?.length ?? 0).toBeGreaterThan(40);
		expect(head.canonical).toBe(`https://pagerpete.com${route}`);
		expect(head.ogUrl ?? head.canonical).toBe(head.canonical);
		expect(head.ogTitle).toBeTruthy();
		const wantOg = (spec.ogImage ?? "https://pagerpete.com/og.png").replace(
			"{latest}",
			LATEST,
		);
		expect(head.ogImage).toBe(wantOg);
		expect(head.viewport).toContain("width=device-width");
		expect(head.h1).toBe(1);
		expect(Boolean(head.robots?.includes("noindex"))).toBe(
			Boolean(spec.noindex),
		);
		for (const raw of head.jsonLd) expect(() => JSON.parse(raw)).not.toThrow();
	});

	test(`landmarks and required elements ${route} @gate`, async ({ page }) => {
		await page.goto(route);
		for (const sel of ["header", "main", "footer"]) {
			await expect(page.locator(sel).first()).toBeVisible();
		}
		for (const sel of spec.required) {
			await expect(page.locator(sel).first(), sel).toBeAttached();
		}
	});
}

test("404 page @gate", async ({ page, hygiene }) => {
	hygiene.allow({ status: /\/tour-no-such-page/ });
	const res = await page.goto("/tour-no-such-page");
	expect(res?.status()).toBe(404);
	await expect(page).toHaveTitle(/404/);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
		"content",
		/noindex/,
	);
	await expect(page.locator('a[href="/"]').first()).toBeVisible();
});

test("interaction inventory matches manifest @gate", async ({ page }, info) => {
	test.skip(onlyDesktopChromium(info), "DOM inventory, once");
	const update = process.env.TOUR_UPDATE_MANIFEST === "1";
	/** @type {string[]} */
	const problems = [];
	for (const route of ROUTES) {
		await page.goto(route.includes("?") ? route : `${route}?fixtures=ok`);
		await page.waitForLoadState("networkidle");
		await openEverything(page);
		const actual = await collectInventory(page);
		const listed = MANIFEST.routes[route].inventory;
		if (update) {
			/** @type {Record<string, string>} */
			const next = {};
			for (const k of actual) next[k] = listed[k] ?? "TODO";
			MANIFEST.routes[route].inventory = next;
			continue;
		}
		for (const k of actual) {
			if (!(k in listed))
				problems.push(
					`${route}: new "${k}" — add a tour test, then list it in tour/manifest.json`,
				);
		}
		for (const [k, by] of Object.entries(listed)) {
			if (!actual.includes(k))
				problems.push(
					`${route}: "${k}" is gone — drop it from tour/manifest.json`,
				);
			if (by === "TODO")
				problems.push(`${route}: "${k}" has no covering test (TODO)`);
			else if (!existsSync(path.join(HERE, by.split(" ")[0])))
				problems.push(`${route}: "${k}" covered_by "${by}" — no such spec`);
		}
	}
	if (update) {
		writeFileSync(MANIFEST_PATH, `${JSON.stringify(MANIFEST, null, "\t")}\n`);
		return;
	}
	expect(problems, problems.join("\n")).toEqual([]);
});
