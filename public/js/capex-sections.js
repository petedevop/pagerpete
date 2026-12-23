// @ts-check
// Capex page HTML: stress, filings, water, chart and methodology sections.

import { computeFindings } from "./capex-compute.js?v=e3a21e959c94";
import { formatBn, formatDate, formatMonth, heightScale, siteIsTroubled, TROUBLE_KINDS, tableScrollWrap } from "./capex-model.js?v=6b82ae48dd3b";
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
