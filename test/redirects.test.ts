import { applyD1Migrations } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { lookupLegacyRedirect } from "../src/redirects.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";

const LEGACY: { from: string; to: string }[] = [
	{ from: "/cv", to: "/#cv" },
	{ from: "/status", to: "/" },
	{ from: "/runbook", to: "/" },
	{ from: "/postmortems", to: "/" },
];

describe("lookupLegacyRedirect", () => {
	it("returns null for POST and unknown paths", () => {
		expect(lookupLegacyRedirect("/cv", "POST")).toBeNull();
		expect(lookupLegacyRedirect("/api/live", "GET")).toBeNull();
		expect(lookupLegacyRedirect("/toys/race", "GET")).toBeNull();
	});

	it("keeps CV files reachable", () => {
		expect(lookupLegacyRedirect("/cv/Peter-Gilham-CV.pdf", "GET")).toBeNull();
		expect(lookupLegacyRedirect("/cv/cv.json", "GET")).toBeNull();
	});

	for (const { from, to } of LEGACY) {
		it(`maps ${from} (bare, slash, index.html) to ${to}`, () => {
			for (const path of [from, `${from}/`, `${from}/index.html`]) {
				expect(lookupLegacyRedirect(path, "GET")).toBe(to);
				expect(lookupLegacyRedirect(path, "HEAD")).toBe(to);
			}
		});
	}
});

describe("worker legacy redirects", () => {
	beforeAll(async () => {
		await applyD1Migrations(env.DB, [
			{ name: "0001_init.sql", queries: INIT_MIGRATION_QUERIES },
		]);
	});

	for (const { from, to } of LEGACY) {
		for (const method of ["GET", "HEAD"] as const) {
			it(`301 ${method} ${from}/ → ${to}`, async () => {
				const res = await exports.default.fetch(
					`https://pagerpete.com${from}/`,
					{ method, redirect: "manual" },
				);
				expect(res.status).toBe(301);
				expect(res.headers.get("location")).toBe(`https://pagerpete.com${to}`);
			});
		}
	}
});
