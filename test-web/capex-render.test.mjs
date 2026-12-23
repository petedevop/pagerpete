import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	changesHtml,
	computeBuild,
	computeFindings,
	computeHeadlineTiles,
	computeStateLeaderboard,
	computeTickerExposure,
	computeTop10,
	constructionChartSvg,
	contextCards,
	dollarsPerMw,
	filterSites,
	financingColor,
	formatBn,
	formatContextValue,
	formatDate,
	formatGw,
	formatMonth,
	globeTrimData,
	headlineTiles,
	heightScale,
	parseHash,
	powerColor,
	quantEstateHtml,
	serialiseHash,
	spotlightsHtml,
	statusColor,
	stressEventsHtml,
	top10Html,
	waterStressColor,
} from "../public/js/capex-render.js";

const FIX = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"fixtures/capex-map.fixture.json",
);

/** @returns {Promise<import("../public/js/capex-render.js").CapexMapData>} */
async function load() {
	return JSON.parse(await readFile(FIX, "utf8"));
}

const XSS = "<img onerror=alert(1) src=x>";

describe("capex-render fixtures", () => {
	it("fixture metadata and coverage", async () => {
		const data = await load();
		assert.equal(data.fixture, true);
		assert.equal(data.schema, 2);
		assert.ok(data.sites.length >= 25);
		const states = new Set(data.sites.map((s) => s.state));
		assert.ok(states.size >= 10);
		const statuses = new Set(data.sites.map((s) => s.status));
		assert.ok(statuses.size >= 6);
		assert.equal(data.events?.length, 3);
		assert.equal(data.changes?.length, 4);
		assert.ok(data.sites.filter((s) => (s.flags || []).length).length >= 2);
		assert.equal(data.generators?.length, 10);
		assert.equal(data.nuclear_deals?.length, 4);
		assert.equal(data.ticker_power?.length, 5);
		assert.equal(data.context?.length, 8);
		assert.equal(data.construction_spend?.length, 24);
		assert.equal(data.capex?.length, 2);
		assert.ok(data.sites.some((s) => s.id === "us-tx-abilene-stargate"));
	});

	it("colour mappers return token keys", () => {
		assert.equal(statusColor("operating"), "status-ok");
		assert.equal(financingColor("debt"), "status-warn");
		assert.equal(waterStressColor("extreme"), "status-crit");
		assert.equal(powerColor("low"), "status-ok");
	});

	it("formatters", () => {
		assert.equal(formatGw(1500), "1.5 GW");
		assert.equal(formatGw(400), "400 MW");
		assert.equal(formatBn(2.35), "$2.4B");
		assert.equal(formatContextValue(105.19, "$bn"), "$105.2B");
		assert.equal(formatContextValue(1, "event"), "1 event");
		assert.equal(formatContextValue(2, "sites"), "2 sites");
		assert.match(formatDate("2026-01-05"), /2026-01-05/);
		assert.match(formatMonth("2025-03"), /Mar/);
		assert.equal(dollarsPerMw(2, 200), 1e7);
	});

	it("computeHeadlineTiles aggregates", async () => {
		const data = await load();
		const t = computeHeadlineTiles(data);
		assert.equal(t.siteCount, data.sites.length);
		const itSites = data.sites.filter((s) => s.mw_basis !== "facility");
		if (itSites.length) assert.ok(t.plannedMw > 0);
		assert.ok(t.totalCapexBn > 0);
		assert.ok(t.flaggedCount >= 2);
	});

	it("computeBuild splits the full build-out without losing any", async () => {
		const data = await load();
		const b = computeBuild(data);
		const t = computeHeadlineTiles(data);
		assert.ok(Math.abs(b.live - t.operatingMw) < 1);
		assert.ok(b.live + b.growing + b.dark >= t.plannedMw - 1);
		assert.equal(b.liveSites + b.darkSites, data.sites.length);
	});

	it("gas finding counts only plants near a mapped campus", () => {
		const site = { state: "TX", status: "operating", mw_planned: 100 };
		const sites = [1, 2, 3, 4, 5].map((i) => ({ ...site, id: `s${i}` }));
		const gas = { tech: "gas_ct", mw: 200, status: "construction" };
		const { items } = computeFindings({
			sites,
			generators: [
				{ ...gas, near_site: "s1" },
				{ ...gas, near_site: null },
			],
		});
		const text = items.join(" ");
		assert.match(text, /200 MW of new gas/);
		assert.doesNotMatch(text, /400 MW of new gas/);
	});

	it("computeTop10 orders by capex", async () => {
		const data = await load();
		const top = computeTop10(data, 3);
		assert.equal(top.length, 3);
		const { siteCapexBn } = await import("../public/js/capex-render.js");
		assert.ok(siteCapexBn(top[0]) >= siteCapexBn(top[1]));
	});

	it("computeTickerExposure sums live and full build per ticker", async () => {
		const data = await load();
		const rows = computeTickerExposure(data);
		const orcl = rows.find((r) => r.key === "ORCL");
		const want = data.sites.filter((s) => (s.tickers || []).includes("ORCL"));
		assert.equal(orcl?.sites, want.length);
		assert.ok(rows.every((r) => r.live <= r.mw + 1));
	});

	it("computeStateLeaderboard sorts by MW", async () => {
		const data = await load();
		const rows = computeStateLeaderboard(data);
		assert.ok(rows[0].mw >= rows[1].mw);
	});

	it("computeFindings falls back when n&lt;5", async () => {
		const data = await load();
		const tiny = filterSites(data.sites, { state: "NM" });
		const f = computeFindings(data, tiny);
		if (tiny.length < 5) {
			assert.equal(f.fallback, true);
		} else {
			assert.equal(f.fallback, false);
		}
	});

	it("filterSites and hash round-trip", async () => {
		const data = await load();
		const f = { status: "construction", ticker: "ORCL", troubled: true };
		const filtered = filterSites(data.sites, f);
		for (const s of filtered) {
			assert.equal(s.status, "construction");
			assert.ok(s.troubled || s.flagged);
			assert.ok((s.tickers || []).includes("ORCL"));
		}
		const hash = serialiseHash(f);
		assert.deepEqual(parseHash(hash), f);
	});

	it("globeTrimData compacts payload", async () => {
		const data = await load();
		const trimmed = globeTrimData(data);
		assert.equal(trimmed.sites.length, data.sites.length);
		assert.ok(JSON.stringify(trimmed).length < JSON.stringify(data).length);
		assert.ok(!("notes" in trimmed.sites[0]));
	});

	it("heightScale scales positive values", () => {
		const scale = heightScale([10, 100], 100);
		assert.equal(scale(100), 100);
		assert.ok(scale(10) < scale(100));
	});
});

