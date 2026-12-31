import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	barsSvg,
	changesCsv,
	feedXml,
	indexHtml,
	issueHtml,
	latestJson,
	shortVersion,
} from "../scripts/lib/weekly.mjs";
import { bakeMeta } from "../scripts/prerender-capex.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");
const ISSUE = JSON.parse(read("content/weekly/issues/2026-12-31.json"));
const copy = () => structuredClone(ISSUE);

/** A week where nothing moved. */
function quiet() {
	const q = copy();
	q.headline = null;
	q.note = null;
	q.campuses = { added: [], removed: [], changed: [] };
	q.texas = { ...q.texas, new: [], revised: [], watch: [] };
	q.register = { new: [], removed: [], changed: [] };
	q.sec = { filings: [], restated: [] };
	q.power = { changed: [], added: [], removed: [] };
	for (const k of Object.keys(q.totals)) q.totals[k].prev = q.totals[k].now;
	for (const s of q.sources) s.changed = false;
	return q;
}

const text = (html) =>
	html
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim();

/** Every tag closes in order: enough to catch a broken feed. */
function wellFormed(xml) {
	const open = [];
	for (const [, close, name, self] of xml.matchAll(
		/<(\/?)([a-z][\w:-]*)[^<>]*?(\/?)>/gi,
	)) {
		if (close) assert.equal(open.pop(), name);
		else if (!self) open.push(name);
	}
	assert.deepEqual(open, []);
	assert.doesNotMatch(xml.replace(/<[^<>]*>/g, ""), /[<>]|&(?![a-z]+;|#\d+;)/);
}

describe("the weekly report", () => {
	it("sums the week up in six lines at most", () => {
		const lines = shortVersion(ISSUE);
		assert.ok(lines.length <= 6);
		const all = lines.join("\n");
		assert.match(all, /2 new Texas data centre filings, worth \$557M/);
		assert.match(all, /12 .*\$3\.7B.*not counted/i);
		assert.match(all, /13\.6 GW to 14\.8 GW/);
		assert.match(all, /All of the rise was already in Epoch AI's schedule/);
		assert.match(all, /1 campus added: Starbase/);
		assert.match(all, /6 new names on the Texas tax register/);
		assert.match(all, /Nothing new from .*SEC filings/);
	});

	it("says how much of a rise is only the calendar", () => {
		const mixed = copy();
		mixed.campuses.changed[0].basis = "new_information";
		const c = mixed.campuses.changed[0].mw_operating;
		const rest = 14774 - 13552 - (c.now - (c.prev ?? 0));
		const all = shortVersion(mixed).join("\n");
		assert.doesNotMatch(all, /All of the rise/);
		assert.match(all, new RegExp(`${rest} MW of the rise is estimated`));
	});

	it("reads as quiet when nothing moved, and keeps every section", () => {
		const q = quiet();
		const all = shortVersion(q).join("\n");
		assert.match(all, /No new Texas data centre filings/);
		assert.match(all, /Live power unchanged/);
		assert.match(all, /No campuses added or removed/);
		const page = issueHtml(q);
		for (const h of [
			"Texas Filings",
			"Tax Register",
			"Campuses",
			"Company Filings",
			"Power",
			"By Company",
			"Sources and Method",
		])
			assert.ok(page.includes(`>${h}</h2>`), h);
		assert.match(
			text(page),
			/No power plant within 50 km of a campus changed\. .*checked 31 December 2026/,
		);
		assert.doesNotMatch(page, /Pete&#39;s Note/);
	});

	it("says when a source could not be reached", () => {
		const q = quiet();
		q.sources.find((s) => s.id === "eia860m").failed = true;
		assert.match(
			shortVersion(q).join("\n"),
			/Could not check EIA power plants/,
		);
		assert.match(text(issueHtml(q)), /could not reach EIA power plants/);
	});

	it("shows the totals in the issue file", () => {
		const page = issueHtml(ISSUE);
		const row = (k) =>
			text(page.match(new RegExp(`<tr data-total="${k}">.*?</tr>`, "s"))[0]);
		assert.match(row("campuses"), /80 79 \+1/);
		assert.match(row("mw_operating"), /14\.8 GW 13\.6 GW \+1\.2 GW/);
		assert.match(row("mw_planned"), /35\.6 GW 35\.0 GW \+575 MW/);
		assert.match(row("texas_filings"), /285 283 \+2/);
		assert.match(row("register"), /241 235 \+6/);
		assert.match(row("construction_usd_bn"), /\$105\.2B \$105\.2B No change/);
	});

	it("escapes what the sources say", () => {
		const evil = copy();
		evil.headline = '<img src=x onerror="alert(1)">';
		evil.texas.new[0].project = "</td><script>alert(2)</script>";
		for (const out of [issueHtml(evil), indexHtml([evil]), feedXml([evil])]) {
			assert.doesNotMatch(out, /<script|<img src=x/);
		}
	});

	it("needs no JavaScript and no inline styles", () => {
		for (const page of [issueHtml(ISSUE), indexHtml([ISSUE])]) {
			assert.doesNotMatch(page, /<script|<style|\sstyle=|\son[a-z]+=/i);
		}
	});

	it("keeps the watch list out of the count, and says so", () => {
		assert.match(text(issueHtml(ISSUE)), /Watch List .*not counted/i);
	});

	it("shows a dash for a company with no campus, and each quarter's end", () => {
		const page = issueHtml(ISSUE);
		const apld = text(page.match(/<tr data-company="APLD">.*?<\/tr>/s)[0]);
		assert.match(apld, /APLD – – \$2\.1B to 31 Aug 2026/);
	});

	it("colours every week since the last issue", () => {
		const svg = barsSvg(ISSUE.texas, ISSUE.previous, ISSUE.id);
		assert.equal((svg.match(/<rect /g) ?? []).length, 52);
		assert.equal((svg.match(/class="is-new"/g) ?? []).length, 2);
	});

	it("feeds a reader with ids that do not move", () => {
		const older = { ...copy(), id: "2026-12-24", number: 0 };
		const feed = feedXml([ISSUE, older]);
		wellFormed(feed);
		assert.deepEqual(
			[...feed.matchAll(/<id>([^<]+)<\/id>/g)].map((m) => m[1]),
			[
				"https://pagerpete.com/weekly/",
				"https://pagerpete.com/weekly/2026-12-31/",
				"https://pagerpete.com/weekly/2026-12-24/",
			],
		);
	});

	it("gives the latest issue as data", () => {
		assert.deepEqual(JSON.parse(latestJson(ISSUE)).id, "2026-12-31");
		const csv = changesCsv(ISSUE).trim().split("\n");
		assert.equal(csv[0], "section,name,field,before,after,basis,source");
		assert.ok(
			csv.some((r) => r.startsWith("campuses,QTS Cedar Rapids,mw_operating,")),
		);
		assert.ok(csv.some((r) => r.includes("not counted")));
	});

	it("bakes the case study's descriptions from the data", () => {
		const data = JSON.parse(read("content/capex/capex-map.json"));
		const page = read("public/case-studies/ai-datacentres/index.html");
		assert.equal(bakeMeta(page, data), page);
		assert.match(
			bakeMeta(page, { ...data, sites: data.sites.slice(1) }),
			new RegExp(`content="${data.sites.length - 1} US campuses`),
		);
	});
});
