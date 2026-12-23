// @ts-check
// The data room: each table opens like a spreadsheet. Files are fetched when asked for, never before.

import { escapeHtml } from "./escape.js?v=83de26f862d2";

const STEP = 100;
const BASE = "/case-studies/ai-datacentres/data/tables/";
const root = /** @type {HTMLElement} */ (globalThis.document?.querySelector("[data-room]"));
const $ = (/** @type {string} */ s) => /** @type {HTMLElement} */ (root.querySelector(s));
const input = (/** @type {string} */ s) => /** @type {HTMLInputElement} */ ($(s));
/** @type {HTMLInputElement} */
let box;
/** @type {HTMLInputElement} */
let day;

/** @typedef {{name: string, type: string, description: string}} Field */
/** @typedef {{fields: Field[], rows: string[][]}} Table */

/** @type {Map<string, Promise<Table>>} */
const cache = new Map();
/** @type {Promise<any> | undefined} */
let catalogue;
let name = "campuses";
/** @type {Table | undefined} */
let table;
let sort = -1;
let down = false;
let shown = STEP;

/** @param {string} text */
export function parseCsv(text) {
	const rows = [[""]];
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const row = rows[rows.length - 1];
		const c = text[i];
		if (quoted) {
			if (c !== '"') row[row.length - 1] += c;
			else if (text[i + 1] === '"') row[row.length - 1] += text[++i];
			else quoted = false;
		} else if (c === '"') quoted = true;
		else if (c === ",") row.push("");
		else if (c === "\n") rows.push([""]);
		else row[row.length - 1] += c;
	}
	return rows.filter((r) => r.length > 1 || r[0]);
}

/** @param {string} url */
async function get(url) {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`${url}: ${res.status}`);
	return res;
}

/** @param {string} id @returns {Promise<Table>} */
async function load(id) {
	catalogue ??= get(`${BASE}datapackage.json`).then((r) => r.json());
	const [meta, csv] = await Promise.all([catalogue, get(`${BASE}${id}.csv`).then((r) => r.text())]);
	const spec = meta.resources.find((/** @type {{name: string}} */ r) => r.name === id);
	return { fields: spec.schema.fields, rows: parseCsv(csv).slice(1) };
}

/** The table as it stood on a day: only what was filed by then, and only its newest version. */
/** @param {Table} t @param {string} date */
export function asKnownOn(t, date) {
	const at = (/** @type {string} */ f) => t.fields.findIndex((x) => x.name === f);
	const [known, rev] = [at("known_on"), at("revision")];
	const key = ["ticker", "tag", "period_start", "period_end"].map(at);
	const newest = new Map();
	for (const row of t.rows) {
		if (row[known] > date) continue;
		const id = key.map((k) => row[k]).join("|");
		if (!newest.has(id) || +newest.get(id)[rev] < +row[rev]) newest.set(id, row);
	}
	return [...newest.values()];
}

/** @param {Field} f */
const isNumber = (f) => f.type === "integer" || f.type === "number";

/** @param {string} v @param {Field} f */
function cell(v, f) {
	if (!v) return "";
	if (f.name === "url" && v.startsWith("http")) return `<a href="${escapeHtml(v)}">Open</a>`;
	if (isNumber(f) && !/_id$|^l(at|on)$/.test(f.name)) return Number(v).toLocaleString("en-GB");
	return escapeHtml(v);
}

/** @param {Field[]} fields @param {number} by @param {boolean} desc */
export function headHtml(fields, by = -1, desc = false) {
	return `<tr>${fields
		.map((f, i) => `<th scope="col"${isNumber(f) ? ' class="num"' : ""} aria-sort="${i !== by ? "none" : desc ? "descending" : "ascending"}"><button type="button" class="room-sort" data-col="${i}" title="${escapeHtml(f.description)}">${escapeHtml(f.name)} <span>${f.type}</span></button></th>`)
		.join("")}</tr>`;
}

