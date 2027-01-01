/** Homepage case study block: figures, first record and map data, all from content/capex. */
import {
	formatBn,
	formatGw,
	siteCapexBn,
	siteItOperatingMw,
	siteItPlannedMw,
	siteOperatingMw,
	sitePlannedMw,
} from "../../public/js/capex-model.js";
import { escapeHtml } from "../../public/js/escape.js";

/** The four biggest listed spenders, summed for the latest quarter they all report. */
const HYPERSCALERS = ["AMZN", "GOOGL", "META", "MSFT"];
export const RECORD_FIELDS = [
	"operator",
	"state",
	"spent so far",
	"ticker",
	"sources",
];

/** @param {any} data */
export function hyperscalerQuarter(data) {
	const rows = HYPERSCALERS.map(
		(t) =>
			data.capex
				.filter((r) => r.ticker === t)
				.sort((a, b) => b.period_end.localeCompare(a.period_end))[0],
	);
	const end = rows[0]?.period_end;
	if (!end || rows.some((r) => r?.period_end !== end)) {
		throw new Error(
			"capex-home: hyperscalers do not share a latest quarter; pick one by hand",
		);
	}
	const quarter = Math.ceil(Number(end.slice(5, 7)) / 3);
	return {
		usdBn: rows.reduce((a, r) => a + r.usd_bn, 0),
		label: `Q${quarter} ${end.slice(0, 4)}`,
	};
}

/** @param {any} s */
function record(s) {
	return [
		s.operator || "Not disclosed",
		s.state,
		siteCapexBn(s) ? formatBn(siteCapexBn(s)) : "Not live yet",
		(s.tickers || []).join(", ") || "Not US listed",
		`${s.sources.length} on file`,
	];
}

/** Big figure, then the words after it. @param {any} s @returns {[string, string]} */
function power(s) {
	const full = formatGw(sitePlannedMw(s));
	return siteOperatingMw(s)
		? [formatGw(siteOperatingMw(s)), `live of ${full}`]
		: [full, "planned, none live yet"];
}

/** @param {any} data @param {any} dots */
export function homeMapData(data, dots) {
	const sites = [...data.sites]
		.sort(
			(a, b) =>
				siteCapexBn(b) - siteCapexBn(a) || sitePlannedMw(b) - sitePlannedMw(a),
		)
		.map((s) => ({
			name: shortCampusName(s.name),
			lat: s.lat,
			lon: s.lon,
			mw: sitePlannedMw(s),
			live: siteOperatingMw(s),
			power: power(s),
			row: record(s),
		}));
	return { dots, sites };
}

/** @param {any} data */
export function homeStatsHtml(data) {
	const q = hyperscalerQuarter(data);
	const live = data.sites.reduce((a, s) => a + siteItOperatingMw(s), 0);
	const full = data.sites.reduce((a, s) => a + siteItPlannedMw(s), 0);
	const stats = [
		[String(data.sites.length), "US campuses mapped"],
		[formatGw(live), `live, of ${formatGw(full)} planned`],
		[`$${Math.round(q.usdBn)}B`, `hyperscaler capex, ${q.label}`],
	];
	return stats
		.map(
			([v, k]) =>
				`          <li><span class="home-proof-stat-v">${escapeHtml(v)}</span> ${escapeHtml(k)}</li>`,
		)
		.join("\n");
}

/** Keep the record title on one line beside the map controls. @param {string} name */
export function shortCampusName(name) {
	return String(name)
		.replace(/ Greenfield site$/i, "")
		.replace(/^Anthropic-Amazon /, "Anthropic ");
}

/** @param {any} data */
export function homeRecordHtml(data) {
	const first = homeMapData(data, null).sites[0];
	return `            <div class="home-proof-head">
            <h3>${escapeHtml(first.name)}</h3>
            <div class="home-proof-controls" role="group" aria-label="Browse campuses">
              <button type="button" class="home-proof-btn" aria-label="Previous campus">‹</button>
              <button type="button" class="home-proof-btn" aria-label="Pause">Pause</button>
              <button type="button" class="home-proof-btn" aria-label="Next campus">›</button>
            </div>
            </div>
            <p class="home-proof-power"><strong>${escapeHtml(first.power[0])}</strong> <span>${escapeHtml(first.power[1])}</span></p>
            <progress class="home-proof-meter" max="${first.mw}" value="${first.live}" aria-label="Live share of full build-out"></progress>
            <dl>
${first.row.map((v, i) => `              <div><dt>${RECORD_FIELDS[i]}</dt><dd>${escapeHtml(v)}</dd></div>`).join("\n")}
            </dl>`;
}
