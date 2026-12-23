#!/usr/bin/env node
/**
 * Dot-matrix USA for the homepage case study map: one character per grid cell.
 * "." is sea; 0 to 3 is land, brighter where the night-lights texture has a city.
 * Output: content/capex-dots.json (committed; rebuild only if the grid or texture changes).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const sharp = createRequire(import.meta.url)("sharp");

// Must match BBOX in scripts/build-capex-usmap.mjs.
const [W, S, E, N] = [-126, 23, -65, 50.5];
const KX = Math.cos((38 * Math.PI) / 180);
/** Grid pitch in map units (degrees of latitude). */
const STEP = 0.42;

const { data, info } = await sharp(
	readFileSync(path.join(ROOT, "public/img/capex/us-night.webp")),
)
	.ensureAlpha()
	.raw()
	.toBuffer({ resolveWithObject: true });

/** Average red (city lights are warm or white, the base tint is not) and alpha. */
function sample(lon, lat) {
	const cx = ((lon - W) / (E - W)) * info.width;
	const cy = ((N - lat) / (N - S)) * info.height;
	const r = Math.round((STEP / (N - S)) * info.height * 0.5);
	let red = 0;
	let alpha = 0;
	let n = 0;
	for (let y = Math.round(cy) - r; y <= cy + r; y += 2) {
		for (let x = Math.round(cx) - r; x <= cx + r; x += 2) {
			n++;
			if (x < 0 || y < 0 || x >= info.width || y >= info.height) continue;
			const i = (y * info.width + x) * 4;
			alpha += data[i + 3];
			if (data[i + 3] > 128) red += data[i];
		}
	}
	return { light: red / n, land: alpha / n / 255 };
}

const cols = Math.ceil(((E - W) * KX) / STEP);
const rowCount = Math.ceil((N - S) / STEP);
const rows = [];
for (let r = 0; r < rowCount; r++) {
	let line = "";
	for (let c = 0; c < cols; c++) {
		// Odd rows shift half a cell so the dots pack like a hex grid.
		const lon = W + ((c + (r % 2 ? 1 : 0.5)) * STEP) / KX;
		const { light, land } = sample(lon, N - (r + 0.5) * STEP);
		if (land < 0.5) line += ".";
		else line += light > 118 ? "3" : light > 88 ? "2" : light > 66 ? "1" : "0";
	}
	rows.push(line.replace(/\.+$/, ""));
}
const flat = rows.join("");
console.log(
	Object.fromEntries(
		[..."0123"].map((k) => [k, [...flat].filter((x) => x === k).length]),
	),
);
writeFileSync(
	path.join(ROOT, "content/capex-dots.json"),
	`${JSON.stringify({ step: STEP, west: W, north: N, kx: Number(KX.toFixed(5)), width: Number(((E - W) * KX).toFixed(3)), height: N - S, rows })}\n`,
);
