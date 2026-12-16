// @ts-check
import { escapeHtml } from "./escape.js?v=83de26f862d2";

/**
 * @typedef {object} CapexSite
 * @property {string} id
 * @property {string} name
 * @property {string} state
 * @property {number} lat
 * @property {number} lon
 * @property {string} status
 * @property {number} mw
 * @property {number} capex_bn
 * @property {string} [financing]
 * @property {string} [water_stress]
 * @property {string} [power_risk]
 * @property {string[]} [tickers]
 * @property {boolean} [flagged]
 * @property {boolean} [troubled]
 * @property {string} [online_month]
 */

/**
 * @typedef {object} CapexContextCard
 * @property {string} id
 * @property {"money"|"grid"|"market"} group
 * @property {string} title
 * @property {string} metric
 * @property {string} body
 */

/**
 * @typedef {object} CapexEvent
 * @property {string} id
 * @property {string} date
 * @property {string} title
 * @property {string} summary
 */

/**
 * @typedef {object} CapexChange
 * @property {string} id
 * @property {string} date
 * @property {string} site_id
 * @property {string} field
 * @property {string} before
 * @property {string} after
 * @property {string} [note]
 */

/**
 * @typedef {object} CapexGenerator
 * @property {string} id
 * @property {string} name
 * @property {number} lat
 * @property {number} lon
 * @property {number} mw
 * @property {string} fuel
 * @property {string} linked_site_id
 */

/**
 * @typedef {object} CapexNuclearDeal
 * @property {string} id
 * @property {string} title
 * @property {number} mw
 * @property {string} state
 * @property {string} site_id
 * @property {string} ticker
 */

/**
 * @typedef {object} TickerPowerRow
 * @property {string} ticker
 * @property {number} mw_secured
 * @property {number} mw_pipeline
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
 * @property {object[]} [tickers_capex]
 * @property {CapexLink[]} [links]
 * @property {CapexSpotlight[]} [spotlights]
 * @property {{ summary?: string, bullets?: string[] }} [methodology]
 * @property {{ label: string, href: string, kind?: string }[]} [downloads]
 * @property {string[]} [findings_seed]
 */

/** @param {string} status */
export function statusColor(status) {
	const s = String(status || "").toLowerCase();
	if (s === "operating" || s === "commissioning") return "status-ok";
	if (s === "construction" || s === "planning") return "status-warn";
	if (s === "paused" || s === "cancelled") return "status-crit";
	if (s === "announced" || s === "rumored") return "accent";
	return "text-muted";
}

/** @param {string} financing */
export function financingColor(financing) {
	const f = String(financing || "").toLowerCase();
	if (f === "equity" || f === "public") return "status-ok";
	if (f === "debt") return "status-warn";
	if (f === "hybrid") return "accent";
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
	const mw = sites.reduce((a, s) => a + (Number(s.mw) || 0), 0);
	const capex = sites.reduce((a, s) => a + (Number(s.capex_bn) || 0), 0);
	const states = new Set(sites.map((s) => s.state).filter(Boolean));
	const flagged = sites.filter((s) => s.flagged).length;
	const spend = data.construction_spend || [];
	const latest = spend[spend.length - 1];
	return {
		siteCount: sites.length,
		totalMw: mw,
		totalCapexBn: capex,
		stateCount: states.size,
		flaggedCount: flagged,
		latestSpendBn: latest?.usd_bn ?? null,
		latestSpendMonth: latest?.month ?? null,
	};
}

/** @param {CapexMapData} data */
export function computeFunnel(data) {
	const order = [
		"rumored",
		"announced",
		"planning",
		"construction",
		"commissioning",
		"operating",
		"paused",
		"cancelled",
	];
	const sites = data.sites || [];
	/** @type {Record<string, { count: number, mw: number, capex_bn: number }>} */
	const buckets = {};
	for (const st of order) buckets[st] = { count: 0, mw: 0, capex_bn: 0 };
	for (const s of sites) {
		const key = order.includes(s.status) ? s.status : "announced";
		buckets[key].count += 1;
		buckets[key].mw += Number(s.mw) || 0;
		buckets[key].capex_bn += Number(s.capex_bn) || 0;
	}
	return order.map((status) => ({ status, ...buckets[status] }));
}

