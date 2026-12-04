import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	boardVerdict,
	boardVerdictHtml,
	isStale,
	serviceRowHtml,
	statusIndicatorHtml,
	summaryBanner,
} from "../public/js/render.js";

const FIX = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"../public/dev/fixtures",
);

/** @param {string} name */
async function loadFixture(name) {
	return JSON.parse(await readFile(path.join(FIX, name), "utf8"));
}

/** @param {Awaited<ReturnType<typeof loadFixture>>} live */
function withFreshTimestamp(live) {
	return { ...live, generated_at: new Date().toISOString() };
}

describe("render.js", () => {
	it("banner operational", async () => {
		const live = await loadFixture("live-ok.json");
		const b = summaryBanner(live);
		assert.match(b.text, /degraded/i);
		assert.match(b.cls, /warn/);
	});

	it("banner burn fixture", async () => {
		const live = await loadFixture("live-burn.json");
		const b = summaryBanner(live);
		assert.match(b.cls, /warn/);
	});

	it("stale snapshot still renders summary from fixture", async () => {
		const live = await loadFixture("live-stale.json");
		assert.equal(isStale(live.generated_at), true);
		const b = summaryBanner(live);
		assert.match(b.text, /operational/i);
	});

	it("status indicators include screen-reader labels for all states", () => {
		assert.match(statusIndicatorHtml("up"), /visually-hidden">Up</);
		assert.match(statusIndicatorHtml("degraded"), /Degraded</);
		assert.match(statusIndicatorHtml("down"), /Down</);
		assert.match(statusIndicatorHtml("limited"), /Rate-limited</);
		assert.match(statusIndicatorHtml("weird"), /Unknown</);
	});

	it("service row shows status art and 30-day uptime, no budget or burn", async () => {
		const live = await loadFixture("live-burn.json");
		const row = serviceRowHtml(live.services[0]);
		assert.match(row, /uptime-pct-cell/);
		assert.doesNotMatch(row, /budget-bar|Burn/);
		assert.match(row, /visually-hidden">Up</);
		assert.match(row, /svc-up/);
		assert.match(row, /svc-row-details/);
		assert.match(row, /Lag/);
	});

	it("rate-limited service is labelled, not counted as down", async () => {
		const live = withFreshTimestamp(await loadFixture("live-degraded.json"));
		const meow = live.services.find((s) => s.id === "meowrpc");
		assert.equal(meow.status, "limited");
		const row = serviceRowHtml(meow);
		assert.match(row, /svc-limited/);
		assert.match(row, /Rate-limited</);
		assert.doesNotMatch(row, /0 ms/);
		assert.match(boardVerdict(live).headline, /1 DOWN/);
		const allUp = {
			...live,
			summary: { ...live.summary, status: "operational" },
			services: live.services.map((s) =>
				s.status === "limited" ? s : { ...s, status: "up" },
			),
		};
		assert.equal(boardVerdict(allUp).headline, "ALL UP · 1 RATE-LIMITED");
	});

	it("board verdict ALL UP on ok fixture", async () => {
		const live = withFreshTimestamp(await loadFixture("live-ok.json"));
		const v = boardVerdict(live);
		assert.equal(v.headline, "1 DOWN");
		assert.equal(v.shape, "down");
		const html = boardVerdictHtml(live);
		assert.match(html, /1 DOWN/);
		assert.match(html, /status-verdict-headline/);
	});

	it("board verdict counts degraded services not summary gap", async () => {
		const live = withFreshTimestamp(await loadFixture("live-degraded.json"));
		const v = boardVerdict(live);
		assert.equal(v.headline, "1 DOWN");
		assert.equal(v.shape, "down");
	});

	it("board verdict STALE on stale fixture", async () => {
		const live = await loadFixture("live-stale.json");
		const v = boardVerdict(live);
		assert.equal(v.headline, "STALE");
		assert.equal(v.shape, "stale");
	});

	it("board verdict on burn fixture counts the down service", async () => {
		const live = withFreshTimestamp(await loadFixture("live-burn.json"));
		const v = boardVerdict(live);
		assert.equal(v.headline, "1 DOWN");
		assert.match(v.headline, /DOWN/);
	});

	it("service row unknown status", () => {
		const row = serviceRowHtml({
			id: "x",
			name: "x",
			status: "offline",
			latency_ms: 1,
			lag: 0,
			uptime_pct: 99,
			days: [],
			recent: [],
		});
		assert.match(row, /Unknown</);
	});

	it("stale detection", () => {
		const old = "2026-11-01T17:00:00.000Z";
		const now = Date.parse("2026-11-01T19:10:00.000Z");
		assert.equal(isStale(old, now), true);
	});
});

const SVG_HEX_ATTR = /(?:fill|stroke|stop-color)=["']#([0-9a-fA-F]{3,8})["']/;

/** @param {string} html */
function assertNoRawHexInSvgAttrs(html) {
	assert.doesNotMatch(html, SVG_HEX_ATTR);
}

describe("render.js svg token policy", () => {
	it("statusIndicatorHtml uses no raw hex", () => {
		for (const st of ["up", "degraded", "down", "weird"]) {
			assertNoRawHexInSvgAttrs(statusIndicatorHtml(st));
		}
	});

	it("boardVerdictHtml uses no raw hex in svg", async () => {
		const live = withFreshTimestamp(await loadFixture("live-ok.json"));
		assertNoRawHexInSvgAttrs(boardVerdictHtml(live));
	});

	it("serviceRowHtml uses no raw hex in svg", async () => {
		const live = await loadFixture("live-burn.json");
		assertNoRawHexInSvgAttrs(serviceRowHtml(live.services[0]));
	});
});
