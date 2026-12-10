// @ts-check
// Industry picker: swaps the sample record (no JS: the real row).
import { escapeHtml } from "./escape.js?v=83de26f862d2";

/** @param {unknown} v */
const scalar = (v) => (typeof v === "string" ? `<span class="td-s">&quot;${escapeHtml(v)}&quot;</span>` : `<span class="td-n">${escapeHtml(JSON.stringify(v))}</span>`);

/**
 * Highlighted JSON.stringify(v, null, 2).
 * @param {unknown} v
 * @param {string} [pad]
 * @returns {string}
 */
export function recordHtml(v, pad = "") {
	const p = `${pad}  `;
	if (Array.isArray(v)) return `[\n${v.map((x) => p + recordHtml(x, p)).join(",\n")}\n${pad}]`;
	if (v === null || typeof v !== "object") return scalar(v);
	const rows = Object.entries(v).map(([k, x]) => `${p}<span class="td-k">"${escapeHtml(k)}"</span>: ${recordHtml(x, p)}`);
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
