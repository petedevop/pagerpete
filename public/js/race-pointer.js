// @ts-check
// Credits, stake piles, coin flight and the PICK pill (drag and keyboard).
import { prefersReducedMotion } from "./motion.js?v=439279e0bba4";

/**
 * @typedef {{
 *   stage: string;
 *   trackClosed: boolean;
 *   runners: Array<{
 *     id: string;
 *     name: string;
 *     winOdds: string;
 *     heat: number;
 *     formTip: string;
 *     out: boolean;
 *     leader: boolean;
 *     lane: number;
 *     place: number | null;
 *     photo: boolean;
 *     latencyMs: number | null;
 *     selected: boolean;
 *     stake: number;
 *     stakePending: number;
 *     nextStake: boolean;
 *     stakeSettle?: "won" | "lost" | "void" | null;
 *   }>;
 *   credits: number;
 *   canAddToPot: boolean;
 *   canBet: boolean;
 *   canCancel: boolean;
 *   hasOpenBet: boolean;
 *   outcomeCue?: "win" | "lose" | null;
 *   scorecard?: RaceScorecard | null;
 *   resultSrText: string;
 *   pointerEnabled: boolean;
 *   leaderId?: string;
 *   clockMs: number;
 *   clockLabel: string;
 * }} RaceViewModel
 *
 * @typedef {{
 *   winnerId: string;
 *   winnerName: string;
 *   winnerMs: number | null;
 *   bets: Array<{
 *     id: string;
 *     name: string;
 *     place: number | null;
 *     stake: number;
 *     payout: number;
 *     outcome: "won" | "lost" | "void";
 *   }>;
 * }} RaceScorecard
 */

/** @param {number} n */
export function formatCredits(n) {
	if (!Number.isFinite(n)) return "0";
	return n.toLocaleString("en-US");
}

/** Per RAISE. */
export const POT_CHIP = 1;

/**
 * Greedy gold-10 / silver-1 pile counts. Silver stacks max 5 high (two stacks for 6–9);
 * at 10 the silvers clear into one gold.
 * @typedef {{ ones: number; tens: number }} StakePileCounts
 * @param {number} amount
 * @returns {StakePileCounts}
 */
export function stakePileCounts(amount) {
	let n = Math.max(0, Math.floor(amount));
	const tens = Math.floor(n / 10);
	n -= tens * 10;
	return { ones: n, tens };
}

/** @typedef {{ kind: "token"; value: 1 | 10 }} StakePiece
 * @param {number} amount
 * @returns {StakePiece[]} */
export function stakePiecesForAmount(amount) {
	const { ones, tens } = stakePileCounts(amount);
	/** @type {StakePiece[]} */
	const pieces = [];
	for (let i = 0; i < tens; i++) pieces.push({ kind: "token", value: 10 });
	for (let i = 0; i < ones; i++) pieces.push({ kind: "token", value: 1 });
	return pieces;
}

/** Blank metallic disc — denomination is size + colour, not a numeral. */
/** @param {1 | 10} _value */
export function tokenChipSvg(_value) {
	return '<svg class="race-token-svg" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle class="race-token-rim" cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle class="race-token-face" cx="16" cy="16" r="11.4" fill="currentColor"/><circle class="race-token-ring" cx="16" cy="16" r="8.2" fill="none" stroke="currentColor" stroke-width="1.15" opacity="0.35"/></svg>';
}

/** Flight disc (same blank face as pile chips). */
const COIN_DISC_SVG = '<svg class="race-coin-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="7" fill="currentColor"/></svg>';

/**
 * Compact piles: gold 10s, silver 1s (max two stacks of 5). New discs get is-landing
 * when the pile grew (or a higher denom just appeared); reduced-motion callers pass animate=false.
 * @param {number} amount
 * @param {{ prevAmount?: number; animate?: boolean }} [opts]
 */
export function stakePiecesMarkup(amount, opts = {}) {
	const next = stakePileCounts(amount);
	const prev = stakePileCounts(opts.prevAmount ?? 0);
	const animate = opts.animate !== false && !prefersReducedMotion();
	/** @type {string[]} */
	const piles = [];
	if (next.tens > 0) {
		piles.push(stakePileMarkup(10, next.tens, animate && next.tens > prev.tens));
	}
	if (next.ones > 0) {
		piles.push(stakePileMarkup(1, next.ones, animate && next.ones > prev.ones));
	}
	return piles.join("");
}

