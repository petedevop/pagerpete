/** "How This Feed Is Built": every figure comes from pipeline.json, written by the run itself. */
import { formatDate, formatGw } from "../../public/js/capex-model.js";
import { escapeHtml } from "../../public/js/escape.js";

const GITHUB = "https://github.com/petedevop";
const n = (v) => Number(v).toLocaleString("en-GB");
const sum = (o) => Object.values(o).reduce((a, v) => a + v, 0);
const link = (href, text) =>
	`<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;

/** What each crawl outcome means, and what happens next. */
const OUTCOMES = {
	read: ["Read", "Parsed to text, with a date where the page gives one"],
	no_text: [
		"Needs a browser",
		"Page builds itself with JavaScript. Not read yet",
	],
	scan: ["Scanned image", "PDF with no text in it. Needs OCR, not read yet"],
	refused: ["Refused", "The site said no, so I left it"],
	robots: ["Blocked by robots.txt", "Never requested"],
	gone: ["Gone", "Dead link, removed from the row's sources"],
	unreachable: ["No answer", "Timed out. Will try next run"],
	too_big: ["Over 25 MB", "Skipped"],
	viewer: ["In a file viewer", "Google Drive copies. Not crawled"],
	paywall: ["Paywalled", "Not attempted without a licence"],
	social: ["Social post", "Not used as evidence"],
};

/** @param {string[]} head @param {string[][]} rows cells are already escaped */
function table(label, head, rows) {
	return `<div class="capex-table-scroll" tabindex="0" role="region" aria-label="${label}"><table class="capex-table">
<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
<tbody>
${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("\n")}
</tbody></table></div>`;
}

/** @param {any} d */
function traceHtml(d) {
	const { raw, records, published: p } = d.trace;
	const parts = records.map((r) => r.mw);
	const total = parts.reduce((a, v) => a + v, 0);
	if (total !== p.mw_planned) {
		throw new Error("capex-pipeline: the traced filings no longer add up");
	}
	const fields = (rows) =>
		`<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
	return `<h3 class="capex-subsection-title">One Campus, Start to Finish</h3>
<p>The campus list has no owner for ${escapeHtml(raw.Name)} and only an address to place it by. Two Texas building registrations give ${parts.map((v) => `${v} MW`).join(" and ")}. Together that's ${total} MW, the same full build-out as the campus list.</p>
<div class="capex-trace">
<section><h4>As Collected</h4>${fields([
		["Name", escapeHtml(raw.Name)],
		["Owner", raw.Owner ? escapeHtml(raw.Owner) : "<em>blank</em>"],
		["Address", escapeHtml(raw.Address)],
		["Current power", escapeHtml(raw["Current power (MW)"])],
	])}</section>
<section><h4>As Filed With Texas</h4>${records
		.map((r) =>
			fields([
				[
					escapeHtml(r.building),
					`${link(r.url, r.number)}, ${r.mw} MW, $${(r.usd / 1e6).toFixed(1)}M, ${n(r.sqft)} sq ft`,
				],
				[
					"Due",
					`${escapeHtml(r.finish)}, ${escapeHtml(r.status.toLowerCase())}`,
				],
			]),
		)
		.join("")}</section>
<section><h4>As Delivered</h4>${fields([
		["operator", escapeHtml(p.operator)],
		["state, lat, lon", `${p.state}, ${p.lat}, ${p.lon}`],
		["mw_operating", String(p.mw_operating)],
		["mw_planned", String(p.mw_planned)],
		["capex_usd_bn", String(p.capex_usd_bn)],
	])}</section>
</div>`;
}

