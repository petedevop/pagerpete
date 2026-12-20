// @ts-check
import { escapeHtml } from "./escape.js?v=83de26f862d2";

/** @param {string} tableHtml @param {string} label */
function tableScrollWrap(tableHtml, label) {
	return `<div class="capex-table-scroll" tabindex="0" role="region" aria-label="${escapeHtml(label)}">\n${tableHtml}\n</div>`;
}

/**
 * @typedef {object} CapexSiteFlag
 * @property {string} date
 * @property {string} kind
 * @property {string} text
 * @property {string} [url]
 * @property {string} [confidence]
 */

/**
 * @typedef {object} CapexSite
 * @property {string} id
 * @property {string} name
 * @property {string} state
 * @property {number} lat
 * @property {number} lon
 * @property {string} status
 * @property {number} [mw_planned]
 * @property {number|null} [mw_operating]
 * @property {string|null} [mw_basis]
 * @property {string} [capex_scope]
 * @property {number|null} [capex_usd_bn]
 * @property {number} [mw]
 * @property {number} [capex_bn]
 * @property {string[]} [financing]
 * @property {string} [water_stress]
 * @property {string[]} [power]
 * @property {string[]} [tickers]
 * @property {string[]} [tenants]
 * @property {string} [operator]
 * @property {string|null} [announced]
 * @property {string|null} [first_power]
 * @property {CapexSiteFlag[]} [flags]
 * @property {string[]} [sources]
 * @property {boolean} [flagged]
 * @property {boolean} [troubled]
 * @property {string} [online_month]
 */

const TROUBLE_KINDS = new Set(["pause", "force_majeure", "delay", "cancel"]);

/** @param {CapexSite} s */
export function sitePlannedMw(s) {
	const v = s.mw_planned ?? s.mw;
	return v == null ? 0 : Number(v) || 0;
}

/** @param {CapexSite} s */
export function siteOperatingMw(s) {
	const v = s.mw_operating;
	return v == null ? 0 : Number(v) || 0;
}

/** IT-basis MW for national totals (excludes facility-basis campuses). */
/** @param {CapexSite} s */
export function siteItPlannedMw(s) {
	if (s.mw_basis === "facility") return 0;
	return sitePlannedMw(s);
}

/** @param {CapexSite} s */
export function siteFacilityPlannedMw(s) {
	if (s.mw_basis !== "facility") return 0;
	return sitePlannedMw(s);
}

/** @param {CapexSite} s */
export function siteItOperatingMw(s) {
	if (s.mw_basis === "facility") return 0;
	return siteOperatingMw(s);
}

/** @param {CapexSite} s */
export function siteCapexBn(s) {
	const v = s.capex_usd_bn ?? s.capex_bn;
	return v == null ? 0 : Number(v) || 0;
}

/** @param {CapexSite} s */
export function siteAnnounced(s) {
	return s.announced ?? s.online_month ?? null;
}

/** @param {CapexSite} s */
export function siteIsTroubled(s) {
	if (s.troubled || s.flagged) return true;
	if (s.status === "paused" || s.status === "cancelled") return true;
	return (s.flags || []).some((f) => TROUBLE_KINDS.has(f.kind));
}

/** Headline $bn at flagged sites (pause / force_majeure / cancel only; matches A summary). */
/** @param {CapexSite} s */
export function siteHasTroubleFlag(s) {
	return (s.flags || []).some((f) => TROUBLE_KINDS.has(f.kind));
}

/**
 * @typedef {object} CapexContextCard
 * @property {string} id
 * @property {"money"|"grid"|"market"} group
 * @property {string} label
 * @property {number|string} value
 * @property {string} unit
 * @property {string} date
 * @property {string} url
 * @property {string} confidence
 * @property {string} [title]
 * @property {string} [metric]
 * @property {string} [body]
 */

/**
 * @typedef {object} CapexEvent
 * @property {string} date
 * @property {string} kind
 * @property {string|null} state
 * @property {string[]} tickers
 * @property {string} text
 * @property {string} [url]
 * @property {string} confidence
 */

/**
 * @typedef {object} CapexChange
 * @property {string} site
 * @property {string} field
 * @property {string|null} from
 * @property {string} to
 * @property {*} [prev]
 * @property {*} [next]
 * @property {string} [as_of_date]
 * @property {string} [known_at]
 * @property {string|null} [source_url]
 * @property {string} [date]
 */

/**
 * @typedef {object} CapexGenerator
 * @property {string} id
 * @property {string} name
 * @property {string} state
 * @property {number} lat
 * @property {number} lon
 * @property {string} tech
 * @property {number} mw
 * @property {string} status
 * @property {string|null} near_site
 * @property {string} owner
 * @property {string[]} tickers
 */

/**
 * @typedef {object} CapexNuclearDeal
 * @property {string} id
 * @property {string} name
 * @property {number} mw
 * @property {string} state
 * @property {number} lat
 * @property {number} lon
 * @property {string} buyer
 * @property {string[]} tickers
 * @property {string} kind
 * @property {string} target
 * @property {string} url
 */

/**
 * @typedef {object} TickerPowerRow
 * @property {string} ticker
 * @property {string} role
 * @property {number} secured_mw
 * @property {number} contracted_mw
 * @property {number} live_mw
 * @property {string} as_of
 * @property {string} url
 * @property {string} confidence
 */

/**
 * @typedef {object} CapexSpotlight
 * @property {string} id
 * @property {string} site_id
 * @property {string} headline
 * @property {string} blurb
 */

/**
 * @typedef {object} CapexLink
 * @property {string} from
 * @property {string} to
 * @property {string} [label]
 */