/** @param {CapexMapData} data @param {number} [n] */
export function computeTop10(data, n = 10) {
	return [...(data.sites || [])]
		.sort((a, b) => (Number(b.capex_bn) || 0) - (Number(a.capex_bn) || 0))
		.slice(0, n);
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
			row.mw += Number(s.mw) || 0;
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
		map[st].mw += Number(s.mw) || 0;
		map[st].capex_bn += Number(s.capex_bn) || 0;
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
		if (filters.troubled && !s.troubled && !s.flagged) return false;
		if (filters.ticker && !(s.tickers || []).includes(filters.ticker)) return false;
		if (filters.month && s.online_month && s.online_month > filters.month) return false;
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
		sites: (data.sites || []).map((s) => ({
			id: s.id,
			name: s.name,
			state: s.state,
			lat: s.lat,
			lon: s.lon,
			status: s.status,
			mw: s.mw,
			capex_bn: s.capex_bn,
			flagged: !!s.flagged,
			troubled: !!(s.troubled || s.flagged),
			tickers: s.tickers || [],
		})),
		generators: (data.generators || []).map((g) => ({
			id: g.id,
			name: g.name,
			lat: g.lat,
			lon: g.lon,
			mw: g.mw,
			fuel: g.fuel,
			linked_site_id: g.linked_site_id,
		})),
		nuclear_deals: (data.nuclear_deals || []).map((n) => ({
			id: n.id,
			title: n.title,
			mw: n.mw,
			state: n.state,
			site_id: n.site_id,
			ticker: n.ticker,
		})),
		links: data.links || [],
		construction_spend: data.construction_spend || [],
	};
}

