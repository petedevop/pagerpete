#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
/**
 * Bundle globe.gl entry for the capex map (browser vendor chunk).
 */
import * as esbuild from "esbuild";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(ROOT, "public/js/capex-globe.js");
const outfile = path.join(ROOT, "public/js/vendor/capex-globe.bundle.js");

await esbuild.build({
	entryPoints: [entry],
	bundle: true,
	format: "esm",
	platform: "browser",
	target: "es2022",
	outfile,
	sourcemap: false,
	minify: true,
	define: { "process.env.NODE_ENV": '"production"' },
});

console.log(`wrote ${path.relative(ROOT, outfile)}`);