/**
 * @typedef {object} CapexMapData
 * @property {boolean} [fixture]
 * @property {number} schema
 * @property {string} [generated_at]
 * @property {CapexSite[]} sites
 * @property {CapexEvent[]} [events]
 * @property {CapexChange[]} [changes]
 * @property {CapexGenerator[]} [generators]
 * @property {CapexNuclearDeal[]} [nuclear_deals]
 * @property {TickerPowerRow[]} [ticker_power]
 * @property {CapexContextCard[]} [context]
 * @property {{ month: string, usd_bn: number }[]} [construction_spend]
 * @property {{ ticker: string, period_end: string, filed: string, known_at?: string, usd_bn: number }[]} [capex]
 * @property {QuantEstate} [quant_estate]
 * @property {{ id: string, name: string, url: string, licence: string, retrieved: string }[]} [sources]
 * @property {string} [as_of]
 * @property {CapexLink[]} [links]
 * @property {CapexSpotlight[]} [spotlights]
 * @property {{ summary?: string, bullets?: string[] }} [methodology]
 * @property {{ label: string, href: string, kind?: string }[]} [downloads]
 * @property {string[]} [findings_seed]
 */

/**
 * @typedef {object} QuantEstate
 * @property {string} label
 * @property {string} [note]
 * @property {{ monthly_usd: number }} totals
 * @property {{ it_mw_operating: number, operating_share: number|null, research_kw_modelled: number, median_usd_m_per_it_mw: number|null }} supply
 * @property {{ compute_usd: number, cost_per_backtest_hour_usd: number, cost_per_gpu_hour_usd: number, ondemand_same_hours_usd: number, l3_pull_usd_once: number }} research
 * @property {{ total_usd: number, usd_per_million_messages: number, colo_usd: number, sip_usd: number }} production
 * @property {{ csp_1y_breakeven_util: number, csp_3y_breakeven_util: number, queue_wait_factor_70: number, queue_wait_factor_85: number, csp_1y_wins_at_target_util: boolean }} reservation
 * @property {{ id: string, name: string, book: string, chargeback_usd: number, research_usd: number, production_usd: number, illustrative_sharpe: number, sharpe_per_10k_usd: number }[]} pods
 * @property {{ tier: string, schema: string, use: string, usd_month: number }[]} storage_tiers
 * @property {{ item: string, usd: number, unit: string, url: string }[]} benchmarks
 */

/** @param {string} status */
export function statusColor(status) {
	const s = String(status || "").toLowerCase();
	if (s === "operating" || s === "permitted") return "status-ok";
	if (s === "construction") return "status-warn";
	if (s === "paused" || s === "cancelled") return "status-crit";
	if (s === "announced" || s === "rumored") return "accent";
	return "text-muted";
}

/** @param {string} financing */
export function financingColor(financing) {
	const f = String(financing || "").toLowerCase();
	if (f.includes("balance")) return "status-ok";
	if (f.includes("project") || f.includes("debt")) return "status-warn";
	if (f.includes("private") || f.includes("lease")) return "accent";
	return "text-muted";
}

/** @param {string} band */
export function waterStressColor(band) {
	const b = String(band || "").toLowerCase();
	if (b === "low") return "status-ok";
	if (b === "medium") return "status-warn";
	if (b === "high" || b === "extreme") return "status-crit";
	return "text-muted";
}

/** @param {string} risk */
export function powerColor(risk) {
	const r = String(risk || "").toLowerCase();
	if (r === "low") return "status-ok";
	if (r === "medium") return "status-warn";
	if (r === "high" || r === "critical") return "status-crit";
	return "text-muted";
}

/** @param {string} iso */
export function formatDate(iso) {
	if (!iso) return "—";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return escapeHtml(String(iso));
	return d.toISOString().slice(0, 10);
}

/** @param {string} ym `YYYY-MM` */
export function formatMonth(ym) {
	if (!ym) return "—";
	const [y, m] = String(ym).split("-");
	if (!y || !m) return escapeHtml(String(ym));
	const d = new Date(Number(y), Number(m) - 1, 1);
	if (Number.isNaN(d.getTime())) return escapeHtml(String(ym));
	return d.toLocaleString("en-US", { month: "short", year: "numeric" });
}

/** @param {number} mw */
export function formatGw(mw) {
	const n = Number(mw);
	if (!Number.isFinite(n)) return "—";
	if (n >= 1000) return `${(n / 1000).toFixed(1)} GW`;
	return `${Math.round(n)} MW`;
}

/** @param {number} bn */
export function formatBn(bn) {
	const n = Number(bn);
	if (!Number.isFinite(n)) return "—";
	return `$${n.toFixed(1)}B`;
}

/**
 * Format a context card value + unit for display ($ before the number, tidy plurals).
 * @param {number|string|null|undefined} value
 * @param {string|null|undefined} unit
 */
export function formatContextValue(value, unit) {
	if (value == null || value === "") return "";
	const u = String(unit || "").trim();
	const n = typeof value === "number" ? value : Number(value);
	const numOk = Number.isFinite(n);
	if (u === "$bn" || u === "$B") {
		return numOk ? formatBn(n) : String(value);
	}
	if (u === "GW" && numOk) return `${n} GW`;
	if (u === "MW" && numOk) return formatGw(n);
	if (u === "sites" && numOk) return `${n} ${n === 1 ? "site" : "sites"}`;
	if (u === "event" || u === "events") {
		return numOk ? `${n} ${n === 1 ? "event" : "events"}` : String(value);
	}
	if (u === "flag" || u === "flags") {
		return numOk ? `${n} ${n === 1 ? "flag" : "flags"}` : String(value);
	}
	if (!u) return String(value);
	return numOk ? `${n} ${u}` : `${value} ${u}`.trim();
}

/** @param {number} n @param {string} one @param {string} many */
function plural(n, one, many) {
	return `${n} ${n === 1 ? one : many}`;
}

/**
 * @param {number} capexBn
 * @param {number} mw
 */
export function dollarsPerMw(capexBn, mw) {
	const c = Number(capexBn);
	const m = Number(mw);
	if (!Number.isFinite(c) || !Number.isFinite(m) || m <= 0) return null;
	return (c * 1e9) / m;
}

/**
 * @param {number[]} values
 * @param {number} [maxPx]
 */
export function heightScale(values, maxPx = 120) {
	const nums = values.map((v) => Number(v)).filter((v) => Number.isFinite(v) && v > 0);
	const max = nums.length ? Math.max(...nums) : 1;
	return (value) => {
		const n = Number(value);
		if (!Number.isFinite(n) || n <= 0) return 2;
		return Math.max(2, Math.round((n / max) * maxPx));
	};
}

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

