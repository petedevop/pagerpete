import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseJsonc } from "../scripts/jsonc-strip.mjs";

describe("jsonc-strip", () => {
	it('does not strip "/*" inside JSON strings', () => {
		const raw = `{
  "assets": {
    "run_worker_first": ["/*", "!/css/*"]
  },
  "note": "keep /* inside strings"
}`;
		const parsed = parseJsonc(raw);
		assert.deepEqual(parsed.assets.run_worker_first, ["/*", "!/css/*"]);
		assert.equal(parsed.note, "keep /* inside strings");
	});

	it("removes real block and line comments outside strings", () => {
		const raw = `{
  /* block */
  "a": 1 // line
}`;
		assert.deepEqual(parseJsonc(raw), { a: 1 });
	});
});
