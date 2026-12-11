import { describe, expect, it } from "vitest";
import { retentionDeleteStatements } from "../src/db/jobs-sql.ts";
import {
	RETENTION_DAILY_DAYS,
	RETENTION_HOURLY_DAYS,
	retentionCutoffs,
} from "../src/slo.ts";

describe("retention", () => {
	it("names day windows", () => {
		expect(RETENTION_HOURLY_DAYS).toBe(8);
		expect(RETENTION_DAILY_DAYS).toBe(90);
		const c = retentionCutoffs(new Date("2026-11-01T12:00:00.000Z"));
		expect(c.hourlyBefore).toBe("2026-10-24T12");
		expect(c.dailyBefore).toBe("2026-08-03");
	});

	it("prunes rollup tables, page views and lead_blocks; nothing touches incidents or gas", () => {
		const captured: string[] = [];
		const db = {
			prepare: (sql: string) => ({
				bind: () => {
					captured.push(sql);
					return {};
				},
			}),
		} as unknown as D1Database;
		retentionDeleteStatements(db, retentionCutoffs());
		expect(captured).toHaveLength(4);
		expect(captured.some((s) => s.includes("page_views"))).toBe(true);
		expect(captured.some((s) => s.includes("gas_hourly"))).toBe(false);
		expect(captured.some((s) => s.includes("lead_blocks"))).toBe(true);
		expect(captured.some((s) => s.includes("incidents"))).toBe(false);
	});
});
