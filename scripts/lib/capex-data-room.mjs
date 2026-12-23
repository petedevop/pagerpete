/** The data room page: baked from datapackage.json, so it reads without JavaScript too. */
import { formatDate } from "../../public/js/capex-model.js";
import { headHtml, parseCsv, rowsHtml } from "../../public/js/data-room.js";
import { escapeHtml } from "../../public/js/escape.js";

const n = (v) => Number(v).toLocaleString("en-GB");
const BASE = "/case-studies/ai-datacentres/data/tables/";
const size = (b) =>
	b < 1e6
		? `${Math.max(1, Math.round(b / 1e3))} KB`
		: `${(b / 1e6).toFixed(1)} MB`;

/** One query per table that shows what it is for. Each one is run by a test. */
export const QUERIES = {
	campuses:
		"select state, sum(mw_operating) as live, sum(mw_planned) as planned\nfrom 'campuses.parquet' group by state order by planned desc",
	texas_filings:
		"select occupant, count(*) as filings, sum(usd) / 1e9 as usd_bn\nfrom 'texas_filings.parquet'\nwhere occupant is not null and cost_problem is null\ngroup by occupant order by usd_bn desc",
	texas_exemptions:
		"select occupants, count(*) as sites from 'texas_exemptions.parquet'\ngroup by occupants order by sites desc",
	generators:
		"select nearest_site, sum(mw) as gas_mw from 'generators.parquet'\nwhere technology like 'Natural Gas%' and km_to_site <= 50\ngroup by nearest_site order by gas_mw desc",
	company_facts:
		"-- what a backtest may see on 1 March 2025\nselect ticker, period_end, usd from 'company_facts.parquet'\nwhere measure = 'capex_paid' and known_on <= date '2025-03-01'\nqualify row_number() over (\n  partition by ticker, tag, period_start, period_end order by revision desc) = 1",
	construction_spend:
		"select month, usd_bn, usd_bn / lag(usd_bn, 12) over (order by month) - 1 as yoy\nfrom 'construction_spend.parquet' order by month desc",
	documents:
		"select outcome, count(*) as documents from 'documents.parquet'\ngroup by outcome order by documents desc",
	changes:
		"select field, count(*) as changes from 'changes.parquet'\ngroup by field order by changes desc",
};

/** @param {any} pkg datapackage.json */
export function roomTabsHtml(pkg) {
	return `<nav class="room-tabs" aria-label="Tables">
${pkg.resources
	.map(
		(r) =>
			`<a href="#${r.name}" data-table="${r.name}"${r.name === "campuses" ? ' aria-current="true"' : ""}><span class="room-tab-name">${escapeHtml(r.title)}</span> <span class="room-tab-rows">${n(r.rows)}</span></a>`,
	)
	.join("\n")}
</nav>`;
}

/** @param {any} pkg */
export function roomAboutHtml(pkg) {
	return pkg.resources
		.map(
			(
				r,
			) => `<section class="room-about${r.name === "campuses" ? " is-open" : ""}" id="${r.name}" aria-labelledby="${r.name}-h">
<h2 id="${r.name}-h">${escapeHtml(r.title)}</h2>
<p>${escapeHtml(r.description)} ${escapeHtml(r.grain)}. From ${r.sources.map((s) => `<a href="${escapeHtml(s.path)}">${escapeHtml(s.title)}</a>`).join(" and ")}.</p>
<div class="room-files"><a href="${BASE}${r.path}" download>CSV, ${size(r.bytes)}</a> <a href="${BASE}${r.parquet}" download>Parquet</a> <a href="${BASE}datapackage.json" download>Schema</a>
<details class="room-query"><summary>Query It</summary><pre><code>${escapeHtml(QUERIES[r.name])}</code></pre></details>
</div>
</section>`,
		)
		.join("\n");
}

const USE = {
	used: "Used",
	turned_down: "Turned down",
	not_needed: "Not needed",
};

/** @param {any} pkg */
export function roomSourcesHtml(pkg) {
	return `<div class="room-scroll" tabindex="0" role="region" aria-label="Source register"><table class="room-register">
<thead><tr><th scope="col">Source</th><th scope="col">Decision</th><th scope="col">Arrives as</th><th scope="col">Terms</th></tr></thead>
<tbody>
${pkg.source_register
	.map(
		(s) =>
			`<tr><td><a href="${escapeHtml(s.url)}">${escapeHtml(s.name)}</a></td><td>${USE[s.use]}</td><td>${escapeHtml(s.format)}</td><td>${escapeHtml(s.terms)}</td></tr>`,
	)
	.join("\n")}
</tbody></table></div>`;
}

/** The first rows of the first table, so the sheet is never empty. */
/** @param {any} pkg with `first`, the CSV of its first table */
export function roomSheetHtml(pkg) {
	const { fields } = pkg.resources[0].schema;
	const rows = parseCsv(pkg.first).slice(1, 13);
	return `<table><thead>${headHtml(fields)}</thead>
<tbody>${rowsHtml(fields, rows)}</tbody></table>`;
}

/** Texas asks for these words wherever its records are copied. */
/** @param {any} pkg with `texas`, the run summary */
export function roomNoticeHtml(pkg) {
	return `<p class="room-notice">Texas records were copied from the Texas Department of Licensing and Regulation (www.tdlr.texas.gov) and the Texas Comptroller of Public Accounts (comptroller.texas.gov) on ${escapeHtml(formatDate(pkg.texas.date))}. Neither this site nor the information on it is endorsed by the State of Texas or any state agency.</p>`;
}

export const ROOM_SECTIONS = [
	["ROOM_SHEET", roomSheetHtml],
	["ROOM_NOTICE", roomNoticeHtml],
	["ROOM_TABS", roomTabsHtml],
	["ROOM_ABOUT", roomAboutHtml],
	["ROOM_SOURCES", roomSourcesHtml],
];
