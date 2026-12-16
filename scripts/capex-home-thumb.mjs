#!/usr/bin/env node
/** Small homepage thumb (≤15 KB webp) from globe poster asset. */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const POSTER = path.join(ROOT, "public/img/capex/globe-poster.webp");
const OUT = path.join(ROOT, "public/img/capex/home-thumb.webp");
const MAX = 15 * 1024;

const b64 = readFileSync(POSTER).toString("base64");
const html = `<!doctype html><html><body style="margin:0;background:#161616">
<img id="p" src="data:image/webp;base64,${b64}" width="320" height="180" style="object-fit:cover;width:320px;height:180px" alt="">
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
await page.setContent(html, { waitUntil: "load" });
for (const q of [72, 58, 45, 35]) {
	await page.locator("#p").screenshot({ path: OUT, type: "webp", quality: q });
	if (statSync(OUT).size <= MAX) break;
}
await browser.close();
const size = statSync(OUT).size;
if (size > MAX) {
	console.error(`FAIL: home-thumb.webp ${size} B > ${MAX} B`);
	process.exit(1);
}
console.log(`ok: ${OUT} (${size} B)`);
