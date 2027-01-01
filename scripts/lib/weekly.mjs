/**
 * AI Data Centre Weekly: pure renderers from one issue JSON (content/weekly/issues).
 * No files, no clock. Every string from a source goes through escapeHtml.
 */
import {
	formatBn,
	formatGw,
	tableScrollWrap,
} from "../../public/js/capex-model.js";
import { escapeHtml as esc } from "../../public/js/escape.js";
import { roomNoticeHtml } from "./capex-data-room.mjs";

export const SITE = "https://pagerpete.com";
export const NAME = "AI Data Centre Weekly";
export const issuePath = (issue) => `/weekly/${issue.id}/`;
export const pdfName = (issue) => `ai-data-centre-weekly-${issue.id}.pdf`;

/* ---- words and figures ---- */

const DAY = { day: "numeric", month: "long", year: "numeric" };
const SHORT = { day: "numeric", month: "short", year: "numeric" };
const date = (iso, style = DAY) =>
	new Date(`${iso}T00:00:00Z`)
		.toLocaleDateString("en-GB", { ...style, timeZone: "UTC" })
		// en-GB writes "Sept"; every other month is three letters.
		.replace("Sept ", "Sep ");
export const longDate = (iso) => date(iso);
const shortDate = (iso) => date(iso, SHORT);
const month = (ym) => date(`${ym}-01`, { month: "short", year: "numeric" });

const num = (v) => (v == null ? "–" : Number(v).toLocaleString("en-GB"));
export function money(usd) {
	if (usd == null) return "–";
	if (usd >= 1e9) return `$${(usd / 1e9).toFixed(1)}B`;
	if (usd >= 1e6) return `$${Math.round(usd / 1e6)}M`;
	return `$${num(usd)}`;
}
const bn = (v) => (v == null ? "–" : formatBn(v));
const gw = (mw) => (mw == null ? "–" : formatGw(mw));
const many = (n, one, more = `${one}s`) => `${num(n)} ${n === 1 ? one : more}`;
const sum = (rows, key) => rows.reduce((a, r) => a + (r[key] ?? 0), 0);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const list = (words) =>
	words.length > 1
		? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`
		: (words[0] ?? "");

/** Signed change in words and signs, so it never depends on colour. */
function change({ now, prev }, format = num) {
	const d = Math.round((now - prev) * 100) / 100;
	if (!d) return "No change";
	return `${d > 0 ? "+" : "–"}${format(Math.abs(d))}`;
}

const SHORT_SOURCE = {
	epoch: "Epoch AI",
	eia860m: "EIA power plants",
	census_c30: "Census construction spending",
	sec_xbrl: "SEC filings",
	tdlr: "Texas building filings",
	texas_exempt: "the Texas tax register",
};

/** How much of the change in live power is estimated dates arriving. */
function live(issue) {
	const { now, prev } = issue.totals.mw_operating;
	const calendar = issue.campuses.changed
		.filter((c) => c.basis === "estimate_reached")
		.reduce(
			(a, c) => a + (c.mw_operating.now ?? 0) - (c.mw_operating.prev ?? 0),
			0,
		);
	return { now, prev, rise: now - prev, calendar };
}

function liveLine(issue) {
	const { now, prev, rise, calendar } = live(issue);
	if (!rise) return `Live power unchanged at ${gw(now)}.`;
	const move = `Live power ${rise > 0 ? "up" : "down"} from ${gw(prev)} to ${gw(now)}.`;
	if (rise > 0 && calendar >= rise)
		return `${move} All of the rise was already in Epoch AI's schedule at the last issue.`;
	if (rise > 0 && calendar > 0)
		return `${move} ${num(calendar)} MW of the rise is estimated dates arriving.`;
	return move;
}