/** @param {CapexMapData} data */
export function headlineTiles(data) {
	const t = computeHeadlineTiles(data);
	const cells = [
		{ k: "Campuses", v: String(t.siteCount) },
		{ k: "Capacity", v: formatGw(t.totalMw) },
		{ k: "Capex", v: formatBn(t.totalCapexBn) },
		{ k: "States", v: String(t.stateCount) },
		{ k: "Flagged", v: String(t.flaggedCount) },
		{
			k: "Construction spend",
			v: t.latestSpendBn != null ? `${formatBn(t.latestSpendBn)} · ${formatMonth(t.latestSpendMonth || "")}` : "—",
		},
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
	.map(
		(c) => `  <article class="capex-context-card">
    <h3 class="capex-context-title">${escapeHtml(c.title)}</h3>
    <p class="capex-context-metric">${escapeHtml(c.metric)}</p>
    <p class="capex-context-body">${escapeHtml(c.body)}</p>
  </article>`,
	)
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
		return `  <div class="capex-funnel-row">
    <span class="capex-funnel-label capex-tone-${escapeHtml(col)}">${escapeHtml(r.status)}</span>
    <span class="capex-funnel-bar-wrap" style="--bar-h:${h}px"><span class="capex-funnel-bar capex-tone-${escapeHtml(col)}"></span></span>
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
		const dpm = dollarsPerMw(s.capex_bn, s.mw);
		const hint = dpm != null ? `$${Math.round(dpm / 1e6)}M/MW` : "";
		return `    <tr data-site-id="${escapeHtml(s.id)}" data-name="${escapeHtml(s.name)}" data-state="${escapeHtml(s.state)}" data-mw="${Number(s.mw)}" data-capex_bn="${Number(s.capex_bn)}">
      <td>${escapeHtml(s.name)}${hint ? `<span class="capex-micro"> ${escapeHtml(hint)}</span>` : ""}</td>
      <td>${escapeHtml(s.state)}</td>
      <td>${escapeHtml(formatGw(s.mw))}</td>
      <td>${escapeHtml(formatBn(s.capex_bn))}</td>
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
	const scale = heightScale(
		rows.flatMap((r) => [Number(r.mw_secured) || 0, Number(r.mw_pipeline) || 0]),
	);
	return `<div class="capex-secured">
${rows
	.map((r) => {
		const a = scale(r.mw_secured);
		const b = scale(r.mw_pipeline);
		return `  <div class="capex-secured-row">
    <span class="capex-secured-ticker">${escapeHtml(r.ticker)}</span>
    <span class="capex-secured-bars">
      <span class="capex-bar secured" style="--bar-h:${a}px" title="${escapeHtml(formatGw(r.mw_secured))} secured"></span>
      <span class="capex-bar pipeline" style="--bar-h:${b}px" title="${escapeHtml(formatGw(r.mw_pipeline))} pipeline"></span>
    </span>
    <span class="capex-secured-meta">${escapeHtml(formatGw(r.mw_secured))} / ${escapeHtml(formatGw(r.mw_pipeline))}</span>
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
${rows
	.map(
		(r) => `  <li><span class="capex-leaderboard-st">${escapeHtml(r.state)}</span> <span class="capex-leaderboard-mw">${escapeHtml(formatGw(r.mw))}</span> <span class="capex-leaderboard-meta">${escapeHtml(String(r.sites))} sites · ${escapeHtml(formatBn(r.capex_bn))}</span></li>`,
	)
	.join("\n")}
</ol>`;
}

/** @param {CapexMapData} data */
export function spotlightsHtml(data) {
	const spots = data.spotlights || [];
	const siteById = new Map((data.sites || []).map((s) => [s.id, s]));
	return `<div class="capex-spotlights">
${spots
	.map((sp) => {
		const site = siteById.get(sp.site_id);
		return `  <article class="capex-spotlight">
    <h3>${escapeHtml(sp.headline)}</h3>
    <p>${escapeHtml(sp.blurb)}</p>
    ${site ? `<p class="capex-micro">${escapeHtml(site.name)} · ${escapeHtml(site.state)}</p>` : ""}
    <button type="button" class="capex-globe-btn" data-capex-globe-site="${escapeHtml(sp.site_id)}">Show on globe</button>
  </article>`;
	})
	.join("\n")}
</div>`;
}

/** @param {CapexMapData} data */
export function stressEventsHtml(data) {
	const events = data.events || [];
	return `<ul class="capex-events">
${events
	.map(
		(e) => `  <li><time datetime="${escapeHtml(e.date)}">${escapeHtml(formatDate(e.date))}</time> <strong>${escapeHtml(e.title)}</strong> — ${escapeHtml(e.summary)}</li>`,
	)
	.join("\n")}
</ul>`;
}

/** @param {CapexMapData} data */
export function changesHtml(data) {
	const changes = data.changes || [];
	const siteById = new Map((data.sites || []).map((s) => [s.id, s]));
	return `<ul class="capex-changes">
${changes
	.map((c) => {
		const site = siteById.get(c.site_id);
		const label = site?.name || c.site_id;
		return `  <li><time datetime="${escapeHtml(c.date)}">${escapeHtml(formatDate(c.date))}</time> ${escapeHtml(label)}: ${escapeHtml(c.field)} ${escapeHtml(c.before)} → ${escapeHtml(c.after)}. ${escapeHtml(c.note || "")}</li>`;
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
	const scale = heightScale(rows.map((r) => r.usd_bn), h - pad * 2);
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
	const items = data.downloads || [];
	return `<ul class="capex-downloads">
${items
	.map(
		(d) => `  <li><a href="${escapeHtml(d.href)}" download>${escapeHtml(d.label)}</a> <span class="capex-micro">${escapeHtml(d.kind || "")}</span></li>`,
	)
	.join("\n")}
</ul>`;
}

/** @param {CapexMapData} data */
export function methodologyHtml(data) {
	const m = data.methodology || {};
	const bullets = m.bullets || [];
	return `<div class="capex-methodology">
  <p>${escapeHtml(m.summary || "")}</p>
  <ul>${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>
</div>`;
}