/** @typedef {{ month?: string, status?: string, state?: string, troubled?: boolean, ticker?: string }} CapexFilters */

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

/** @param {CapexMapData} data */
export function headlineTiles(data) {
	const t = computeHeadlineTiles(data);
	const pct = t.pctOperating != null && Number.isFinite(t.pctOperating) ? `${t.pctOperating.toFixed(0)}% operating` : "—";
	const facilityNote = t.facilityMw > 0 ? ` + ${formatGw(t.facilityMw)} facility (${t.facilitySiteCount} campuses)` : "";
	const cells = [
		{ k: "$bn announced", v: formatBn(t.totalCapexBn), cls: "capex-tile--lead" },
		{ k: "GW announced (IT)", v: `${formatGw(t.plannedMw)}${facilityNote}` },
		{ k: "IT MW operating share", v: pct, hash: "#status=operating" },
		{ k: "$bn at troubled sites", v: formatBn(t.troubledCapexBn), hash: "#troubled=1" },
	];
	return `<div class="capex-tiles" aria-label="Headline metrics">
${cells
	.map(
		(c) => `  <div class="capex-tile${c.cls ? ` ${escapeHtml(c.cls)}` : ""}">
    <span class="capex-tile-k">${escapeHtml(c.k)}</span>
    <span class="capex-tile-v">${escapeHtml(c.v)}</span>${c.hash ? `\n    <a class="capex-tile-link" href="${escapeHtml(c.hash)}">View on map</a>` : ""}
  </div>`,
	)
	.join("\n")}
</div>`;
}

