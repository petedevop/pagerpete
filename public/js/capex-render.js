// @ts-check
// Capex page HTML: tiles, tables and spotlights. Re-exports the other capex modules.

import { computeBuild, computeHeadlineTiles, computeStateLeaderboard, computeTickerExposure, computeTop10 } from "./capex-compute.js?v=ef60910373ec";
import { formatBn, formatContextValue, formatDate, formatGw, plural, siteCapexBn, siteOperatingMw, sitePlannedMw, tableScrollWrap } from "./capex-model.js?v=6b82ae48dd3b";
import { escapeHtml } from "./escape.js?v=83de26f862d2";

/** @typedef {import("./capex-model.js").CapexSiteFlag} CapexSiteFlag */
/** @typedef {import("./capex-model.js").CapexSite} CapexSite */
/** @typedef {import("./capex-model.js").CapexContextCard} CapexContextCard */
/** @typedef {import("./capex-model.js").CapexEvent} CapexEvent */
/** @typedef {import("./capex-model.js").CapexChange} CapexChange */
/** @typedef {import("./capex-model.js").CapexGenerator} CapexGenerator */
/** @typedef {import("./capex-model.js").CapexNuclearDeal} CapexNuclearDeal */
/** @typedef {import("./capex-model.js").TickerPowerRow} TickerPowerRow */
/** @typedef {import("./capex-model.js").CapexSpotlight} CapexSpotlight */
/** @typedef {import("./capex-model.js").CapexLink} CapexLink */
/** @typedef {import("./capex-model.js").CapexMapData} CapexMapData */
/** @typedef {import("./capex-model.js").QuantEstate} QuantEstate */
/** @typedef {import("./capex-model.js").CapexFilters} CapexFilters */

export { computeBuild, computeFindings, computeHeadlineTiles, computeStateLeaderboard, computeTickerExposure, computeTop10, filterSites, globeTrimData, parseHash, serialiseHash } from "./capex-compute.js?v=ef60910373ec";
export {
	dollarsPerMw,
	financingColor,
	formatBn,
	formatContextValue,
	formatDate,
	formatGw,
	formatMonth,
	heightScale,
	powerColor,
	siteAnnounced,
	siteCapexBn,
	siteFacilityPlannedMw,
	siteHasTroubleFlag,
	siteIsTroubled,
	siteItOperatingMw,
	siteItPlannedMw,
	siteOperatingMw,
	sitePlannedMw,
	statusColor,
	waterStressColor,
} from "./capex-model.js?v=6b82ae48dd3b";
export { changesHtml, constructionChartSvg, domainArchitectureHtml, downloadsHtml, findingsHtml, methodologyHtml, quantEstateHtml, secCapexHtml, stressEventsHtml, stressFlagsHtml } from "./capex-sections.js?v=724e2010a213";

