#!/usr/bin/env node
/**
 * Share card (1200×630) and PDF for one issue. Run after prerender-weekly.
 * Usage: node scripts/generate-weekly-assets.mjs <issue id>
 *
 * No server and no port: the browser's requests for pagerpete.com are answered
 * from public/, so links in the PDF point at the real site.
 */
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { formatGw } from "../public/js/capex-model.js";
import { escapeHtml } from "../public/js/escape.js";
import {
	barsSvg,
	issuePath,
	longDate,
	money,
	NAME,
	pdfName,
	SITE,
} from "./lib/weekly.mjs";

const sharp = createRequire(import.meta.url)("sharp");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const OG_MAX = 150 * 1024;
const PDF_MAX = 400 * 1024;

const id = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(id ?? "")) {
	console.error("usage: node scripts/generate-weekly-assets.mjs <issue id>");
	process.exit(1);
}
const issue = JSON.parse(
	readFileSync(path.join(ROOT, `content/weekly/issues/${id}.json`), "utf8"),
);
const dir = path.join(PUBLIC, issuePath(issue));

const font = (file) =>
	`data:font/woff2;base64,${readFileSync(path.join(PUBLIC, "fonts", file)).toString("base64")}`;
const figures = [
	["Live power", formatGw(issue.totals.mw_operating.now)],
	[
		"New in Texas",
		money(issue.texas.new.reduce((a, f) => a + (f.usd ?? 0), 0)),
	],
	["Texas filings", issue.totals.texas_filings.now.toLocaleString("en-GB")],
];
const card = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Display; src: url(${font("site-display-400.v1.woff2")}) format("woff2"); }
@font-face { font-family: Mono; src: url(${font("site-mono-400.v1.woff2")}) format("woff2"); }
html, body { margin: 0; width: 1200px; height: 630px; background: #000; color: #fff; font-family: Mono; }
.wrap { box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; height: 100%; padding: 56px 72px; }
.top { border-top: 5px solid #fff; padding-top: 20px; }
h1 { font-family: Display; font-weight: 400; font-size: 76px; line-height: 1; margin: 0 0 18px; }
.strip { display: flex; justify-content: space-between; font-size: 26px; color: #999; }
.figures { display: flex; gap: 72px; }
.figures b { display: block; font-family: Display; font-weight: 400; font-size: 68px; line-height: 1.1; }
.figures span { font-size: 22px; color: #999; }
svg { display: block; width: 100%; height: 150px; }
rect { fill: #666; }
rect.is-new { fill: #ffb224; }
path { stroke: #999; stroke-dasharray: 4 4; fill: none; }
</style></head><body><div class="wrap">
<div class="top"><h1>${escapeHtml(NAME)}</h1><div class="strip"><span>Issue ${issue.number} · ${longDate(issue.id)}</span><span>pagerpete.com/weekly</span></div></div>
<div class="figures">${figures.map(([k, v]) => `<div><b>${escapeHtml(v)}</b><span>${k}</span></div>`).join("")}</div>
<div>${barsSvg(issue.texas, issue.previous, issue.id)}</div>
</div></body></html>`;

const TYPES = {
	".html": "text/html; charset=utf-8",
	".css": "text/css",
	".woff2": "font/woff2",
	".svg": "image/svg+xml",
};

const browser = await chromium.launch({ args: ["--mute-audio"] });
try {
	const og = await browser.newPage({
		viewport: { width: 1200, height: 630 },
	});
	await og.setContent(card, { waitUntil: "load" });
	await og.evaluate(() => document.fonts.ready);
	await sharp(await og.screenshot({ type: "png" }))
		.png({ palette: true, quality: 80, effort: 10 })
		.toFile(path.join(dir, "og.png"));

	const page = await browser.newPage();
	await page.route("**/*", (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== SITE) return route.abort();
		const rel = url.pathname.endsWith("/")
			? `${url.pathname}index.html`
			: url.pathname;
		try {
			return route.fulfill({
				body: readFileSync(path.join(PUBLIC, path.normalize(rel))),
				contentType: TYPES[path.extname(rel)] ?? "application/octet-stream",
			});
		} catch {
			return route.fulfill({ status: 404 });
		}
	});
	await page.emulateMedia({ media: "print", colorScheme: "light" });
	await page.goto(`${SITE}${issuePath(issue)}`, { waitUntil: "load" });
	await page.evaluate(() => document.fonts.ready);
	await page.pdf({
		path: path.join(dir, pdfName(issue)),
		preferCSSPageSize: true,
		printBackground: true,
		tagged: true,
		displayHeaderFooter: true,
		headerTemplate: "<span></span>",
		footerTemplate: `<div style="width:100%;padding:0 14mm;font:7pt monospace;color:#666;display:flex;justify-content:space-between"><span>${NAME} · Issue ${issue.number} · pagerpete.com/weekly</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
	});
} finally {
	await browser.close();
}

for (const [name, max] of [
	["og.png", OG_MAX],
	[pdfName(issue), PDF_MAX],
]) {
	const size = statSync(path.join(dir, name)).size;
	console.log(`${size > max ? "FAIL" : "ok"}: ${name} ${size} B (≤ ${max} B)`);
	if (size > max) process.exitCode = 1;
}
