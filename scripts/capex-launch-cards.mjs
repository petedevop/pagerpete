#!/usr/bin/env node
/** 1200×675 PNG cards for X, beside launch draft (requires make dev). */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR =
	process.env.CAPEX_LAUNCH_IMG_DIR ||
	path.join(
		path.dirname(ROOT),
		"pagerpete-notes/drafts/capex-launch-2026-12-images",
	);
const BASE =
	process.env.CAPEX_POSTER_URL ||
	"http://127.0.0.1:8787/case-studies/ai-datacentres/";

const SHOTS = [
	{ file: "top10.png", selector: "#capex-top10-h" },
	{ file: "funnel.png", selector: "#capex-funnel-h" },
	{ file: "events.png", selector: "#capex-events-h" },
];

mkdirSync(OUT_DIR, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 675 } });
await page.goto(BASE, { waitUntil: "networkidle", timeout: 120_000 });
for (const { file, selector } of SHOTS) {
	const loc = page.locator(selector).locator("xpath=..");
	await loc.screenshot({
		path: path.join(OUT_DIR, file),
		type: "png",
	});
	console.log("wrote", path.join(OUT_DIR, file));
}
await browser.close();
