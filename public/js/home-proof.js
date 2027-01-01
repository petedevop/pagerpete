// @ts-check
/** Homepage case study: load the map just before it scrolls into view, then keep the record card in step. */

import { prefersReducedMotion } from "./motion.js?v=439279e0bba4";

const TOUR_MS = 4200;
/** The tour visits the biggest campuses; Previous and Next reach all of them. */
const TOUR_STOPS = 8;

/** @param {HTMLElement} root */
async function start(root) {
	const canvas = /** @type {HTMLCanvasElement} */ (root.querySelector("canvas"));
	const [{ createProofMap }, res] = await Promise.all([import("./proof-map.js?v=157a8832d783"), fetch(root.dataset.proofSrc ?? "")]);
	if (!res.ok) return;
	const data = /** @type {import("./proof-map.js").ProofData} */ (await res.json());

	const still = prefersReducedMotion();
	const card = /** @type {HTMLElement} */ (root.querySelector(".home-proof-record"));
	const name = /** @type {HTMLElement} */ (card.querySelector("h3"));
	const cells = [...card.querySelectorAll("dd")];
	const [live, rest] = card.querySelectorAll(".home-proof-power > *");
	const meter = /** @type {HTMLProgressElement} */ (card.querySelector("progress"));
	/** Each line of the card settles into place in turn. */
	const lines = [name, live.parentElement, ...cells];
	const controls = /** @type {HTMLElement} */ (root.querySelector(".home-proof-controls"));
	const [prev, pause, next] = controls.querySelectorAll("button");
	let at = 0;
	let playing = !still;
	/** @type {ReturnType<typeof setInterval> | undefined} */
	let timer;

	/** @param {number} i @param {boolean} byHand */
	function show(i, byHand) {
		at = (i + data.sites.length) % data.sites.length;
		// Only announce campuses the visitor asked for, never the automatic tour.
		card.setAttribute("aria-live", byHand ? "polite" : "off");
		const site = data.sites[at];
		name.textContent = site.name;
		[live.textContent, rest.textContent] = site.power;
		meter.max = site.mw || 1;
		meter.value = site.live;
		site.row.forEach((v, c) => {
			cells[c].textContent = v;
		});
		if (!still && root.dataset.ready) {
			lines.forEach((el, n) => {
				el?.animate(
					[
						{ opacity: 0, transform: "translateY(6px)" },
						{ opacity: 1, transform: "none" },
					],
					{ duration: 320, delay: n * 28, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
				);
			});
		}
		map.select(at);
	}
	function play(/** @type {boolean} */ on) {
		playing = on;
		pause.setAttribute("aria-label", on ? "Pause" : "Play");
		clearInterval(timer);
		if (on) timer = setInterval(() => document.hidden || show((at + 1) % TOUR_STOPS, false), TOUR_MS);
		map.setMoving(on);
	}
	const byHand = (/** @type {number} */ i) => {
		if (playing) play(false);
		show(i, true);
	};
	/** Next and previous keep the tour running; picking a beam still pauses. */
	const step = (/** @type {number} */ i) => {
		show(i, true);
		if (playing) play(true);
	};

	const map = createProofMap(canvas, data, { still, onPick: byHand, onGrab: () => playing && play(false) });
	prev.addEventListener("click", () => step(at - 1));
	next.addEventListener("click", () => step(at + 1));
	pause.addEventListener("click", () => play(!playing));
	// Reduced motion: nothing moves unless dragged, so there is nothing to pause.
	pause.hidden = still;
	show(0, false);
	root.dataset.ready = "true";
	play(playing);
}

function boot() {
	const root = document.getElementById("home-proof");
	if (!root) return;
	const go = () => void start(root).catch(() => {}); // The poster and the baked record stay.
	const io = new IntersectionObserver(
		([entry]) => {
			if (!entry.isIntersecting) return;
			io.disconnect();
			go();
		},
		{ rootMargin: "700px 0px" },
	);
	io.observe(root);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
