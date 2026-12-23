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
	const troubledMw = sites.filter((s) => siteHasTroubleFlag(s)).reduce((a, s) => a + siteItPlannedMw(s), 0);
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
		troubledMw,
		flaggedCount: sites.filter((s) => siteIsTroubled(s)).length,
		latestSpendBn: latest?.usd_bn ?? null,
		latestSpendMonth: latest?.month ?? null,
	};
}

/** IT power split three ways: on now, still to come at live campuses, and at campuses with nothing on. */
/** @param {CapexMapData} data */
export function computeBuild(data) {
	const out = { live: 0, growing: 0, dark: 0, liveSites: 0, darkSites: 0 };
	for (const s of data.sites || []) {
		const on = siteItOperatingMw(s);
		const rest = Math.max(0, siteItPlannedMw(s) - on);
		out.live += on;
		out[on ? "growing" : "dark"] += rest;
		out[on ? "liveSites" : "darkSites"] += 1;
	}
	return out;
}

/** @param {CapexMapData} data @param {number} [n] */
export function computeTop10(data, n = 10) {
	return [...(data.sites || [])].sort((a, b) => siteCapexBn(b) - siteCapexBn(a)).slice(0, n);
}

/** Campuses, live and full build-out IT power per key, biggest first. */
/** @param {CapexSite[]} sites @param {(s: CapexSite) => string[]} keysOf */
function groupPower(sites, keysOf) {
	/** @type {Map<string, { key: string, sites: number, live: number, mw: number }>} */
	const map = new Map();
	for (const s of sites) {
		for (const key of keysOf(s)) {
			const row = map.get(key) ?? { key, sites: 0, live: 0, mw: 0 };
			row.sites += 1;
			row.live += siteItOperatingMw(s);
			row.mw += siteItPlannedMw(s);
			map.set(key, row);
		}
	}
	return [...map.values()].sort((a, b) => b.mw - a.mw);
}

/** @param {CapexMapData} data */
export const computeTickerExposure = (data) => groupPower(data.sites || [], (s) => s.tickers || []);

/** @param {CapexMapData} data */
export const computeStateLeaderboard = (data) => groupPower(data.sites || [], (s) => [s.state]);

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
	/** @type {string[]} */
	const out = [];
	const b = computeBuild(data);
	const full = b.live + b.growing + b.dark;
	if (full > 0) {
		out.push(`${formatGw(b.live)} of ${formatGw(full)} is switched on, or ${((100 * b.live) / full).toFixed(0)}%. The rest is Epoch AI's estimate of each campus once every building it tracks is running, so treat it as a forecast.`);
		if (b.darkSites) out.push(`${plural(b.darkSites, "campus has", "campuses have")} nothing live yet, and ${b.darkSites === 1 ? "it accounts" : "they account"} for ${formatGw(b.dark)} of what's still to come.`);
		const left = sites.map((s) => siteItPlannedMw(s) - siteItOperatingMw(s)).sort((x, y) => y - x);
		const five = left.slice(0, 5).reduce((a, v) => a + v, 0);
		out.push(`Five campuses hold ${((100 * five) / (full - b.live || 1)).toFixed(0)}% of the power still to be built. A slip at any one of them moves the total.`);
	}

	if (spend.length >= 2) {
		const latest = spend[spend.length - 1];
		const prevYear = spend.find((r) => r.month === `${Number(latest.month.slice(0, 4)) - 1}-${latest.month.slice(5, 7)}`);
		if (prevYear?.usd_bn) {
			const yoy = (100 * (latest.usd_bn - prevYear.usd_bn)) / prevYear.usd_bn;
			out.push(`US data centre construction ran at ${formatBn(latest.usd_bn)} a year in ${formatMonth(latest.month)}, ${yoy < 0 ? "down" : "up"} ${Math.abs(yoy).toFixed(0)}% on a year earlier (Census). That covers buildings, so the chips inside them aren't in it.`);
		}
	}

	const ids = new Set(sites.map((s) => s.id));
	const gas = (data.generators || []).filter((g) => String(g.tech || "").startsWith("gas") && g.near_site && ids.has(g.near_site));
	if (gas.length) {
		const mw = (/** @type {typeof gas} */ list) => list.reduce((a, g) => a + (Number(g.mw) || 0), 0);
		out.push(`${formatGw(mw(gas))} of new gas generation is planned within 50 km of these campuses, and ${formatGw(mw(gas.filter((g) => g.status === "construction")))} of it is under construction (EIA). Being close doesn't prove a plant was built for a data centre.`);
	}
	return out.length ? out : ["Not enough data in this cut to say anything useful."];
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
