import { afterEach, describe, expect, it, vi } from "vitest";
import { PROBE_CONCURRENCY, probeAll } from "../src/collectors/rpc.ts";
import type { RpcEndpointConfig } from "../src/upstreams.ts";

function endpoints(n: number): RpcEndpointConfig[] {
	return Array.from(
		{ length: n },
		(_, i) =>
			({
				id: `ep${i}`,
				name: `EP ${i}`,
				url: `https://rpc${i}.example/`,
			}) as RpcEndpointConfig,
	);
}

describe("probeAll", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("probes every endpoint with at most PROBE_CONCURRENCY in flight", async () => {
		let inFlight = 0;
		let maxInFlight = 0;
		vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
			inFlight++;
			maxInFlight = Math.max(maxInFlight, inFlight);
			await new Promise((r) => setTimeout(r, 20));
			inFlight--;
			const { method } = JSON.parse(String(init.body)) as { method: string };
			const result = method === "eth_chainId" ? "0x1" : "0x64";
			return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
		});

		const eps = endpoints(8);
		const results = await probeAll(eps);

		expect(results.size).toBe(8);
		for (const ep of eps) {
			expect(results.get(ep.id)?.ok).toBe(true);
			expect(results.get(ep.id)?.block).toBe(100);
		}
		expect(maxInFlight).toBe(PROBE_CONCURRENCY);
		// Workers queue beyond 6 open connections; queue time would skew latency.
		expect(PROBE_CONCURRENCY).toBeLessThan(6);
	});

	it("one hung endpoint does not block the others", async () => {
		vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
			if (String(url).includes("rpc0.")) {
				// Simulate a timeout without waiting the full TIMEOUT_MS.
				throw new DOMException("The operation timed out.", "TimeoutError");
			}
			const { method } = JSON.parse(String(init.body)) as { method: string };
			const result = method === "eth_chainId" ? "0x1" : "0x64";
			return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
		});

		const results = await probeAll(endpoints(5), 2);
		expect(results.get("ep0")?.ok).toBe(false);
		for (const id of ["ep1", "ep2", "ep3", "ep4"]) {
			expect(results.get(id)?.ok).toBe(true);
		}
	});
});
