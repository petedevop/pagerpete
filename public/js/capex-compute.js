// @ts-check
// Capex aggregates, filters and URL hash state.
import { formatBn, formatGw, formatMonth, plural, siteAnnounced, siteCapexBn, siteFacilityPlannedMw, siteHasTroubleFlag, siteIsTroubled, siteItOperatingMw, siteItPlannedMw, sitePlannedMw } from "./capex-model.js?v=6b82ae48dd3b";

/** @typedef {import("./capex-model.js").CapexSite} CapexSite */
/** @typedef {import("./capex-model.js").CapexMapData} CapexMapData */
/** @typedef {import("./capex-model.js").CapexFilters} CapexFilters */

/** @param {CapexMapData} data */
export function computeHeadlineTiles(data) {
	const sites = data.sites || [];
	const plannedMw = sites.reduce((a, s) => a + siteItPlannedMw(s), 0);
	const facilityMw = sites.reduce((a, s) => a + siteFacilityPlannedMw(s), 0);
	const operatingMw = sites.reduce((a, s) => a + siteItOperatingMw(s), 0);
	const capex = sites.reduce((a, s) => a + siteCapexBn(s), 0);
	const troubledCapex = sites.filter((s) => siteHasTroubleFlag(s)).reduce((a, s) => a + siteCapexBn(s), 0);
	const pctOperating = plannedMw > 0 ? (operatingMw / plannedMw) * 100 : null;
	const spend = data.construction_spend || [];
	const latest = spend[spend.length - 1];
	return {
		siteCount: sites.length,
		plannedMw,
		facilityMw,
		facilitySiteCount: sites.filter((s) => s.mw_basis === "facility").length,
		operatingMw,
		pctOperating,
		totalCapexBn: capex,
		troubledCapexBn: troubledCapex,
		flaggedCount: sites.filter((s) => siteIsTroubled(s)).length,
		latestSpendBn: latest?.usd_bn ?? null,
		latestSpendMonth: latest?.month ?? null,
	};
}

/** @param {CapexMapData} data */
export function computeFunnel(data) {
	const order = ["announced", "permitted", "construction", "operating", "paused", "cancelled"];
	const sites = data.sites || [];
	/** @type {Record<string, { count: number, mw: number, capex_bn: number }>} */
	const buckets = {};
	for (const st of order) buckets[st] = { count: 0, mw: 0, capex_bn: 0 };
	for (const s of sites) {
		const key = order.includes(s.status) ? s.status : "announced";
		buckets[key].count += 1;
		buckets[key].mw += siteItPlannedMw(s);
		buckets[key].capex_bn += siteCapexBn(s);
	}
	return order.map((status) => ({ status, ...buckets[status] }));
}

/** @param {CapexMapData} data @param {number} [n] */
export function computeTop10(data, n = 10) {
	return [...(data.sites || [])].sort((a, b) => siteCapexBn(b) - siteCapexBn(a)).slice(0, n);
}

/** @param {CapexMapData} data */
export function computeTickerExposure(data) {
	const rows = data.ticker_power || [];
	const byTicker = new Map();
	for (const s of data.sites || []) {
		for (const t of s.tickers || []) {
			if (!byTicker.has(t)) byTicker.set(t, { ticker: t, sites: 0, mw: 0 });
			const row = byTicker.get(t);
			row.sites += 1;
			row.mw += siteItPlannedMw(s);
		}
	}
	return rows.map((r) => ({
		...r,
		site_mw: byTicker.get(r.ticker)?.mw ?? 0,
		site_count: byTicker.get(r.ticker)?.sites ?? 0,
	}));
}

/** @param {CapexMapData} data */
export function computeStateLeaderboard(data) {
	/** @type {Record<string, { state: string, sites: number, mw: number, capex_bn: number }>} */
	const map = {};
	for (const s of data.sites || []) {
		const st = s.state || "??";
		if (!map[st]) map[st] = { state: st, sites: 0, mw: 0, capex_bn: 0 };
		map[st].sites += 1;
		map[st].mw += siteItPlannedMw(s);
		map[st].capex_bn += siteCapexBn(s);
	}
	return Object.values(map).sort((a, b) => b.mw - a.mw);
}

