// @ts-check
/**
 * Alignment and geometry on every page at every project size: controls don't
 * overlap, tap targets are big enough (WCAG 2.2 2.5.8, 24×24), single-line text
 * isn't clipped, nav items and race lanes line up, and nothing overflows sideways.
 */
import { expect, test } from "../lib/fixtures.mjs";
import { horizontalOverflow, ROUTES } from "../lib/site.mjs";

/** @param {import('@playwright/test').Page} page @param {string} route */
async function load(page, route) {
	await page.goto(`${route}?fixtures=ok`);
	await page.waitForLoadState("networkidle");
	await page.evaluate(async () => {
		for (const d of document.querySelectorAll("details")) d.open = true;
		for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
			scrollTo({ top: y, behavior: "instant" });
			await new Promise((r) => setTimeout(r, 40));
		}
		scrollTo({ top: 0, behavior: "instant" });
	});
	if (await page.locator("#race-game").count())
		await page
			.locator("#race-game .race-lane")
			.first()
			.waitFor({ timeout: 15_000 });
}

const CONTROLS =
	"button, summary, input:not([type=hidden]), textarea, select, a[href]";

for (const route of ROUTES) {
	test.describe(`layout ${route}`, () => {
		test.beforeEach(async ({ page }) => load(page, route));

		test("no sideways overflow with everything open @gate", async ({
			page,
		}) => {
			expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
		});

		test("visible controls don't overlap each other @gate", async ({
			page,
		}) => {
			const hits = await page.evaluate((sel) => {
				const els = [...document.querySelectorAll(sel)].filter((e) => {
					const r = e.getBoundingClientRect();
					const cs = getComputedStyle(e);
					return (
						r.width > 1 &&
						r.height > 1 &&
						cs.visibility !== "hidden" &&
						cs.opacity !== "0" &&
						!e.closest("[hidden], [aria-hidden=true], .visually-hidden")
					);
				});
				/** @param {Element} e */
				const rects = (e) =>
					[...e.getClientRects()].map((r) => ({
						l: r.left + scrollX,
						t: r.top + scrollY,
						r: r.right + scrollX,
						b: r.bottom + scrollY,
					}));
				const out = [];
				for (let i = 0; i < els.length; i++) {
					for (let j = i + 1; j < els.length; j++) {
						const a = els[i];
						const b = els[j];
						if (a.contains(b) || b.contains(a)) continue;
						for (const p of rects(a))
							for (const q of rects(b)) {
								const w = Math.min(p.r, q.r) - Math.max(p.l, q.l);
								const h = Math.min(p.b, q.b) - Math.max(p.t, q.t);
								if (w <= 3 || h <= 3) continue;
								// A control laid over a fold's full-width <summary> is fine
								// when it is really on top (it gets the click there).
								const summary =
									a.tagName === "SUMMARY"
										? a
										: b.tagName === "SUMMARY"
											? b
											: null;
								if (summary) {
									const top = summary === a ? b : a;
									// elementFromPoint only sees the viewport: bring the spot into view.
									scrollTo({
										top: Math.max(p.t, q.t) - innerHeight / 2,
										behavior: "instant",
									});
									const x = Math.max(p.l, q.l) + w / 2 - scrollX;
									const y = Math.max(p.t, q.t) + h / 2 - scrollY;
									const hit = document.elementFromPoint(x, y);
									if (hit && top.contains(hit)) continue;
								}
								if (w > 3 && h > 3)
									out.push(
										`${a.tagName.toLowerCase()} "${(a.textContent ?? a.getAttribute("aria-label") ?? "").trim().slice(0, 24)}" × ${b.tagName.toLowerCase()} "${(b.textContent ?? b.getAttribute("aria-label") ?? "").trim().slice(0, 24)}" (${Math.round(w)}×${Math.round(h)})`,
									);
							}
					}
				}
				return [...new Set(out)];
			}, CONTROLS);
			expect(hits, hits.join("\n")).toEqual([]);
		});

		test("tap targets are 24×24 or spaced like it (WCAG 2.2 2.5.8) @gate", async ({
			page,
		}) => {
			const small = await page.evaluate((sel) => {
				const out = [];
				const targets = [...document.querySelectorAll(sel)]
					.filter((e) => {
						if (e.closest("[hidden], [aria-hidden=true], .visually-hidden"))
							return false;
						const cs = getComputedStyle(e);
						const r = e.getBoundingClientRect();
						return r.width >= 1 && r.height >= 1 && cs.visibility !== "hidden";
					})
					.map((e) => ({ e, r: e.getBoundingClientRect() }));
				// Distance from a point to a rect (0 inside).
				const dist = (
					/** @type {number} */ x,
					/** @type {number} */ y,
					/** @type {DOMRect} */ r,
				) =>
					Math.hypot(
						Math.max(r.left - x, 0, x - r.right),
						Math.max(r.top - y, 0, y - r.bottom),
					);
				for (const { e, r } of targets) {
					const cs = getComputedStyle(e);
					if (cs.display === "inline" && e.tagName === "A") continue; // inline-in-text exception
					if (r.width >= 24 && r.height >= 24) continue;
					// Spacing exception: a 24px circle on its centre touches no other target,
					// and stays 24px from other undersized targets' centres.
					const cx = r.left + r.width / 2;
					const cy = r.top + r.height / 2;
					const crowded = targets.some(({ e: o, r: q }) => {
						if (o === e || o.contains(e) || e.contains(o)) return false;
						const oSmall = q.width < 24 || q.height < 24;
						if (oSmall)
							return (
								Math.hypot(
									q.left + q.width / 2 - cx,
									q.top + q.height / 2 - cy,
								) < 24
							);
						return dist(cx, cy, q) < 12;
					});
					if (crowded)
						out.push(
							`${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : e.className ? `.${String(e.className).split(" ")[0]}` : ""} "${(e.textContent ?? e.getAttribute("aria-label") ?? "").trim().slice(0, 24)}" ${Math.round(r.width)}×${Math.round(r.height)}`,
						);
				}
				return [...new Set(out)];
			}, CONTROLS);
			expect(small, small.join("\n")).toEqual([]);
		});

		test("single-line text isn't clipped", async ({ page }) => {
			const clipped = await page.evaluate(() => {
				const out = [];
				for (const e of document.querySelectorAll("body *")) {
					if (
						!(e instanceof HTMLElement) ||
						!e.textContent?.trim() ||
						e.children.length
					)
						continue;
					const cs = getComputedStyle(e);
					if (cs.whiteSpace !== "nowrap" || cs.textOverflow === "ellipsis")
						continue;
					if (cs.overflowX !== "hidden" && cs.overflowX !== "clip") continue;
					if (e.closest("[hidden], [aria-hidden=true], .visually-hidden"))
						continue;
					if (e.scrollWidth > e.clientWidth + 1)
						out.push(
							`${e.tagName.toLowerCase()}.${e.className} "${e.textContent.trim().slice(0, 30)}" ${e.scrollWidth}>${e.clientWidth}`,
						);
				}
				return out;
			});
			expect(clipped, clipped.join("\n")).toEqual([]);
		});

		test("header nav items share a centre line", async ({ page }) => {
			const mids = await page.$$eval(".site-header nav a", (as) =>
				as
					.map((a) => a.getBoundingClientRect())
					.filter((r) => r.width > 0)
					.map((r) => Math.round(r.top + r.height / 2)),
			);
			if (mids.length < 2) test.skip(true, "nav not laid out in one row here");
			const rows = new Set(mids);
			// One row, or (on narrow screens) a wrap where each row is itself aligned.
			expect(Math.max(...mids) - Math.min(...mids) <= 1 || rows.size <= 2).toBe(
				true,
			);
		});
	});
}