/**
 * One denomination stack. Silvers over 5 split into twin stacks of ≤5; golds over 5 twin too.
 * @param {1 | 10} value
 * @param {number} count
 * @param {boolean} landTop
 */
function stakePileMarkup(value, count, landTop) {
	const n = Math.max(0, Math.floor(count));
	if (n <= 0) return "";
	if (value === 1 && n > 5) {
		const left = 5;
		const right = n - 5;
		return `<span class="race-stake-pile-group" data-value="1" data-count="${n}" aria-hidden="true">${stakeStackMarkup(1, left, landTop && right === 0)}${stakeStackMarkup(1, right, landTop)}</span>`;
	}
	if (value === 10 && n > 5) {
		const left = Math.ceil(n / 2);
		const right = n - left;
		return `<span class="race-stake-pile-group" data-value="10" data-count="${n}" aria-hidden="true">${stakeStackMarkup(10, left, landTop && right === 0)}${stakeStackMarkup(10, right, landTop)}</span>`;
	}
	return stakeStackMarkup(value, n, landTop);
}

/**
 * @param {1 | 10} value
 * @param {number} count
 * @param {boolean} landTop
 */
function stakeStackMarkup(value, count, landTop) {
	/** @type {string[]} */
	const discs = [];
	for (let i = 0; i < count; i++) {
		const land = landTop && i === count - 1 ? " is-landing" : "";
		discs.push(`<span class="race-stake-disc${land}" data-i="${i}" aria-hidden="true">${tokenChipSvg(value)}</span>`);
	}
	return `<span class="race-stake-pile" data-value="${value}" data-count="${count}" aria-hidden="true">${discs.join("")}</span>`;
}

/**
 * @param {number} walletBalance
 * @param {number} pot
 * @param {number} [chip]
 */
export function potAddAmount(walletBalance, pot, chip = POT_CHIP) {
	const bal = Math.floor(walletBalance);
	const inPot = Math.floor(pot);
	if (!Number.isFinite(bal) || bal <= inPot) return 0;
	const room = bal - inPot;
	const n = Math.floor(chip);
	if (!Number.isFinite(n) || n <= 0) return 0;
	return Math.min(room, n);
}

/**
 * @typedef {Pick<RaceViewModel["runners"][0], "id" | "name" | "winOdds" | "heat" | "out" | "selected">} PointerRunner
 * @typedef {{
 *   pointerEnabled: boolean;
 *   runners: PointerRunner[];
 *   stage?: string;
 *   scorecard?: RaceScorecard | null;
 * }} PointerModel
 */

/**
 * Pin PICK frame to the selected lane. Bank hangs left of the border; frame
 * width follows the longest runner name so PICK sits on that trailing letter.
 * @param {HTMLElement} root
 * @param {PointerModel} m
 */