/** At most six lines, by fixed rules, so a quiet week reads as quiet. */
export function shortVersion(issue) {
	const t = issue.texas;
	const lines = [];
	const late = t.new.filter((f) => f.late).length;
	const restated = t.revised.filter(
		(r) => !["status", "occupant"].includes(r.field),
	).length;
	lines.push(
		[
			t.new.length
				? `${many(t.new.length, "new Texas data centre filing")}, worth ${money(sum(t.new, "usd"))}.`
				: "No new Texas data centre filings.",
			late ? `${num(late)} registered earlier and only found now.` : "",
			restated
				? `${many(restated, "change")} to cost, size or dates on earlier filings.`
				: "",
		]
			.filter(Boolean)
			.join(" "),
	);
	if (t.watch.length)
		lines.push(
			`${many(t.watch.length, "more codenamed filing")} (${money(sum(t.watch, "usd"))}) could be data centres. Watch list, not counted.`,
		);
	lines.push(liveLine(issue));

	const { added, removed } = issue.campuses;
	const campus = (c) =>
		`${c.name} (${c.state})${c.mw_planned ? `, ${num(c.mw_planned)} MW planned` : ""}`;
	lines.push(
		[
			added.length
				? `${many(added.length, "campus", "campuses")} added: ${list(added.map(campus))}.`
				: "",
			removed.length
				? `${many(removed.length, "campus", "campuses")} removed: ${list(removed.map((c) => c.name))}.`
				: "",
		]
			.filter(Boolean)
			.join(" ") || "No campuses added or removed.",
	);

	const reg = issue.register.new.length;
	lines.push(
		reg
			? `${many(reg, "new name")} on the Texas tax register, ${num(issue.totals.register.now)} in all.`
			: "No new names on the Texas tax register.",
	);

	const names = (rows) => list(rows.map((s) => SHORT_SOURCE[s.id] ?? s.name));
	const same = issue.sources.filter((s) => !s.changed && !s.failed);
	const failed = issue.sources.filter((s) => s.failed);
	const last = [
		same.length ? `Nothing new from ${names(same)}.` : "",
		failed.length ? `Could not check ${names(failed)}.` : "",
	]
		.filter(Boolean)
		.join(" ");
	if (last) lines.push(last);
	return lines;
}

/** A figure and its unit stay on one line. */
const unit = (html) => html.replace(/(\d) (MW|GW)\b/g, "$1&nbsp;$2");

const shortList = (issue) =>
	`<ol class="wk-short">\n${shortVersion(issue)
		.map((l) => `<li>${unit(esc(l))}</li>`)
		.join("\n")}\n</ol>`;

/* ---- chart ---- */

const DAY_MS = 86_400_000;
/** A week counts as new when any of it falls after the last issue. */
const isNew = (week, since, cut) =>
	Date.parse(week.start) + 6 * DAY_MS > Date.parse(since) && week.start <= cut;

/** 52 bars. Sizes are SVG attributes: the site's CSP allows no inline styles. */
export function barsSvg(texas, since, cut) {
	const { weeks, median_week: median } = texas;
	const max = Math.max(1, ...weeks.map((w) => w.usd));
	const H = 120;
	const bars = weeks
		.map((w, i) => {
			const h = w.usd ? Math.max(1.5, (w.usd / max) * H) : 0.75;
			return `<rect${isNew(w, since, cut) ? ' class="is-new"' : ""} x="${i * 10 + 1}" y="${+(H - h).toFixed(2)}" width="8" height="${+h.toFixed(2)}"/>`;
		})
		.join("");
	const y = +(H - (median.usd / max) * H).toFixed(2);
	return `<svg class="wk-bars" viewBox="0 0 ${weeks.length * 10} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${bars}<path d="M0 ${y}H${weeks.length * 10}" vector-effect="non-scaling-stroke"/></svg>`;
}

function chartHtml(issue) {
	const { weeks, median_week: median } = issue.texas;
	const max = Math.max(0, ...weeks.map((w) => w.usd));
	const rows = weeks
		.map(
			(w) =>
				`<tr><th scope="row">${shortDate(w.start)}</th><td>${num(w.count)}</td><td>${money(w.usd)}</td></tr>`,
		)
		.join("");
	return `<figure class="wk-chart">
<figcaption>Texas data centre filings, dollars by week registered</figcaption>
<p class="wk-axis"><span>${money(max)}</span><span>Dashed line: median week, ${money(median.usd)}</span></p>
${barsSvg(issue.texas, issue.previous, issue.id)}
<p class="wk-axis"><span>${month(weeks[0].start.slice(0, 7))}</span><span>${month(weeks.at(-1).start.slice(0, 7))}</span></p>
<p class="wk-note">Amber: weeks since the last issue. As known today: late filings fill in older weeks.</p>
<div class="visually-hidden"><table><caption>Texas filings by week</caption><thead><tr><th scope="col">Week of</th><th scope="col">Filings</th><th scope="col">Value</th></tr></thead><tbody>${rows}</tbody></table></div>
</figure>`;
}

