import { applyD1Migrations } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as queries from "../src/db/queries.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";

describe("fetch error handling", () => {
	beforeAll(async () => {
		await applyD1Migrations(env.DB, [
			{ name: "0001_init.sql", queries: INIT_MIGRATION_QUERIES },
		]);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("returns JSON 500 with security headers when D1 throws on /api/health", async () => {
		vi.spyOn(queries, "getMeta").mockRejectedValue(
			new TypeError("stub db failure"),
		);
		const res = await exports.default.fetch("https://example.com/api/health");
		expect(res.status).toBe(500);
		expect(res.headers.get("cache-control")).toBe("no-store");
		expect(res.headers.get("strict-transport-security")).toContain(
			"max-age=63072000",
		);
		expect(res.headers.get("cross-origin-opener-policy")).toBe("same-origin");
		expect(res.headers.get("permissions-policy")).toContain("camera=()");
		const text = await res.text();
		expect(text).not.toContain("stub db failure");
		expect(text).not.toContain("message");
		const body = JSON.parse(text) as { error: string };
		expect(body.error).toBe("internal");
	});
});