export function syncBackPointer(root, m) {
	const rail = root.querySelector(".race-track-pointer-rail");
	const track = root.querySelector(".race-track");
	const ptr = root.querySelector(".race-back-pointer");
	if (!(rail instanceof HTMLElement && track instanceof HTMLElement && ptr instanceof HTMLButtonElement)) return;

	const selected = m.runners.find((r) => r.selected && !r.out);
	const interactive = Boolean(m.pointerEnabled && selected);
	const dragging = ptr.dataset.dragging === "1";

	for (const lane of track.querySelectorAll(".race-lane")) {
		if (!(lane instanceof HTMLElement)) continue;
		const backed = Boolean(selected && lane.dataset.runner === selected.id);
		if (!dragging) lane.classList.toggle("race-lane-aim", backed);
	}

	ptr.hidden = false;
	ptr.classList.toggle("is-idle", !interactive);
	const credits = ptr.querySelector(".race-credits-num")?.textContent ?? "0";
	const visibleName = `${credits} PICK`;
	if (!selected) {
		ptr.setAttribute("aria-label", visibleName);
		return;
	}

	ptr.dataset.heat = String(Math.min(4, Math.round(selected.heat * 4)));
	ptr.dataset.runner = selected.id;
	ptr.setAttribute("aria-label", interactive ? `${visibleName} 1 credit on ${selected.name} at ${selected.winOdds}. Drag or use up and down arrows to change runner; Delete takes the stake back.` : visibleName);

	if (dragging) return;

	const freezePos = m.stage === "RUNNING";
	if (freezePos) {
		ptr.dataset.posFrozen = "1";
		return;
	}
	delete ptr.dataset.posFrozen;

	const lane = track.querySelector(`.race-lane[data-runner="${CSS.escape(selected.id)}"]`);
	if (!(lane instanceof HTMLElement)) {
		ptr.hidden = true;
		return;
	}
	const panel = root.querySelector(".race-track-panel");
	const panelBox = panel instanceof HTMLElement ? panel.getBoundingClientRect() : rail.getBoundingClientRect();
	const laneBox = lane.getBoundingClientRect();
	const y = `${Math.round(laneBox.top + laneBox.height / 2 - panelBox.top)}px`;
	const h = `${Math.round(Math.max(laneBox.height + 6, 38))}px`;
	if (ptr.style.getPropertyValue("--pill-y") !== y) ptr.style.setProperty("--pill-y", y);
	ptr.style.setProperty("--pill-h", h);

	let nameLeft = Infinity;
	let nameRight = 0;
	for (const name of track.querySelectorAll(".race-lane-name")) {
		if (!(name instanceof HTMLElement)) continue;
		const box = name.getBoundingClientRect();
		if (!box.width) continue;
		nameLeft = Math.min(nameLeft, box.left);
		nameRight = Math.max(nameRight, box.right);
	}
	if (!Number.isFinite(nameLeft) || nameRight <= nameLeft) {
		const wrap = lane.querySelector(".race-lane-name-wrap");
		const box = (wrap instanceof HTMLElement ? wrap : lane).getBoundingClientRect();
		nameLeft = box.left;
		nameRight = box.right;
	}

	const bank = ptr.querySelector(".race-bank-amount");
	const pickTab = ptr.querySelector(".race-raise-pill-text");
	const trackBox = track.getBoundingClientRect();
	const bankW = bank instanceof HTMLElement ? bank.getBoundingClientRect().width : 48;
	const pickW = pickTab instanceof HTMLElement ? pickTab.getBoundingClientRect().width : 18;
	const pickOverlap = Math.max(10, Math.round(Math.min(pickW * 0.7, 16)));
	const bankRight = trackBox.left + 1;
	const hollowEnd = nameRight - pickOverlap;
	const hollowW = Math.max(24, Math.round(hollowEnd - bankRight));
	const x = Math.round(bankRight - bankW - panelBox.left);
	ptr.style.setProperty("--pill-x", `${Math.max(0, x)}px`);
	ptr.style.setProperty("--pill-w", `${Math.round(bankW + hollowW + pickW)}px`);
	ptr.dataset.anchor = selected.id;
}

/**
 * @param {HTMLElement} track
 * @param {number} clientY
 * @returns {string | null}
 */
export function nearestPickableRunner(track, clientY) {
	let best = null;
	let bestDist = Infinity;
	for (const lane of track.querySelectorAll(".race-lane-pick")) {
		if (!lane || typeof lane !== "object" || typeof (/** @type {HTMLElement} */ (lane).getBoundingClientRect) !== "function") continue;
		const laneEl = /** @type {HTMLElement} */ (lane);
		const id = laneEl.dataset.runner;
		if (!id) continue;
		const rect = laneEl.getBoundingClientRect();
		const mid = rect.top + rect.height / 2;
		const d = Math.abs(clientY - mid);
		if (d < bestDist) {
			bestDist = d;
			best = id;
		}
	}
	return best;
}

/** Pixels of travel before a press on the pill counts as a drag rather than a tap. */
const DRAG_SLOP_PX = 6;

/**
 * RAISE! pill: tap raises, drag slides between runners (live), arrows move, Delete takes back.
 * @param {HTMLElement} root
 * @param {{ onPick: (runnerId: string) => void; onRaise?: () => void; onUnstake?: (runnerId: string) => void }} handlers
 */
