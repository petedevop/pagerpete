// @ts-check
/** Lightweight shell: lazy vendor globe, table sort, globe focus buttons. */

const BUNDLE = "/js/vendor/capex-globe.bundle.js";
const GLOBE_EVENT = "capex:show-site";

/** @type {Promise<unknown> | null} */
let bundle = null;

/** On failure the poster stays, and the next call tries again. */
function loadGlobeBundle() {
	bundle ??= import(BUNDLE).catch(() => {
		bundle = null;
	});
	return bundle;
}

/** The map sits at the top of the page, so fetch it as soon as the browser is idle. */
function scheduleGlobe() {
	if ("requestIdleCallback" in window) requestIdleCallback(loadGlobeBundle, { timeout: 2500 });
	else setTimeout(loadGlobeBundle, 400);
}

/** @param {HTMLTableElement} table */
function bindTableSort(table) {
	const tbody = table.tBodies[0];
	for (const th of /** @type {NodeListOf<HTMLTableCellElement>} */ (table.querySelectorAll("th[data-sort]"))) {
		const key = th.dataset.sort ?? "";
		const sort = () => {
			const up = th.ariaSort !== "ascending";
			const rows = [...tbody.rows].sort((a, b) => {
				const [x, y] = [a.dataset[key] ?? "", b.dataset[key] ?? ""];
				return (Number(x) - Number(y) || x.localeCompare(y)) * (up ? 1 : -1);
			});
			for (const other of table.querySelectorAll("th")) other.ariaSort = null;
			th.ariaSort = up ? "ascending" : "descending";
			tbody.append(...rows);
		};
		th.tabIndex = 0;
		th.addEventListener("click", sort);
		th.addEventListener("keydown", (ev) => {
			if (ev.key !== "Enter" && ev.key !== " ") return;
			ev.preventDefault();
			sort();
		});
	}
}

/** "Show" buttons fly to one campus; the rest set a map filter in the URL and bring the map into view. */
function bindMapButtons() {
	document.addEventListener("click", async (ev) => {
		const t = /** @type {Element} */ (ev.target).closest("[data-capex-globe-site], [data-capex-map-hash]");
		if (!(t instanceof HTMLElement)) return;
		ev.preventDefault();
		const { capexGlobeSite: siteId, capexMapHash: hash } = t.dataset;
		if (hash) location.hash = hash;
		await loadGlobeBundle();
		if (siteId) document.dispatchEvent(new CustomEvent(GLOBE_EVENT, { detail: { siteId } }));
		else document.querySelector(".capex-globe-box")?.scrollIntoView({ block: "center" });
	});
}

function boot() {
	scheduleGlobe();
	bindMapButtons();
	for (const table of document.querySelectorAll("table[data-capex-sortable]")) {
		if (table instanceof HTMLTableElement) bindTableSort(table);
	}
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
