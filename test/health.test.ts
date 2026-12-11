import { describe, expect, it } from "vitest";
import { buildHealth } from "../src/api/health.ts";
import { PROBE_STALE_MS } from "../src/contract.ts";

function metaDb(probeAgoMs: number, dailyAgoMs: number): D1Database {
	const now = Date.now();
	return {
		prepare(_sql: string) {
			return {
				bind(job: string) {
					return {
						async first() {
							const ago = job === "probe" ? probeAgoMs : dailyAgoMs;
							return {
								last_ok_at: new Date(now - ago).toISOString(),
								last_err: null,
								duration_ms: 1,
							};
						},
					};
				},
			};
		},
	} as unknown as D1Database;
}

describe("health", () => {
	it("marks the probe stale just past PROBE_STALE_MS, not before", async () => {
		const hour = 3600_000;
		const fresh = await buildHealth(metaDb(PROBE_STALE_MS - 30_000, hour));
		expect(fresh.stale).toBe(false);
		const stale = await buildHealth(metaDb(PROBE_STALE_MS + 30_000, hour));
		expect(stale.stale).toBe(true);
		expect(stale.ok).toBe(false);
	});

	it("does not mark daily stale before first run when probe is recent", async () => {
		const now = Date.now();
		const db = {
			prepare(_sql: string) {
				return {
					bind(job: string) {
						return {
							async first() {
								if (job === "probe") {
									return {
										last_ok_at: new Date(now - 120_000).toISOString(),
										last_err: null,
										duration_ms: 10,
									};
								}
								return {
									last_ok_at: null,
									last_err: null,
									duration_ms: 0,
								};
							},
						};
					},
				};
			},
		} as unknown as D1Database;

		const health = await buildHealth(db);
		expect(health.ok).toBe(true);
		expect(health.stale).toBe(false);
		expect(health.jobs.probe.error).toBe(false);
	});

	it("sets error true when meta last_err is present", async () => {
		const now = Date.now();
		const db = {
			prepare(_sql: string) {
				return {
					bind(job: string) {
						return {
							async first() {
								if (job === "probe") {
									return {
										last_ok_at: new Date(now - 120_000).toISOString(),
										last_err: "probe failed",
										duration_ms: 10,
									};
								}
								return {
									last_ok_at: null,
									last_err: null,
									duration_ms: 0,
								};
							},
						};
					},
				};
			},
		} as unknown as D1Database;

		const health = await buildHealth(db);
		expect(health.jobs.probe.error).toBe(true);
	});
});