/**
 * @param {CapexMapData} data
 * @param {CapexSite[]} [filtered]
 */
export function computeFindings(data, filtered) {
	const sites = filtered ?? data.sites ?? [];
	if (sites.length < 5) {
		return {
			items: ["Not enough sites match the current filters to summarise reliably."],
			fallback: true,
		};
	}
	const items = buildFindingSentences({ ...data, sites });
	return { items: items.slice(0, 6), fallback: false };
}

/** @param {CapexMapData} data */
function buildFindingSentences(data) {
	const sites = data.sites || [];
	const spend = data.construction_spend || [];
	const gens = data.generators || [];
	/** @type {string[]} */
	const out = [];

	if (spend.length >= 2) {
		const latest = spend[spend.length - 1];
		const prevYear = spend.find((r) => r.month === `${Number(latest.month.slice(0, 4)) - 1}-${latest.month.slice(5, 7)}`);
		const yoy = prevYear && prevYear.usd_bn ? (100 * (latest.usd_bn - prevYear.usd_bn)) / prevYear.usd_bn : null;
		const flagged = sites.filter((s) => siteHasTroubleFlag(s));
		const flaggedBn = flagged.reduce((a, s) => a + siteCapexBn(s), 0);
		const yoyText = yoy != null ? `${yoy.toFixed(0)}%` : "n/a";
		out.push(
			`Construction spend is up ${yoyText} year on year (Census C30, ${formatMonth(latest.month)}), whilst ${plural(flagged.length, "flagged site", "flagged sites")} on this map ${flagged.length === 1 ? "carries" : "carry"} ${formatBn(flaggedBn)} in pause, force majeure, delay or cancel flags. That juxtaposition does not prove cause; it does show money and trouble moving on different clocks.`,
		);
	}

	const gasSites = sites.filter((s) => (s.power || []).includes("gas_onsite") || (s.power || []).includes("fuel_cell"));
	const gridOnly = sites.filter((s) => !gasSites.includes(s));
	const opPct = (/** @type {CapexSite[]} */ group) => {
		const ann = group.reduce((a, s) => a + siteItPlannedMw(s), 0);
		const op = group.reduce((a, s) => a + siteItOperatingMw(s), 0);
		return ann > 0 ? (100 * op) / ann : 0;
	};
	if (gasSites.length >= 3 && gridOnly.length >= 3) {
		out.push(`${opPct(gasSites).toFixed(0)}% of announced IT MW is already operating at on-site gas or fuel-cell sites, against ${opPct(gridOnly).toFixed(0)}% at grid-only campuses. Power choice alone does not explain every delay, but the gap is visible in the filings.`);
	}

	const ratios = sites
		.map((s) => {
			if (s.mw_basis === "facility") return null;
			const c = siteCapexBn(s);
			const m = sitePlannedMw(s);
			if (!c || !m) return null;
			return { ratio: (c * 1000) / m, id: s.id };
		})
		.filter(Boolean);
	if (ratios.length >= 5) {
		const vals = ratios.map((r) => r.ratio).sort((a, b) => a - b);
		const med = vals[Math.floor(vals.length / 2)];
		out.push(`Announced $ per IT MW clusters around $${med.toFixed(0)}m/MW on this sample (IT MW basis). The spread is wide; treat outliers as a prompt to read the footnotes, not as fair value.`);
	}

	const totalGas = gens.filter((g) => String(g.tech || "").startsWith("gas")).reduce((a, g) => a + (Number(g.mw) || 0), 0);
	const listedGas = gens.filter((g) => String(g.tech || "").startsWith("gas") && (g.tickers || []).length).reduce((a, g) => a + (Number(g.mw) || 0), 0);
	if (totalGas > 0) {
		const share = (100 * listedGas) / totalGas;
		out.push(`EIA-860M shows ${formatGw(totalGas)} of planned or under-construction gas within 50 km of a mapped campus; ${share.toFixed(0)}% of that capacity names a listed owner in our ticker map. The rest is still useful geography, not a clean trade.`);
	}

	const tp = (data.ticker_power || []).filter((r) => r.secured_mw && r.live_mw && Number(r.secured_mw) > 0);
	if (tp.length >= 3) {
		const med = tp.map((r) => Number(r.live_mw) / Number(r.secured_mw)).sort((a, b) => a - b)[Math.floor(tp.length / 2)] * 100;
		out.push(`Where companies publish secured versus live MW, the median live share is about ${med.toFixed(0)}%. Definitions differ by issuer; compare within a ticker, not across them.`);
	} else if (tp.length === 0) {
		out.push(`Few miner-host and neocloud filers in this cut publish secured, contracted and live MW in one table. Site MW on the map still shows dispersion; the secured-versus-live bars stay sparse until filings fill in.`);
	}

	const estate = data.quant_estate;
	if (estate?.reservation) {
		const be = (100 * estate.reservation.csp_1y_breakeven_util).toFixed(0);
		out.push(`On AWS list prices, a p5.48xlarge is $55.04 an hour on demand and $43.34 on a one-year no-upfront Compute Savings Plan. The plan only wins above ${be}% utilisation. The modelled research cluster is held at 70% so the backtest queue still moves.`);
	}

	return out.length ? out : ["Findings will populate as more sites clear the MW and source threshold."];
}

