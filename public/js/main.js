// @ts-check
import { onLive, shouldShowFixtureBanner, shouldShowQuota, shouldShowStale, startPolling } from "./api.js?v=8cd448347fb8";
import { bindContactChrome, CV_PATH, EMAIL, LINKEDIN, showToast } from "./contact.js?v=3871595ad7aa";
import { bindIncidents, loadAllIncidents, setIncidentsPrinting } from "./incidents.js?v=c04647f2cd58";
import { bindKeys, initHelpOverlay } from "./keys.js?v=6145fff58403";
import { bindComposer, openComposer } from "./pager-form.js?v=71cdad516f4f";
import { summaryBanner } from "./render.js?v=0317925d9968";
import { initUtmEvents } from "./utm-events.js?v=d375544a46ad";

function wireStaticLinks() {
	bindContactChrome();
	for (const a of document.querySelectorAll("[data-cv]")) a.setAttribute("href", CV_PATH);
	for (const a of document.querySelectorAll("[data-linkedin]")) {
		a.setAttribute("href", LINKEDIN);
		if (a.getAttribute("target") === "_blank") a.setAttribute("rel", "me noopener");
	}
}

function konamiEgg() {
	const seq = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
	let i = 0;
	document.addEventListener("keydown", (ev) => {
		if (ev.key === seq[i]) {
			i += 1;
			if (i === seq.length) {
				showToast("SEV0 · coffee machine down · all hands");
				i = 0;
			}
		} else i = 0;
	});
}

function consoleEgg() {
	// eslint-disable-next-line no-console
	console.log(`%c\n  ┌───────────┐\n  │ PAGERPETE │\n  └───────────┘\n  Hiring? ${EMAIL}`, "font-family:ui-monospace,monospace");
}

/** @type {HTMLElement | null} */
let ariaLive = null;
/** @type {string} */
let lastBanner = "";

function announceBanner(text) {
	if (!ariaLive || text === lastBanner) return;
	lastBanner = text;
	ariaLive.textContent = text;
}

/** @param {import("./api.js").LivePayload | null} live */
function updateBanners(live) {
	document.getElementById("banner-quota")?.toggleAttribute("hidden", !shouldShowQuota());
	document.getElementById("banner-stale")?.toggleAttribute("hidden", !shouldShowStale(live));
	document.getElementById("banner-fixture")?.toggleAttribute("hidden", !shouldShowFixtureBanner());
	announceBanner(summaryBanner(live).text);
}

/** @param {import("./api.js").LivePayload | null} live */
function emitLive(live) {
	document.dispatchEvent(new CustomEvent("pp-live", { detail: live }));
}

/** Defer board JS / live payload until the board is near or after idle. */
function whenNearOrIdle(el, fn) {
	let done = false;
	const run = () => {
		if (done) return;
		done = true;
		io?.disconnect();
		fn();
	};
	const io =
		"IntersectionObserver" in globalThis
			? new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && run(), {
					rootMargin: "1200px 0px",
				})
			: null;
	if (!io) return run();
	io.observe(el);
	// Network Information API is not in every lib.dom.
	const nav = /** @type {Navigator & { connection?: { saveData?: boolean } }} */ (navigator);
	if (nav.connection?.saveData) return;
	const idle = () => setTimeout(() => ("requestIdleCallback" in globalThis ? requestIdleCallback(run) : run()), 3000);
	if (document.readyState === "complete") idle();
	else addEventListener("load", idle, { once: true });
}

/** race.css ships as media="print" so it never blocks first paint; switch it on before the board renders. */
function enableLazyCss() {
	const links = [...document.querySelectorAll("link[data-lazy-css]")];
	return Promise.all(
		links.map((link) => {
			if (!(link instanceof HTMLLinkElement) || link.media === "all") return undefined;
			const ready = link.sheet
				? Promise.resolve()
				: new Promise((resolve) => {
						link.addEventListener("load", resolve, { once: true });
						link.addEventListener("error", resolve, { once: true });
					});
			link.media = "all";
			return ready;
		}),
	);
}

function startBoard() {
	startPolling();
	void enableLazyCss().then(() => import("./board.js?v=28db537aaa55"));
}

function openFold(id) {
	if (id === "cv") return;
	const d = document.querySelector(`#${id} details.scene-fold`);
	if (d instanceof HTMLDetailsElement) d.open = true;
}

function bindHomeBrandScroll() {
	document.querySelector(".page-home .site-brand")?.addEventListener("click", (ev) => {
		ev.preventDefault();
		if (location.hash) history.replaceState(null, "", `${location.pathname}${location.search}`);
		scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
	});
}

/** Open an incident write-up when linked as /sre/#incident-<slug> (or #incident- on /sre/). */
function openIncident(hash) {
	if (!hash.startsWith("#incident-")) return;
	const d = document.getElementById(decodeURIComponent(hash.slice(1)));
	if (d instanceof HTMLDetailsElement) d.open = true;
}

function bindHomeSceneFolds() {
	if (!document.body.classList.contains("page-home")) return;
	const onNav = (id) => {
		document.querySelectorAll(`.site-header nav a[href="#${id}"],.site-header nav a[href="/sre/#${id}"]`).forEach((a) => a.addEventListener("click", () => openFold(id)));
	};
	onNav("board");
	const syncHash = () => {
		const h = location.hash;
		if (h === "#board") openFold("board");
		openIncident(h);
	};
	addEventListener("hashchange", syncHash);
	syncHash();
	addEventListener("afterprint", () => setIncidentsPrinting(false));
	addEventListener("beforeprint", () => {
		openFold("board");
		setIncidentsPrinting(true);
		void loadAllIncidents();
		for (const d of document.querySelectorAll("details.incident")) d.setAttribute("open", "");
	});
}

function init() {
	bindIncidents();
	document.addEventListener("touchstart", () => {}, { passive: true });
	initUtmEvents();
	wireStaticLinks();
	ariaLive = document.getElementById("aria-status");
	bindComposer();
	initHelpOverlay(/** @type {HTMLElement} */ (document.getElementById("keys-help")));
	bindKeys((k) => {
		if (k === "p") openComposer();
	});
	konamiEgg();
	consoleEgg();
	onLive((live) => {
		emitLive(live);
		updateBanners(live);
	});
	emitLive(null);
	updateBanners(null);
	const board = document.getElementById("board");
	if (board) whenNearOrIdle(board, startBoard);
	else startPolling();
	bindHomeBrandScroll();
	for (const el of document.querySelectorAll(".cv-download-pill")) {
		el.addEventListener("click", (ev) => ev.stopPropagation());
	}
	bindHomeSceneFolds();
}

document.addEventListener("DOMContentLoaded", init);
