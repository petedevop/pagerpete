import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { dayKey, hourKey } from "../src/db/queries.ts";
import { runDailyJobSafe } from "../src/jobs/daily.ts";
import { loadProbeEndpoints } from "../src/upstreams.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";

beforeAll(async () => {
	await applyD1Migrations(env.DB, [
		{ name: "init", queries: INIT_MIGRATION_QUERIES },
	]);
});

describe("daily job", () => {
	it("rolls yesterday's hourly rows into one row per endpoint", async () => {
		const [busy, idle] = loadProbeEndpoints();
		const yesterday = new Date();
		yesterday.setUTCDate(yesterday.getUTCDate() - 1);
		const insert = env.DB.prepare(
			"INSERT INTO rpc_hourly (hour, endpoint_id, n, ok_n, max_lag, b0, b3) VALUES (?, ?, ?, ?, ?, ?, ?)",
		);
		const at = (h: number) => hourKey(new Date(yesterday.setUTCHours(h)));
		await env.DB.batch([
			insert.bind(at(0), busy.id, 10, 9, 1, 9, 0),
			insert.bind(at(23), busy.id, 10, 8, 4, 0, 8),
		]);
		const log = vi.spyOn(console, "log").mockImplementation(() => {});

		await runDailyJobSafe(env.DB);

		const row = (id: string) =>
			env.DB.prepare(
				"SELECT n, ok_n, p50_ms, p95_ms, max_lag FROM rpc_daily WHERE day = ? AND endpoint_id = ?",
			)
				.bind(dayKey(yesterday), id)
				.first<Record<string, number>>();
		const rolled = await row(busy.id);
		expect(rolled).toMatchObject({ n: 20, ok_n: 17, max_lag: 4 });
		expect(rolled?.p50_ms).toBeLessThan(rolled?.p95_ms ?? 0);
		expect(await row(idle.id)).toMatchObject({ n: 0, ok_n: 0, max_lag: 0 });
		log.mockRestore();
	});

	it("records the error instead of throwing when the database fails", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		const db = {
			prepare: env.DB.prepare.bind(env.DB),
			batch: () => Promise.reject(new Error("batch down")),
		} as unknown as D1Database;

		await expect(runDailyJobSafe(db)).resolves.toBeUndefined();

		expect(log).toHaveBeenCalledWith(
			expect.stringContaining('"error":"batch down"'),
		);
		log.mockRestore();
	});
});
