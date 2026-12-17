// @ts-check
/** Homepage only: load the 3D capex map on explicit click (desktop), not on scroll. */

const HOME_GLOBE_BUNDLE = "/js/vendor/capex-globe.bundle.js";
const HOME_CAPEX_CSS = "/css/capex.css";
const HOME_GLOBE_JSON = "/case-studies/ai-datacentres/data/capex-globe.json";
const HOME_MOBILE_MQ = "(max-width: 767px)";

/** @type {Promise<void> | null} */
let homeGlobeBundlePromise = null;
/** @type {HTMLLinkElement | null} */
let capexCssLink = null;

function loadCapexCss() {
	if (capexCssLink) return;
	const pref = document.getElementById("home-capex-css-href");
	const href = pref instanceof HTMLLinkElement ? pref.href : HOME_CAPEX_CSS;
	const link = document.createElement("link");
	link.rel = "stylesheet";
	link.href = href;
	document.head.appendChild(link);
	capexCssLink = link;
}

function loadHomeGlobeBundle() {
	if (homeGlobeBundlePromise) return homeGlobeBundlePromise;
	homeGlobeBundlePromise = import(HOME_GLOBE_BUNDLE).then(() => undefined);
	return homeGlobeBundlePromise;
}

/**
 * @param {HTMLButtonElement} btn
 * @param {HTMLElement} panel
 */
function openMapPanel(btn, panel) {
	const box = panel.querySelector(".home-proof-globe-box");
	const mount = panel.querySelector("#capex-globe-mount");
	if (!(box instanceof HTMLElement) || !(mount instanceof HTMLElement)) return;
	btn.hidden = true;
	panel.hidden = false;
	loadCapexCss();
	if (!mount.getAttribute("data-globe-json")) {
		mount.setAttribute("data-globe-json", HOME_GLOBE_JSON);
	}
	box.scrollIntoView({ block: "nearest", behavior: "smooth" });
	void loadHomeGlobeBundle().then(() => {
		box.dataset.globeReady = "true";
	});
}

function boot() {
	const explore = document.getElementById("home-explore-map");
	const panel = document.getElementById("home-proof-map-panel");
	if (!(explore instanceof HTMLButtonElement) || !(panel instanceof HTMLElement)) return;

	if (window.matchMedia(HOME_MOBILE_MQ).matches) {
		const link = document.createElement("a");
		link.className = explore.className;
		link.href = "/case-studies/ai-datacentres/";
		link.textContent = explore.textContent;
		explore.replaceWith(link);
		return;
	}

	explore.addEventListener("click", () => openMapPanel(explore, panel));
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
