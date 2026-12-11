import { applyD1Migrations } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { MTA_STS_HOST } from "../src/mta-sts.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";

describe("host-level redirects", () => {
	beforeAll(async () => {
		await applyD1Migrations(env.DB, [
			{ name: "0001_init.sql", queries: INIT_MIGRATION_QUERIES },
		]);
	});

	it("301s www to apex preserving path and query", async () => {
		const res = await exports.default.fetch(
			"https://www.pagerpete.com/status/?q=1",
			{ redirect: "manual" },
		);
		expect(res.status).toBe(301);
		expect(res.headers.get("location")).toBe(
			"https://pagerpete.com/status/?q=1",
		);
	});

	it("serves mta-sts policy only on the dedicated host", async () => {
		const ok = await exports.default.fetch(
			`https://${MTA_STS_HOST}/.well-known/mta-sts.txt`,
		);
		expect(ok.status).toBe(200);
		const wrongHost = await exports.default.fetch(
			"https://pagerpete.com/.well-known/mta-sts.txt",
		);
		expect(wrongHost.status).toBe(404);
	});
});
