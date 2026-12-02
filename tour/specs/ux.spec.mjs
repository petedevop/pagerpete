// @ts-check
/**
 * UX audit, measuring half (@ux). Never fails on taste: it records metrics and
 * a first-screen screenshot per page × device into runs/latest/ux/, and
 * tour/ux-report.mjs scores them against tour/ux-rules.json, across devices
 * and against the previous run. Runs on the whole device matrix.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { axeBestPractice } from "../lib/a11y.mjs";
import { expect, test } from "../lib/fixtures.mjs";

/** Key elements tracked across devices and runs, per page. */
const KEY = {
	"/": [
		"#hero-title",
		"#compose-send",
		".site-header nav a[href='#page']",
		"#cv-title",
		".race-back-pointer",
	],
	"/status/": [
		"#race-game",
		"#status-verdict",
		".race-back-pointer",
		"#toggle-beeps",
	],
	"/security/": ["main h1", "[data-copy-email]"],
};
/** The main action that should be on the first screen. */
const PRIMARY = { "/": "#compose-send", "/status/": "#race-game" };

for (const route of Object.keys(KEY)) {
	test(`ux measure ${route} @ux`, async ({
		page,
		browserName,
		hygiene,
	}, info) => {
		// Playwright screenshot injects a <style>; WebKit CSP logs it (same as visual.spec).
		hygiene.allow({ console: /style-src|stylesheet because its hash/ });
		await page.addInitScript(() => {
			const w = /** @type {any} */ (window);
			w.__ux = { lcp: 0, cls: 0 };
			try {
				new PerformanceObserver((l) => {
					for (const e of l.getEntries()) w.__ux.lcp = e.startTime;
				}).observe({ type: "largest-contentful-paint", buffered: true });
				new PerformanceObserver((l) => {
					for (const e of /** @type {any[]} */ (l.getEntries()))
						if (!e.hadRecentInput) w.__ux.cls += e.value;
				}).observe({ type: "layout-shift", buffered: true });
			} catch {
				w.__ux = null; // WebKit/Firefox: no LCP/CLS entries
			}
		});
		await page.goto(`${route}?fixtures=ok`);
		await page.waitForLoadState("networkidle");
		await page.evaluate(() => document.fonts.ready);
		// Decode images so naturalWidth is real (otherwise upscale ≈ devicePixelRatio).
		await page.evaluate(() =>
			Promise.all(
				[...document.images].map((img) => img.decode().catch(() => {})),
			),
		);
		await page.waitForTimeout(400);

		const outDir = path.join(info.project.outputDir, "..", "ux");
		mkdirSync(path.join(outDir, "data"), { recursive: true });
		mkdirSync(path.join(outDir, "shots"), { recursive: true });
		const slug = route.replace(/^\/|\/$/g, "") || "home";
		const shot = `shots/${slug}--${info.project.name}.jpg`;
		await page.screenshot({
			path: path.join(outDir, shot),
			type: "jpeg",
			quality: 70,
			scale: "css",
		});

		const m = await page.evaluate(
			async ({ key, primary }) => {
				const vw = innerWidth;
				const vh = innerHeight;
				const visible = (/** @type {Element} */ el) => {
					const r = el.getBoundingClientRect();
					const cs = getComputedStyle(el);
					return (
						r.width > 0 &&
						r.height > 0 &&
						cs.visibility !== "hidden" &&
						!el.closest("[hidden], [aria-hidden=true], .visually-hidden")
					);
				};
				const px = (/** @type {string} */ v) => Number.parseFloat(v) || 0;
				const main = document.querySelector("main");
				// Body text: paragraphs and list items in main with real text.
				const textEls = [...(main?.querySelectorAll("p, li") ?? [])].filter(
					(el) => visible(el) && (el.textContent ?? "").trim().length > 40,
				);
				const fonts = textEls
					.map((el) => px(getComputedStyle(el).fontSize))
					.sort((a, b) => a - b);
				const median = (/** @type {number[]} */ a) =>
					a.length ? a[Math.floor(a.length / 2)] : 0;
				const lineLens = textEls
					.slice(0, 40)
					.map((el) => {
						const range = document.createRange();
						range.selectNodeContents(el);
						const lines =
							new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
								.size || 1;
						return Math.round((el.textContent ?? "").trim().length / lines);
					})
					.filter((n) => n > 10);
				const h1 = document.querySelector("h1");
				const h1Size =
					h1 && visible(h1) ? px(getComputedStyle(h1).fontSize) : 0;
				const controls = [
					...document.querySelectorAll(
						"button, a.btn, summary, input:not([type=hidden]), textarea, [role=button]",
					),
				].filter(visible);
				const tap = controls.map((el) => {
					const r = el.getBoundingClientRect();
					return {
						sel: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ""}`,
						min: Math.round(Math.min(r.width, r.height)),
					};
				});
				// srcset w-descriptors make img.naturalWidth ≈ the sizes slot; probe
				// currentSrc alone to get the real resource pixel width.
				const imgs = [];
				for (const img of [...document.querySelectorAll("img")].filter(
					visible,
				)) {
					const r = img.getBoundingClientRect();
					const shown = r.width * devicePixelRatio;
					let intrinsic = img.naturalWidth;
					try {
						const probe = new Image();
						probe.src = img.currentSrc || img.src;
						await probe.decode();
						if (probe.naturalWidth > 0) intrinsic = probe.naturalWidth;
					} catch {
						/* keep naturalWidth */
					}
					imgs.push({
						src: (img.currentSrc || img.src).split("/").pop(),
						upscale: +(shown / (intrinsic || shown)).toFixed(2),
						oversize: +((intrinsic || shown) / shown).toFixed(2),
					});
				}
				const content = main
					? [...main.children]
							.filter(visible)
							.map((c) => c.getBoundingClientRect().width)
					: [];
				const contentWidth = content.length
					? Math.max(...content.filter((w) => w < vw + 1))
					: 0;
				// Widest readable text column, as a better signal of the "used" width than full-bleed sections.
				const textWidth = textEls.length
					? median(
							textEls
								.map((el) => Math.round(el.getBoundingClientRect().width))
								.sort((a, b) => a - b),
						)
					: 0;
				const keys = Object.fromEntries(
					key.map((sel) => {
						const el = document.querySelector(sel);
						if (!el || !visible(el)) return [sel, null];
						const r = el.getBoundingClientRect();
						return [
							sel,
							{
								w: Math.round(r.width),
								h: Math.round(r.height),
								font: px(getComputedStyle(el).fontSize),
								shareW: +(r.width / vw).toFixed(3),
								shareArea: +((r.width * r.height) / (vw * vh)).toFixed(4),
								top: Math.round(r.top + scrollY),
							},
						];
					}),
				);
				const p = primary ? document.querySelector(primary) : null;
				const pr = p?.getBoundingClientRect();
				return {
					vw,
					vh,
					dpr: devicePixelRatio,
					bodyFontPx: median(fonts),
					minBodyFontPx: fonts[0] ?? 0,
					lineLengthChars: median(lineLens.sort((a, b) => a - b)),
					h1ToBodyRatio:
						h1Size && median(fonts)
							? +(h1Size / median(fonts)).toFixed(2)
							: null,
					tap,
					imgs,
					contentWidthPct: Math.round(
						(Math.max(contentWidth, textWidth) / vw) * 100,
					),
					textColumnPx: textWidth,
					primaryCtaAboveFold: pr
						? pr.top < vh && pr.bottom > 0
							? 1
							: 0
						: null,
					keys,
					vitals: /** @type {any} */ (window).__ux,
				};
			},
			{
				key: KEY[/** @type {keyof typeof KEY} */ (route)],
				primary: PRIMARY[/** @type {keyof typeof PRIMARY} */ (route)] ?? null,
			},
		);
		const best =
			browserName === "chromium"
				? await axeBestPractice(page).catch(() => [])
				: [];
		writeFileSync(
			path.join(outDir, "data", `${slug}--${info.project.name}.json`),
			JSON.stringify(
				{
					route,
					project: info.project.name,
					browser: browserName,
					shot,
					...m,
					axeBestPractice: best,
				},
				null,
				1,
			),
		);
		expect(m.vw).toBeGreaterThan(0);
	});
}