test("race lanes: names, odds and markers centred; names never run into odds", async ({
	page,
}) => {
	await load(page, "/sre/?fixtures=ok");
	const bad = await page.evaluate(() => {
		const out = [];
		for (const lane of document.querySelectorAll("#race-game .race-lane")) {
			const L = lane.getBoundingClientRect();
			const mid = L.top + L.height / 2;
			const tol = Math.max(4, L.height * 0.2);
			for (const sel of [
				".race-lane-name",
				".race-lane-odds",
				".race-lane-track",
			]) {
				const r = lane.querySelector(sel)?.getBoundingClientRect();
				if (r && r.height > 0 && Math.abs(r.top + r.height / 2 - mid) > tol)
					out.push(`${sel} off centre in ${lane.getAttribute("data-runner")}`);
			}
			const name = lane.querySelector(".race-lane-name");
			const odds = lane
				.querySelector(".race-lane-odds")
				?.getBoundingClientRect();
			if (name && odds && odds.width > 0) {
				const range = document.createRange();
				range.selectNodeContents(name);
				const text = range.getBoundingClientRect();
				// Text clipped by overflow:hidden only paints up to the name box's edge.
				const clips = getComputedStyle(name).overflowX !== "visible";
				const right = clips
					? Math.min(text.right, name.getBoundingClientRect().right)
					: text.right;
				if (right > odds.left + 1 && text.left < odds.right)
					out.push(
						`name runs into odds in ${lane.getAttribute("data-runner")} (${Math.round(right - odds.left)}px)`,
					);
			}
		}
		return out;
	});
	expect(bad, bad.join("\n")).toEqual([]);
});