/** @param {CapexContextCard} c */
function contextSourceHref(c) {
	const url = c.url || "#";
	if (c.confidence === "social") {
		const m = url.match(/x\.com\/([^/?#]+)/i);
		if (m) return `https://x.com/${m[1]}`;
	}
	return url;
}

/** @param {CapexMapData} data @param {"money"|"grid"|"market"} group */
export function contextCards(data, group) {
	const cards = (data.context || []).filter((c) => c.group === group);
	if (!cards.length) return `<p class="capex-empty">No ${escapeHtml(group)} context in this dataset.</p>`;
	return `<div class="capex-context-grid" data-group="${escapeHtml(group)}">
${cards
	.map((c) => {
		const label = c.label || c.title || c.id;
		const val = c.value != null ? formatContextValue(c.value, c.unit) : c.metric || "";
		const conf = c.confidence === "social" ? "unverified social" : escapeHtml(c.confidence || "");
		const body = c.body ? `<p class="capex-context-note">${escapeHtml(c.body)}</p>` : "";
		return `  <article class="capex-context-card">
    <h3 class="capex-context-title">${escapeHtml(label)}</h3>
    <p class="capex-context-metric">${escapeHtml(val)}</p>
    ${body}
    <p class="capex-context-body"><a href="${escapeHtml(contextSourceHref(c))}">Source</a> · ${escapeHtml(formatDate(c.date))} · ${conf}</p>
  </article>`;
	})
	.join("\n")}
</div>`;
}

/** @param {CapexMapData} data */
export function funnelHtml(data) {
	const rows = computeFunnel(data);
	const scale = heightScale(rows.map((r) => r.mw));
	const visual = rows
		.map((r) => {
			const h = scale(r.mw);
			const col = statusColor(r.status);
			const y = 120 - h;
			const filter = r.status === "paused" || r.status === "cancelled" ? "#troubled=1" : `#status=${encodeURIComponent(r.status)}`;
			return `  <div class="capex-funnel-row">
    <button type="button" class="capex-funnel-label capex-tone-${escapeHtml(col)}" data-capex-map-hash="${escapeHtml(filter)}">${escapeHtml(r.status)}</button>
    <svg class="capex-funnel-bar-svg" width="24" height="120" aria-hidden="true" focusable="false"><rect class="capex-funnel-bar capex-tone-${escapeHtml(col)}" x="0" y="${y}" width="24" height="${h}" rx="2"/></svg>
    <span class="capex-funnel-meta">${escapeHtml(String(r.count))} · ${escapeHtml(formatGw(r.mw))}</span>
  </div>`;
		})
		.join("\n");
	const srTable = `<table class="visually-hidden">
  <caption>Campus count and IT MW by build status</caption>
  <thead><tr><th scope="col">Status</th><th scope="col">Sites</th><th scope="col">IT MW</th></tr></thead>
  <tbody>
${rows.map((r) => `    <tr><th scope="row">${escapeHtml(r.status)}</th><td>${escapeHtml(String(r.count))}</td><td>${escapeHtml(formatGw(r.mw))}</td></tr>`).join("\n")}
  </tbody>
</table>`;
	return `<div class="capex-funnel" role="group" aria-label="Build status funnel">
${visual}
${srTable}
</div>`;
}

/** @param {string} [scope] */
function scopeBadge(scope) {
	if (!scope) return "";
	const labels = {
		powered_shell: "powered shell",
		turnkey_facility: "turnkey facility",
		full_stack_it: "full-stack IT",
	};
	return `<span class="capex-chip capex-scope-${escapeHtml(scope)}">${escapeHtml(labels[scope] || scope)}</span>`;
}

/** @param {CapexMapData} data */
export function top10Html(data) {
	const rows = computeTop10(data);
	const table = `<table class="capex-table" data-capex-sortable>
  <caption class="visually-hidden">Top campuses by capex</caption>
  <thead><tr><th scope="col" data-sort="name">Campus</th><th scope="col" data-sort="state">State</th><th scope="col" data-sort="mw">MW</th><th scope="col" data-sort="capex_bn">Capex</th><th scope="col">Scope</th><th scope="col">Map</th></tr></thead>
  <tbody>
${rows
	.map((s) => {
		const mw = s.mw_basis === "facility" ? sitePlannedMw(s) : siteItPlannedMw(s) || sitePlannedMw(s);
		const cbn = siteCapexBn(s);
		const facility = s.mw_basis === "facility";
		const dpm = facility ? null : dollarsPerMw(cbn, mw);
		const hint = dpm != null ? `$${Math.round(dpm / 1e6)}M/IT MW` : "";
		const basis = facility ? `<span class="capex-micro"> facility MW</span>` : "";
		return `    <tr data-site-id="${escapeHtml(s.id)}" data-name="${escapeHtml(s.name)}" data-state="${escapeHtml(s.state)}" data-mw="${mw}" data-capex_bn="${cbn}">
      <td>${escapeHtml(s.name)}${hint ? `<span class="capex-micro"> ${escapeHtml(hint)}</span>` : ""}</td>
      <td>${escapeHtml(s.state)}</td>
      <td>${escapeHtml(formatGw(mw))}${basis}</td>
      <td>${escapeHtml(formatBn(cbn))}</td>
      <td>${scopeBadge(s.capex_scope)}</td>
      <td><button type="button" class="capex-globe-btn" data-capex-globe-site="${escapeHtml(s.id)}">Show on map</button></td>
    </tr>`;
	})
	.join("\n")}
  </tbody>
</table>`;
	return tableScrollWrap(table, "Top ten campuses by announced capex");
}

/** @param {CapexMapData} data */
export function securedBarsHtml(data) {
	const all = computeTickerExposure(data);
	const rows = all.filter((r) => (Number(r.secured_mw) || 0) + (Number(r.contracted_mw) || 0) + (Number(r.live_mw) || 0) > 0);
	const undisclosed = all.filter((r) => !rows.includes(r));
	if (!rows.length && !undisclosed.length) {
		return `<p class="capex-empty">No secured / contracted / live MW figures published for the tickers in this cut.</p>`;
	}
	if (!rows.length) {
		return `<p class="capex-empty">No issuer published secured, contracted and live MW in one table for this cut.</p>`;
	}
	const scale = heightScale(rows.flatMap((r) => [Number(r.secured_mw) || 0, Number(r.contracted_mw) || 0, Number(r.live_mw) || 0]));
	const body = rows
		.map((r) => {
			const a = scale(r.secured_mw);
			const b = scale(r.contracted_mw);
			const c = scale(r.live_mw);
			const bar = (/** @type {number} */ ht, /** @type {string} */ cls) => {
				const y = 80 - ht;
				return `<svg class="capex-secured-bar-svg" width="12" height="80" aria-hidden="true"><rect class="capex-bar ${cls}" x="0" y="${y}" width="12" height="${ht}" rx="1"/></svg>`;
			};
			return `  <div class="capex-secured-row">
    <span class="capex-secured-ticker">${escapeHtml(r.ticker)}</span>
    <span class="capex-secured-bars">${bar(a, "secured")}${bar(b, "pipeline")}${bar(c, "live")}</span>
    <span class="capex-secured-meta">${escapeHtml(formatGw(r.secured_mw))} / ${escapeHtml(formatGw(r.contracted_mw))} / ${escapeHtml(formatGw(r.live_mw))}</span>
  </div>`;
		})
		.join("\n");
	const srList = `<ul class="visually-hidden">${rows.map((r) => `<li>${escapeHtml(r.ticker)}: secured ${escapeHtml(formatGw(r.secured_mw))}, contracted ${escapeHtml(formatGw(r.contracted_mw))}, live ${escapeHtml(formatGw(r.live_mw))}</li>`).join("")}</ul>`;
	return `<div class="capex-secured" role="group" aria-label="Secured, contracted and live MW by ticker">
${body}
${srList}
</div>${undisclosed.length ? `<p class="capex-micro">Undisclosed in filings (map MW only): ${escapeHtml(undisclosed.map((r) => r.ticker).join(", "))}</p>` : ""}`;
}

/** @param {CapexMapData} data */
export function tickerExposureHtml(data) {
	return securedBarsHtml(data);
}

/** @param {CapexMapData} data */
export function stateLeaderboardHtml(data) {
	const rows = computeStateLeaderboard(data).slice(0, 10);
	return `<ol class="capex-leaderboard">
${rows.map((r) => `  <li><span class="capex-leaderboard-st">${escapeHtml(r.state)}</span> <span class="capex-leaderboard-mw">${escapeHtml(formatGw(r.mw))}</span> <span class="capex-leaderboard-meta">${escapeHtml(plural(r.sites, "site", "sites"))} · ${escapeHtml(formatBn(r.capex_bn))}</span></li>`).join("\n")}
</ol>`;
}

/** @param {CapexMapData} data */
export function sitesIndexHtml(data) {
	const sites = [...(data.sites || [])].sort((a, b) => siteCapexBn(b) - siteCapexBn(a));
	if (!sites.length) return `<p class="capex-empty">No campuses in this cut.</p>`;
	const table = `<table class="capex-table capex-sites-index">
  <caption>All ${sites.length} mapped US AI data centre campuses</caption>
  <thead><tr><th scope="col">Campus</th><th scope="col">State</th><th scope="col">Status</th><th scope="col">MW</th><th scope="col">Capex</th><th scope="col">Tickers</th><th scope="col">Water stress</th></tr></thead>
  <tbody>
${sites
	.map((s) => {
		const mw = s.mw_basis === "facility" ? sitePlannedMw(s) : siteItPlannedMw(s) || sitePlannedMw(s);
		const cbn = siteCapexBn(s);
		const tickers = (s.tickers || []).join(", ") || "—";
		const stress = s.water_stress ? String(s.water_stress).replace("_", " ") : "—";
		return `    <tr>
      <td>${escapeHtml(s.name)}</td>
      <td>${escapeHtml(s.state)}</td>
      <td>${escapeHtml(s.status)}</td>
      <td>${escapeHtml(formatGw(mw))}${s.mw_basis === "facility" ? " facility" : ""}</td>
      <td>${cbn ? escapeHtml(formatBn(cbn)) : "—"}</td>
      <td>${escapeHtml(tickers)}</td>
      <td>${escapeHtml(stress)}</td>
    </tr>`;
	})
	.join("\n")}
  </tbody>
</table>`;
	return tableScrollWrap(table, "All mapped campuses");
}

/** @param {string} ticker @param {CapexMapData} data */
function tickerSiteStats(ticker, data) {
	const sites = (data.sites || []).filter((s) => (s.tickers || []).includes(ticker));
	const mwA = sites.reduce((a, s) => a + siteItPlannedMw(s), 0);
	const mwO = sites.reduce((a, s) => a + siteItOperatingMw(s), 0);
	const capex = sites.reduce((a, s) => a + siteCapexBn(s), 0);
	const pct = mwA > 0 ? ((100 * mwO) / mwA).toFixed(0) : "—";
	return { sites, mwA, mwO, capex, pct, lead: sites.sort((a, b) => siteCapexBn(b) - siteCapexBn(a))[0] };
}

/** @param {CapexMapData} data */
export function spotlightsHtml(data) {
	const orcl = tickerSiteStats("ORCL", data);
	const crwv = tickerSiteStats("CRWV", data);
	const goog = tickerSiteStats("GOOGL", data);
	const minerTickers = ["IREN", "APLD", "WULF"];
	const minerSites = (data.sites || []).filter((s) => (s.tickers || []).some((t) => minerTickers.includes(t)));
	const minerMwA = minerSites.reduce((a, s) => a + sitePlannedMw(s), 0);
	const minerMwO = minerSites.reduce((a, s) => a + siteOperatingMw(s), 0);

	const cards = [
		{
			title: "Oracle",
			ticker: "ORCL",
			show: orcl.sites.length > 0,
			copy: (() => {
				const jupiter = orcl.sites.find((s) => s.id.includes("jupiter"));
				const jBn = jupiter ? formatBn(siteCapexBn(jupiter)) : "a stated $ figure";
				return `Oracle links to ${plural(orcl.sites.length, "mapped campus", "mapped campuses")} with ${formatGw(orcl.mwA)} announced and ${formatGw(orcl.mwO)} operating (${orcl.pct}% of announced IT MW). Project Jupiter (NM) still shows ${jBn} announced, with a September 2026 force majeure notice on the record alongside a later press interview saying the schedule holds.`;
			})(),
			lead: orcl.lead,
		},
		{
			title: "CoreWeave & Neoclouds",
			ticker: "CRWV",
			show: crwv.sites.length > 0,
			copy: `CoreWeave appears on ${plural(crwv.sites.length, "site", "sites")} here, ${formatGw(crwv.mwA)} announced and ${formatGw(crwv.mwO)} operating (${crwv.pct}% operating). Neocloud equity stories run ahead of filed MW; this map keeps to what Epoch and EIA tie to coordinates.`,
			lead: crwv.lead,
		},
		{
			title: "Miner-Hosts",
			ticker: "IREN",
			show: minerSites.length > 0,
			copy: `Miner-host names on the map (IREN, APLD, WULF and others) sum to ${formatGw(minerMwA)} announced IT MW and ${formatGw(minerMwO)} operating. Where SEC filings state secured capacity, the secured-versus-live bars above show how much is still on paper.`,
			lead: minerSites.sort((a, b) => sitePlannedMw(b) - sitePlannedMw(a))[0],
		},
		{
			title: "Google (Hyperscaler)",
			ticker: "GOOGL",
			show: goog.sites.length > 0,
			copy: `Alphabet has the widest footprint in this cut: ${plural(goog.sites.length, "site", "sites")}, ${formatGw(goog.mwA)} announced, ${formatGw(goog.mwO)} operating (${goog.pct}% operating), ${formatBn(goog.capex)} on campuses with a stated $ figure. Ohio and Oklahoma clusters dominate the state leaderboard.`,
			lead: goog.lead,
		},
	];

	return `<div class="capex-spotlights">
${cards
	.filter((c) => c.show)
	.map((c) => {
		const lead = c.lead;
		return `  <article class="capex-spotlight">
    <h3>${escapeHtml(c.title)}</h3>
    <p>${escapeHtml(c.copy)}</p>
    ${lead ? `<p class="capex-micro">${escapeHtml(lead.name)} · ${escapeHtml(lead.state)} · ${escapeHtml(lead.status)}</p>` : ""}
    <button type="button" class="capex-link-btn" data-capex-ticker="${escapeHtml(c.ticker)}">Show on map</button>
  </article>`;
	})
	.join("\n")}
</div>`;
}

/** @param {CapexMapData} data */
export function stressFlagsHtml(data) {
	/** @type {Array<{ date: string, kind: string, text: string, url: string, confidence: string, site: CapexSite }>} */
	const events = (data.events || []).map((e) => ({
		date: e.date,
		kind: e.kind,
		text: e.text,
		url: e.url,
		confidence: e.confidence,
		site: /** @type {CapexSite} */ ({
			name: e.state ? `State: ${e.state}` : "Map event",
			state: e.state || "",
		}),
	}));
	const sites = (data.sites || []).filter((s) => siteIsTroubled(s));
	/** @type {Array<{ date: string, kind: string, text: string, url: string, confidence: string, site: CapexSite }>} */
	let rows = sites.flatMap((s) => {
		const flags = (s.flags || []).filter((f) => TROUBLE_KINDS.has(f.kind) || f.kind === "financing");
		if (!flags.length && (s.status === "paused" || s.status === "cancelled")) {
			return [
				{
					date: s.announced || "",
					kind: s.status,
					text: `${s.name} marked ${s.status} on the map.`,
					url: (s.sources || []).find((u) => u.startsWith("http")) || "",
					confidence: "primary",
					site: s,
				},
			];
		}
		return flags.map((f) => ({
			date: f.date,
			kind: f.kind,
			text: f.text,
			url: f.url || "",
			confidence: f.confidence || "press",
			site: s,
		}));
	});
	rows = [...rows, ...events];
	rows.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 8);
	if (!rows.length) return `<p class="capex-empty">No paused or flagged campuses in this cut.</p>`;
	const table = `<table class="capex-table capex-stress-table">
  <caption class="visually-hidden">Stress and financing flags</caption>
  <thead><tr><th scope="col">Date</th><th scope="col">Campus</th><th scope="col">Kind</th><th scope="col">Detail</th><th scope="col">Confidence</th></tr></thead>
  <tbody>
${rows
	.map((r) => {
		const site = r.site;
		const href = r.url ? `<a href="${escapeHtml(r.url)}">${escapeHtml(r.text)}</a>` : escapeHtml(r.text);
		return `    <tr>
      <td><time datetime="${escapeHtml(r.date)}">${escapeHtml(formatDate(r.date))}</time></td>
      <td>${escapeHtml(site.name)} <span class="capex-micro">${escapeHtml(site.state)}</span></td>
      <td><span class="capex-chip">${escapeHtml(r.kind)}</span></td>
      <td>${href}</td>
      <td>${escapeHtml(r.confidence)}</td>
    </tr>`;
	})
	.join("\n")}
  </tbody>
</table>`;
	return tableScrollWrap(table, "Stalled, paused and cancelled campuses");
}

/** @param {CapexMapData} data */
export function stressEventsHtml(data) {
	return stressFlagsHtml(data);
}

/** @param {CapexMapData} data */
export function changesHtml(data) {
	const changes = (data.changes || []).slice(0, 6);
	if (!changes.length) {
		return `<p class="capex-empty">No field moves since the last published run.</p>`;
	}
	const more = (data.changes || []).length - changes.length;
	const siteById = new Map((data.sites || []).map((s) => [s.id, s]));
	const table = `<table class="capex-table capex-changes-table">
  <caption class="visually-hidden">Point-in-time field revisions</caption>
  <thead><tr><th scope="col">As-of</th><th scope="col">Known at (UTC)</th><th scope="col">Campus</th><th scope="col">Field</th><th scope="col">Prev</th><th scope="col">Next</th><th scope="col">Source</th></tr></thead>
  <tbody>
${changes
	.map((c) => {
		const site = siteById.get(c.site);
		const label = site?.name || c.site;
		const prev = c.prev ?? c.from;
		const next = c.next ?? c.to;
		const src = c.source_url ? `<a href="${escapeHtml(c.source_url)}">link</a>` : "—";
		return `    <tr>
      <td>${escapeHtml(c.as_of_date || data.as_of || "")}</td>
      <td>${escapeHtml(c.known_at || data.generated_at || "")}</td>
      <td>${escapeHtml(label)}</td>
      <td>${escapeHtml(c.field)}</td>
      <td>${escapeHtml(String(prev ?? "—"))}</td>
      <td>${escapeHtml(String(next ?? "—"))}</td>
      <td>${src}</td>
    </tr>`;
	})
	.join("\n")}
  </tbody>
</table>`;
	return `${tableScrollWrap(table, "Point-in-time field revisions")}${more > 0 ? `<p class="capex-micro">${more} older revisions in capex-map.json.</p>` : ""}`;
}

/** @param {CapexMapData} data */
export function secCapexHtml(data) {
	const rows = (data.capex || []).slice(0, 36);
	if (!rows.length) return `<p class="capex-empty">No SEC quarterly cash CapEx in this cut.</p>`;
	const latestByTicker = new Map();
	for (const r of rows) {
		if (!latestByTicker.has(r.ticker)) latestByTicker.set(r.ticker, r);
	}
	const spend = (data.construction_spend || []).slice(-1)[0];
	const c30 = spend ? `${formatBn(spend.usd_bn)} SAAR (${formatMonth(spend.month)})` : "n/a";
	const focus = new Set(["MSFT", "GOOGL", "AMZN", "META", "ORCL", "DLR", "EQIX", "APLD", "CORZ", "IREN", "WULF"]);
	const tableRows = [...latestByTicker.values()].filter((r) => focus.has(r.ticker) && r.usd_bn > 0 && r.usd_bn < 40).sort((a, b) => b.usd_bn - a.usd_bn);
	const totalRows = (data.capex || []).length;
	const table = `<table class="capex-table">
  <caption class="visually-hidden">Latest reported quarterly CapEx</caption>
  <thead><tr><th scope="col">Ticker</th><th scope="col">Period end</th><th scope="col">Filed</th><th scope="col">CapEx ($bn)</th><th scope="col">Known at</th></tr></thead>
  <tbody>
${tableRows.map((r) => `    <tr><td>${escapeHtml(r.ticker)}</td><td>${escapeHtml(r.period_end || "")}</td><td>${escapeHtml(r.filed || "")}</td><td>${escapeHtml(formatBn(r.usd_bn))}</td><td>${escapeHtml(r.known_at || "")}</td></tr>`).join("\n")}
  </tbody>
</table>`;
	return `<p class="capex-section-intro">${totalRows} quarterly CapEx rows in capex-map.json. Sample below: latest filing per focus ticker from SEC XBRL <code>PaymentsToAcquirePropertyPlantAndEquipment</code>, against Census C30 physical construction at ${escapeHtml(c30)}.</p>
${tableScrollWrap(table, "Latest quarterly cash CapEx by ticker")}`;
}

/** @param {CapexMapData} data */
export function waterRiskHtml(data) {
	const high = (data.sites || [])
		.filter((s) => ["high", "extremely_high"].includes(String(s.water_stress || "")))
		.sort((a, b) => String(b.water_stress).localeCompare(String(a.water_stress)))
		.slice(0, 8);
	const missing = (data.sites || []).filter((s) => !s.water_stress).length;
	if (!high.length && missing === (data.sites || []).length) {
		return `<p class="capex-empty">WRI Aqueduct 4.0 baseline water stress not joined in this run.</p>`;
	}
	const totalHigh = (data.sites || []).filter((s) => ["high", "extremely_high"].includes(String(s.water_stress || ""))).length;
	const list = high.length
		? `<ul class="capex-water-list">${high.map((s) => `  <li><strong>${escapeHtml(s.name)}</strong> (${escapeHtml(s.state)}) · ${escapeHtml(String(s.water_stress).replace("_", " "))}</li>`).join("\n")}</ul>`
		: `<p class="capex-micro">No high or extremely-high baseline stress among mapped campuses.</p>`;
	const tail = totalHigh > high.length ? `<p class="capex-micro">${totalHigh - high.length} more high-stress campuses in the JSON.</p>` : "";
	const joined = data.sites?.length ?? 0;
	return `<p class="capex-section-intro">WRI Aqueduct 4.0 baseline water stress (max bws_score by US state). ${missing ? `${missing} campuses lack a join in this build.` : `All ${joined} campuses joined.`} ${totalHigh} high or extremely high.</p>${list}${tail}`;
}

export function domainArchitectureHtml() {
	const rows = [
		["Critical IT load vs gross facility", "ISO/IEC 30134-2:2026 PUE ties IT MW to facility MW; WUE in 30134-9 for liquid-heavy sites.", "Power & cooling"],
		["Liquid cooling classes", "ASHRAE TC 9.9 5th Ed. W-classes (W17–W+) and cold-plate S-classes for 120–140 kW GB200/GB300 racks.", "Power & cooling"],
		["Tier labels", "Uptime Institute Tier I–IV vs ANSI/TIA-942 Rated 1–4 — not interchangeable in contracts.", "Power & cooling"],
		["Bridge power", "FTM vs BTM, bridge power and LPT (48–58 mo) / HDGT supply-chain bottlenecks shape energisation dates.", "Power & cooling"],
		["Cluster studies", "FERC Order 2023 cluster studies; FERC Docket EL25-49 (PJM co-location); NERC LLTF / LLWG large-load reliability.", "Grid verification"],
		["EIA-860M codes", "Status <code>V</code>/<code>TS</code>/<code>U</code> under construction vs <code>P</code>/<code>L</code>/<code>T</code> planned; keep <code>plant_id</code> for PiT joins.", "Grid verification"],
		["EPA / FAA filings", "EPA ECHO / ICIS-Air (Title V, PSD); FAA OE/AAA Form 7460-1 (14 CFR Part 77) for stacks and cranes.", "Grid verification"],
		["Night lights", "NASA Black Marble VIIRS <code>VNP46A2</code> — useful trend lens, not a substitute for filed MW.", "Grid verification"],
		["GAAP / XBRL", "ASC 360 PP&amp;E / CIP; ASC 842 uncommenced leases; ASC 810 SPV/VIE — segment tags often omit CapEx.", "Accounting"],
		["Quant delivery", "Bitemporal <code>as_of_date</code> vs <code>known_at</code>; symbols: SEC CIK, OpenFIGI, ISO 17442 LEI, EIA plant code.", "Schema hygiene"],
		["Research vs production", "Research GPU hours and tick replay sit apart from the production alpha and execution estate in colo.", "Desk estates"],
		["L1 / L2 / L3 books", "SIP consolidated top of book for risk; proprietary L2 depth and L3 order-by-order for replay. Direct feeds need colo cross-connects.", "Market data"],
		["Chargeback", "Cost per pod: reserved GPU hours, burst, feed licences and colo, so a desk can see dollar-per-million-messages.", "Governance"],
	];
	return `<div class="capex-domain-grid">
${rows
	.map(
		([title, body, group]) => `  <article class="capex-domain-card">
    <p class="capex-domain-k">${escapeHtml(group)}</p>
    <h3 class="capex-domain-title">${escapeHtml(title)}</h3>
    <p class="capex-domain-body">${body}</p>
  </article>`,
	)
	.join("\n")}
</div>`;
}

/** @param {CapexMapData} data */
export function constructionChartSvg(data) {
	const rows = data.construction_spend || [];
	if (!rows.length) return `<p class="capex-empty">No construction spend series.</p>`;
	const w = 480;
	const h = 140;
	const pad = 8;
	const scale = heightScale(
		rows.map((r) => r.usd_bn),
		h - pad * 2,
	);
	const step = (w - pad * 2) / Math.max(1, rows.length);
	const bars = rows
		.map((r, i) => {
			const bh = scale(r.usd_bn);
			const x = pad + i * step;
			const y = h - pad - bh;
			return `<rect class="capex-spend-bar" x="${x.toFixed(1)}" y="${y}" width="${Math.max(2, step - 1).toFixed(1)}" height="${bh}" data-month="${escapeHtml(r.month)}"><title>${escapeHtml(formatMonth(r.month))}: ${escapeHtml(formatBn(r.usd_bn))}</title></rect>`;
		})
		.join("");
	const latest = rows.slice(-1)[0];
	const srTable = `<table class="visually-hidden">
  <caption>US private data centre construction put in place, monthly SAAR ($bn)</caption>
  <thead><tr><th scope="col">Month</th><th scope="col">$bn SAAR</th></tr></thead>
  <tbody>
${rows.map((r) => `    <tr><th scope="row">${escapeHtml(formatMonth(r.month))}</th><td>${escapeHtml(formatBn(r.usd_bn))}</td></tr>`).join("\n")}
  </tbody>
</table>`;
	return `<figure class="capex-spend-figure">
<svg class="capex-spend-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Monthly US private data centre construction spend, latest ${escapeHtml(formatMonth(latest?.month || ""))} at ${escapeHtml(formatBn(latest?.usd_bn || 0))}">
${bars}
</svg>
${srTable}
</figure>`;
}

/** @param {CapexMapData} data @param {CapexSite[]} [filtered] */
export function findingsHtml(data, filtered) {
	const { items, fallback } = computeFindings(data, filtered);
	return `<ul class="capex-findings"${fallback ? ' data-fallback="true"' : ""}>
${items.map((t) => `  <li>${escapeHtml(t)}</li>`).join("\n")}
</ul>`;
}

/** @param {CapexMapData} data */
export function downloadsHtml(data) {
	const asOf = data.as_of || "";
	const items = [
		{ label: "capex-map.json", href: "data/capex-map.json" },
		{ label: "capex-sites.csv", href: "data/capex-sites.csv" },
		{ label: "DATA-DICTIONARY.md", href: "data/DATA-DICTIONARY.md" },
	];
	return `<ul class="capex-downloads">
${items.map((d) => `  <li><a href="${escapeHtml(d.href)}" download>${escapeHtml(d.label)}</a> <span class="capex-micro">as of ${escapeHtml(asOf)}</span></li>`).join("\n")}
</ul>`;
}

/** @param {number} n */
function formatUsd(n) {
	const v = Number(n);
	if (!Number.isFinite(v)) return "—";
	if (Math.abs(v) >= 1000) return `$${Math.round(v).toLocaleString("en-GB")}`;
	return `$${v.toFixed(2)}`;
}

/** @param {CapexMapData} data */
export function quantEstateHtml(data) {
	const e = data.quant_estate;
	if (!e) return `<p class="capex-empty">No modelled desk overlay in this cut.</p>`;
	const be = `${(100 * e.reservation.csp_1y_breakeven_util).toFixed(0)}%`;
	const tiles = [
		{ k: "Modelled monthly desk cost", v: formatUsd(e.totals.monthly_usd) },
		{ k: "Cost per backtest-hour", v: formatUsd(e.research.cost_per_backtest_hour_usd) },
		{ k: "$ per million messages", v: `$${e.production.usd_per_million_messages.toFixed(2)}` },
		{ k: "1y CSP break-even util.", v: be },
	];
	const tileHtml = `<div class="capex-tiles" aria-label="Modelled desk metrics">
${tiles
	.map(
		(c) => `  <div class="capex-tile">
    <span class="capex-tile-k">${escapeHtml(c.k)}</span>
    <span class="capex-tile-v">${escapeHtml(c.v)}</span>
  </div>`,
	)
	.join("\n")}
</div>`;
	const pods = `<table class="capex-table" data-capex-sortable>
  <caption class="visually-hidden">Modelled monthly chargeback by pod</caption>
  <thead><tr><th scope="col" data-sort="name">Pod</th><th scope="col">Book</th><th scope="col" data-sort="research">Research</th><th scope="col" data-sort="prod">Production</th><th scope="col" data-sort="charge">Chargeback</th><th scope="col" data-sort="eff">Sharpe / $10k</th></tr></thead>
  <tbody>
${e.pods
	.map(
		(p) => `    <tr data-name="${escapeHtml(p.name)}" data-research="${p.research_usd}" data-prod="${p.production_usd}" data-charge="${p.chargeback_usd}" data-eff="${p.sharpe_per_10k_usd}">
      <td>${escapeHtml(p.name)}</td>
      <td>${escapeHtml(p.book)}</td>
      <td>${escapeHtml(formatUsd(p.research_usd))}</td>
      <td>${escapeHtml(formatUsd(p.production_usd))}</td>
      <td>${escapeHtml(formatUsd(p.chargeback_usd))}</td>
      <td>${escapeHtml(p.sharpe_per_10k_usd.toFixed(3))}</td>
    </tr>`,
	)
	.join("\n")}
  </tbody>
</table>`;
	const tiers = `<table class="capex-table">
  <caption class="visually-hidden">Market-data storage and licence tiers</caption>
  <thead><tr><th scope="col">Tier</th><th scope="col">Schema</th><th scope="col">Use</th><th scope="col">$/month</th></tr></thead>
  <tbody>
${e.storage_tiers.map((t) => `    <tr><td>${escapeHtml(t.tier)}</td><td>${escapeHtml(t.schema)}</td><td>${escapeHtml(t.use)}</td><td>${escapeHtml(formatUsd(t.usd_month))}</td></tr>`).join("\n")}
  </tbody>
</table>`;
	const op = e.supply.operating_share != null ? `${(100 * e.supply.operating_share).toFixed(0)}%` : "—";
	const opMw = Number(e.supply.it_mw_operating).toLocaleString("en-GB");
	return `${tileHtml}
<p class="capex-section-intro">${escapeHtml(e.note || "")} Mapped operating IT MW is ${escapeHtml(opMw)} (${escapeHtml(op)} of announced IT MW). The modelled 32-GPU research reservation draws about ${escapeHtml(String(e.supply.research_kw_modelled))} kW, so the fund constraint is reservable hours and colo, not national campus MW. Same utilised hours on demand would cost ${escapeHtml(formatUsd(e.research.ondemand_same_hours_usd))} against ${escapeHtml(formatUsd(e.research.compute_usd))} reserved-plus-burst. Queueing sketch: mean wait factor ${escapeHtml(String(e.reservation.queue_wait_factor_70))} at 70% utilisation, ${escapeHtml(String(e.reservation.queue_wait_factor_85))} at 85%.</p>
${tableScrollWrap(pods, "Modelled monthly chargeback by pod")}
${tableScrollWrap(tiers, "Market-data storage and licence tiers")}
<p class="capex-micro">L3 replay corpus modelled at 18 TB Nasdaq MBO: one-off pull ${escapeHtml(formatUsd(e.research.l3_pull_usd_once))} at $1.20/GB. Production colo ${escapeHtml(formatUsd(e.production.colo_usd))}; SIP and display ${escapeHtml(formatUsd(e.production.sip_usd))}. Illustrative Sharpe is a ranking weight, not a track record. Proprietary equity direct-feed licence fees are venue-specific and left out.</p>`;
}

/** @param {CapexMapData} data */
export function methodologyHtml(data) {
	const sources = data.sources || [];
	const asOf = data.as_of || "";
	const generated = data.generated_at || "";
	return `<div class="capex-methodology">
  <p>Point-in-time map as of ${escapeHtml(asOf)}. Each site row links to at least one primary source; unknown MW or $ fields stay blank rather than estimated. Social posts appear only as dated flags marked unverified. IT MW totals use the IT basis where Epoch states it; mixed-basis sites are not summed silently.</p>
  <ul>${sources.map((s) => `<li><a href="${escapeHtml(s.url)}">${escapeHtml(s.name)}</a> (${escapeHtml(s.licence)}) · retrieved ${escapeHtml(s.retrieved)}</li>`).join("")}</ul>
  <p>Campus list and coordinates: Epoch AI Frontier Data Centers (CC-BY 4.0). Gas and nuclear layer: EIA-860M planned and under-construction units (EIA status and plant_id preserved). Construction spend: Census C30 private data-centre series (SAAR). Quarterly issuer CapEx: SEC XBRL company facts. Baseline water stress: WRI Aqueduct 4.0 (max bws_score among watersheds in the site's US state). Curated pauses, nuclear deals and headline context stats are hand-entered with source URLs and confidence tags. The desk lens is a modelled eight-pod overlay: public list prices for GPU hours, NY4 colo, CME connectivity and CTA SIP, with labelled assumptions for utilisation, message count and pod shares.</p>
  <p class="capex-micro">Generated ${escapeHtml(formatDate(generated))}. Analysis, not investment advice. Map imagery: NASA Black Marble night lights (NASA GIBS); state outlines from the US Census.</p>
</div>`;
}
