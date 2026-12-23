// @ts-check
// Capex data types, site measures, colours and formatting.
import { escapeHtml } from "./escape.js?v=83de26f862d2";

/** @param {string} tableHtml @param {string} label */
export function tableScrollWrap(tableHtml, label) {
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

export const TROUBLE_KINDS = new Set(["pause", "force_majeure", "delay", "cancel"]);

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
export function plural(n, one, many) {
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

/** @typedef {{ month?: string, status?: string, state?: string, troubled?: boolean, ticker?: string }} CapexFilters */
