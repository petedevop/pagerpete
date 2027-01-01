import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { jsDependencies } from "../scripts/stamp-assets.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const JS_DIR = path.join(PUBLIC, "js");

/** Script entrypoints from shipped HTML (modules). */
const HTML_ENTRY_SCRIPTS = [
	"/js/home-proof.js",
	"/js/payments-tip.js",
	"/js/main.js",
	"/js/home-cv.js",
	"/js/tap.js",
	"/js/training.js",
	"/js/fde.js",
];

function listJsFiles() {
	return readdirSync(JS_DIR)
		.filter((f) => f.endsWith(".js"))
		.map((f) => `js/${f}`);
}

function buildGraph() {
	const graph = new Map();
	for (const rel of listJsFiles()) {
		const text = readFileSync(path.join(PUBLIC, rel), "utf8");
		graph.set(rel, jsDependencies(rel, text));
	}
	return graph;
}

function findCycle(graph) {
	const visiting = new Set();
	const visited = new Set();
	/** @type {string[]} */
	const stack = [];
	for (const node of graph.keys()) {
		const cycle = dfs(node);
		if (cycle) return cycle;
	}
	return null;

	function dfs(node) {
		if (visited.has(node)) return null;
		if (visiting.has(node)) {
			const i = stack.indexOf(node);
			return stack.slice(i).concat(node);
		}
		visiting.add(node);
		stack.push(node);
		for (const dep of graph.get(node) ?? []) {
			if (!graph.has(dep)) continue;
			const c = dfs(dep);
			if (c) return c;
		}
		stack.pop();
		visiting.delete(node);
		visited.add(node);
		return null;
	}
}

function htmlEntrypoints() {
	const htmlFiles = [
		"index.html",
		"404.html",
		"security/index.html",
		"recruiters/index.html",
		"startups/index.html",
		"sre/index.html",
		"data/index.html",
	];
	const found = new Set();
	for (const rel of htmlFiles) {
		const html = readFileSync(path.join(PUBLIC, rel), "utf8");
		for (const m of html.matchAll(
			/<script[^>]+src=["'](\/js\/[^"']+\.js)(?:\?v=[^"']+)?["']/gi,
		)) {
			found.add(m[1]);
		}
	}
	return [...found].sort();
}

describe("public/js module graph", () => {
	it("has no import cycles", () => {
		const cycle = findCycle(buildGraph());
		assert.equal(
			cycle,
			null,
			cycle ? `cycle: ${cycle.join(" -> ")}` : undefined,
		);
	});

	it("matches expected HTML entry scripts", () => {
		assert.deepEqual(htmlEntrypoints(), [...HTML_ENTRY_SCRIPTS].sort());
	});

	it("stamps every runtime dynamic import (/js/* is cached immutable)", () => {
		const unstamped = [];
		for (const rel of listJsFiles()) {
			const text = readFileSync(path.join(PUBLIC, rel), "utf8");
			// JSDoc type imports (`import("./x.js").Type`) are exempt; promise chains are not.
			for (const m of text.matchAll(
				/import\(\s*["'](\.\.?\/[^"'?]+\.js)["']\s*\)(?!\.(?!then\b|catch\b|finally\b))/g,
			)) {
				unstamped.push(`${rel}: ${m[0]}`);
			}
		}
		assert.deepEqual(unstamped, []);
	});
});
