// @ts-check
import Globe from "globe.gl";
import { parseHash, serialiseHash, siteCapexBn, siteIsTroubled, sitePlannedMw, statusColor } from "./capex-render.js?v=8ce2537bfe38";
import { prefersReducedMotion } from "./motion.js?v=439279e0bba4";

/** @typedef {import("./capex-render.js").CapexSite} CapexSite */

const TOKEN_KEYS = ["--status-ok", "--status-warn", "--status-crit", "--accent", "--text-muted", "--surface", "--text", "--hairline"];

/** @returns {Record<string, string>} */
function readTokens() {
	const style = getComputedStyle(document.documentElement);
	/** @type {Record<string, string>} */
	const out = {};
	for (const k of TOKEN_KEYS) out[k] = style.getPropertyValue(k).trim();
	return out;
}

/** @param {string} cssKey e.g. --status-ok */
function tokenColor(cssKey, tokens) {
	return tokens[cssKey] || tokens["--text"] || "white";
}

/** @param {string} status @param {Record<string, string>} tokens */
function siteColor(status, tokens) {
	const key = statusColor(status);
	const cssKey = key === "accent" ? "--accent" : key === "text-muted" ? "--text-muted" : `--${key}`;
	return tokenColor(cssKey, tokens);
}

/**
 * @typedef {object} GlobePayload
 * @property {CapexSite[]} sites
 * @property {import("./capex-render.js").CapexGenerator[]} generators
 * @property {import("./capex-render.js").CapexNuclearDeal[]} nuclear_deals
 * @property {import("./capex-render.js").CapexLink[]} links
 * @property {{ month: string, usd_bn: number }[]} construction_spend
 */

/** @type {GlobePayload | null} */
let payload = null;

/** @type {import('globe.gl').GlobeInstance | null} */
let globe = null;

/** @type {HTMLElement | null} */
let panelEl = null;

function readFilters() {
	const fromHash = parseHash(location.hash);
	const statusSel = /** @type {HTMLSelectElement | null} */ (document.getElementById("capex-filter-status"));
	const stateSel = /** @type {HTMLSelectElement | null} */ (document.getElementById("capex-filter-state"));
	const tickerSel = /** @type {HTMLSelectElement | null} */ (document.getElementById("capex-filter-ticker"));
	const troubled = /** @type {HTMLInputElement | null} */ (document.getElementById("capex-filter-troubled"));
	return {
		status: statusSel?.value || fromHash.status,
		state: stateSel?.value || fromHash.state,
		ticker: tickerSel?.value || fromHash.ticker,
		troubled: troubled?.checked || fromHash.troubled,
		month: fromHash.month,
	};
}