export function bindBackPointer(root, handlers) {
	if (root.dataset.pointerBound === "1") return;
	root.dataset.pointerBound = "1";
	const rail = root.querySelector(".race-track-pointer-rail");
	const panel = root.querySelector(".race-track-panel");
	const layout = root.querySelector(".race-layout");
	const track = root.querySelector(".race-track");
	const ptr = root.querySelector(".race-back-pointer");
	if (!(rail instanceof HTMLElement && panel instanceof HTMLElement && layout instanceof HTMLElement && track instanceof HTMLElement && ptr instanceof HTMLButtonElement)) return;

	let startY = 0;
	let pressed = false;
	let suppressClick = false;

	/** @param {number} clientY */
	const positionDrag = (clientY) => {
		const panelBox = panel.getBoundingClientRect();
		const trackBox = track.getBoundingClientRect();
		const y = Math.max(trackBox.top, Math.min(trackBox.bottom, clientY));
		ptr.style.setProperty("--pill-y", `${Math.round(y - panelBox.top)}px`);
		const id = nearestPickableRunner(track, clientY);
		for (const lane of track.querySelectorAll(".race-lane-pick")) {
			if (lane instanceof HTMLElement) lane.classList.toggle("race-lane-aim", lane.dataset.runner === id);
		}
		if (id && id !== ptr.dataset.runner) handlers.onPick(id);
	};

	ptr.addEventListener(
		"pointerdown",
		(ev) => {
			if (!(ev instanceof PointerEvent) || ev.button !== 0) return;
			pressed = true;
			startY = ev.clientY;
			ptr.setPointerCapture(ev.pointerId);
			// Keep the page from stealing the gesture on touch (passive:false).
			if (ev.pointerType === "touch") ev.preventDefault();
		},
		{ passive: false },
	);

	ptr.addEventListener(
		"pointermove",
		(ev) => {
			if (!(ev instanceof PointerEvent) || !pressed) return;
			if (ptr.dataset.dragging !== "1") {
				if (Math.abs(ev.clientY - startY) < DRAG_SLOP_PX) return;
				ptr.dataset.dragging = "1";
				ptr.classList.add("is-dragging");
			}
			ev.preventDefault();
			positionDrag(ev.clientY);
		},
		{ passive: false },
	);

	const finishPointer = (ev) => {
		if (!(ev instanceof PointerEvent) || !pressed) return;
		pressed = false;
		try {
			ptr.releasePointerCapture(ev.pointerId);
		} catch {
			/* ok */
		}
		if (ptr.dataset.dragging !== "1") return;
		suppressClick = true;
		ptr.dataset.dragging = "0";
		ptr.classList.remove("is-dragging");
		const id = nearestPickableRunner(track, ev.clientY);
		if (id) handlers.onPick(id);
		for (const lane of track.querySelectorAll(".race-lane-aim")) lane.classList.remove("race-lane-aim");
		root.dispatchEvent(new CustomEvent("pp-race-pointer-sync"));
	};
	ptr.addEventListener("pointerup", finishPointer);
	ptr.addEventListener("pointercancel", finishPointer);

	ptr.addEventListener("click", (ev) => {
		ev.preventDefault();
		if (suppressClick) {
			suppressClick = false;
			return;
		}
		handlers.onRaise?.();
	});

	ptr.addEventListener("keydown", (ev) => {
		if ((ev.key === "Delete" || ev.key === "Backspace") && ptr.dataset.runner) {
			ev.preventDefault();
			handlers.onUnstake?.(ptr.dataset.runner);
			return;
		}
		if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
		ev.preventDefault();
		const pickable = [...track.querySelectorAll(".race-lane-pick")].map((lane) => (lane instanceof HTMLElement ? lane.dataset.runner : null)).filter((id) => typeof id === "string" && id.length > 0);
		const current = ptr.dataset.runner ?? "";
		const idx = pickable.indexOf(current);
		if (idx < 0) return;
		const next = ev.key === "ArrowUp" ? idx - 1 : idx + 1;
		if (next < 0 || next >= pickable.length) return;
		const nextId = pickable[next];
		if (nextId) handlers.onPick(nextId);
	});

	const resync = () => {
		if (ptr.dataset.dragging !== "1") syncBackPointer(root, readPointerModel(root));
	};
	const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resync) : null;
	if (ro) ro.observe(layout);
	root.addEventListener("pp-race-pointer-sync", resync);
}