/** @param {any} d pipeline.json */
export function pipelineHtml(d) {
	const c = d.crawl;
	const t = d.texas;
	const rowsIn = d.feeds.reduce((a, f) => a + f.rows_in, 0);
	const rowsOut = d.feeds.reduce((a, f) => a + f.rows_out, 0);
	const fetched = c.outcomes.read + c.outcomes.no_text + c.outcomes.scan;
	const e = d.evidence;
	const judged = Object.entries(d.campuses).filter(([, v]) => v.agree);
	if (judged.some(([, v]) => v.agree.verdict === "unreviewed")) {
		throw new Error(
			"capex-pipeline: a proposed match is unreviewed (capex/curated/evidence_review.yaml)",
		);
	}
	const rejected = judged.filter(([, v]) => v.agree.verdict === "reject");
	const stages = [
		{
			name: "Collect",
			big: n(rowsIn),
			line: `rows from ${d.feeds.length} public feeds in ${d.feeds.length} different shapes`,
			body: table(
				"Feeds collected",
				["Feed", "Format", "Size", "Rows"],
				d.feeds.map((f) => [
					escapeHtml(f.name),
					escapeHtml(f.format),
					`${(f.bytes / 1e6).toFixed(1)} MB`,
					n(f.rows_in),
				]),
			),
		},
		{
			name: "Crawl",
			big: n(c.cited),
			line: `permits, filings, dockets and announcements across ${c.hosts} websites. ${n(fetched)} fetched, ${n(c.outcomes.read)} read`,
			open: true,
			body: `<p>These are the documents cited for each campus. The crawler reads robots.txt first, sends each site one request at a time with a pause between them, backs off when asked, and on later runs asks only for what changed. Raw files are kept with a SHA-256 hash, so I can parse them again without fetching them again.</p>
${table(
	"Crawl outcomes",
	["What came back", "Documents", "What I did"],
	Object.entries(c.outcomes).map(([k, v]) => [
		OUTCOMES[k][0],
		n(v),
		OUTCOMES[k][1],
	]),
)}`,
		},
		{
			name: "Parse",
			big: n(sum(c.figures)),
			line: `power, money and floor-area figures pulled from ${n(Math.round(c.words / 1000))},000 words`,
			body: `<p>${c.html} web pages and ${c.pdf} PDFs, turned into typed values in one unit each: ${n(c.figures.mw)} in megawatts, ${n(c.figures.usd_m)} in dollars, ${n(c.figures.sqft)} in square feet. Contact names and phone numbers are never read.</p>
<p>Texas has ${n(t.searched)} building projects on file since 2021. I searched them by cost, by name and by owner, read the likely ones and kept ${n(t.filings)} filings for data centres: $${n(Math.round(t.usd_bn))}B of building work and ${n(Math.round(t.sqft_m))} million square feet, counting each building once. ${n(t.not_in_name)} of them don't say so in the name. ${n(t.occupant_found)} have a named occupant, found by joining the state's tax register. ${n(t.costs_left_out)} have a cost that can't be right for the size, so the total leaves them out. <a href="data-room/#texas_filings">See every filing</a>.</p>
<p class="capex-micro">Copied from the Texas Department of Licensing and Regulation (www.tdlr.texas.gov) on ${escapeHtml(formatDate(t.date))}. Neither this site nor the information on it is endorsed by the State of Texas or any state agency.</p>`,
		},
		{
			name: "Clean",
			big: n(rowsOut),
			line: `rows kept out of ${n(rowsIn)}, with a reason logged for every one dropped`,
			body: `${table(
				"Rows kept and dropped",
				["Feed", "In", "Kept", "Dropped, and why"],
				d.feeds.map((f) => [
					escapeHtml(f.name),
					n(f.rows_in),
					n(f.rows_out),
					Object.entries(f.dropped)
						.map(([why, v]) => `${n(v)} ${escapeHtml(why)}`)
						.join("<br>"),
				]),
			)}
<p>${d.clean.confidence_tags} confidence tags were stripped out of company names. ${d.clean.blank_owner} campuses had no owner and ${d.clean.blank_address} had no address. ${d.clean.placed.by_hand} were placed by hand because their address was blank or wouldn't look up.</p>`,
		},
		{
			name: "Match",
			big: `${e.matched} of ${e.campuses}`,
			line: "campuses confirmed by name in a document they cite",
			body: `<p>A document counts if it gives the street address, or both the town and a company involved. Then the megawatts stated beside the name are compared with the feed. The code proposed ${e.proposed} matches within 10%. Each passage was then read: ${e.accepted} stood and ${e.rejected} were thrown out.</p>
${table(
	"Rejected matches",
	["Campus", "Feed", "Document", "Why it was rejected"],
	rejected.map(([, v]) => [
		escapeHtml(v.name),
		formatGw(v.agree.ours),
		link(v.agree.url, formatGw(v.agree.stated)),
		escapeHtml(v.agree.why),
	]),
)}
<p>${d.match.tickers} campuses are tied to a listed company, and ${d.match.plants_near} power plants sit within 50 km of one.</p>`,
		},
		{
			name: "Check",
			big: n(d.checks.reduce((a, r) => a + r.rows, 0)),
			line: `row checks under ${d.checks.length} rules. One failure stops the build`,
			body: table(
				"Checks",
				["Rule", "Rows checked"],
				d.checks.map((r) => [escapeHtml(r.check), n(r.rows)]),
			),
		},
	];
	return `<ol class="capex-stages">
${stages
	.map(
		(s) => `<li><details class="capex-stage"${s.open ? " open" : ""}>
<summary><span class="capex-stage-name">${s.name}</span> <span class="capex-stage-big">${s.big}</span> <span class="capex-stage-line">${s.line}</span></summary>
<div class="capex-stage-body">${s.body}</div>
</details></li>`,
	)
	.join("\n")}
</ol>
${traceHtml(d)}
<p class="capex-stage-links">Run of ${escapeHtml(formatDate(d.as_of))}. <a href="data/pipeline.json" download>Download the full crawl log</a>, or read the code in the pagerpete repo on ${link(GITHUB, "GitHub")}.</p>`;
}