/**
 * @param {CapexSite[]} sites
 * @param {CapexFilters} filters
 */
export function filterSites(sites, filters = {}) {
	return sites.filter((s) => {
		if (filters.status && s.status !== filters.status) return false;
		if (filters.state && s.state !== filters.state) return false;
		if (filters.troubled && !siteIsTroubled(s)) return false;
		if (filters.ticker && !(s.tickers || []).includes(filters.ticker)) return false;
		const ann = siteAnnounced(s);
		if (filters.month && ann && ann > filters.month) return false;
		return true;
	});
}

/**
 * @param {Partial<CapexFilters>} state
 */
export function serialiseHash(state) {
	const params = new URLSearchParams();
	for (const [k, v] of Object.entries(state)) {
		if (v == null || v === "") continue;
		params.set(k, v === true ? "1" : String(v));
	}
	const s = params.toString();
	return s ? `#${s}` : "";
}

/** @param {string} [hash] */
export function parseHash(hash) {
	const raw = String(hash || "").replace(/^#/, "");
	/** @type {CapexFilters} */
	const out = {};
	if (!raw) return out;
	const params = new URLSearchParams(raw);
	for (const [k, v] of params.entries()) {
		if (k === "troubled") out.troubled = v === "1" || v === "true";
		else if (k === "month") out.month = v;
		else if (k === "status") out.status = v;
		else if (k === "state") out.state = v;
		else if (k === "ticker") out.ticker = v;
	}
	return out;
}

/** @param {CapexMapData} data */
export function globeTrimData(data) {
	return {
		schema: data.schema,
		generated_at: data.generated_at,
		as_of: data.as_of,
		sites: (data.sites || []).map((s) => ({
			id: s.id,
			name: s.name,
			state: s.state,
			lat: s.lat,
			lon: s.lon,
			status: s.status,
			mw_planned: sitePlannedMw(s),
			mw_operating: s.mw_operating,
			mw_basis: s.mw_basis,
			capex_scope: s.capex_scope,
			capex_usd_bn: siteCapexBn(s) || null,
			announced: siteAnnounced(s),
			financing: s.financing || [],
			water_stress: s.water_stress,
			power: s.power || [],
			flags: s.flags || [],
			troubled: siteIsTroubled(s),
			tickers: s.tickers || [],
			tenants: s.tenants || [],
			operator: s.operator,
		})),
		generators: data.generators || [],
		nuclear_deals: data.nuclear_deals || [],
		links: data.links || [],
		construction_spend: data.construction_spend || [],
	};
}