/** @param {Field[]} fields @param {string[][]} rows */
export function rowsHtml(fields, rows) {
	return rows.map((r) => `<tr>${r.map((v, i) => `<td${isNumber(fields[i]) ? ' class="num"' : ""}>${cell(v, fields[i])}</td>`).join("")}</tr>`).join("\n");
}

function view() {
	if (!table) return [];
	const { fields } = table;
	let rows = name === "company_facts" && day.value ? asKnownOn(table, day.value) : table.rows;
	const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length)
		rows = rows.filter((r) => {
			const text = r.join(" ").toLowerCase();
			return words.every((w) => text.includes(w));
		});
	if (sort < 0) return rows;
	const num = isNumber(fields[sort]);
	const dir = down ? -1 : 1;
	// Blanks go last whichever way it is sorted.
	return [...rows].sort((a, b) => {
		const [x, y] = [a[sort], b[sort]];
		if (!x || !y) return x ? -1 : y ? 1 : 0;
		return dir * (num ? +x - +y : x < y ? -1 : x > y ? 1 : 0);
	});
}

function draw() {
	if (!table) return;
	const rows = view();
	const { fields } = table;
	$("thead").innerHTML = headHtml(fields, sort, down);
	$("tbody").innerHTML = rowsHtml(fields, rows.slice(0, shown));
	const n = (/** @type {number} */ v) => v.toLocaleString("en-GB");
	$("[data-room-count]").textContent = rows.length ? `Showing ${n(Math.min(shown, rows.length))} of ${n(rows.length)} rows` : "No rows match. Try fewer words.";
	$("[data-room-more]").hidden = shown >= rows.length;
}

/** @param {string} id */
async function open(id) {
	name = id;
	[sort, down, shown, box.value] = [-1, false, STEP, ""];
	for (const tab of root.querySelectorAll("[data-table]")) {
		const on = tab.getAttribute("data-table") === id;
		if (!on) tab.removeAttribute("aria-current");
		else {
			tab.setAttribute("aria-current", "true");
			tab.scrollIntoView({ block: "nearest", inline: "center" });
		}
	}
	for (const about of root.querySelectorAll(".room-about")) about.classList.toggle("is-open", about.id === id);
	$("[data-room-asof]").hidden = id !== "company_facts";
	$("[data-room-count]").textContent = "Loading";
	if (!cache.has(id)) cache.set(id, load(id));
	try {
		const got = await cache.get(id);
		if (name !== id) return;
		table = got;
		$(".room-sheet").scrollTo(0, 0);
		draw();
	} catch {
		cache.delete(id);
		$("[data-room-count]").textContent = "That table didn't load. Check your connection and pick it again.";
	}
}

const fromHash = () => {
	const id = location.hash.slice(1);
	return root.querySelector(`[data-table="${CSS.escape(id)}"]`) ? id : "";
};

if (root) {
	box = input("[data-room-find]");
	day = input("[data-room-day]");
	const redraw = () => {
		shown = STEP;
		draw();
	};
	box.addEventListener("input", redraw);
	day.addEventListener("input", redraw);
	$("[data-room-more]").addEventListener("click", () => {
		shown += STEP * 5;
		draw();
	});
	$("thead").addEventListener("click", (e) => {
		const at = /** @type {HTMLElement} */ (e.target).closest("[data-col]");
		if (!at) return;
		const col = Number(at.getAttribute("data-col"));
		const num = table && isNumber(table.fields[col]);
		down = sort === col ? !down : Boolean(num);
		sort = col;
		redraw();
		/** @type {HTMLElement} */ ($(`[data-col="${col}"]`)).focus();
	});
	$(".room-tabs").addEventListener("click", (e) => {
		const id = /** @type {HTMLElement} */ (e.target).closest("[data-table]")?.getAttribute("data-table");
		if (!id) return;
		// Stay put: following the link would scroll the tabs away.
		e.preventDefault();
		history.pushState(null, "", `#${id}`);
		open(id);
	});
	addEventListener("hashchange", () => open(fromHash() || "campuses"));
	open(fromHash() || name);
}