test("home chapters each fit one screen on desktop sizes", async ({
	page,
	browserName,
	isMobile,
}) => {
	test.skip(browserName !== "chromium" || isMobile, "desktop sizes, Chromium");
	const chapters = [
		"#screen-hero",
		".services-chapter--proof",
		"#faq",
		"#board",
	];
	/** @type {string[]} */
	const bad = [];
	for (const vp of [
		{ width: 1366, height: 768 },
		{ width: 1440, height: 900 },
		{ width: 1920, height: 1080 },
		{ width: 3360, height: 1890 },
	]) {
		await page.setViewportSize(vp);
		await page.goto("/sre/?fixtures=ok");
		await page.waitForLoadState("networkidle");
		for (const sel of chapters) {
			const err = await page.evaluate((selector) => {
				const el = document.querySelector(selector);
				if (!el) return `missing ${selector}`;
				scrollTo({
					top: Math.round(el.getBoundingClientRect().top + scrollY),
					behavior: "instant",
				});
				const r = el.getBoundingClientRect();
				if (r.height > innerHeight + 1)
					return `${selector} height ${Math.round(r.height)} > ${innerHeight}`;
				if (r.bottom > innerHeight + 2)
					return `${selector} bottom ${Math.round(r.bottom)} > ${innerHeight}`;
				return null;
			}, sel);
			if (err) bad.push(`${vp.width}×${vp.height}: ${err}`);
		}
	}
	expect(bad, bad.join("\n")).toEqual([]);
});

test("text at 200% on phones: no sideways scroll, controls still apart", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "text-size check is for phones");
	/** @type {string[]} */
	const bad = [];
	for (const route of ROUTES) {
		await page.goto(route.includes("?") ? route : `${route}?fixtures=ok`);
		await page.waitForLoadState("networkidle");
		// Browser text zoom scales rem/em: double the root size.
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "200%";
		});
		await page.waitForTimeout(200);
		const over = await page.evaluate(
			() =>
				document.documentElement.scrollWidth -
				document.documentElement.clientWidth,
		);
		if (over > 1) bad.push(`${route}: ${over}px sideways scroll at 200% text`);
	}
	expect(bad, bad.join("\n")).toEqual([]);
});