/* ---- tables ---- */

/** columns: [heading, isNumber]. rows: arrays of cell HTML, already escaped. */
function table(label, columns, rows, attrs = []) {
	const n = (i) => (columns[i][1] ? ' class="num"' : "");
	return tableScrollWrap(
		`<table class="wk-table">
<thead><tr>${columns.map((c, i) => `<th scope="col"${n(i)}>${c[0]}</th>`).join("")}</tr></thead>
<tbody>
${rows
	.map(
		(cells, r) =>
			`<tr${attrs[r] ?? ""}>${cells
				.map((c, i) =>
					i ? `<td${n(i)}>${c}</td>` : `<th scope="row">${c}</th>`,
				)
				.join("")}</tr>`,
	)
	.join("\n")}
</tbody>
</table>`,
		label,
	);
}

/** A name with a quieter second line under it. */
const two = (main, sub) =>
	`${main}${sub ? `<span class="wk-sub">${sub}</span>` : ""}`;
const link = (url, words) =>
	url ? `<a href="${esc(url)}">${esc(words)}</a>` : esc(words);
const dot = (parts) => parts.filter(Boolean).map(esc).join(" · ");
const quiet = (words) => `<p class="wk-quiet">${words}</p>`;

/** "Texas building filings checked 30 December 2026." with what happened. */
function checked(issue, id) {
	const s = issue.sources.find((x) => x.id === id);
	if (!s?.checked) return "";
	const who = esc(SHORT_SOURCE[id]);
	if (s.failed)
		return `I could not reach ${who} this week. Last good copy: ${longDate(s.checked)}.`;
	return `${cap(who.replace(/^the /, ""))} checked ${longDate(s.checked)}${s.changed ? "" : "; same data as the last issue"}.`;
}

const section = (id, title, body) =>
	`<section class="wk-section" aria-labelledby="${id}-h">
<h2 id="${id}-h">${title}</h2>
${body}
</section>`;

function scorecard(issue) {
	const t = issue.totals;
	const rows = [
		["campuses", "Campuses", num, num],
		["mw_operating", "Live Power", gw, gw],
		["mw_planned", "Planned Power", gw, gw],
		["capex_usd_bn", "Spent So Far", bn, bn],
		["flagged_mw", "Power at Flagged Campuses", gw, gw],
		["texas_filings", "Texas Filings", num, num],
		["texas_usd_bn", "Value of Texas Filings", bn, bn],
		["register", "Tax Register Names", num, num],
		["construction_usd_bn", "Construction Spending", bn, bn],
	];
	const { rise, calendar } = live(issue);
	const c = t.construction_usd_bn;
	return `${table(
		"Scorecard",
		[["Measure"], ["Now", true], ["Last Issue", true], ["Change", true]],
		rows.map(([key, label, format, delta]) => [
			label,
			format(t[key].now),
			format(t[key].prev),
			change(t[key], delta),
		]),
		rows.map(([key]) => ` data-total="${key}"`),
	)}
<p class="wk-note">${
		rise > 0 && calendar >= rise
			? "Live power rose because estimated dates arrived. "
			: ""
	}Spend and power are Epoch AI estimates. Construction spending is the Census annual rate for ${month(c.month)}.</p>`;
}

