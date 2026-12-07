import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** @param {string} dir @returns {string[]} */
function tsFiles(dir) {
	return readdirSync(dir).flatMap((name) => {
		const p = path.join(dir, name);
		if (statSync(p).isDirectory()) return tsFiles(p);
		return p.endsWith(".ts") ? [p] : [];
	});
}

describe("incident system stays retired", () => {
	it("no Worker code reads or writes the incidents table", () => {
		for (const file of tsFiles(path.join(ROOT, "src"))) {
			const src = readFileSync(file, "utf8");
			assert.doesNotMatch(
				src,
				/\b(FROM|INTO|UPDATE)\s+incidents\b/i,
				path.relative(ROOT, file),
			);
		}
	});
});