describe("capex-render HTML", () => {
	it("escapes untrusted strings", async () => {
		const data = await load();
		const evil = {
			...data,
			sites: [
				{
					...data.sites[0],
					id: "xss",
					name: XSS,
					state: XSS,
				},
			],
		};
		const html = top10Html(evil);
		assert.doesNotMatch(html, /<img\b[^>]*\bonerror/i);
		assert.match(html, /&lt;img/);
	});

	it("renders core sections", async () => {
		const data = await load();
		assert.match(headlineTiles(data), /capex-tiles/);
		assert.match(contextCards(data, "money"), /data-group="money"/);
		assert.match(constructionChartSvg(data), /<svg/);
		assert.match(stressEventsHtml(data), /Fixture lender|fixture pause/i);
		assert.match(changesHtml(data), /status/);
		assert.match(spotlightsHtml(data), /Oracle/);
	});

	it("renders modelled desk lens when present", async () => {
		const data = await load();
		if (!data.quant_estate) {
			assert.match(quantEstateHtml(data), /No modelled desk overlay/);
			return;
		}
		const html = quantEstateHtml(data);
		assert.match(html, /Chargeback/);
		assert.match(html, /backtest-hour/);
		assert.doesNotMatch(html, /<img\b[^>]*\bonerror/i);
	});
});
