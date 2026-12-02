import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	fmtBlock,
	fmtMinutes,
	fmtMs,
	fmtPct,
	fmtRelative,
} from "../public/js/fmt.js";

describe("fmt.js", () => {
	it("formats ms", () => {
		assert.equal(fmtMs(120), "120 ms");
		assert.equal(fmtMs(1500), "1.50 s");
		assert.equal(fmtMs(null), "—");
		assert.equal(fmtMs("not-a-number"), "—");
	});

	it("formats pct", () => {
		assert.equal(fmtPct(99.456, 1), "99.5%");
	});

	it("formats blocks", () => {
		assert.match(fmtBlock(21234567), /21,234,567/);
	});

	it("relative time", () => {
		const now = Date.parse("2026-11-01T12:00:00Z");
		assert.equal(fmtRelative("2026-11-01T11:59:00Z", now), "1m ago");
	});

	it("minutes", () => {
		assert.equal(fmtMinutes(90), "1h 30m");
	});
});
