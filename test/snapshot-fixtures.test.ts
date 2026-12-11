import { describe, expect, it } from "vitest";
import liveOkDev from "../public/dev/fixtures/live-ok.json" with {
	type: "json",
};
import { buildHealth } from "../src/api/routes.ts";
import type { LiveSnapshot } from "../src/contract.ts";
import liveBurn from "./fixtures/snapshots/live-burn.json" with {
	type: "json",
};
import liveDegraded from "./fixtures/snapshots/live-degraded.json" with {
	type: "json",
};
import liveStale from "./fixtures/snapshots/live-stale.json" with {
	type: "json",
};

describe("snapshot fixtures", () => {
	it("live-ok.json exposes optional block on answering services", () => {
		const snap = liveOkDev as unknown as LiveSnapshot;
		const svc = snap.services.find((s) => s.lag === 0 && s.status === "up");
		expect(svc?.block).toBe(snap.head.block);
		const lagging = snap.services.find((s) => s.id === "flashbots_protect");
		expect(lagging?.block).toBe(snap.head.block);
	});

	it("live-degraded.json has degraded summary and lagging service", () => {
		const snap = liveDegraded as unknown as LiveSnapshot;
		expect(snap.summary.status).toBe("degraded");
		const lagging = snap.services.find((s) => s.status === "degraded");
		expect(lagging?.lag).toBeGreaterThanOrEqual(3);
	});

	it("fixtures carry uptime_pct and no incident, handoff or SLO fields", () => {
		for (const snap of [liveOkDev, liveBurn, liveDegraded, liveStale]) {
			const s = snap as unknown as Record<string, unknown> & LiveSnapshot;
			expect(s.incidents).toBeUndefined();
			expect(s.handoff).toBeUndefined();
			expect(s._state).toBeUndefined();
			for (const svc of s.services) {
				expect(typeof svc.uptime_pct).toBe("number");
				expect((svc as unknown as Record<string, unknown>).slo).toBeUndefined();
			}
		}
	});

	it("live-stale.json pairs with stale health when probe meta is old", async () => {
		const snap = liveStale as unknown as LiveSnapshot;
		expect(Date.parse(snap.generated_at)).toBeLessThan(
			Date.now() - 7 * 86400000,
		);
		const db = {
			prepare: (sql: string) => ({
				bind: (...args: unknown[]) => ({
					first: async () => {
						if (sql.includes("FROM meta")) {
							const job = args[0];
							if (job === "probe") {
								return {
									last_ok_at: snap.pipeline.last_ok_at,
									last_err: null,
									duration_ms: 100,
								};
							}
							return {
								last_ok_at: null,
								last_err: null,
								duration_ms: 0,
							};
						}
						return null;
					},
				}),
			}),
		} as unknown as D1Database;
		const health = await buildHealth(db);
		expect(health.stale).toBe(true);
		expect(health.ok).toBe(false);
	});
});