function texas(issue) {
	const t = issue.texas;
	const filing = (f) =>
		two(
			link(f.url, f.project),
			dot([
				f.building,
				f.owner,
				[f.city, f.county && `${f.county} County`].filter(Boolean).join(", "),
				`registered ${shortDate(f.registered)}`,
				f.number,
				f.late ? "found late" : "",
			]),
		);
	const money3 = [["Filing"], ["Sq Ft", true], ["Cost", true]];
	const row = (f) => [filing(f), num(f.sqft), money(f.usd)];

	const added = t.new.length
		? `<p>${many(t.new.length, "new filing")}, ${money(sum(t.new, "usd"))} in all.</p>
${table("New Texas filings", money3, t.new.map(row))}`
		: quiet(`No new filings since the last issue. ${checked(issue, "tdlr")}`);

	const value = (field, v) => {
		if (v == null || v === "") return "none";
		if (field === "usd") return money(v);
		if (field === "sqft") return num(v);
		if (field === "finish") return shortDate(v);
		return esc(v);
	};
	const FIELD = {
		usd: "Cost",
		sqft: "Floor area",
		finish: "Finish date",
		occupant: "Occupant",
		status: "Status",
	};
	const revised = t.revised.length
		? `<h3>Changed Filings</h3>
${table(
	"Changed Texas filings",
	[["Filing"], ["What Changed"]],
	t.revised.map((r) => [
		two(link(r.url, r.project), dot([r.city, r.number])),
		`${FIELD[r.field] ?? esc(r.field)}: ${value(r.field, r.prev)} to ${value(r.field, r.next)}`,
	]),
)}`
		: "";

	const watch = t.watch.length
		? `<h3>Watch List</h3>
<p class="wk-flag"><strong>Not counted.</strong> ${many(t.watch.length, "filing")}, ${money(sum(t.watch, "usd"))}. Each is a new build of $100M or more under a codename, with nothing yet that proves it is a data centre. None is in any total here.</p>
${table(
	"Watch list, not counted",
	money3,
	t.watch.map((f) => row(f)),
)}`
		: "";

	return `${added}
${chartHtml(issue)}
${watch}
${revised}`;
}

function register(issue) {
	const r = issue.register;
	const who = (rows) => (rows?.length ? rows.join("; ") : "none");
	const added = r.new.length
		? table(
				"New names on the tax register",
				[["Name"], ["Effective", true]],
				r.new.map((x) => [
					two(
						esc(x.name),
						dot([
							who(x.occupants),
							x.registration,
							x.large_project ? "large project" : "",
						]),
					),
					x.effective ? shortDate(x.effective) : "–",
				]),
			)
		: quiet(
				`No new names since the last issue. ${checked(issue, "texas_exempt")}`,
			);
	const changed = r.changed.length
		? `<h3>Changed Entries</h3>
${table(
	"Changed register entries",
	[["Name"], ["What Changed"]],
	r.changed.map((x) => [
		two(esc(x.name), esc(x.registration)),
		`${cap(esc(x.field))}: ${esc(who(x.prev))} to ${esc(who(x.next))}`,
	]),
)}`
		: "";
	const removed = r.removed.length
		? `<p>Left the register: ${esc(list(r.removed.map((x) => x.name)))}.</p>`
		: "";
	return `${added}${changed}${removed}`;
}

const BASIS = {
	estimate_reached: "Estimated date reached",
	new_information: "New information",
};

function campuses(issue) {
	const c = issue.campuses;
	const where = (x) => dot([x.state, x.operator, (x.tickers ?? []).join(", ")]);
	const added = c.added.length
		? `<h3>Added</h3>
${table(
	"Campuses added",
	[["Campus"], ["Planned MW", true], ["First Power", true]],
	c.added.map((x) => [
		two(link(x.url, x.name), where(x)),
		num(x.mw_planned),
		x.first_power ? month(x.first_power) : "–",
	]),
)}`
		: "";
	const removed = c.removed.length
		? `<h3>Removed</h3>
<p>${esc(list(c.removed.map((x) => `${x.name} (${x.state})`)))}.</p>`
		: "";
	const moved = (p) => p.now !== p.prev;
	const note = (x) =>
		dot([
			x.state,
			(x.tickers ?? []).join(", "),
			moved(x.status)
				? `${cap(x.status.prev ?? "new")} to ${x.status.now}`
				: "",
			moved(x.mw_planned)
				? `planned ${num(x.mw_planned.prev)} to ${num(x.mw_planned.now)} MW`
				: "",
			moved(x.flags) && x.flags.now.join() !== x.flags.prev.join()
				? `flags: ${x.flags.now.join(", ") || "cleared"}`
				: "",
		]);
	const changed = c.changed.length
		? `<h3>Changed</h3>
${table(
	"Campuses changed",
	[["Campus"], ["Live MW", true], ["Why", false]],
	c.changed.map((x) => [
		two(link(x.url, x.name), note(x)),
		x.mw_operating.now === x.mw_operating.prev
			? num(x.mw_operating.now)
			: `${num(x.mw_operating.prev ?? 0)} to ${num(x.mw_operating.now ?? 0)}`,
		BASIS[x.basis] ?? esc(x.basis),
	]),
)}`
		: "";
	return (
		`${added}${changed}${removed}` ||
		quiet(`No campus was added, removed or changed. ${checked(issue, "epoch")}`)
	);
}

