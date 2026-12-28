#!/usr/bin/env node
/**
 * Render the 1200×630 social cards with Playwright, using the site's own fonts, so each card
 * matches the live wordmark and hero line. Re-run after changing brand, tagline or a hero line.
 * One card only: node scripts/generate-og.mjs fde/og.png
 */
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const sharp = createRequire(import.meta.url)("sharp");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const maxBytes = 150 * 1024;

/** @param {string} file */
const font = (file) =>
	`data:font/woff2;base64,${readFileSync(path.join(ROOT, "public/fonts", file)).toString("base64")}`;

const portrait = `data:image/webp;base64,${readFileSync(path.join(ROOT, "public/img/portrait-640.v2.webp")).toString("base64")}`;

const CARDS = [
	{
		file: "og.png",
		body: `<div class="mark">Pager Pete</div>
<div class="role">Peter Gilham · Senior DevOps Engineer</div>
<div class="foot"><span class="dot"></span>On call 24/7 · pagerpete.com</div>`,
	},
	{
		file: "fde/og.png",
		body: `<img class="face" src="${portrait}" alt="">
<div class="line">From First Meeting<br>to Production</div>
<div class="role">Peter Gilham<br>Forward Deployed Engineer</div>
<div class="foot"><span class="dot"></span>pagerpete.com/fde</div>`,
	},
];

// Colours mirror tokens.css dark theme (--n-800 surface, --n-100 text, --accent-dark).
/** @param {string} body */
const html = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Display; src: url(${font("site-display-400.v1.woff2")}) format("woff2"); }
@font-face { font-family: Mono; src: url(${font("site-mono-400.v1.woff2")}) format("woff2"); }
html, body { margin: 0; width: 1200px; height: 630px; background: #161616; }
.card { position: absolute; inset: 48px; border: 1px solid rgba(255,255,255,0.12);
  display: flex; flex-direction: column; justify-content: center; padding: 0 88px; gap: 28px; }
.mark { font-family: Display; font-size: 132px; line-height: 1; letter-spacing: -0.02em; color: #F6F6F6; }
.line { font-family: Display; font-size: 92px; line-height: 1.04; letter-spacing: -0.02em; color: #F6F6F6; }
.face { position: absolute; right: 72px; top: 50%; width: 264px; height: 264px; margin-top: -135px; border-radius: 50%;
  border: 3px solid #FFB224; object-fit: cover; object-position: 50% 15%; }
.role { font-family: Mono; font-size: 30px; white-space: nowrap; color: #F6F6F6; opacity: 0.82; }
.foot { font-family: Mono; font-size: 26px; color: #FFB224; display: flex; align-items: center; gap: 14px; }
.dot { width: 14px; height: 14px; border-radius: 50%; background: #FFB224; box-shadow: 0 0 0 6px rgba(255,178,36,0.18); }
</style></head><body><div class="card">
${body}
</div></body></html>`;

const only = process.argv[2];
if (only && !CARDS.some((c) => c.file === only)) {
	console.error(`FAIL: no card called ${only}`);
	process.exit(1);
}

const browser = await chromium.launch({ args: ["--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
let failed = false;
for (const card of CARDS) {
	if (only && card.file !== only) continue;
	const png = path.join(ROOT, "public", card.file);
	await page.setContent(html(card.body), { waitUntil: "load" });
	await page.evaluate(() => document.fonts.ready);
	const shot = await page.screenshot({ type: "png" });
	await sharp(shot).png({ palette: true, quality: 90, effort: 10 }).toFile(png);
	const size = statSync(png).size;
	if (size > maxBytes) {
		console.error(`FAIL: ${card.file} ${size} B > ${maxBytes} B`);
		failed = true;
	} else console.log(`ok: wrote ${path.relative(ROOT, png)} (${size} B)`);
}
await browser.close();
if (failed) process.exit(1);
