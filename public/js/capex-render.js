// @ts-check
// Capex page HTML: tiles, tables and spotlights. Re-exports the other capex modules.

import { computeFunnel, computeHeadlineTiles, computeStateLeaderboard, computeTickerExposure, computeTop10 } from "./capex-compute.js?v=e3a21e959c94";
import { dollarsPerMw, formatBn, formatContextValue, formatDate, formatGw, heightScale, plural, siteCapexBn, siteItOperatingMw, siteItPlannedMw, siteOperatingMw, sitePlannedMw, statusColor, tableScrollWrap } from "./capex-model.js?v=6b82ae48dd3b";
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

export { computeFindings, computeFunnel, computeHeadlineTiles, computeStateLeaderboard, computeTickerExposure, computeTop10, filterSites, globeTrimData, parseHash, serialiseHash } from "./capex-compute.js?v=e3a21e959c94";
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
export { changesHtml, constructionChartSvg, domainArchitectureHtml, downloadsHtml, findingsHtml, methodologyHtml, quantEstateHtml, secCapexHtml, stressEventsHtml, stressFlagsHtml, waterRiskHtml } from "./capex-sections.js?v=a87f5e42eabc";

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
