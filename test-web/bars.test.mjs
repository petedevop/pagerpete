import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { uptimeBarsSvg } from "../public/js/bars.js";

describe("bars.js", () => {
	it("empty uptime bars", () => {
		const s = uptimeBarsSvg([]);
		assert.match(s, /viewBox="0 0 360 28"/);
		assert.match(s, /no data/);
	});

	it("single day bar", () => {
		const s = uptimeBarsSvg([{ d: "2026-01-01", ok_pct: 100 }]);
		assert.match(s, /<rect/);
	});

	it("90 day bars", () => {
		const days = Array.from({ length: 90 }, (_, i) => ({
			d: `2026-01-${String(i + 1).padStart(2, "0")}`,
			ok_pct: 99 + (i % 2),
		}));
		const s = uptimeBarsSvg(days);
		assert.equal((s.match(/<rect/g) || []).length, 90);
	});

	it("no-data days render as a gap stub, never a full up bar", () => {
		const s = uptimeBarsSvg([
			{ d: "2026-11-05", ok_pct: null },
			{ d: "2026-11-06", ok_pct: 100 },
		]);
		assert.match(s, /class="bar-none"[^>]*height="2"/);
		assert.match(s, /2026-11-05: no data/);
		assert.doesNotMatch(s, /2026-11-05: 100/);
	});
});