test("phone hero lede is fully visible and book CTA clears the fold @gate", async ({
	page,
	browserName,
}) => {
	test.skip(browserName !== "chromium", "geometry check on Chromium");
	/** @type {string[]} */
	const bad = [];
	for (const vp of [
		{ width: 390, height: 844 },
		{ width: 360, height: 740 },
	]) {
		await page.setViewportSize(vp);
		await page.goto("/sre/?fixtures=ok");
		await page.waitForLoadState("networkidle");
		const result = await page.evaluate(() => {
			const lede = document.querySelector(".page-home .hero-lede");
			const book = document.querySelector("#hero-book");
			if (!(lede instanceof HTMLElement) || !(book instanceof HTMLElement)) {
				return { err: "missing lede or book CTA" };
			}
			const clipped = lede.scrollHeight > lede.clientHeight + 1;
			const bookBottom = book.getBoundingClientRect().bottom;
			return {
				clipped,
				bookBottom,
				vh: innerHeight,
				ledeText: (lede.textContent ?? "").trim(),
			};
		});
		if (result.err) bad.push(`${vp.width}×${vp.height}: ${result.err}`);
		else {
			if (result.clipped)
				bad.push(`${vp.width}×${vp.height}: hero lede is clamped/clipped`);
			if (vp.width === 390 && result.bookBottom > result.vh + 1)
				bad.push(
					`${vp.width}×${vp.height}: book CTA bottom ${Math.round(result.bookBottom)} below fold ${result.vh}`,
				);
			if (
				!/^DevOps engineer with 20 years keeping production up[.,]/.test(
					result.ledeText ?? "",
				)
			)
				bad.push(`${vp.width}×${vp.height}: unexpected lede copy`);
		}
	}
	expect(bad, bad.join("\n")).toEqual([]);
});

test("hero title keeps the full last line @gate", async ({
	page,
	browserName,
}) => {
	test.skip(browserName !== "chromium", "geometry check on Chromium");
	/** @type {string[]} */
	const bad = [];
	for (const vp of [
		{ width: 320, height: 844 },
		{ width: 360, height: 740 },
		{ width: 390, height: 844 },
		{ width: 414, height: 844 },
		{ width: 1280, height: 800 },
		{ width: 1440, height: 900 },
	]) {
		await page.setViewportSize(vp);
		await page.goto("/sre/?fixtures=ok");
		await page.waitForLoadState("networkidle");
		const result = await page.evaluate(() => {
			const title = document.querySelector("#hero-title");
			const line = document.querySelector(
				"#hero-title .hero-title-line:last-child",
			);
			const hero = document.querySelector(".page-home .scene-hero");
			if (
				!(title instanceof HTMLElement) ||
				!(line instanceof HTMLElement) ||
				!(hero instanceof HTMLElement)
			) {
				return { err: "missing hero title" };
			}
			const text = (line.textContent ?? "").replace(/\s+/g, " ").trim();
			const lineBox = line.getBoundingClientRect();
			const heroBox = hero.getBoundingClientRect();
			const overflowsLine = line.scrollWidth > line.clientWidth + 1;
			const clippedByHero = lineBox.right > heroBox.right + 1;
			return { text, overflowsLine, clippedByHero };
		});
		const label = `${vp.width}×${vp.height}`;
		if (result.err) bad.push(`${label}: ${result.err}`);
		else {
			if (!/so they stay fixed$/i.test(result.text ?? ""))
				bad.push(
					`${label}: title line is “${result.text}”, expected …so they stay fixed`,
				);
			if (result.overflowsLine)
				bad.push(`${label}: hero title line overflows its box`);
			if (result.clippedByHero)
				bad.push(`${label}: hero title clipped by scene-hero`);
		}
	}
	expect(bad, bad.join("\n")).toEqual([]);
});

