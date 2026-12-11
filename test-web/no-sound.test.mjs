import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");

const FORBIDDEN = [
	/AudioContext/i,
	/createOscillator/i,
	/\bnew Audio\s*\(/,
	/\.play\s*\(/,
	/\bvibrate\b/i,
	/\bbeep/i,
];

/** @param {string} dir @param {(rel: string, text: string) => void} fn */
function walkPublic(dir, fn) {
	for (const name of readdirSync(dir, { withFileTypes: true })) {
		const abs = path.join(dir, name.name);
		if (name.isDirectory()) {
			if (name.name === "dev") continue;
			walkPublic(abs, fn);
			continue;
		}
		const ext = path.extname(name.name);
		if (ext !== ".js" && ext !== ".html" && ext !== ".css") continue;
		fn(path.relative(PUBLIC, abs), readFileSync(abs, "utf8"));
	}
}

describe("no site sound or /status/ links", () => {
	it("public js/html/css have no audio or beep hooks", () => {
		/** @type {string[]} */
		const hits = [];
		walkPublic(PUBLIC, (rel, text) => {
			for (const re of FORBIDDEN) {
				if (re.test(text)) hits.push(`${rel}: ${re}`);
			}
		});
		assert.deepEqual(hits, []);
	});

	it("public html has no /status/ links or Sound toggle", () => {
		/** @type {string[]} */
		const hits = [];
		walkPublic(PUBLIC, (rel, text) => {
			if (!rel.endsWith(".html")) return;
			if (/\/status\//.test(text)) hits.push(`${rel}: /status/ link`);
			if (/toggle-beeps|id="toggle-beeps"/.test(text))
				hits.push(`${rel}: Sound toggle`);
			if (/header-beeps/.test(text)) hits.push(`${rel}: header-beeps`);
		});
		assert.deepEqual(hits, []);
	});
});
