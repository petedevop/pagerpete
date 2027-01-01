// @ts-check
// Capex page HTML: stress, filings, water, chart and methodology sections.

import { computeFindings } from "./capex-compute.js?v=ef60910373ec";
import { formatBn, formatDate, siteIsTroubled, TROUBLE_KINDS, tableScrollWrap } from "./capex-model.js?v=6b82ae48dd3b";
import { escapeHtml } from "./escape.js?v=83de26f862d2";

/** @typedef {import("./capex-model.js").CapexSite} CapexSite */
/** @typedef {import("./capex-model.js").CapexMapData} CapexMapData */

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
      <td><span class="capex-chip">${escapeHtml(r.kind.replace("_", " "))}</span></td>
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
	const changes = (data.changes || []).slice(0, 3);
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
	return `${tableScrollWrap(table, "Point-in-time field revisions")}${more > 0 ? `<p class="capex-micro"><a href="data-room/#changes">${more} more changes</a></p>` : ""}`;
}

/** @param {CapexMapData} data */
export function secCapexHtml(data) {
	const rows = data.capex || [];
	if (!rows.length) return `<p class="capex-empty">No SEC quarterly cash CapEx in this cut.</p>`;
	const latestByTicker = new Map();
	for (const r of rows) {
		if (!latestByTicker.has(r.ticker)) latestByTicker.set(r.ticker, r);
	}
	const tableRows = [...latestByTicker.values()].filter((r) => r.usd_bn > 0).sort((a, b) => b.usd_bn - a.usd_bn);
	const table = `<table class="capex-table">
  <caption class="visually-hidden">Latest reported quarterly CapEx</caption>
  <thead><tr><th scope="col">Ticker</th><th scope="col">Period end</th><th scope="col">Filed</th><th scope="col">Capex</th></tr></thead>
  <tbody>
${tableRows.map((r) => `    <tr><td>${escapeHtml(r.ticker)}</td><td>${escapeHtml(r.period_end || "")}</td><td>${escapeHtml(r.filed || "")}</td><td>${escapeHtml(formatBn(r.usd_bn))}</td></tr>`).join("\n")}
  </tbody>
</table>`;
	return `<p class="capex-section-intro">${rows.length} quarters of cash capex from SEC filings, each dated by the filing that first reported it.</p>
<details class="capex-fold">
<summary>Latest Quarter by Company</summary>
${tableScrollWrap(table, "Latest quarterly cash CapEx by ticker")}
</details>`;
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

/** @param {string} iso YYYY-MM or YYYY-MM-DD */
function quarterKey(iso) {
	const y = iso.slice(0, 4);
	const m = Number(iso.slice(5, 7));
	return `${y}-Q${Math.ceil(m / 3)}`;
}

/** @param {CapexMapData} data */
export function constructionChartSvg(data) {
	const spend = data.construction_spend || [];
	const capex = data.capex || [];
	if (!spend.length && !capex.length) return `<p class="capex-empty">No construction spend series.</p>`;
	/** @type {Map<string, { money: number, concrete: number }>} */
	const byQ = new Map();
	for (const r of capex) {
		const q = quarterKey(r.period_end || "");
		if (!q.includes("Q")) continue;
		const row = byQ.get(q) || { money: 0, concrete: 0 };
		row.money += r.usd_bn || 0;
		byQ.set(q, row);
	}
	for (const r of spend) {
		const q = quarterKey(r.month || "");
		const row = byQ.get(q) || { money: 0, concrete: 0 };
		row.concrete = r.usd_bn || 0;
		byQ.set(q, row);
	}
	const rows = [...byQ.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	const w = 480;
	const h = 160;
	const pad = 8;
	const moneyMax = Math.max(1, ...rows.map(([, v]) => v.money));
	const concreteMax = Math.max(1, ...rows.map(([, v]) => v.concrete));
	const step = (w - pad * 2) / Math.max(1, rows.length);
	const bars = rows
		.map(([q, v], i) => {
			const x = pad + i * step;
			const gap = Math.max(1, step * 0.12);
			const bw = Math.max(2, (step - gap * 2) / 2);
			const mh = ((h - pad * 2) * v.money) / moneyMax;
			const ch = ((h - pad * 2) * v.concrete) / concreteMax;
			return `<rect class="capex-spend-bar is-money" x="${x.toFixed(1)}" y="${(h - pad - mh).toFixed(1)}" width="${bw.toFixed(1)}" height="${mh.toFixed(1)}" data-quarter="${escapeHtml(q)}"><title>${escapeHtml(q)} money: ${escapeHtml(formatBn(v.money))}</title></rect><rect class="capex-spend-bar is-concrete" x="${(x + bw + gap).toFixed(1)}" y="${(h - pad - ch).toFixed(1)}" width="${bw.toFixed(1)}" height="${ch.toFixed(1)}" data-quarter="${escapeHtml(q)}"><title>${escapeHtml(q)} concrete: ${escapeHtml(formatBn(v.concrete))} annual rate</title></rect>`;
		})
		.join("");
	const latest = rows.slice(-1)[0];
	const srTable = `<table class="visually-hidden">
  <caption>Company cash capex against US private data centre construction, by quarter</caption>
  <thead><tr><th scope="col">Quarter</th><th scope="col">Money, $bn</th><th scope="col">Concrete, $bn annual rate</th></tr></thead>
  <tbody>
${rows.map(([q, v]) => `    <tr><th scope="row">${escapeHtml(q)}</th><td>${escapeHtml(formatBn(v.money))}</td><td>${escapeHtml(formatBn(v.concrete))}</td></tr>`).join("\n")}
  </tbody>
</table>`;
	return `<figure class="capex-spend-figure">
<p class="capex-spend-legend"><span class="is-money">Money</span> <span class="is-concrete">Concrete</span></p>
<svg class="capex-spend-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Company cash capex against US data centre construction, latest ${escapeHtml(latest?.[0] || "")}">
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
		{ label: "pipeline.json", href: "data/pipeline.json" },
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
<p class="capex-section-intro">${escapeHtml(e.note || "")} Mapped operating IT MW is ${escapeHtml(opMw)} (${escapeHtml(op)} of full build-out). The modelled 32-GPU research reservation draws about ${escapeHtml(String(e.supply.research_kw_modelled))} kW, so the fund constraint is reservable hours and colo, not national campus MW. Same utilised hours on demand would cost ${escapeHtml(formatUsd(e.research.ondemand_same_hours_usd))} against ${escapeHtml(formatUsd(e.research.compute_usd))} reserved-plus-burst. Queueing sketch: mean wait factor ${escapeHtml(String(e.reservation.queue_wait_factor_70))} at 70% utilisation, ${escapeHtml(String(e.reservation.queue_wait_factor_85))} at 85%.</p>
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
  <p>Point-in-time map as of ${escapeHtml(asOf)}. Power is IT load, the part that reaches the servers. Live power is what Epoch AI judges to be running, mostly from satellite images and filings. Full build-out is its forecast for every building it tracks. Money spent is its cost model applied to live power, not a figure the companies published. Campus points are town level where the street address isn't public.</p>
  <ul>${sources.map((s) => `<li><a href="${escapeHtml(s.url)}">${escapeHtml(s.name)}</a> (${escapeHtml(s.licence)}) · retrieved ${escapeHtml(s.retrieved)}</li>`).join("")}</ul>
  <p>Campus list, power and cost: Epoch AI Frontier Data Centers (CC-BY 4.0). Gas and nuclear layer: EIA-860M plants of 100 MW or more, planned and under construction (EIA status and plant_id kept). Construction spend: Census C30 private data-centre series (SAAR). Quarterly issuer CapEx: SEC XBRL company facts. Baseline water stress: WRI Aqueduct 4.0 (max bws_score among watersheds in the site's US state). Curated pauses, nuclear deals and headline context stats are hand-entered with source URLs and confidence tags.</p>
  <p class="capex-micro">Generated ${escapeHtml(formatDate(generated))}. Analysis, not investment advice. Map imagery: NASA Black Marble night lights (NASA GIBS); state outlines from the US Census.</p>
</div>`;
}
