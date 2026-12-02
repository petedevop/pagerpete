import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const foldSrc = readFileSync(
	path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"../public/js/main.js",
	),
	"utf8",
);

describe("home scene folds (main.js)", () => {
	it("leaves cv always visible; hash roles handled in cv-nav", () => {
		assert.match(foldSrc, /if \(id === "cv"\) return/);
		assert.doesNotMatch(foldSrc, /openFold\("cv"\)/);
	});

	it("opens board fold before print", () => {
		assert.match(foldSrc, /beforeprint/);
		assert.match(foldSrc, /openFold\("board"\)/);
	});

	it("eases hero upward on desktop only (no other chapter snap)", () => {
		assert.match(foldSrc, /innerHeight \/ 5/);
		assert.match(foldSrc, /#screen-hero/);
		assert.match(foldSrc, /min-width:900px/);
		assert.doesNotMatch(foldSrc, /services-chapter/);
		assert.doesNotMatch(foldSrc, /faq-item\[open\]/);
		assert.doesNotMatch(foldSrc, /race-raise-pill/);
	});
});
