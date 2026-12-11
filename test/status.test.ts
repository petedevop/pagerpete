import { describe, expect, it } from "vitest";
import type { ProbeResult } from "../src/collectors/head.ts";
import { classifyProbe, probeAnswered } from "../src/collectors/status.ts";

describe("status thresholds", () => {
	const base: ProbeResult = {
		endpointId: "x",
		ok: true,
		latencyMs: 100,
		block: 1,
		lag: 0,
		chainOk: true,
		err: null,
	};

	it("marks down on chain failure", () => {
		expect(classifyProbe({ ...base, chainOk: false }, 0)).toBe("down");
	});

	it("marks degraded on lag", () => {
		expect(classifyProbe(base, 3)).toBe("degraded");
	});

	it("marks degraded on high latency", () => {
		expect(classifyProbe({ ...base, latencyMs: 1600 }, 0)).toBe("degraded");
	});

	it("marks up when healthy", () => {
		expect(classifyProbe(base, 0)).toBe("up");
	});

	it("probeAnswered is true for up and degraded only", () => {
		expect(probeAnswered("up")).toBe(true);
		expect(probeAnswered("degraded")).toBe(true);
		expect(probeAnswered("down")).toBe(false);
		expect(probeAnswered("limited")).toBe(false);
	});

	it("marks rate-limited (not down) on HTTP 429 or a rate-limit RPC error", () => {
		const fail = { ...base, ok: false, latencyMs: -1 };
		expect(classifyProbe({ ...fail, err: "HTTP 429" }, 0)).toBe("limited");
		expect(classifyProbe({ ...fail, err: "rate limit exceeded" }, 0)).toBe(
			"limited",
		);
		expect(classifyProbe({ ...fail, err: "Too Many Requests" }, 0)).toBe(
			"limited",
		);
		expect(classifyProbe({ ...fail, err: "HTTP 503" }, 0)).toBe("down");
	});
});