test("phone header brand does not collide with nav @gate", async ({
	page,
	browserName,
}) => {
	test.skip(browserName !== "chromium", "geometry check on Chromium");
	/** @type {string[]} */
	const bad = [];
	for (const width of [320, 360, 390, 414]) {
		await page.setViewportSize({ width, height: 844 });
		await page.goto("/sre/?fixtures=ok");
		await page.waitForLoadState("networkidle");
		const result = await page.evaluate(() => {
			const brand = document.querySelector(".page-home .site-brand");
			const nav = document.querySelector(".page-home .site-header nav");
			if (!(brand instanceof HTMLElement) || !(nav instanceof HTMLElement)) {
				return { err: "missing brand or nav" };
			}
			const brandRight = brand.getBoundingClientRect().right;
			const firstLink = [...nav.querySelectorAll("a")].find((a) => {
				const r = a.getBoundingClientRect();
				const cs = getComputedStyle(a);
				return (
					r.width > 1 && cs.display !== "none" && cs.visibility !== "hidden"
				);
			});
			if (!firstLink) return { err: "no visible nav link" };
			const gap = firstLink.getBoundingClientRect().left - brandRight;
			const over =
				document.documentElement.scrollWidth -
				document.documentElement.clientWidth;
			return { gap, over };
		});
		if (result.err) bad.push(`${width}px: ${result.err}`);
		else {
			if ((result.gap ?? 0) < 8)
				bad.push(
					`${width}px: brand/nav gap ${Math.round(result.gap ?? 0)}px < 8`,
				);
			if ((result.over ?? 0) > 0)
				bad.push(`${width}px: ${result.over}px horizontal scroll`);
		}
	}
	expect(bad, bad.join("\n")).toEqual([]);
});

test("header links stay apart on phones @gate", async ({
	page,
	browserName,
}) => {
	test.skip(browserName !== "chromium", "geometry check on Chromium");
	/** @type {string[]} */
	const bad = [];
	for (const route of [...ROUTES, "/recruiters/"]) {
		await page.goto(`${route}?fixtures=ok`);
		for (const width of [320, 375, 430]) {
			await page.setViewportSize({ width, height: 844 });
			const found = await page.evaluate(() => {
				const links = [...document.querySelectorAll(".site-header a")]
					.filter((a) => a.getClientRects().length)
					.map((a) => ({
						a,
						r: a.getBoundingClientRect(),
						text: a.textContent?.trim(),
					}))
					.sort((x, y) => x.r.left - y.r.left);
				return links.flatMap(({ a, r, text }, i) => {
					const out = [];
					const prev = links[i - 1]?.r;
					if (prev && r.left - prev.right < 7.5)
						out.push(`"${text}" is within 8px of the link before it`);
					if (a.scrollWidth > a.clientWidth + 1)
						out.push(`"${text}" text overflows its link`);
					if (r.left < 0 || r.right > innerWidth + 0.5)
						out.push(`"${text}" is off screen`);
					return out;
				});
			});
			bad.push(...found.map((f) => `${route} ${width}px: ${f}`));
		}
	}
	expect(bad, bad.join("\n")).toEqual([]);
});

test("hero pills: foot row centred under meta row", async ({
	page,
	browserName,
	isMobile,
}) => {
	test.skip(browserName !== "chromium" || isMobile, "desktop sizes, Chromium");
	/** @type {string[]} */
	const bad = [];
	for (const vp of [
		{ width: 1200, height: 800 },
		{ width: 1366, height: 768 },
		{ width: 1440, height: 900 },
		{ width: 1920, height: 1080 },
		{ width: 2560, height: 1440 },
	]) {
		await page.setViewportSize(vp);
		await page.goto("/sre/?fixtures=ok");
		await page.evaluate(() => document.fonts.ready);
		const x = await page.evaluate(() => {
			/** @param {Element[]} els */
			const span = (els) => {
				const rs = els.map((e) => e.getBoundingClientRect());
				return {
					l: Math.min(...rs.map((r) => r.left)),
					r: Math.max(...rs.map((r) => r.right)),
				};
			};
			const top = span([
				...document.querySelectorAll(".compose-pills-meta-group .hero-stat"),
			]);
			const bottom = span([
				...document.querySelectorAll(".compose-pills-foot li .hero-stat"),
			]);
			return {
				topC: (top.l + top.r) / 2,
				botC: (bottom.l + bottom.r) / 2,
			};
		});
		if (!(Math.abs(x.botC - x.topC) <= 2))
			bad.push(
				`${vp.width}×${vp.height}: second row centre ${Math.round(x.botC)} vs top ${Math.round(x.topC)}`,
			);
	}
	expect(bad, bad.join("\n")).toEqual([]);
});