function applyFilters() {
	if (!payload || !globe) return;
	const f = readFilters();
	const colourBy = /** @type {HTMLSelectElement | null} */ (document.getElementById("capex-colour-by"))?.value || "status";
	const spendIdx = /** @type {HTMLInputElement | null} */ (document.getElementById("capex-spend-month"));
	const idx = spendIdx ? Number(spendIdx.value) : (payload.construction_spend?.length ?? 1) - 1;
	const spend = payload.construction_spend?.[idx];
	const sites = payload.sites.filter((s) => {
		if (f.status && s.status !== f.status) return false;
		if (f.state && s.state !== f.state) return false;
		if (f.ticker && !(s.tickers || []).includes(f.ticker)) return false;
		if (f.troubled && !siteIsTroubled(s)) return false;
		return true;
	});
	const siteIds = new Set(sites.map((s) => s.id));
	const tokens = readTokens();
	const gas = (payload.generators || []).filter((g) => g.near_site && siteIds.has(g.near_site)).map((g) => ({ ...g, lat: g.lat, lon: g.lon, layer: "gas" }));
	const nuclear = (payload.nuclear_deals || []).map((n) => ({
		lat: n.lat,
		lon: n.lon,
		layer: "nuclear",
		mw: n.mw,
		name: n.name,
	}));
	const money = spend ? sites.map((s) => ({ lat: s.lat, lon: s.lon, layer: "money", weight: spend.usd_bn })) : [];
	const pointCloud = [...sites.map((s) => ({ ...s, layer: "site" })), ...gas, ...nuclear];

	globe
		.pointsData(pointCloud)
		.pointLat("lat")
		.pointLng("lon")
		.pointAltitude((/** @type {any} */ d) => {
			if (d.layer === "gas") return 0.012;
			if (d.layer === "nuclear") return 0.018;
			const mw = d.mw_planned != null ? Number(d.mw_planned) : sitePlannedMw(d);
			return Math.sqrt(mw || 1) * 0.002;
		})
		.pointRadius((/** @type {any} */ d) => (d.layer === "site" ? 0.35 : 0.2))
		.pointColor((/** @type {any} */ d) => {
			if (d.layer === "gas") return tokenColor("--status-warn", tokens);
			if (d.layer === "nuclear") return tokenColor("--accent", tokens);
			if (colourBy === "mw") {
				const mw = d.mw_planned != null ? Number(d.mw_planned) : sitePlannedMw(d);
				const t = Math.min(1, mw / 2000);
				return t > 0.66 ? tokenColor("--status-crit", tokens) : t > 0.33 ? tokenColor("--status-warn", tokens) : tokenColor("--status-ok", tokens);
			}
			if (colourBy === "capex") {
				const t = Math.min(1, siteCapexBn(d) / 20);
				return t > 0.66 ? tokenColor("--status-crit", tokens) : t > 0.33 ? tokenColor("--status-warn", tokens) : tokenColor("--status-ok", tokens);
			}
			return siteColor(d.status, tokens);
		})
		.ringsData(sites.filter((s) => siteIsTroubled(s)))
		.ringLat("lat")
		.ringLng("lon")
		.ringMaxRadius(3)
		.ringPropagationSpeed(prefersReducedMotion() ? 0 : 0.8)
		.ringRepeatPeriod(prefersReducedMotion() ? 0 : 1200)
		.labelsData(sites.filter((s) => siteIsTroubled(s)).slice(0, 12))
		.labelLat("lat")
		.labelLng("lon")
		.labelText("name")
		.labelSize(0.7)
		.labelColor(() => tokenColor("--status-crit", tokens));

	void money;

	const links = (payload.links || []).filter((l) => siteIds.has(l.from) && siteIds.has(l.to));
	const arcs = links
		.map((l) => {
			const a = sites.find((s) => s.id === l.from);
			const b = sites.find((s) => s.id === l.to);
			if (!a || !b) return null;
			return { startLat: a.lat, startLng: a.lon, endLat: b.lat, endLng: b.lon, label: l.label };
		})
		.filter(Boolean);
	globe
		.arcsData(arcs)
		.arcStartLat("startLat")
		.arcStartLng("startLng")
		.arcEndLat("endLat")
		.arcEndLng("endLng")
		.arcColor(() => tokenColor("--accent", tokens))
		.arcAltitude(0.12)
		.arcStroke(0.4);

	if (panelEl && spend) {
		panelEl.querySelector("[data-capex-spend-label]")?.replaceChildren(document.createTextNode(`${spend.month}: $${spend.usd_bn}B`));
	}
}

