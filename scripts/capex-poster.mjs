#!/usr/bin/env node
/**
 * Screenshot globe box for poster/OG (Lane C reuses). Requires local wrangler dev or dist.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const sharp = createRequire(import.meta.url)("sharp");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public/img/capex/globe-poster.webp");
const BASE =
	process.env.CAPEX_POSTER_URL ||
	"http://127.0.0.1:8787/case-studies/ai-datacentres/";

async function main() {
	mkdirSync(path.dirname(OUT), { recursive: true });
	const browser = await chromium.launch();
	const page = await browser.newPage({
		viewport: { width: 1280, height: 900 },
		reducedMotion: "reduce",
	});
	await page.goto(BASE, { waitUntil: "networkidle", timeout: 120_000 });
	await page.waitForSelector('.capex-globe-box[data-globe-ready="true"]', {
		timeout: 90_000,
	});
	// The poster is the bare map: no labels, card or site header over it.
	await page.addStyleTag({
		content: ".capex-map-overlay, header { display: none !important; }",
	});
	await page.waitForTimeout(1500);
	const box = page.locator(".capex-globe-box");
	const shot = await box.screenshot({ type: "png" });
	await browser.close();
	// The poster loads with the page, so keep it under the 20 KB image cap.
	for (const quality of [70, 55, 42, 30, 20]) {
		const info = await sharp(shot)
			.resize(800, 500, { fit: "cover" })
			.webp({ quality, effort: 6 })
			.toFile(OUT);
		if (info.size <= 20 * 1024) break;
	}
	console.log(`wrote ${OUT}`);
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
