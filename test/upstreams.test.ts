import { describe, expect, it, vi } from "vitest";
import { loadProbeEndpoints } from "../src/upstreams.ts";

/** Enabled keyless RPC endpoints in config/upstreams.json. */
const PROBE_ENDPOINT_IDS = [
	"blastapi",
	"drpc",
	"flashbots_protect",
	"meowrpc",
	"mevblocker",
	"publicnode",
	"tenderly",
	"zan",
] as const;

describe("upstreams config", () => {
	it("loads probed RPC endpoints from config (keyless && enabled !== false)", () => {
		const eps = loadProbeEndpoints();
		expect(eps.length).toBe(PROBE_ENDPOINT_IDS.length);
		expect(eps.map((e) => e.id).sort()).toEqual([...PROBE_ENDPOINT_IDS].sort());
		for (const ep of eps) {
			expect(ep.url.startsWith("https://")).toBe(true);
		}
	});
});

describe("upstreams cap", () => {
	it("refuses to start with more than 12 probe endpoints", async () => {
		vi.resetModules();
		vi.doMock("../config/upstreams.json", () => ({
			default: {
				rpc: Array.from({ length: 13 }, (_, i) => ({
					id: `fake${i}`,
					keyless: true,
				})),
			},
		}));
		const fresh = await import("../src/upstreams.ts");
		expect(() => fresh.loadProbeEndpoints()).toThrow(
			"too many RPC endpoints: 13",
		);
		vi.doUnmock("../config/upstreams.json");
	});
});
