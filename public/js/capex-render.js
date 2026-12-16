// @ts-check
import { escapeHtml } from "./escape.js?v=83de26f862d2";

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
 * @property {{ ticker: string, period_end: string, filed: string, usd_bn: number }[]} [capex]
 * @property {{ id: string, name: string, url: string, licence: string, retrieved: string }[]} [sources]
 * @property {string} [as_of]
 * @property {CapexLink[]} [links]
 * @property {CapexSpotlight[]} [spotlights]
 * @property {{ summary?: string, bullets?: string[] }} [methodology]
 * @property {{ label: string, href: string, kind?: string }[]} [downloads]
 * @property {string[]} [findings_seed]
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
	const plannedMw = sites.reduce((a, s) => a + sitePlannedMw(s), 0);
	const operatingMw = sites.reduce((a, s) => a + siteOperatingMw(s), 0);
	const capex = sites.reduce((a, s) => a + siteCapexBn(s), 0);
	const troubledCapex = sites.filter((s) => siteIsTroubled(s)).reduce((a, s) => a + siteCapexBn(s), 0);
	const pctOperating = plannedMw > 0 ? (operatingMw / plannedMw) * 100 : null;
	const spend = data.construction_spend || [];
	const latest = spend[spend.length - 1];
	return {
		siteCount: sites.length,
		plannedMw,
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
		buckets[key].mw += sitePlannedMw(s);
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
			row.mw += sitePlannedMw(s);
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
		map[st].mw += sitePlannedMw(s);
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
	const seed = data.findings_seed || [];
	const top = computeStateLeaderboard({ ...data, sites }).slice(0, 2);
	const lead = top.map((r) => `${r.state} leads with ${formatGw(r.mw)} in-sample.`).join(" ");
	return {
		items: [lead, ...seed].filter(Boolean).slice(0, 6),
		fallback: false,
	};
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
	const cells = [
		{ k: "$bn announced", v: formatBn(t.totalCapexBn) },
		{ k: "GW announced", v: formatGw(t.plannedMw) },
		{ k: "MW operating share", v: pct },
		{ k: "$bn at troubled sites", v: formatBn(t.troubledCapexBn) },
	];
	return `<div class="capex-tiles" aria-label="Headline metrics">
${cells
	.map(
		(c) => `  <div class="capex-tile">
    <span class="capex-tile-k">${escapeHtml(c.k)}</span>
    <span class="capex-tile-v">${escapeHtml(c.v)}</span>
  </div>`,
	)
	.join("\n")}
</div>`;
}

/** @param {CapexMapData} data @param {"money"|"grid"|"market"} group */
export function contextCards(data, group) {
	const cards = (data.context || []).filter((c) => c.group === group);
	if (!cards.length) return `<p class="capex-empty">No ${escapeHtml(group)} context in this dataset.</p>`;
	return `<div class="capex-context-grid" data-group="${escapeHtml(group)}">
${cards
	.map((c) => {
		const label = c.label || c.title || c.id;
		const val = c.value != null ? `${c.value} ${c.unit || ""}`.trim() : c.metric || "";
		return `  <article class="capex-context-card">
    <h3 class="capex-context-title">${escapeHtml(label)}</h3>
    <p class="capex-context-metric">${escapeHtml(val)}</p>
    <p class="capex-context-body"><a href="${escapeHtml(c.url || "#")}">Source</a> · ${escapeHtml(formatDate(c.date))} · ${escapeHtml(c.confidence || "")}</p>
  </article>`;
	})
	.join("\n")}
</div>`;
}

/** @param {CapexMapData} data */
export function funnelHtml(data) {
	const rows = computeFunnel(data);
	const scale = heightScale(rows.map((r) => r.mw));
	return `<div class="capex-funnel">
${rows
	.map((r) => {
		const h = scale(r.mw);
		const col = statusColor(r.status);
		const y = 120 - h;
		return `  <div class="capex-funnel-row">
    <span class="capex-funnel-label capex-tone-${escapeHtml(col)}">${escapeHtml(r.status)}</span>
    <svg class="capex-funnel-bar-svg" width="24" height="120" aria-hidden="true"><rect class="capex-funnel-bar capex-tone-${escapeHtml(col)}" x="0" y="${y}" width="24" height="${h}" rx="2"/></svg>
    <span class="capex-funnel-meta">${escapeHtml(String(r.count))} · ${escapeHtml(formatGw(r.mw))}</span>
  </div>`;
	})
	.join("\n")}
</div>`;
}

