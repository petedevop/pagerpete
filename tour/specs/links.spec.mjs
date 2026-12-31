// @ts-check
/**
 * Every link on every page: internal targets resolve, #fragments exist, the
 * sitemap matches the pages, _blank links are safe, contact links are well
 * formed, nav clicks land below the sticky header, and (@external) outside
 * links are not dead.
 */
import { readdirSync } from "node:fs";
import { request as pwRequest } from "@playwright/test";
import { expect, test } from "../lib/fixtures.mjs";
import { ROUTES, settleScroll, stickyHeaderBottom } from "../lib/site.mjs";

/** @typedef {{ page: string, href: string, raw: string, target: string, rel: string }} Link */

/** @param {import('@playwright/test').Page} page @returns {Promise<Link[]>} */
async function crawl(page) {
	/** @type {Link[]} */
	const all = [];
	for (const route of [...ROUTES, "/tour-no-such-page"]) {
		await page.goto(route);
		await page.waitForLoadState("load");
		const links = await page.$$eval("a[href]", (as) =>
			as.map((a) => ({
				href: /** @type {HTMLAnchorElement} */ (a).href,
				raw: a.getAttribute("href") ?? "",
				target: a.getAttribute("target") ?? "",
				rel: a.getAttribute("rel") ?? "",
			})),
		);
		for (const l of links) all.push({ page: route, ...l });
	}
	return all;
}

