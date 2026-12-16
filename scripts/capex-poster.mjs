#!/usr/bin/env node
/**
 * Screenshot globe box for poster/OG (Lane C reuses). Requires local wrangler dev or dist.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public/img/capex/globe-poster.webp");
const BASE =
	process.env.CAPEX_POSTER_URL ||
	"http://127.0.0.1:8787/case-studies/ai-datacentres/";

async function main() {
	mkdirSync(path.dirname(OUT), { recursive: true });
	const browser = await chromium.launch();
	const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
	await page.goto(BASE, { waitUntil: "networkidle", timeout: 120_000 });
	await page
		.waitForSelector("#capex-globe-mount canvas", { timeout: 90_000 })
		.catch(() => {});
	const box = page.locator(".capex-globe-box");
	await box.screenshot({ path: OUT, type: "webp", quality: 82 });
	await browser.close();
	console.log(`wrote ${OUT}`);
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