function percent(now, before) {
	if (now == null || !before) return "–";
	const p = Math.round((now / before - 1) * 100);
	return p ? `${p > 0 ? "+" : "–"}${num(Math.abs(p))}%` : "0%";
}

function filings(issue) {
	const s = issue.sec;
	const fresh = s.filings.length
		? table(
				"New SEC filings",
				[["Company"], ["Form"], ["Public On", true]],
				s.filings.map((f) => [
					two(esc(f.ticker), link(f.url, f.accession)),
					esc(f.form),
					shortDate(f.known_on),
				]),
			)
		: quiet(
				`No new SEC filings from the ${num(issue.companies.length)} companies. ${checked(issue, "sec_xbrl")}`,
			);
	const restated = s.restated.length
		? `<h3>Restated Figures</h3>
${table(
	"Restated figures",
	[["Company"], ["Was", true], ["Now", true]],
	s.restated.map((r) => [
		two(
			link(r.url, r.ticker),
			dot([r.measure, `to ${shortDate(r.period_end)}`]),
		),
		money(r.usd.prev),
		money(r.usd.now),
	]),
)}`
		: "";
	const spent = issue.companies.filter((c) => c.capex);
	const quarters = spent.length
		? `<h3>Quarterly Capex</h3>
${table(
	"Quarterly capex",
	[["Company"], ["Capex", true], ["On Quarter", true], ["On Year", true]],
	spent.map(({ ticker, capex: c }) => [
		two(esc(ticker), `to ${shortDate(c.period_end)}`),
		bn(c.usd_bn),
		percent(c.usd_bn, c.prev_quarter_bn),
		percent(c.usd_bn, c.year_ago_bn),
	]),
)}
<p class="wk-note">One quarter at a time, as filed. Quarter ends differ by company.</p>`
		: "";
	return `${fresh}${restated}${quarters}`;
}

function power(issue) {
	const p = issue.power;
	const rows = [
		...p.added.map((g) => [g, "Joined the planned list"]),
		...p.changed.map((g) => {
			const moves = ["mw", "status", "online"]
				.filter((k) => g[k] && g[k].now !== g[k].prev)
				.map(
					(k) =>
						`${{ mw: "MW", status: "Status", online: "Online date" }[k]}: ${esc(g[k].prev ?? "none")} to ${esc(g[k].now ?? "none")}`,
				);
			return [g, moves.join("; ")];
		}),
		...p.removed.map((g) => [g, "Left the planned list"]),
	];
	if (!rows.length)
		return quiet(
			`No power plant within 50 km of a campus changed. ${checked(issue, "eia860m")}`,
		);
	const mw = (g) => (typeof g.mw === "object" ? g.mw?.now : g.mw);
	return `${table(
		"Power plants near campuses",
		[["Plant"], ["MW", true], ["What Changed"]],
		rows.map(([g, what]) => [
			two(
				esc(g.plant),
				dot([g.state, g.technology, g.site_name && `near ${g.site_name}`]),
			),
			num(mw(g)),
			what,
		]),
	)}
<p class="wk-note">A plant leaves the planned list when it opens or is withdrawn.</p>`;
}

function byCompany(issue) {
	const rows = issue.companies;
	const mw = (c, key) => {
		if (!c.campuses) return "–";
		const { now, prev } = c[key];
		return two(num(now), now === prev ? "" : change(c[key]));
	};
	return `${table(
		"Power and capex by company",
		[
			["Company"],
			["Live MW", true],
			["Planned MW", true],
			["Latest Capex", true],
		],
		rows.map((c) => [
			two(
				esc(c.ticker),
				c.campuses ? many(c.campuses, "campus", "campuses") : "",
			),
			mw(c, "mw_operating"),
			mw(c, "mw_planned"),
			c.capex
				? two(bn(c.capex.usd_bn), `to ${shortDate(c.capex.period_end)}`)
				: "–",
		]),
		rows.map((c) => ` data-company="${esc(c.ticker)}"`),
	)}
<p class="wk-note">Rows don&#39;t add up: a campus counts for every company on it.</p>`;
}

