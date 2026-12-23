#!/usr/bin/env node
/**
 * Still of the homepage case study map, dark and light, for no-JS and first paint.
 * Drawn by the real renderer, so the swap to the live canvas is not visible.
 * Needs a local server (make dev). Set CAPEX_HOME_URL to point elsewhere.
 */
import { statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const sharp = createRequire(import.meta.url)("sharp");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const URL_ = process.env.CAPEX_HOME_URL || "http://127.0.0.1:8787/";
const MAX = 20 * 1024;

const browser = await chromium.launch();
for (const colorScheme of /** @type {const} */ (["dark", "light"])) {
	const page = await browser.newPage({
		viewport: { width: 1440, height: 1000 },
		deviceScaleFactor: 2,
		reducedMotion: "reduce",
		colorScheme,
	});
	await page.goto(URL_);
	await page.locator("#home-proof").scrollIntoViewIfNeeded();
	await page.locator('#home-proof[data-ready="true"]').waitFor();
	await page.waitForTimeout(800);
	const url = await page
		.locator(".home-proof-canvas")
		.evaluate((c) =>
			/** @type {HTMLCanvasElement} */ (c).toDataURL("image/png"),
		);
	const out = path.join(ROOT, `public/img/capex/home-map-${colorScheme}.webp`);
	await sharp(Buffer.from(url.split(",")[1], "base64"))
		.resize(900, 500, { fit: "fill" })
		.webp({ quality: 15, alphaQuality: 10, effort: 6 })
		.toFile(out);
	if (statSync(out).size > MAX) throw new Error(`${out} is over ${MAX} B`);
	console.log(`${path.relative(ROOT, out)} ${statSync(out).size} B`);
	await page.close();
}
await browser.close();