/**
 * Fly a few coins between two elements (RAISE! pill <-> lane stake). No-op under reduced motion.
 * @param {HTMLElement} root
 * @param {Element | null} from
 * @param {Element | null} to
 */
export function flyCoins(root, from, to) {
	if (prefersReducedMotion() || !(from instanceof Element) || !(to instanceof Element)) return;
	const layout = root.querySelector(".race-layout");
	if (!(layout instanceof HTMLElement) || typeof layout.animate !== "function") return;
	const a = from.getBoundingClientRect();
	const b = to.getBoundingClientRect();
	if (!a.width || !b.width) return;
	const box = layout.getBoundingClientRect();
	const x0 = a.left + a.width / 2 - box.left;
	const y0 = a.top + a.height / 2 - box.top;
	const dx = b.left + b.width / 2 - box.left - x0;
	const dy = b.top + b.height / 2 - box.top - y0;
	for (let i = 0; i < 3; i++) {
		const coin = document.createElement("span");
		coin.className = "race-coin-fly";
		coin.setAttribute("aria-hidden", "true");
		coin.innerHTML = COIN_DISC_SVG;
		coin.style.left = `${x0}px`;
		coin.style.top = `${y0}px`;
		layout.appendChild(coin);
		// Arc up, land with a squash, hop once, settle.
		const lift = -26 - i * 8;
		const at = (fx, fy, extra) => `translate(calc(-50% + ${dx * fx}px), calc(-50% + ${dy * fy + extra}px))`;
		const anim = coin.animate(
			[
				{ transform: `${at(0, 0, 0)} scale(0.85)`, opacity: 0.95 },
				{ transform: `${at(0.5, 0.5, lift)} scale(1.12) rotate(-90deg)`, opacity: 1, offset: 0.45 },
				{ transform: `${at(1, 1, 0)} scale(1.15, 0.75) rotate(-180deg)`, opacity: 1, offset: 0.72 },
				{ transform: `${at(1, 1, -9)} scale(0.95, 1.08) rotate(-200deg)`, opacity: 1, offset: 0.86 },
				{ transform: `${at(1, 1, 0)} scale(0.8) rotate(-180deg)`, opacity: 0 },
			],
			{ duration: 560, delay: i * 80, easing: "cubic-bezier(.3,.6,.4,1)", fill: "backwards" },
		);
		anim.onfinish = () => coin.remove();
		anim.oncancel = () => coin.remove();
	}
	bumpOnLanding(to, 400);
}

/**
 * Squash-and-bounce a stake chip as the coins land (restarts if already running).
 * @param {Element} el
 * @param {number} delayMs
 */
function bumpOnLanding(el, delayMs) {
	if (!(el instanceof HTMLElement) || !el.classList.contains("race-lane-stake")) return;
	window.setTimeout(() => {
		el.classList.remove("is-bump");
		void el.offsetWidth;
		// Left on afterwards: removing it would swap back to the appear animation and replay it.
		el.classList.add("is-bump");
	}, delayMs);
}

/**
 * Rebuild the pointer's inputs from the painted DOM (resize, outside a render).
 * @param {HTMLElement} root
 * @returns {PointerModel}
 */
function readPointerModel(root) {
	/** @type {PointerRunner[]} */
	const runners = [];
	for (const lane of root.querySelectorAll(".race-track .race-lane")) {
		if (!(lane instanceof HTMLElement) || !lane.dataset.runner) continue;
		const id = lane.dataset.runner;
		runners.push({
			id,
			name: lane.querySelector(".race-lane-name")?.textContent ?? id,
			winOdds: lane.querySelector(".race-lane-odds")?.textContent ?? "—",
			heat: Number(lane.dataset.heat ?? "2") / 4,
			out: lane.classList.contains("race-lane-out"),
			selected: lane.classList.contains("is-selected"),
		});
	}
	return {
		pointerEnabled: root.dataset.pointerEnabled === "1",
		runners,
		stage: root.dataset.stage || "",
	};
}