test.describe("links", () => {
	test.skip(
		({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
		"HTTP-level, once (desktop Chromium)",
	);

	test("internal links and fragments resolve @gate", async ({
		page,
		hygiene,
		baseURL,
	}) => {
		hygiene.allow({ status: /\/tour-no-such-page/ });
		const origin = new URL(baseURL ?? "").origin;
		const links = await crawl(page);
		const internal = links.filter((l) => l.href.startsWith(origin));
		expect(internal.length).toBeGreaterThan(20);

		/** @type {Map<string, Set<string>>} page path -> fragments */
		const targets = new Map();
		/** @type {string[]} */
		const bad = [];
		for (const l of internal) {
			const u = new URL(l.href);
			// Same-page fragment on the 404 page (skip link): check it there, not via a fetch.
			if (u.pathname === "/tour-no-such-page") {
				await page.goto(l.page);
				const id = decodeURIComponent(u.hash.slice(1));
				if (
					!id ||
					!(await page.evaluate((x) => !!document.getElementById(x), id))
				)
					bad.push(`${l.page}: ${l.raw} → no target on the 404 page`);
				continue;
			}
			const key = u.pathname + u.search;
			if (!targets.has(key)) targets.set(key, new Set());
			if (u.hash.length > 1)
				targets.get(key)?.add(decodeURIComponent(u.hash.slice(1)));
		}
		for (const [target, frags] of targets) {
			const res = await page.request.get(target, { maxRedirects: 3 });
			if (res.status() !== 200) {
				bad.push(`${target} → HTTP ${res.status()}`);
				continue;
			}
			if (!frags.size) continue;
			if (!(res.headers()["content-type"] ?? "").includes("text/html"))
				continue;
			await page.goto(target);
			await page.waitForLoadState("load");
			for (const f of frags) {
				const isCapexFilter =
					target === "/case-studies/ai-datacentres/" &&
					/^(status|troubled|tier|state|owner|region)=[a-z0-9_-]+$/i.test(f);
				const lookupId = isCapexFilter ? "capex-globe-mount" : f;
				const found = await page.evaluate(
					(id) =>
						!!(
							document.getElementById(id) ||
							document.getElementsByName(id).length
						),
					lookupId,
				);
				if (!found) bad.push(`${target}#${f} → no element with that id`);
			}
		}
		expect(bad, bad.join("\n")).toEqual([]);
	});

	test("target=_blank links are noopener; contact links are well formed @gate", async ({
		page,
		hygiene,
	}) => {
		hygiene.allow({ status: /\/tour-no-such-page/ });
		const links = await crawl(page);
		/** @type {string[]} */
		const bad = [];
		for (const l of links) {
			if (l.target === "_blank" && !/\bnoopener\b/.test(l.rel))
				bad.push(`${l.page}: ${l.href} opens _blank without rel=noopener`);
			if (
				l.href.startsWith("mailto:") &&
				!/^mailto:pete@pagerpete\.com(\?subject=[^&]+)?$/.test(l.href)
			)
				bad.push(`${l.page}: odd mailto ${l.href}`);
			if (/t\.me\//.test(l.href) && l.href !== "https://t.me/pagerpete")
				bad.push(`${l.page}: odd Telegram link ${l.href}`);
			if (/^javascript:/i.test(l.raw)) bad.push(`${l.page}: javascript: link`);
			if (l.raw === "" || l.raw === "#") bad.push(`${l.page}: empty href`);
		}
		expect(bad, bad.join("\n")).toEqual([]);
		expect(links.some((l) => l.href.startsWith("mailto:"))).toBe(true);
		expect(links.some((l) => l.href === "https://t.me/pagerpete")).toBe(true);
	});

	test("sitemap lists exactly the indexable pages @gate", async ({ page }) => {
		const xml = await (await page.request.get("/sitemap.xml")).text();
		const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
			(m) => new URL(m[1]).pathname,
		);
		expect(locs.length).toBeGreaterThan(0);
		for (const p of locs)
			expect((await page.request.get(p)).status(), p).toBe(200);
		/** @type {string[]} */
		const indexable = [];
		for (const route of ROUTES) {
			await page.goto(route);
			const robots = await page.evaluate(
				() =>
					document
						.querySelector('meta[name="robots"]')
						?.getAttribute("content") ?? null,
			);
			if (!robots?.includes("noindex")) indexable.push(route);
		}
		// One permanent page per weekly issue, which ROUTES can't list by hand.
		for (const f of readdirSync(
			new URL("../../content/weekly/issues/", import.meta.url),
		))
			indexable.push(`/weekly/${f.replace(".json", "")}/`);
		expect([...locs].sort()).toEqual([...indexable].sort());
		const robotsTxt = await (await page.request.get("/robots.txt")).text();
		expect(robotsTxt).toContain("Sitemap: https://pagerpete.com/sitemap.xml");
	});

	test("well-known files and downloads have the right types @gate", async ({
		page,
	}) => {
		const expectType = async (
			/** @type {string} */ p,
			/** @type {RegExp} */ type,
		) => {
			const res = await page.request.get(p);
			expect(res.status(), p).toBe(200);
			expect(res.headers()["content-type"], p).toMatch(type);
			return res;
		};
		await expectType("/cv/Peter-Gilham-CV.pdf", /application\/pdf/);
		const sec = await expectType("/.well-known/security.txt", /text\/plain/);
		expect(await sec.text()).toMatch(/^Contact: /m);
		await expectType("/og.png", /image\/png/);
		await expectType("/favicon.svg", /image\/svg\+xml/);
		await expectType(
			"/favicon.ico",
			/image\/(x-icon|vnd\.microsoft\.icon|ico)/,
		);
		await expectType("/apple-touch-icon.png", /image\/png/);
		await expectType("/robots.txt", /text\/plain/);
	});

	test("external links are not dead @external", async ({
		page,
		hygiene,
		baseURL,
	}) => {
		test.slow();
		hygiene.allow({ status: /\/tour-no-such-page/ });
		const origin = new URL(baseURL ?? "").origin;
		const links = await crawl(page);
		const urls = [
			...new Set(
				links
					.map((l) => l.href)
					.filter((h) => /^https?:/.test(h) && !h.startsWith(origin)),
			),
		];
		// No tour header to third parties; a plain browser-like client.
		const api = await pwRequest.newContext({
			userAgent:
				"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
			ignoreHTTPSErrors: false,
		});
		/** @type {string[]} */
		const dead = [];
		/** @type {string[]} */
		const unsure = [];
		const check = async (/** @type {string} */ u) => {
			for (let attempt = 0; attempt < 2; attempt++) {
				try {
					let res = await api.head(u, { timeout: 15_000, maxRedirects: 5 });
					if (res.status() >= 400)
						res = await api.get(u, { timeout: 15_000, maxRedirects: 5 });
					const s = res.status();
					if (s < 400) return;
					if (s === 404 || s === 410) {
						dead.push(`${u} → ${s}`);
						return;
					}
					if (attempt) unsure.push(`${u} → ${s}`);
				} catch (e) {
					if (attempt) unsure.push(`${u} → ${String(e).split("\n")[0]}`);
				}
			}
		};
		const queue = [...urls];
		await Promise.all(
			Array.from({ length: 8 }, async () => {
				for (let u = queue.shift(); u; u = queue.shift()) await check(u);
			}),
		);
		await api.dispose();
		for (const u of unsure)
			test.info().annotations.push({
				type: "external link unsure (bot block or down)",
				description: u,
			});
		expect(dead, dead.join("\n")).toEqual([]);
	});
});

test("primary nav lands each section below the sticky header", async ({
	page,
}) => {
	await page.goto("/sre/");
	const nav = page.locator(".site-header nav a");
	const n = await nav.count();
	expect(n).toBeGreaterThan(3);
	for (let i = 0; i < n; i++) {
		const a = nav.nth(i);
		const hash = (await a.getAttribute("href")) ?? "";
		if (
			!hash.startsWith("#") &&
			!hash.startsWith("/sre/#") &&
			!hash.startsWith("/#")
		)
			continue;
		const id = hash.replace(/^(\/sre)?\/?#/, "");
		if (!(await a.isVisible())) continue;
		await a.click();
		await expect(page).toHaveURL(new RegExp(`#${id}$`));
		await settleScroll(page);
		const headerBottom = await stickyHeaderBottom(page);
		// Page Pete intercepts #page and scrolls #compose-need into view; the
		// card chrome (#page) can sit a little above the fold. Check the field.
		const measureId = id === "page" ? "compose-need" : id;
		const top = await page.evaluate(
			(x) => document.getElementById(x)?.getBoundingClientRect().top ?? -1,
			measureId,
		);
		expect(top, `#${measureId} hidden under header`).toBeGreaterThanOrEqual(
			headerBottom - 2,
		);
		expect(top, `#${measureId} not scrolled into view`).toBeLessThan(
			page.viewportSize()?.height ?? 900,
		);
		if (id === "board") {
			await expect(page.locator(`#${id} details.scene-fold`)).toHaveAttribute(
				"open",
				"",
			);
		}
	}
});

test("deep links open the right fold", async ({ page }) => {
	for (const [hash, fold] of [
		["#cv-role-2", "#cv-role-2 .cv-role-details"],
		["#board", "#board details.scene-fold"],
	]) {
		await page.goto(`/sre/${hash}`);
		await expect(page.locator(fold).first()).toHaveAttribute("open", "");
		await settleScroll(page);
		await expect(page.locator(hash)).toBeInViewport();
	}
});
