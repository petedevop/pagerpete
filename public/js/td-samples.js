// @ts-check
// Industry picker: swaps the sample record (no JS: the real row).
import { escapeHtml } from "./escape.js?v=83de26f862d2";

/** JSON-escaped, so backslashes and quotes show as they sit in the JSONL. @param {unknown} v */
const scalar = (v) => `<span class="${typeof v === "string" ? "td-s" : "td-n"}">${escapeHtml(JSON.stringify(v))}</span>`;

/** @param {string} k */
const key = (k) => `<span class="td-k">"${escapeHtml(k)}"</span>`;

/** Widest line a nested value may fill before it breaks onto rows. */
const FLAT_MAX = 86;

/** @param {unknown} v @returns {[string | null, unknown][]} */
const entriesOf = (v) => (Array.isArray(v) ? v.map((x) => [null, x]) : Object.entries(/** @type {object} */ (v)));

/**
 * One-line form of a value at most two levels deep, as [plain text, html];
 * null when it nests deeper.
 * @param {unknown} v
 * @param {number} [depth]
 * @returns {[string, string] | null}
 */
function inline(v, depth = 2) {
	if (v === null || typeof v !== "object") return [JSON.stringify(v), scalar(v)];
	if (!depth) return null;
	const parts = [];
	for (const [k, x] of entriesOf(v)) {
		const one = inline(x, depth - 1);
		if (!one) return null;
		parts.push(k === null ? one : [`${JSON.stringify(k)}: ${one[0]}`, `${key(k)}: ${one[1]}`]);
	}
	const [o, c] = Array.isArray(v) ? ["[", "]"] : ["{", "}"];
	return [o + parts.map((x) => x[0]).join(", ") + c, o + parts.map((x) => x[1]).join(", ") + c];
}

/**
 * Highlighted JSON.stringify(v, null, 2), except a nested value stays on one
 * line when it fits (plus its trailing comma), so records read compact.
 * @param {unknown} v
 * @param {string} [pad]
 * @param {number} [lead] characters already on this line
 * @returns {string}
 */
export function recordHtml(v, pad = "", lead = 0) {
	if (v === null || typeof v !== "object") return scalar(v);
	const p = `${pad}  `;
	const entries = entriesOf(v);
	const one = pad ? inline(v) : null;
	if (one && lead + one[0].length < FLAT_MAX) return one[1];
	if (Array.isArray(v)) return `[\n${v.map((x) => p + recordHtml(x, p, p.length)).join(",\n")}\n${pad}]`;
	const rows = entries.map(([k, x]) => `${p}${key(/** @type {string} */ (k))}: ${recordHtml(x, p, p.length + JSON.stringify(k).length + 2)}`);
	return `{\n${rows.join(",\n")}\n${pad}}`;
}

/** @typedef {{ href: string, label: string, meta: string, download?: boolean }} Download */

/** The panel's download links, paths relative to /ai/sample/. @param {Download[]} list */
export const downloadsHtml = (list) => list.map((d) => `<li><a href="/ai/sample/${escapeHtml(d.href)}"${d.download ? " download" : ""}>${escapeHtml(d.label)}<span class="td-dl-meta">${escapeHtml(d.meta)}</span></a></li>`).join("");

/**
 * Picker options, in file order.
 * @param {{ id: string, label: string }[]} items
 */
export const optionsHtml = (items) => items.map((i) => `<option value="${escapeHtml(i.id)}">${escapeHtml(i.label)}</option>`).join("");

/**
 * Size a select to its longest option (label + pad + caret), so short
 * industry names don't sit in a fixed oversized pill.
 * @param {HTMLSelectElement} select
 */
export function fitSelectToLongest(select) {
	const cs = getComputedStyle(select);
	const probe = select.ownerDocument.createElement("span");
	probe.setAttribute("aria-hidden", "true");
	probe.style.cssText = `position:absolute;left:-9999px;white-space:pre;font:${cs.font};letter-spacing:${cs.letterSpacing}`;
	select.ownerDocument.body.appendChild(probe);
	let max = 0;
	for (const opt of select.options) {
		probe.textContent = opt.textContent ?? "";
		max = Math.max(max, probe.offsetWidth);
	}
	probe.remove();
	const pad = (Number.parseFloat(cs.paddingLeft) || 0) + (Number.parseFloat(cs.paddingRight) || 0) + (Number.parseFloat(cs.borderLeftWidth) || 0) + (Number.parseFloat(cs.borderRightWidth) || 0);
	select.style.width = `${Math.ceil(max + pad)}px`;
}

/** @param {Document} doc */
export async function bindIndustrySamples(doc) {
	const pick = /** @type {HTMLElement | null} */ (doc.querySelector(".td-sample-pick"));
	const select = /** @type {HTMLSelectElement | null} */ (doc.getElementById("td-industry"));
	const code = doc.getElementById("td-sample-code");
	if (!pick || !select || !code) return;
	/** @type {{ id: string, file: string, caption: string, record: object, downloads?: Download[] }[]} */
	let items;
	try {
		items = (await (await fetch("/ai/sample/industries.json")).json()).industries;
	} catch {
		return;
	}
	select.addEventListener("change", () => {
		const it = items.find((i) => i.id === select.value);
		if (!it) return;
		code.innerHTML = recordHtml(it.record);
		/** @type {HTMLElement} */ (doc.getElementById("td-sample-caption")).textContent = it.caption;
		const dl = /** @type {HTMLElement} */ (doc.getElementById("td-sample-downloads"));
		dl.innerHTML = downloadsHtml(it.downloads ?? []);
		dl.hidden = !it.downloads?.length;
	});
	pick.hidden = false;
	fitSelectToLongest(select);
}
