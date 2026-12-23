#!/usr/bin/env node
/** OG card for the AI datacentre case study (1200×630). */
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { computeHeadlineTiles, formatGw } from "../public/js/capex-render.js";

const sharp = createRequire(import.meta.url)("sharp");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public/case-studies/ai-datacentres/og.png");
const POSTER = path.join(ROOT, "public/img/capex/globe-poster.webp");
const MAX = 150 * 1024;

const font = (file) =>
	`data:font/woff2;base64,${readFileSync(path.join(ROOT, "public/fonts", file)).toString("base64")}`;
const posterB64 = readFileSync(POSTER).toString("base64");

const data = JSON.parse(
	readFileSync(path.join(ROOT, "content/capex/capex-map.json"), "utf8"),
);
const t = computeHeadlineTiles(data);

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Display; src: url(${font("site-display-400.v1.woff2")}) format("woff2"); }
@font-face { font-family: Mono; src: url(${font("site-mono-400.v1.woff2")}) format("woff2"); }
html, body { margin: 0; width: 1200px; height: 630px; background: #000; color: #f6f6f6; }
.wrap { display: grid; grid-template-columns: 2fr 3fr; height: 100%; }
.copy { padding: 56px 48px 56px 72px; display: flex; flex-direction: column; justify-content: center; gap: 20px; }
h1 { font-family: Display; font-size: 52px; line-height: 1.05; margin: 0; }
.stats { font-family: Mono; font-size: 26px; opacity: 0.9; line-height: 1.45; }
.mark { font-family: Mono; font-size: 24px; color: #ffb224; margin-top: 12px; }
.visual { background: #000; min-width: 0; min-height: 0; }
.visual img { width: 100%; height: 100%; object-fit: contain; }
</style></head><body><div class="wrap">
<div class="copy">
<h1>US AI Data Centre Capex Map</h1>
<p class="stats">${data.sites.length} campuses<br>${formatGw(t.operatingMw)} live of ${formatGw(t.plannedMw)}<br>$${Math.round(t.totalCapexBn)}B spent so far</p>
<p class="mark">pagerpete.com</p>
</div>
<div class="visual"><img src="data:image/webp;base64,${posterB64}" alt=""></div>
</div></body></html>`;

const browser = await chromium.launch({ args: ["--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
const shot = await page.screenshot({ type: "png" });
await browser.close();
// Palette PNG keeps the night-lights card inside the size cap.
await sharp(shot).png({ palette: true, quality: 80, effort: 10 }).toFile(OUT);

const size = statSync(OUT).size;
if (size > MAX) {
	console.error(`FAIL: capex og.png ${size} B > ${MAX} B`);
	process.exit(1);
}
console.log(`ok: wrote ${path.relative(ROOT, OUT)} (${size} B)`);
