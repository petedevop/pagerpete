// @ts-check
import { onLive, shouldShowFixtureBanner, shouldShowQuota, shouldShowStale, startPolling } from "./api.js?v=8cd448347fb8";
import { bindContactChrome, CV_PATH, EMAIL, LINKEDIN, showToast } from "./contact.js?v=e75cf112829d";
import { bindKeys, initHelpOverlay } from "./keys.js?v=3d9324feafa5";
import { bindComposer, openComposer } from "./pager-form.js?v=607dbaf67d64";
import { summaryBanner } from "./render.js?v=954da3a373fc";

// scroll-boot.js (classic head) disables the browser scroll restorer early.
// Pin top after load so any late restore still loses to refresh-at-top.
function pinTopOnRefresh() {
	if (location.hash) return;
	const nav = /** @type {PerformanceNavigationTiming | undefined} */ (performance.getEntriesByType?.("navigation")?.[0]);
	if (nav && nav.type !== "reload") return;
	if (scrollY === 0) return;
	scrollTo({ top: 0, left: 0, behavior: "instant" });
}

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
	// @ts-expect-error Network Information API is not in every lib.dom
	if (navigator.connection?.saveData) return;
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
	void enableLazyCss().then(() => import("./board.js?v=ef1d3616f8c1"));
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

function bindHomeSceneFolds() {
	if (!document.body.classList.contains("page-home")) return;
	if (!matchMedia("(prefers-reduced-motion:reduce)").matches && matchMedia("(min-width:900px)").matches && matchMedia("(min-height:600px)").matches) {
		const hero = document.querySelector("#screen-hero");
		if (!(hero instanceof HTMLElement)) return;
		let p = scrollY,
			d = 0,
			t = 0,
			e = 0;
		addEventListener(
			"scroll",
			() => {
				const a = document.activeElement;
				if ((a instanceof HTMLTextAreaElement || a instanceof HTMLInputElement) && a.closest("#compose-form")) return;
				const y = scrollY;
				if (y < p) d = -1;
				else if (y > p) {
					d = 1;
					e = 0;
				}
				p = y;
				clearTimeout(t);
				t = setTimeout(() => {
					if (e || d !== -1) return;
					if (scrollY <= 0) return;
					const band = innerHeight / 5;
					const heroTop = hero.getBoundingClientRect().top;
					const x = Math.abs(heroTop);
					if (x > band || x < 1) return;
					e = 1;
					scrollTo(0, Math.round(heroTop + scrollY));
					setTimeout(() => {
						e = 0;
					}, 500);
				}, 120);
			},
			{ passive: true },
		);
	}
	const onNav = (id) => {
		document.querySelectorAll(`.site-header nav a[href="#${id}"],.site-header nav a[href="/#${id}"]`).forEach((a) => a.addEventListener("click", () => openFold(id)));
	};
	onNav("board");
	const syncHash = () => {
		const h = location.hash;
		if (h === "#board") openFold("board");
	};
	addEventListener("hashchange", syncHash);
	syncHash();
	addEventListener("beforeprint", () => {
		openFold("board");
	});
}

function init() {
	document.addEventListener("touchstart", () => {}, { passive: true });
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
	pinTopOnRefresh();
}

document.addEventListener("DOMContentLoaded", init);
addEventListener("load", () => {
	pinTopOnRefresh();
	requestAnimationFrame(() => requestAnimationFrame(pinTopOnRefresh));
});
addEventListener("pageshow", (ev) => {
	if (!ev.persisted) pinTopOnRefresh();
});
