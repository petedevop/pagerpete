import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const mainJs = readFileSync(path.join(ROOT, "public/js/main.js"), "utf8");

describe("console banner", () => {
	it("uses a symmetric box frame, Hiring?, and monospace console style", () => {
		assert.match(mainJs, /┌───────────┐/);
		assert.match(mainJs, /│ PAGERPETE │/);
		assert.match(mainJs, /└───────────┘/);
		assert.match(mainJs, /Hiring\? \$\{EMAIL\}/);
		assert.match(mainJs, /font-family:ui-monospace,monospace/);
	});
});

describe("home scene folds", () => {
	it("bindHomeSceneFolds lives in main.js", () => {
		const mainJs = readFileSync(path.join(ROOT, "public/js/main.js"), "utf8");
		const cvNav = readFileSync(path.join(ROOT, "public/js/cv-nav.js"), "utf8");
		assert.match(mainJs, /function bindHomeSceneFolds/);
		assert.match(mainJs, /beforeprint/);
		assert.match(mainJs, /if \(id === "cv"\) return/);
		assert.match(cvNav, /cv-role-/);
		assert.match(mainJs, /bindHomeSceneFolds\(\)/);
	});
});
