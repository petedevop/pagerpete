import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("CV widow ratchet", () => {
	it("tour spec is in the @gate slice", () => {
		const spec = readFileSync(
			path.join(ROOT, "tour/specs/cv-widows.spec.mjs"),
			"utf8",
		);
		assert.match(spec, /@gate/);
		assert.match(spec, /cv-widow-baseline\.json/);
	});

	it("baseline file is valid JSON with entries array", () => {
		const raw = readFileSync(
			path.join(ROOT, "test-web/cv-widow-baseline.json"),
			"utf8",
		);
		const data = JSON.parse(raw);
		assert.ok(Array.isArray(data.entries));
	});

	it("Makefile documents cv-widows-update", () => {
		const mk = readFileSync(path.join(ROOT, "Makefile"), "utf8");
		assert.match(mk, /cv-widows-update/);
	});
});