function renderPanel() {
	const root = document.querySelector("[data-capex-root]");
	if (!root) return;
	panelEl = document.createElement("aside");
	panelEl.className = "capex-globe-panel";
	panelEl.innerHTML = `<form class="capex-globe-controls" aria-label="Globe filters">
  <label>Colour by
    <select id="capex-colour-by">
      <option value="status">Status</option>
      <option value="mw">Capacity</option>
      <option value="capex">Capex</option>
    </select>
  </label>
  <label>Status <select id="capex-filter-status"><option value="">All</option></select></label>
  <label>State <select id="capex-filter-state"><option value="">All</option></select></label>
  <label>Ticker <select id="capex-filter-ticker"><option value="">All</option></select></label>
  <label><input type="checkbox" id="capex-filter-troubled" /> Troubled only</label>
  <label>Construction month <input type="range" id="capex-spend-month" min="0" max="0" value="0" /></label>
  <p class="capex-micro" data-capex-spend-label></p>
</form>`;
	root.append(panelEl);

	const statusSel = /** @type {HTMLSelectElement} */ (document.getElementById("capex-filter-status"));
	const stateSel = /** @type {HTMLSelectElement} */ (document.getElementById("capex-filter-state"));
	const tickerSel = /** @type {HTMLSelectElement} */ (document.getElementById("capex-filter-ticker"));
	const troubled = /** @type {HTMLInputElement} */ (document.getElementById("capex-filter-troubled"));
	const spendSlider = /** @type {HTMLInputElement} */ (document.getElementById("capex-spend-month"));

	if (payload) {
		for (const st of [...new Set(payload.sites.map((s) => s.status))].sort()) {
			const o = document.createElement("option");
			o.value = st;
			o.textContent = st;
			statusSel.append(o);
		}
		for (const st of [...new Set(payload.sites.map((s) => s.state))].sort()) {
			const o = document.createElement("option");
			o.value = st;
			o.textContent = st;
			stateSel.append(o);
		}
		const tickers = new Set();
		for (const s of payload.sites) for (const t of s.tickers || []) tickers.add(t);
		for (const t of [...tickers].sort()) {
			const o = document.createElement("option");
			o.value = t;
			o.textContent = t;
			tickerSel.append(o);
		}
		const max = Math.max(0, (payload.construction_spend?.length ?? 1) - 1);
		spendSlider.max = String(max);
		spendSlider.value = String(max);
	}

	const syncHash = () => {
		const next = serialiseHash({
			status: statusSel.value || undefined,
			state: stateSel.value || undefined,
			ticker: tickerSel.value || undefined,
			troubled: troubled.checked || undefined,
			month: payload?.construction_spend?.[Number(spendSlider.value)]?.month,
		});
		if (location.hash !== next) history.replaceState(null, "", next || location.pathname + location.search);
		applyFilters();
	};

	const colourSel = /** @type {HTMLSelectElement | null} */ (document.getElementById("capex-colour-by"));
	for (const el of [statusSel, stateSel, tickerSel, troubled, spendSlider, colourSel].filter(Boolean)) {
		el.addEventListener("change", () => {
			syncHash();
		});
		el.addEventListener("input", () => {
			syncHash();
		});
	}
	if (colourSel) {
		colourSel.addEventListener("change", () => applyFilters());
	}

	const applyParsedHash = () => {
		const parsed = parseHash(location.hash);
		if (parsed.status) statusSel.value = parsed.status;
		if (parsed.state) stateSel.value = parsed.state;
		if (parsed.ticker) tickerSel.value = parsed.ticker;
		if (parsed.troubled) troubled.checked = true;
		if (parsed.month && payload?.construction_spend) {
			const i = payload.construction_spend.findIndex((r) => r.month === parsed.month);
			if (i >= 0) spendSlider.value = String(i);
		}
	};
	applyParsedHash();
	window.addEventListener("hashchange", applyParsedHash);
}

async function boot() {
	const mount = document.getElementById("capex-globe-mount");
	if (!mount) return;
	const dataUrl = mount.getAttribute("data-globe-json") || "data/capex-globe.json";
	const res = await fetch(dataUrl);
	payload = await res.json();
	renderPanel();
	const reduce = prefersReducedMotion();
	globe = new Globe(mount)
		.globeImageUrl("/img/capex/earth.webp")
		.backgroundColor("rgba(0,0,0,0)")
		.showAtmosphere(true)
		.atmosphereColor(readTokens()["--hairline"] || "rgba(255,255,255,0.15)")
		.enablePointerInteraction(true);
	if (reduce) globe.controls().autoRotate = false;
	else globe.controls().autoRotateSpeed = 0.35;

	applyFilters();

	if (/localhost|127\.0\.0\.1/.test(location.hostname)) {
		/** @type {any} */ (window).__capexGlobeState = { globe, payload, applyFilters };
	}

	document.addEventListener("capex:show-site", (ev) => {
		const siteId = /** @type {CustomEvent<{ siteId?: string }>} */ (ev).detail?.siteId;
		const site = payload?.sites.find((s) => s.id === siteId);
		if (!site || !globe) return;
		globe.pointOfView({ lat: site.lat, lng: site.lon, altitude: 1.6 }, reduce ? 0 : 1200);
	});

	window.addEventListener("hashchange", () => applyFilters());
}

boot();
