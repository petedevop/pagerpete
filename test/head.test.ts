import { describe, expect, it } from "vitest";
import type { ProbeResult } from "../src/collectors/head.ts";
import { computeHead } from "../src/collectors/head.ts";

describe("head agreement", () => {
	it("picks block with at least two agreeing endpoints", () => {
		const m = new Map<string, ProbeResult>([
			["a", probe("a", 100, true)],
			["b", probe("b", 100, true)],
			["c", probe("c", 98, true)],
		]);
		const h = computeHead(m);
		expect(h.headBlock).toBe(100);
		expect(h.agree).toBe(2);
		expect(h.byEndpoint.get("c")?.lag).toBe(2);
		expect(h.byEndpoint.get("c")?.block).toBe(98);
	});

	it("flags suspicious ahead endpoints", () => {
		const m = new Map<string, ProbeResult>([
			["a", probe("a", 100, true)],
			["b", probe("b", 100, true)],
			["c", probe("c", 105, true)],
		]);
		const h = computeHead(m);
		expect(h.byEndpoint.get("c")?.suspicious).toBe(true);
	});
});

function probe(id: string, block: number, ok: boolean): ProbeResult {
	return {
		endpointId: id,
		ok,
		latencyMs: 100,
		block,
		lag: 0,
		chainOk: true,
		err: null,
	};
}
