// @ts-check
import { fixturesActive, onLive, shouldShowQuota, shouldShowStale, startPolling } from "./api.js?v=8cd448347fb8";
import { beepToggle, initBeeps } from "./beeps-ui.js?v=76ad78183ebd";
import { bindContactChrome } from "./contact.js?v=e75cf112829d";
import { bindKeys, initHelpOverlay } from "./keys.js?v=3d9324feafa5";
import { detectNewDown } from "./pager.js?v=8776f7ed27b7";
import { boardVerdictHtml, pipelineSloHtml, serviceRowHtml, summaryBanner } from "./render.js?v=954da3a373fc";
import { activeElementId, restoreFocusById } from "./ui-state.js?v=00f3ed1442ea";

/** @type {string[]} */
let prevDown = [];
/** @type {string} */
let lastBanner = "";

/**
 * @returns {string[]}
 */
function openSvcRowDetailIds() {
	return [...document.querySelectorAll("#svc-rows details.svc-row-details[open]")]
		.map((d) => {
			const detailRow = d.closest("tr.svc-detail");
			const mainRow = detailRow?.previousElementSibling;
			return mainRow?.getAttribute("data-svc-id");
		})
		.filter((id) => typeof id === "string" && id.length > 0);
}

/**
 * @param {string[]} ids
 */
function restoreOpenSvcRowDetails(ids) {
	for (const id of ids) {
		const main = document.querySelector(`#svc-rows tr.svc[data-svc-id="${CSS.escape(id)}"]`);
		const details = main?.nextElementSibling?.querySelector("details.svc-row-details");
		details?.setAttribute("open", "");
	}
}

/**
 * @param {string} text
 */
function announceBanner(text) {
	const liveEl = document.getElementById("aria-status");
	if (!liveEl || text === lastBanner) return;
	lastBanner = text;
	liveEl.textContent = text;
}

function renderBoard(live) {
	const openSvcDetails = openSvcRowDetailIds();
	const focusId = activeElementId();

	const verdict = document.getElementById("status-verdict");
	if (verdict) verdict.innerHTML = boardVerdictHtml(live);

	const banner = document.getElementById("status-banner");
	if (banner) {
		const b = summaryBanner(live);
		banner.className = `status-banner ${b.cls}`;
		banner.textContent = b.text;
	}
	const tbody = document.getElementById("svc-rows");
	if (tbody && live?.services) {
		tbody.innerHTML = live.services.map((s) => serviceRowHtml(s)).join("");
		restoreOpenSvcRowDetails(openSvcDetails);
	}
	const pipe = document.getElementById("pipeline-slo");
	if (pipe && live?.pipeline) {
		pipe.innerHTML = pipelineSloHtml(live.pipeline);
	}
	restoreFocusById(focusId);
	prevDown = detectNewDown(prevDown, live);
}

function updateBanners(live) {
	document.getElementById("banner-stale")?.toggleAttribute("hidden", !shouldShowStale(live));
	document.getElementById("banner-quota")?.toggleAttribute("hidden", !shouldShowQuota());
	document.getElementById("banner-fixture")?.toggleAttribute("hidden", !fixturesActive());
	const b = summaryBanner(live);
	announceBanner(b.text);
}

function init() {
	bindContactChrome();
	initBeeps(document.getElementById("toggle-beeps"));
	initHelpOverlay(/** @type {HTMLElement} */ (document.getElementById("keys-help")));
	// Race game is ~half the page's JS; load it after first paint (it reads the cached live payload on mount).
	if (document.getElementById("race-game")) void import("./board.js?v=ef1d3616f8c1").catch(() => {});
	bindKeys((k) => {
		if (k === "p") location.href = "/#page";
		if (k === "b") beepToggle(document.getElementById("toggle-beeps"));
	});
	onLive((live) => {
		document.dispatchEvent(new CustomEvent("pp-live", { detail: live }));
		renderBoard(live);
		updateBanners(live);
	});
	startPolling();
}

document.addEventListener("touchstart", () => {}, { passive: true });

document.addEventListener("DOMContentLoaded", init);
