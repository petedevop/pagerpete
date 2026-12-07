import {
	applyD1Migrations,
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker, { isPreviewHost } from "../src/index.ts";
import { INIT_MIGRATION_QUERIES } from "./fixtures/schema.ts";

const PREVIEW = "https://1a2b3c4d-pagerpete.example.workers.dev";
const UA =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

async function fetchWorker(url: string, init: RequestInit = {}) {
	const ctx = createExecutionContext();
	const res = await worker.fetch(new Request(url, init), env, ctx);
	await waitOnExecutionContext(ctx);
	return res;
}

beforeAll(async () => {
	await applyD1Migrations(env.DB, [
		{ name: "init", queries: INIT_MIGRATION_QUERIES },
	]);
});

beforeEach(async () => {
	await env.DB.exec("DELETE FROM leads; DELETE FROM page_views;");
});

describe("preview URLs (*.workers.dev)", () => {
	it("detects preview hosts only", () => {
		expect(isPreviewHost(new URL(PREVIEW))).toBe(true);
		expect(isPreviewHost(new URL("https://pagerpete.com/"))).toBe(false);
	});

	it("refuses contact-form posts so previews never create real leads", async () => {
		const res = await fetchWorker(`${PREVIEW}/api/lead`, {
			method: "POST",
			headers: { Origin: PREVIEW, "Content-Type": "application/json" },
			body: JSON.stringify({ need: "hello there", email: "a@b.co" }),
		});
		expect(res.status).toBe(403);
		const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads").first<{
			n: number;
		}>();
		expect(n?.n).toBe(0);
	});

	it("does not count page views and asks not to be indexed", async () => {
		const res = await fetchWorker(`${PREVIEW}/`, {
			headers: { "User-Agent": UA, Accept: "text/html" },
		});
		expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
		const n = await env.DB.prepare(
			"SELECT COUNT(*) AS n FROM page_views",
		).first<{ n: number }>();
		expect(n?.n).toBe(0);
	});

	it("leaves production responses untouched", async () => {
		const res = await fetchWorker("https://pagerpete.com/", {
			headers: { "User-Agent": UA, Accept: "text/html" },
		});
		expect(res.headers.get("X-Robots-Tag")).toBeNull();
	});
});