/** @param {CapexMapData} data */
export function top10Html(data) {
	const rows = computeTop10(data);
	return `<table class="capex-table" data-capex-sortable>
  <caption class="visually-hidden">Top campuses by capex</caption>
  <thead><tr><th scope="col" data-sort="name">Campus</th><th scope="col" data-sort="state">State</th><th scope="col" data-sort="mw">MW</th><th scope="col" data-sort="capex_bn">Capex</th><th scope="col">Globe</th></tr></thead>
  <tbody>
${rows
	.map((s) => {
		const mw = sitePlannedMw(s);
		const cbn = siteCapexBn(s);
		const dpm = dollarsPerMw(cbn, mw);
		const hint = dpm != null ? `$${Math.round(dpm / 1e6)}M/MW` : "";
		return `    <tr data-site-id="${escapeHtml(s.id)}" data-name="${escapeHtml(s.name)}" data-state="${escapeHtml(s.state)}" data-mw="${mw}" data-capex_bn="${cbn}">
      <td>${escapeHtml(s.name)}${hint ? `<span class="capex-micro"> ${escapeHtml(hint)}</span>` : ""}</td>
      <td>${escapeHtml(s.state)}</td>
      <td>${escapeHtml(formatGw(mw))}</td>
      <td>${escapeHtml(formatBn(cbn))}</td>
      <td><button type="button" class="capex-globe-btn" data-capex-globe-site="${escapeHtml(s.id)}">Show on globe</button></td>
    </tr>`;
	})
	.join("\n")}
  </tbody>
</table>`;
}

/** @param {CapexMapData} data */
export function securedBarsHtml(data) {
	const rows = computeTickerExposure(data);
	const scale = heightScale(rows.flatMap((r) => [Number(r.secured_mw) || 0, Number(r.contracted_mw) || 0, Number(r.live_mw) || 0]));
	return `<div class="capex-secured">
${rows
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
	.join("\n")}
</div>`;
}

/** @param {CapexMapData} data */
export function tickerExposureHtml(data) {
	return securedBarsHtml(data);
}

/** @param {CapexMapData} data */
export function stateLeaderboardHtml(data) {
	const rows = computeStateLeaderboard(data).slice(0, 10);
	return `<ol class="capex-leaderboard">
${rows.map((r) => `  <li><span class="capex-leaderboard-st">${escapeHtml(r.state)}</span> <span class="capex-leaderboard-mw">${escapeHtml(formatGw(r.mw))}</span> <span class="capex-leaderboard-meta">${escapeHtml(String(r.sites))} sites · ${escapeHtml(formatBn(r.capex_bn))}</span></li>`).join("\n")}
</ol>`;
}

/** @param {CapexMapData} data */
export function spotlightsHtml(data) {
	const cards = [
		{ title: "Oracle", ticker: "ORCL", copy: "Fixture spotlight on Project Jupiter-style exposure." },
		{ title: "CoreWeave & neoclouds", ticker: "CRWV", copy: "Fixture secured vs contracted vs live bars." },
		{ title: "Miner-hosts", ticker: "IREN", copy: "Fixture miner-host secured/live gap." },
		{ title: "Hyperscaler scale", ticker: "MSFT", copy: "Fixture campus MW and quarterly capex." },
	];
	const byTicker = (t) => (data.sites || []).filter((s) => (s.tickers || []).includes(t));
	return `<div class="capex-spotlights">
${cards
	.map((c) => {
		const sites = byTicker(c.ticker);
		if (!sites.length && !(data.ticker_power || []).some((r) => r.ticker === c.ticker)) return "";
		const lead = sites[0];
		return `  <article class="capex-spotlight">
    <h3>${escapeHtml(c.title)}</h3>
    <p>${escapeHtml(c.copy)}</p>
    ${lead ? `<p class="capex-micro">${escapeHtml(lead.name)} · ${escapeHtml(lead.state)} · ${escapeHtml(lead.status)}</p>` : ""}
    <button type="button" class="capex-link-btn" data-capex-ticker="${escapeHtml(c.ticker)}">Show on globe</button>
  </article>`;
	})
	.filter(Boolean)
	.join("\n")}
</div>`;
}

/** @param {CapexMapData} data */
export function stressEventsHtml(data) {
	const events = data.events || [];
	return `<ul class="capex-events">
${events.map((e) => `  <li><time datetime="${escapeHtml(e.date)}">${escapeHtml(formatDate(e.date))}</time> <span class="capex-chip">${escapeHtml(e.kind)}</span> ${escapeHtml(e.text)} <span class="capex-micro">${escapeHtml(e.confidence)}</span></li>`).join("\n")}
</ul>`;
}

/** @param {CapexMapData} data */
export function changesHtml(data) {
	const changes = data.changes || [];
	const siteById = new Map((data.sites || []).map((s) => [s.id, s]));
	return `<ul class="capex-changes">
${changes
	.map((c) => {
		const site = siteById.get(c.site);
		const label = site?.name || c.site;
		return `  <li>${escapeHtml(label)}: ${escapeHtml(c.field)} ${escapeHtml(String(c.from ?? "—"))} → ${escapeHtml(c.to)}</li>`;
	})
	.join("\n")}
</ul>`;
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
	return `<svg class="capex-spend-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Monthly datacentre construction spend">
${bars}
</svg>`;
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

/** @param {CapexMapData} data */
export function methodologyHtml(data) {
	const sources = data.sources || [];
	return `<div class="capex-methodology">
  <p>Fixture methodology placeholder. Point-in-time sources listed below; unknowns stay blank.</p>
  <ul>${sources.map((s) => `<li>${escapeHtml(s.name)} (${escapeHtml(s.licence)}) · retrieved ${escapeHtml(s.retrieved)}</li>`).join("")}</ul>
  <p class="capex-micro">Analysis, not investment advice. NASA Blue Marble imagery credit in globe section.</p>
</div>`;
}
