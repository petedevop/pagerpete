import { applyD1Migrations } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { lookupLegacyRedirect } from "../src/redirects.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";

/** Paths that 301 away; exclude live pages like /sre/ itself. */
const LEGACY: { from: string; to: string }[] = [
	{ from: "/cv", to: "/sre/#cv" },
	{ from: "/status", to: "/sre/" },
	{ from: "/runbook", to: "/sre/" },
	{ from: "/postmortems", to: "/sre/" },
	{ from: "/ai", to: "/data/" },
	{ from: "/fde", to: "/" },
	{ from: "/SRE", to: "/sre/" },
	{ from: "/training-data", to: "/data/" },
];

describe("lookupLegacyRedirect", () => {
	it("returns null for POST and unknown paths", () => {
		expect(lookupLegacyRedirect("/cv", "POST")).toBeNull();
		expect(lookupLegacyRedirect("/api/live", "GET")).toBeNull();
		expect(lookupLegacyRedirect("/toys/race", "GET")).toBeNull();
		expect(lookupLegacyRedirect("/ai/sample/x.jsonl", "GET")).toBeNull();
	});

	it("keeps CV files reachable", () => {
		expect(lookupLegacyRedirect("/cv/Peter-Gilham-CV.pdf", "GET")).toBeNull();
		expect(lookupLegacyRedirect("/cv/cv.json", "GET")).toBeNull();
	});

	it("maps /training-data/sample assets onto /ai/sample", () => {
		expect(lookupLegacyRedirect("/training-data/sample/x.jsonl", "GET")).toBe(
			"/ai/sample/x.jsonl",
		);
	});

	it("normalises bare /sre to /sre/ without looping on the live page", () => {
		expect(lookupLegacyRedirect("/sre", "GET")).toBe("/sre/");
		expect(lookupLegacyRedirect("/sre", "HEAD")).toBe("/sre/");
		expect(lookupLegacyRedirect("/sre/", "GET")).toBeNull();
		expect(lookupLegacyRedirect("/sre/index.html", "GET")).toBeNull();
	});

	it("normalises bare /data to /data/ without looping on the live page", () => {
		expect(lookupLegacyRedirect("/data", "GET")).toBe("/data/");
		expect(lookupLegacyRedirect("/data", "HEAD")).toBe("/data/");
		expect(lookupLegacyRedirect("/data/", "GET")).toBeNull();
		expect(lookupLegacyRedirect("/data/index.html", "GET")).toBeNull();
	});

	it("keeps the FDE share card reachable", () => {
		expect(lookupLegacyRedirect("/fde/og.png", "GET")).toBeNull();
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

	it("301 GET /sre → /sre/", async () => {
		const res = await exports.default.fetch("https://pagerpete.com/sre", {
			redirect: "manual",
		});
		expect(res.status).toBe(301);
		expect(res.headers.get("location")).toBe("https://pagerpete.com/sre/");
	});

	it("301 GET /data → /data/", async () => {
		const res = await exports.default.fetch("https://pagerpete.com/data", {
			redirect: "manual",
		});
		expect(res.status).toBe(301);
		expect(res.headers.get("location")).toBe("https://pagerpete.com/data/");
	});
});
