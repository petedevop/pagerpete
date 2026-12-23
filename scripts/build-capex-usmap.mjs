#!/usr/bin/env node
/**
 * Build the US night-lights texture for the capex map.
 * Source: NASA Black Marble 2016 (VIIRS), served by NASA GIBS. State outlines: us-atlas (US Census).
 * Usage: node scripts/build-capex-usmap.mjs [source.png]  (no argument = fetch from GIBS)
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { feature, mesh } from "topojson-client";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const sharp = require("sharp");

// Must match BBOX in public/js/capex-globe.js.
const [W, S, E, N] = [-126, 23, -65, 50.5];
const WIDTH = 2048;
const HEIGHT = 924;
const NOT_CONTIGUOUS = new Set(["02", "15", "60", "66", "69", "72", "78"]);
const SOURCE_URL = `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=VIIRS_Black_Marble&STYLES=&SRS=EPSG:4326&BBOX=${W},${S},${E},${N}&WIDTH=2440&HEIGHT=1100&FORMAT=image/png&TIME=2016-01-01`;

async function source() {
	if (process.argv[2]) return readFileSync(process.argv[2]);
	const res = await fetch(SOURCE_URL);
	if (!res.ok) throw new Error(`GIBS ${res.status}`);
	return Buffer.from(await res.arrayBuffer());
}

const atlas = JSON.parse(
	readFileSync(require.resolve("us-atlas/states-10m.json"), "utf8"),
);
const states = atlas.objects.states;
states.geometries = states.geometries.filter(
	(g) => !NOT_CONTIGUOUS.has(String(g.id)),
);

/** @param {number[]} p */
const px = ([lon, lat]) =>
	`${(((lon - W) / (E - W)) * WIDTH).toFixed(1)},${(((N - lat) / (N - S)) * HEIGHT).toFixed(1)}`;
const line = (pts) => `M${pts.map(px).join("L")}`;

const land = feature(atlas, states)
	.features.flatMap((f) =>
		f.geometry.type === "Polygon"
			? [f.geometry.coordinates]
			: f.geometry.coordinates,
	)
	.map((poly) => poly.map((ring) => `${line(ring)}Z`).join(""))
	.join("");
const borders = mesh(atlas, states, (a, b) => a !== b)
	.coordinates.map(line)
	.join("");
const coast = mesh(atlas, states, (a, b) => a === b)
	.coordinates.map(line)
	.join("");

const svg = (body) =>
	Buffer.from(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">${body}</svg>`,
	);

const lights = await sharp(await source())
	.resize(WIDTH, HEIGHT, { fit: "fill" })
	.modulate({ brightness: 1.4, saturation: 0.15 })
	.png()
	.toBuffer();

await sharp(lights)
	.composite([
		// Lift the dim interior so the country reads as a shape.
		{ input: svg(`<path d="${land}" fill="rgb(44,42,38)"/>`), blend: "screen" },
		{
			input: svg(
				`<path d="${borders}" fill="none" stroke="rgb(150,145,135)" stroke-opacity="0.5" stroke-width="1.4"/><path d="${coast}" fill="none" stroke="rgb(190,184,170)" stroke-opacity="0.95" stroke-width="2.4"/>`,
			),
		},
		// Everything outside the contiguous US becomes transparent.
		{
			input: svg(
				`<path d="${land}" fill="#fff" stroke="#fff" stroke-width="2.5"/>`,
			),
			blend: "dest-in",
		},
	])
	.webp({ quality: 74, alphaQuality: 80, effort: 6 })
	.toFile(path.join(ROOT, "public/img/capex/us-night.webp"));

console.log("wrote public/img/capex/us-night.webp");