function calendar(issue) {
	if (!issue.calendar.length)
		return quiet("No dated releases in the next 45 days.");
	return `<ul class="wk-dates">
${issue.calendar
	.map(
		(e) =>
			`<li><time datetime="${esc(e.date)}">${shortDate(e.date)}</time> <span>${link(e.url, e.what)}</span> <em>${e.kind === "official" ? "Official" : "Expected"}</em></li>`,
	)
	.join("\n")}
</ul>
<p class="wk-note">Expected dates are a year after the company filed the same quarter. They are guesses.</p>`;
}

function method(issue) {
	const state = (s) =>
		s.failed ? "Could not reach" : s.changed ? "New data" : "No change";
	const tdlr = issue.sources.find((s) => s.id === "tdlr");
	return `${table(
		"Sources",
		[["Source"], ["Checked", true], ["Since Last Issue", true]],
		issue.sources.map((s) => [
			link(s.url, s.name),
			s.checked ? shortDate(s.checked) : "–",
			state(s),
		]),
	)}
<ul class="wk-method">
<li>Each issue is compared with what the last one saved, on ${longDate(issue.previous)} for this one.</li>
<li>A campus move is marked as an estimated date reached when the new figure was already in last issue&#39;s timeline. Anything else is new information.</li>
<li>Texas totals leave out costs that can&#39;t be right for the floor area. Watch list filings are in no total.</li>
<li>A published issue is not edited. Corrections go in the next one.</li>
</ul>
${roomNoticeHtml({ texas: { date: tdlr?.checked ?? issue.id } })}
<p class="wk-note">Campus, power and spend figures are estimates from <a href="https://epoch.ai/data/data-centers">Epoch AI, Frontier Data Centers</a>, used under <a href="https://creativecommons.org/licenses/by/4.0/">CC-BY 4.0</a>.</p>
<p class="wk-note">Analysis, not investment advice.</p>`;
}

/* ---- pages ---- */

