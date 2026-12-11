#!/usr/bin/env node
/**
 * Render public/og.png (1200×630 social card) with Playwright, using the site's own fonts,
 * so the card matches the live wordmark and hero line. Re-run after changing brand or tagline.
 */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const png = path.join(ROOT, "public/og.png");
const maxBytes = 150 * 1024;

/** @param {string} file */
const font = (file) =>
	`data:font/woff2;base64,${readFileSync(path.join(ROOT, "public/fonts", file)).toString("base64")}`;

// Colours mirror tokens.css dark theme (--n-800 surface, --n-100 text, --accent-dark).
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Display; src: url(${font("site-display-400.v1.woff2")}) format("woff2"); }
@font-face { font-family: Mono; src: url(${font("site-mono-400.v1.woff2")}) format("woff2"); }
html, body { margin: 0; width: 1200px; height: 630px; background: #161616; }
.card { position: absolute; inset: 48px; border: 1px solid rgba(255,255,255,0.12);
  display: flex; flex-direction: column; justify-content: center; padding: 0 88px; gap: 28px; }
.mark { font-family: Display; font-size: 132px; line-height: 1; letter-spacing: -0.02em; color: #F6F6F6; }
.role { font-family: Mono; font-size: 30px; white-space: nowrap; color: #F6F6F6; opacity: 0.82; }
.foot { font-family: Mono; font-size: 26px; color: #FFB224; display: flex; align-items: center; gap: 14px; }
.dot { width: 14px; height: 14px; border-radius: 50%; background: #FFB224; box-shadow: 0 0 0 6px rgba(255,178,36,0.18); }
</style></head><body><div class="card">
<div class="mark">Pager Pete</div>
<div class="role">Peter Gilham · Senior DevOps Engineer</div>
<div class="foot"><span class="dot"></span>On call 24/7 · pagerpete.com</div>
</div></body></html>`;

const browser = await chromium.launch({ args: ["--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: png, type: "png" });
await browser.close();

const size = statSync(png).size;
if (size > maxBytes) {
	console.error(`FAIL: og.png ${size} B > ${maxBytes} B`);
	process.exit(1);
}
console.log(`ok: wrote ${path.relative(ROOT, png)} (${size} B)`);