/** @param {CapexMapData} data */
export function asOfHtml(data) {
	const day = new Date(`${data.as_of}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
	return `<p class="capex-as-of meta">As of ${escapeHtml(day)}, ${plural((data.sites || []).length, "US campus", "US campuses")}</p>`;
}

/** @param {CapexMapData} data */
export function headlineTiles(data) {
	const t = computeHeadlineTiles(data);
	const pct = t.pctOperating != null && Number.isFinite(t.pctOperating) ? `${t.pctOperating.toFixed(0)}%` : "—";
	const cells = [
		{ k: "Live today", v: formatGw(t.operatingMw), note: `${pct} of full build-out`, hash: "#status=operating" },
		{ k: "At full build-out", v: formatGw(t.plannedMw), note: `across ${plural(t.siteCount, "campus", "campuses")}` },
		{ k: "Spent so far", v: `$${Math.round(t.totalCapexBn)}B`, note: "Epoch AI estimate, chips included" },
		{ k: "At flagged campuses", v: formatGw(t.troubledMw), note: plural(t.flaggedCount, "campus with a notice or pause", "campuses with a notice or pause"), hash: "#troubled=1" },
	];
	return `<div class="capex-tiles" aria-label="Headline metrics">
${cells
	.map(
		(c) => `  <div class="capex-tile">
    <span class="capex-tile-k">${escapeHtml(c.k)}</span>
    <span class="capex-tile-v">${escapeHtml(c.v)}</span>${c.note ? `\n    <span class="capex-micro">${escapeHtml(c.note)}</span>` : ""}${c.hash ? `\n    <a class="capex-tile-link" href="${escapeHtml(c.hash)}" data-capex-map-hash="${escapeHtml(c.hash)}">View on map</a>` : ""}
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

const BAR = 'viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true" focusable="false"';

/** Amber for live power inside a paler bar for the full build-out. @param {number} live @param {number} full @param {number} max */
const powerBar = (live, full, max) => `<svg class="capex-power-bar" ${BAR}><rect class="is-full" width="${((100 * full) / max).toFixed(1)}" height="1"/><rect class="is-live" width="${((100 * live) / max).toFixed(1)}" height="1"/></svg>`;

/** @param {CapexMapData} data */
export function funnelHtml(data) {
	const b = computeBuild(data);
	const total = b.live + b.growing + b.dark || 1;
	const parts = [
		{ cls: "is-live", name: "Live now", mw: b.live, note: `at ${plural(b.liveSites, "campus", "campuses")}`, hash: "#status=operating" },
		{ cls: "is-growing", name: "Still to come at live campuses", mw: b.growing, note: "later buildings", hash: "#status=operating" },
		{ cls: "is-dark", name: "At campuses with nothing live yet", mw: b.dark, note: `at ${plural(b.darkSites, "campus", "campuses")}`, hash: "#status=construction" },
	];
	let x = 0;
	const rects = parts
		.map((p) => {
			const w = (100 * p.mw) / total;
			x += w;
			return `<rect class="${p.cls}" x="${(x - w).toFixed(2)}" width="${w.toFixed(2)}" height="1"/>`;
		})
		.join("");
	return `<div class="capex-funnel" role="group" aria-label="Power by build stage">
<svg class="capex-build-bar" ${BAR}>${rects}</svg>
<ul>
${parts.map((p) => `  <li class="${p.cls}"><button type="button" class="capex-funnel-label" data-capex-map-hash="${p.hash}">${p.name}</button> <strong>${escapeHtml(formatGw(p.mw))}</strong> <span class="capex-micro">${escapeHtml(p.note)}</span></li>`).join("\n")}
</ul>
</div>`;
}

/** @param {CapexMapData} data */
export function top10Html(data) {
	const rows = computeTop10(data);
	const max = Math.max(1, ...rows.map(sitePlannedMw));
	const table = `<table class="capex-table capex-top10" data-capex-sortable>
  <caption class="visually-hidden">Top campuses by money spent so far</caption>
  <thead><tr><th scope="col" data-sort="name">Campus</th><th scope="col" data-sort="state">State</th><th scope="col" data-sort="capex_bn">Spent</th><th scope="col" data-sort="live">Live</th><th scope="col" data-sort="mw">Full Build</th><th scope="col">Progress</th><th scope="col">Map</th></tr></thead>
  <tbody>
${rows
	.map((s) => {
		const mw = sitePlannedMw(s);
		const live = siteOperatingMw(s);
		const cbn = siteCapexBn(s);
		return `    <tr data-name="${escapeHtml(s.name)}" data-state="${escapeHtml(s.state)}" data-mw="${mw}" data-live="${live}" data-capex_bn="${cbn}">
      <td>${escapeHtml(s.name)}</td>
      <td>${escapeHtml(s.state)}</td>
      <td>${escapeHtml(formatBn(cbn))}</td>
      <td>${escapeHtml(formatGw(live))}</td>
      <td>${escapeHtml(formatGw(mw))}</td>
      <td>${powerBar(live, mw, max)}</td>
      <td><button type="button" class="capex-globe-btn" data-capex-globe-site="${escapeHtml(s.id)}" aria-label="Show ${escapeHtml(s.name)} on the map">Show</button></td>
    </tr>`;
	})
	.join("\n")}
  </tbody>
</table>`;
	return tableScrollWrap(table, "Top ten campuses by money spent so far");
}

/** @param {{ key: string, sites: number, live: number, mw: number }[]} rows @param {"ticker" | "state"} by */
function powerRowsHtml(rows, by) {
	const max = Math.max(1, ...rows.map((r) => r.mw));
	return `<ol class="capex-power">
${rows.map((r) => `  <li><button type="button" class="capex-power-key" data-capex-map-hash="#${by}=${encodeURIComponent(r.key)}">${escapeHtml(r.key)}</button>${powerBar(r.live, r.mw, max)}<span class="capex-power-meta">${escapeHtml(formatGw(r.live))} of ${escapeHtml(formatGw(r.mw))} <span class="capex-micro">${escapeHtml(plural(r.sites, "campus", "campuses"))}</span></span></li>`).join("\n")}
</ol>`;
}

/** @param {CapexMapData} data */
export const tickerExposureHtml = (data) => powerRowsHtml(computeTickerExposure(data), "ticker");

/** @param {CapexMapData} data */
export const stateLeaderboardHtml = (data) => powerRowsHtml(computeStateLeaderboard(data).slice(0, 10), "state");

/** @param {CapexMapData} data */
export function sitesIndexHtml(data) {
	const sites = [...(data.sites || [])].sort((a, b) => sitePlannedMw(b) - sitePlannedMw(a));
	if (!sites.length) return `<p class="capex-empty">No campuses in this cut.</p>`;
	const table = `<table class="capex-table capex-sites-index">
  <caption>All ${sites.length} mapped US AI data centre campuses</caption>
  <thead><tr><th scope="col">Campus</th><th scope="col">State</th><th scope="col">Live</th><th scope="col">Full Build</th><th scope="col">Spent</th><th scope="col">Tickers</th></tr></thead>
  <tbody>
${sites.map((s) => `    <tr><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.state)}</td><td>${siteOperatingMw(s) ? escapeHtml(formatGw(siteOperatingMw(s))) : "None yet"}</td><td>${escapeHtml(formatGw(sitePlannedMw(s)))}</td><td>${siteCapexBn(s) ? escapeHtml(formatBn(siteCapexBn(s))) : "—"}</td><td>${escapeHtml((s.tickers || []).join(", ") || "—")}</td></tr>`).join("\n")}
  </tbody>
</table>`;
	return tableScrollWrap(table, "All mapped campuses");
}

/** @param {CapexMapData} data */
export function spotlightsHtml(data) {
	const all = computeTickerExposure(data);
	const of = (/** @type {string} */ t) => all.find((r) => r.key === t);
	const line = (/** @type {{ sites: number, live: number, mw: number }} */ r) => `${plural(r.sites, "campus", "campuses")}, ${formatGw(r.live)} live of ${formatGw(r.mw)}.`;
	const jupiter = (data.sites || []).find((s) => s.id.includes("jupiter"));
	const cards = [
		{ title: "Oracle", ticker: "ORCL", copy: jupiter ? `${jupiter.name} (${jupiter.state}, ${formatGw(sitePlannedMw(jupiter))}) has a force majeure notice against it from September 2026. Oracle has since told CNBC it's on schedule.` : "" },
		{ title: "Microsoft", ticker: "MSFT", copy: "Most of what's still to come is at one campus, Fairwater in Wisconsin." },
		{ title: "CoreWeave", ticker: "CRWV", copy: "Leases rather than owns most of its sites, so the landlord's filings matter as much as its own." },
		{ title: "Google", ticker: "GOOGL", copy: "Mostly mid-sized campuses, with Goodnight in Texas the largest." },
	];
	return `<div class="capex-spotlights">
${cards
	.flatMap((c) => {
		const r = of(c.ticker);
		return r
			? `  <article class="capex-spotlight">
    <h3>${escapeHtml(c.title)}</h3>
    <p>${escapeHtml(`${line(r)} ${c.copy}`.trim())}</p>
    <button type="button" class="capex-link-btn" data-capex-map-hash="#ticker=${escapeHtml(c.ticker)}" aria-label="Show ${escapeHtml(c.title)} on the map">Show on Map</button>
  </article>`
			: [];
	})
	.join("\n")}
</div>`;
}