function page({ path, title, description, image, imageAlt, body }) {
	const url = `${SITE}${path}`;
	const meta = (attr, key, value) =>
		`  <meta ${attr}="${key}" content="${esc(value)}">`;
	return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="dark light">
  <meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
${meta("name", "description", description)}
  <title>${esc(title)} | Pager Pete</title>
  <link rel="canonical" href="${url}">
${meta("property", "og:type", "article")}
${meta("property", "og:site_name", "Pager Pete")}
${meta("property", "og:title", `${title} | Pager Pete`)}
${meta("property", "og:description", description)}
${meta("property", "og:url", url)}
${meta("property", "og:image", image)}
${meta("name", "twitter:card", "summary_large_image")}
${meta("name", "twitter:title", `${title} | Pager Pete`)}
${meta("name", "twitter:description", description)}
${meta("name", "twitter:image", image)}
${meta("name", "twitter:image:alt", imageAlt)}
  <link rel="alternate" type="application/atom+xml" title="${NAME}" href="/weekly/feed.xml">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/site.css">
  <link rel="stylesheet" href="/css/pages.css">
  <link rel="stylesheet" href="/css/weekly.css">
</head>
<body class="page-docs page-shell page-weekly page-map">
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="site-header" aria-label="Pager Pete">
    <a href="/" class="site-brand" aria-label="Pager Pete, home">Pager Pete</a>
    <nav aria-label="Primary">
      <a href="/data/" aria-label="Alternative data for funds">Data for Funds</a>
      <a href="/case-studies/ai-datacentres/">CapEx Map</a>
      <a href="/weekly/"${path === "/weekly/" ? ' aria-current="page"' : ""}>Weekly</a>
      <a href="/data/#pricing" aria-label="Monthly plans and pricing">Pricing</a>
      <a href="/data/#page" aria-label="Message Pete — send me a message">Message Pete</a>
    </nav>
  </header>
  <main id="main" class="content-page">
${body}
  </main>
  <footer class="site-footer">
    <p class="micro">Analysis, not investment advice · <a href="/">Pager Pete</a></p>
  </footer>
</body>
</html>
`;
}

const pitch = `<aside class="wk-pitch">
<p><strong>I build these for funds.</strong> Your sources, your companies, delivered to you every week. You own the data and the code.</p>
<p class="wk-actions"><a class="btn btn-primary" href="/data/#page">Message Pete</a> <a class="btn" href="/data/#pricing">See Plans</a></p>
</aside>`;

const ogImage = (issue) => `${SITE}${issuePath(issue)}og.png`;
const described = (issue) => shortVersion(issue).slice(0, 2).join(" ");

export function issueHtml(issue) {
	const at = issuePath(issue);
	const body = `<article class="wk">
<header class="wk-mast">
<p class="wk-kicker"><a href="/weekly/">All issues</a></p>
<h1>${NAME}</h1>
<p class="wk-strip"><span>Issue ${num(issue.number)}</span> <span>${longDate(issue.id)}</span> <span>Compared with ${longDate(issue.previous)}</span></p>
${issue.headline ? `<p class="wk-headline">${esc(issue.headline)}</p>` : ""}
<p class="wk-downloads"><a href="${at}${pdfName(issue)}">PDF</a> <a href="${at}changes.csv" download>Changes, CSV</a> <a href="${at}issue.json">Issue, JSON</a> <a href="/weekly/feed.xml">Feed</a></p>
</header>
${section("short", "The Short Version", shortList(issue))}
${issue.note ? section("note", "Pete&#39;s Note", `<p class="wk-letter">${esc(issue.note)}</p>`) : ""}
${section("score", "Scorecard", scorecard(issue))}
${section("texas", "Texas Filings", texas(issue))}
${section("register", "Tax Register", register(issue))}
${section("campuses", "Campuses", campuses(issue))}
${section("filings", "Company Filings", filings(issue))}
${section("power", "Power", power(issue))}
${section("companies", "By Company", byCompany(issue))}
${section("next", "What&#39;s Next", calendar(issue))}
${section("method", "Sources and Method", method(issue))}
${pitch}
</article>`;
	return page({
		path: at,
		title: `${NAME}, issue ${issue.number}`,
		description: described(issue),
		image: ogImage(issue),
		imageAlt: `${NAME}, issue ${issue.number}, ${longDate(issue.id)}.`,
		body,
	});
}

/** @param {any[]} issues newest first */
export function indexHtml(issues) {
	const [latest] = issues;
	const at = issuePath(latest);
	const body = `<article class="wk">
<header class="wk-mast">
<h1>${NAME}</h1>
<p class="wk-strip"><span>Free</span> <span>Public sources only</span> <span>One issue a week</span></p>
<p class="wk-lede">What moved in US AI data centres: Texas building filings, the state tax register, company filings, campuses and power. Each issue is compared with the one before, and says where every figure came from.</p>
</header>
${section(
	"latest",
	`Issue ${num(latest.number)}, ${longDate(latest.id)}`,
	`${latest.headline ? `<p class="wk-headline">${esc(latest.headline)}</p>` : ""}
${shortList(latest)}
<p class="wk-actions"><a class="btn btn-primary" href="${at}">Read the Full Issue</a> <a class="btn" href="${at}${pdfName(latest)}">Download the PDF</a></p>
${chartHtml(latest)}`,
)}
${section(
	"archive",
	"All Issues",
	`<ul class="wk-dates">
${issues
	.map(
		(i) =>
			`<li><time datetime="${i.id}">${shortDate(i.id)}</time> <span><a href="${issuePath(i)}">Issue ${num(i.number)}${i.headline ? `: ${esc(i.headline)}` : ""}</a></span></li>`,
	)
	.join("\n")}
</ul>
<p class="wk-note">Follow along with the <a href="/weekly/feed.xml">Atom feed</a>.</p>`,
)}
${pitch}
</article>`;
	return page({
		path: "/weekly/",
		title: NAME,
		description:
			"A free weekly note on US AI data centres: Texas filings, the tax register, company filings, campuses and power, with every source.",
		image: ogImage(latest),
		imageAlt: `${NAME}, issue ${latest.number}, ${longDate(latest.id)}.`,
		body,
	});
}

/** The block on the case study page. */
export function thisWeekHtml(issue) {
	return `<section class="capex-section capex-week" aria-labelledby="capex-week-h">
<h2 id="capex-week-h">This Week</h2>
<ul>
${shortVersion(issue)
	.map((l) => `<li>${unit(esc(l))}</li>`)
	.join("\n")}
</ul>
<p><a href="${issuePath(issue)}">Read issue ${num(issue.number)} of ${NAME}</a></p>
</section>`;
}

/* ---- data files ---- */

/** @param {any[]} issues newest first */
export function feedXml(issues) {
	const entry = (i) => `  <entry>
    <id>${SITE}${issuePath(i)}</id>
    <title>${esc(`Issue ${i.number}${i.headline ? `: ${i.headline}` : ""}`)}</title>
    <link href="${SITE}${issuePath(i)}"/>
    <updated>${esc(i.cut_at)}</updated>
    <summary>${esc(shortVersion(i).join(" "))}</summary>
  </entry>`;
	return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${SITE}/weekly/</id>
  <title>${NAME}</title>
  <link href="${SITE}/weekly/"/>
  <link rel="self" href="${SITE}/weekly/feed.xml"/>
  <updated>${esc(issues[0].cut_at)}</updated>
  <author><name>Pager Pete</name></author>
${issues.map(entry).join("\n")}
</feed>
`;
}

