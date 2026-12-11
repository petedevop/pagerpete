// @ts-check
// Industry picker: swaps the sample record (no JS: the real row).
import { escapeHtml } from "./escape.js?v=83de26f862d2";

/** JSON-escaped, so backslashes and quotes show as they sit in the JSONL. @param {unknown} v */
const scalar = (v) => `<span class="${typeof v === "string" ? "td-s" : "td-n"}">${escapeHtml(JSON.stringify(v))}</span>`;

/** @param {string} k */
const key = (k) => `<span class="td-k">"${escapeHtml(k)}"</span>`;

/** Widest line a nested container may fill before it breaks onto rows. */
const FLAT_MAX = 84;

/**
 * Highlighted JSON.stringify(v, null, 2), except a nested object or array
 * of plain values stays on one line when it fits, so records read compact.
 * @param {unknown} v
 * @param {string} [pad]
 * @param {number} [lead] characters already on this line
 * @returns {string}
 */
export function recordHtml(v, pad = "", lead = 0) {
	if (v === null || typeof v !== "object") return scalar(v);
	const p = `${pad}  `;
	const entries = Array.isArray(v) ? v.map((x) => [null, x]) : Object.entries(v);
	if (pad && entries.every(([, x]) => x === null || typeof x !== "object")) {
		const flat = Array.isArray(v) ? JSON.stringify(v).length + v.length : JSON.stringify(v).length + 2 * entries.length;
		if (lead + flat <= FLAT_MAX) {
			const parts = entries.map(([k, x]) => (k === null ? scalar(x) : `${key(k)}: ${scalar(x)}`)).join(", ");
			return Array.isArray(v) ? `[${parts}]` : `{${parts}}`;
		}
	}
	if (Array.isArray(v)) return `[\n${v.map((x) => p + recordHtml(x, p, p.length)).join(",\n")}\n${pad}]`;
	const rows = entries.map(([k, x]) => `${p}${key(/** @type {string} */ (k))}: ${recordHtml(x, p, p.length + JSON.stringify(k).length + 2)}`);
	return `{\n${rows.join(",\n")}\n${pad}}`;
}

/** @param {Document} doc */
export async function bindIndustrySamples(doc) {
	const pick = /** @type {HTMLElement | null} */ (doc.querySelector(".td-sample-pick"));
	const select = /** @type {HTMLSelectElement | null} */ (doc.getElementById("td-industry"));
	const code = doc.getElementById("td-sample-code");
	if (!pick || !select || !code) return;
	/** @type {{ id: string, file: string, caption: string, record: object }[]} */
	let items;
	try {
		items = (await (await fetch("/training-data/sample/industries.json")).json()).industries;
	} catch {
		return;
	}
	select.addEventListener("change", () => {
		const it = items.find((i) => i.id === select.value);
		if (!it) return;
		code.innerHTML = recordHtml(it.record);
		/** @type {HTMLElement} */ (doc.getElementById("td-sample-file")).textContent = it.file;
		/** @type {HTMLElement} */ (doc.getElementById("td-sample-caption")).textContent = it.caption;
	});
	pick.hidden = false;
}
