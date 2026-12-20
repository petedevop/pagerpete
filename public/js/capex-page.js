// @ts-check
/** Lightweight shell: lazy vendor globe, table sort, globe focus buttons. */

const BUNDLE = "/js/vendor/capex-globe.bundle.js";
const GLOBE_EVENT = "capex:show-site";

/** @type {Promise<void> | null} */
let bundlePromise = null;

function loadGlobeBundle() {
	if (bundlePromise) return bundlePromise;
	bundlePromise = import(BUNDLE).then(() => undefined);
	return bundlePromise;
}

function scheduleGlobe() {
	const root = document.querySelector("[data-capex-root]");
	if (!root) return;
	const run = () => {
		void loadGlobeBundle();
	};
	if ("requestIdleCallback" in window) {
		requestIdleCallback(run, { timeout: 2500 });
	} else {
		setTimeout(run, 400);
	}
	const box = document.querySelector(".capex-globe-box");
	if (box && "IntersectionObserver" in window) {
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					void loadGlobeBundle();
					io.disconnect();
				}
			},
			{ rootMargin: "120px" },
		);
		io.observe(box);
	}
}

/**
 * @param {HTMLTableElement} table
 */
function bindTableSort(table) {
	const tbody = table.tBodies[0];
	if (!tbody) return;
	/** @param {string} key */
	const getVal = (row, key) => row.dataset[key] ?? row.querySelector(`[data-${key}]`)?.textContent ?? "";
	const sort = (/** @type {HTMLTableCellElement} */ th) => {
		const key = th.getAttribute("data-sort");
		if (!key) return;
		const rows = [...tbody.querySelectorAll("tr")];
		const num = key === "mw" || key === "capex_bn" || key === "research" || key === "prod" || key === "charge" || key === "eff";
		const dir = th.getAttribute("aria-sort") === "ascending" ? -1 : 1;
		rows.sort((a, b) => {
			const av = getVal(a, key);
			const bv = getVal(b, key);
			if (num) return (Number(av) - Number(bv)) * dir;
			return String(av).localeCompare(String(bv)) * dir;
		});
		th.setAttribute("aria-sort", dir > 0 ? "ascending" : "descending");
		for (const r of rows) tbody.appendChild(r);
	};
	table.querySelectorAll("th[data-sort]").forEach((th) => {
		if (!(th instanceof HTMLTableCellElement)) return;
		th.setAttribute("tabindex", "0");
		th.addEventListener("click", () => sort(th));
		th.addEventListener("keydown", (ev) => {
			if (ev.key === "Enter" || ev.key === " ") {
				ev.preventDefault();
				sort(th);
			}
		});
	});
}

function bindMapHashLinks() {
	document.addEventListener("click", (ev) => {
		const t = ev.target;
		if (!(t instanceof Element)) return;
		const hashBtn = t.closest("[data-capex-map-hash]");
		if (hashBtn) {
			const hash = hashBtn.getAttribute("data-capex-map-hash");
			if (!hash) return;
			ev.preventDefault();
			const globe = document.getElementById("capex-globe-mount");
			location.hash = hash.slice(1);
			void loadGlobeBundle().then(() => {
				globe?.closest(".capex-globe-box")?.scrollIntoView({ behavior: "smooth", block: "center" });
			});
		}
	});
}

function bindGlobeButtons() {
	document.addEventListener("click", (ev) => {
		const t = ev.target;
		if (!(t instanceof Element)) return;
		const siteBtn = t.closest("[data-capex-globe-site]");
		if (siteBtn) {
			const siteId = siteBtn.getAttribute("data-capex-globe-site");
			if (!siteId) return;
			ev.preventDefault();
			void loadGlobeBundle().then(() => {
				document.dispatchEvent(new CustomEvent(GLOBE_EVENT, { detail: { siteId } }));
			});
			return;
		}
		const tickerBtn = t.closest("[data-capex-ticker]");
		if (tickerBtn) {
			const ticker = tickerBtn.getAttribute("data-capex-ticker");
			if (!ticker) return;
			ev.preventDefault();
			location.hash = `ticker=${encodeURIComponent(ticker)}`;
			void loadGlobeBundle();
		}
	});
}

function bindSpendChartHover() {
	const bars = document.querySelectorAll(".capex-spend-bar");
	if (!bars.length) return;
	let active = /** @type {SVGRectElement | null} */ (null);
	for (const bar of bars) {
		if (!(bar instanceof SVGRectElement)) continue;
		bar.addEventListener("mouseenter", () => {
			if (active) active.classList.remove("is-active");
			bar.classList.add("is-active");
			active = bar;
		});
	}
}

function boot() {
	scheduleGlobe();
	bindMapHashLinks();
	bindGlobeButtons();
	bindSpendChartHover();
	for (const table of document.querySelectorAll("table[data-capex-sortable]")) {
		if (table instanceof HTMLTableElement) bindTableSort(table);
	}
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