export function latestJson(issue) {
	const { id, number, cut_at, headline } = issue;
	return `${JSON.stringify({ id, number, url: `${SITE}${issuePath(issue)}`, cut_at, headline, short_version: shortVersion(issue) }, null, 1)}\n`;
}

/** One tidy table of everything that moved. */
export function changesCsv(issue) {
	const out = [
		["section", "name", "field", "before", "after", "basis", "source"],
	];
	const add = (...row) => out.push(row);
	const { campuses: c, texas: t, register: r, sec, power: p } = issue;
	for (const x of c.added)
		add("campuses", x.name, "added", "", x.mw_planned, "", x.url);
	for (const x of c.removed) add("campuses", x.name, "removed");
	for (const x of c.changed)
		for (const key of [
			"status",
			"mw_operating",
			"mw_planned",
			"capex_usd_bn",
			"flags",
		]) {
			const { now, prev } = x[key];
			if (String(now ?? "") !== String(prev ?? ""))
				add("campuses", x.name, key, prev, now, x.basis, x.url);
		}
	for (const f of t.new)
		add("texas", `${f.number} ${f.project}`, "new, usd", "", f.usd, "", f.url);
	for (const f of t.revised)
		add(
			"texas",
			`${f.number} ${f.project}`,
			f.field,
			f.prev,
			f.next,
			"",
			f.url,
		);
	for (const f of t.watch)
		add(
			"watch list",
			`${f.number} ${f.project}`,
			"new, usd",
			"",
			f.usd,
			"not counted",
			f.url,
		);
	const registry = issue.sources.find((s) => s.id === "texas_exempt")?.url;
	for (const x of r.new)
		add("tax register", x.name, "added", "", x.registration, "", registry);
	for (const x of r.removed)
		add("tax register", x.name, "removed", x.registration, "", "", registry);
	for (const x of r.changed)
		add(
			"tax register",
			x.name,
			x.field,
			x.prev.join("; "),
			x.next.join("; "),
			"",
			registry,
		);
	for (const f of sec.filings)
		add("sec", f.ticker, "new filing", "", f.accession, "", f.url);
	for (const f of sec.restated)
		add(
			"sec",
			f.ticker,
			`${f.measure} to ${f.period_end}`,
			f.usd.prev,
			f.usd.now,
			"restated",
			f.url,
		);
	const eia = issue.sources.find((s) => s.id === "eia860m")?.url;
	for (const g of p.added) add("power", g.plant, "added", "", g.mw, "", eia);
	for (const g of p.removed)
		add("power", g.plant, "left the planned list", g.mw, "", "", eia);
	for (const g of p.changed)
		for (const key of ["mw", "status", "online"])
			if (g[key] && g[key].now !== g[key].prev)
				add("power", g.plant, key, g[key].prev, g[key].now, "", eia);
	// A leading = + - or @ would run as a formula in a spreadsheet.
	const cell = (v) => {
		const s = String(v ?? "").replace(/^[=+\-@]/, "'$&");
		return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
	};
	return `${out
		.map((row) => Array.from({ length: 7 }, (_, i) => cell(row[i])).join(","))
		.join("\n")}\n`;
}
