#!/usr/bin/env node
/**
 * Render public/favicon.ico (16/32/48 PNG-in-ICO) from public/favicon.svg via Playwright.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const svgPath = path.join(ROOT, "public/favicon.svg");
const outPath = path.join(ROOT, "public/favicon.ico");
const sizes = [16, 32, 48];

const svg = readFileSync(svgPath, "utf8");
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

/**
 * @param {Buffer[]} pngs
 * @param {number[]} dims
 */
function buildIco(pngs, dims) {
	const count = pngs.length;
	const header = Buffer.alloc(6);
	header.writeUInt16LE(0, 0);
	header.writeUInt16LE(1, 2); // ICO
	header.writeUInt16LE(count, 4);

	const entries = Buffer.alloc(16 * count);
	let offset = 6 + 16 * count;
	/** @type {Buffer[]} */
	const parts = [header, entries];
	for (let i = 0; i < count; i++) {
		const png = pngs[i];
		const dim = dims[i];
		const entry = entries.subarray(i * 16, i * 16 + 16);
		entry.writeUInt8(dim >= 256 ? 0 : dim, 0);
		entry.writeUInt8(dim >= 256 ? 0 : dim, 1);
		entry.writeUInt8(0, 2);
		entry.writeUInt8(0, 3);
		entry.writeUInt16LE(1, 4);
		entry.writeUInt16LE(32, 6);
		entry.writeUInt32LE(png.length, 8);
		entry.writeUInt32LE(offset, 12);
		parts.push(png);
		offset += png.length;
	}
	return Buffer.concat(parts);
}

const browser = await chromium.launch({ args: ["--mute-audio"] });
/** @type {Buffer[]} */
const pngs = [];
for (const size of sizes) {
	const page = await browser.newPage({
		viewport: { width: size, height: size },
		deviceScaleFactor: 1,
	});
	await page.setContent(
		`<!doctype html><html><head><style>
html,body{margin:0;width:${size}px;height:${size}px;background:transparent}
img{display:block;width:${size}px;height:${size}px}
</style></head><body><img src="${dataUrl}" width="${size}" height="${size}" alt=""></body></html>`,
		{ waitUntil: "load" },
	);
	const buf = await page.screenshot({ type: "png", omitBackground: true });
	pngs.push(buf);
	await page.close();
}
await browser.close();

const ico = buildIco(pngs, sizes);
writeFileSync(outPath, ico);
console.log(`ok: wrote ${path.relative(ROOT, outPath)} (${ico.length} B)`);
