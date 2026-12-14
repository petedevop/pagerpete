// @ts-check
import { escapeHtml } from "./escape.js?v=83de26f862d2";
import { prefersReducedMotion } from "./motion.js?v=439279e0bba4";

export { oddsLabel as formatOdds } from "./race-engine.js?v=ddd087f72553";

/** @param {number} ms */
export function formatCountdown(ms) {
	if (!Number.isFinite(ms) || ms <= 0) return "0s";
	return `${Math.ceil(ms / 1000)}s`;
}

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

/** game-icons horse-head (Delapouite) CC BY 3.0 */
const RACE_MARKER_SVG =
	'<svg class="race-marker-svg" viewBox="0 0 512 512" aria-hidden="true" focusable="false"><path fill="currentColor" d="M400 16c-21.3 9.7-58.2 17.3-73.1 48.2-22.4 1.9-72.8 10.7-122.2 40.2-58.1 34.7-116.0 97.4-131.8 213.7l-.5 3.5-2.8 2.2c-30.9 25.0-40.7 38.9-44.4 61.2-3.5 20.9-.7 51.5-.4 101.9H328.4c3.5-16.9 10.4-29.2 12.5-41.6 2.3-14.2.2-29.9-20.8-58.5-43.1-58.7-46.9-129.5-12.9-171.3-8.7-2.8-15.1-6.9-19.5-12.5-6.1-7.9-7.4-17.0-8.6-25.9l17.8-2.4c1.1 8.4 2.4 13.9 5.0 17.2 2.6 3.4 7.3 6.5 19.6 8.5l.0.1.2-.2 6.0 9.4c20.0 31.4 42.8 51.3 73.3 54.4l6.5.7 1.4 6.4c2.7 12.8 8.6 19.1 15.1 22.2 6.5 3.1 14.2 2.9 20.5.2 9.3-4.1 14.5-11.3 16.7-22.7 2.1-11.1.5-25.8-5.1-42.1-33.5-38.2-44.5-87.3-63.9-128.8-6.1-9.9-12.4-18.5-20.4-24.9C376.8 55.1 386.5 34.9 400 16zM214.1 35.0C179.6 35.1 146.1 43.1 96 58.6c31.1 9.9 70.4 18.9 86.0 39.0 4.5-3.0 8.9-5.9 13.4-8.6 40.5-24.2 80.4-35.3 108.2-40.0-35.9-9.5-63.0-14.1-89.6-14.0zM157.2 96.7c-1.1.0-2.3.0-3.4.0-30.4.4-63.1 9.7-96.6 31.3 27.2 3.7 54.7 3.7 72.6 15.4 15.9-17.9 33.1-32.6 50.7-44.7a151.9 151.9 0 0 0-23.2-2.0zM368 128a13.2 13.2 0 0 1 13.2 13.2A13.2 13.2 0 0 1 368 154.4a13.2 13.2 0 0 1-13.2-13.2A13.2 13.2 0 0 1 368 128zm-238.9 16.1c-36.4 1.5-68.9 6.5-104.8 24.8 33.2 7.1 50.9 13.5 65.0 33.8 11.5-22.5 25.0-41.9 39.7-58.6zM74.5 201.5C53.5 201.7 36.6 213.1 16 224c27.9 0 46.1 3.9 58.7 12.1 4.3-11.7 9.2-22.6 14.4-32.9-5.1-1.2-10.0-1.7-14.6-1.7zm-.6 36.8c-17.9 5.8-35.5 7.2-54.2 22.3 17.6 4.6 34.8 9.6 41.4 22.0 3.5-15.8 7.8-30.5 12.8-44.3zm370.1 8.6a42.4 42.4 0 0 1 4.8.2l-1.6 17.9c-3.9-.4-5.5.4-5.6.5-.1.0-1.0.7-.6 5.9l-17.9 1.4c-.6-8.3 1.3-16.2 7.0-21.0 4.2-3.6 9.2-4.7 14.1-4.8zM52.2 290.7c-10.4.1-23.8 5.6-34.7 12.3 12.2 6.8 12.4 23.5 8.9 37.7 7.3-9.1 16.9-18.3 29.2-28.5 1.0-7.0 2.2-13.9 3.5-20.6-2.1-.7-4.4-1.0-6.9-.9z"/></svg>';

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

const CLOCK_TICKS = Array.from({ length: 12 }, (_, i) => {
	const a = (i * Math.PI) / 6;
	const r1 = i % 3 === 0 ? 15.5 : 17;
	const f = (n) => n.toFixed(2);
	return `<line x1="${f(22 + r1 * Math.sin(a))}" y1="${f(22 - r1 * Math.cos(a))}" x2="${f(22 + 19 * Math.sin(a))}" y2="${f(22 - 19 * Math.cos(a))}"/>`;
}).join("");

/**
 * Minute clock: the gold wedge is the time left before the next race; the hand
 * sweeps down to 12, then the race starts and any chips on the lanes ride it.
 */
const CLOCK_HTML = [
	'<div class="race-clock" role="timer" aria-label="Next race">',
	'<svg class="race-clock-face" viewBox="0 0 44 44" aria-hidden="true" focusable="false">',
	'<circle class="race-clock-rim" cx="22" cy="22" r="21"/>',
	'<circle class="race-clock-left" cx="22" cy="22" r="9.5" pathLength="60" transform="rotate(-90 22 22)"/>',
	`<g class="race-clock-ticks">${CLOCK_TICKS}</g>`,
	'<line class="race-clock-hand" x1="22" y1="24" x2="22" y2="5.5"/>',
	'<circle class="race-clock-pin" cx="22" cy="22" r="1.9"/>',
	"</svg>",
	'<span class="race-clock-label" aria-hidden="true">Next race</span>',
	"</div>",
].join("");

/** Under the track: opens the race info cards (#race-info sits right below the game). */
const INFO_TOGGLE_HTML = `<button type="button" id="race-info-toggle" class="race-info-toggle" aria-expanded="false" aria-controls="race-info"><span class="race-info-toggle-label">About the measurement</span><svg class="race-info-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5 12 15.5 18 9.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;

const FORM_ROW_TIP_ID = "race-form-row-tip";

/** @param {HTMLElement} form */
function ensureFormShell(form) {
	if (form.querySelector(".race-card-header")) return;
	form.innerHTML = ['<div class="race-card-header">', '<span class="race-card-eyebrow race-card-eyebrow-slot">Form</span>', CLOCK_HTML, "</div>", '<div class="race-card-body"></div>'].join("");
}

/**
 * @param {HTMLElement} form
 * @returns {HTMLElement}
 */
function formCardBody(form) {
	if (form.classList.contains("race-runner-form")) ensureFormShell(form);
	const body = form.querySelector(".race-card-body");
	return body instanceof HTMLElement ? body : form;
}

/** @param {HTMLElement} form @param {string} text */
function setFormEyebrow(form, text) {
	const el = form.querySelector(".race-card-eyebrow-slot");
	if (el) el.textContent = text;
}

export function ensureRaceShell(root) {
	if (root.querySelector(".race-layout")) return;
	root.innerHTML = [
		'<div class="race-layout">',
		'<div class="race-track-panel">',
		'<div class="race-track-pointer-rail">',
		'<button type="button" class="race-back-pointer race-raise-pill is-tempting" hidden aria-label="PICK">',
		'<span class="race-raise-pill-body" aria-hidden="true">',
		'<span class="race-bank-amount"><span class="race-bank-icon"></span><span class="race-credits-num">0</span></span>',
		'<span class="race-raise-pill-frame">',
		'<span class="race-raise-pill-window"></span>',
		'<span class="race-raise-pill-text"><span class="race-raise-word"></span></span>',
		"</span>",
		"</span>",
		"</button>",
		"</div>",
		'<div class="race-track" role="group" aria-label="Live latency board"></div>',
		"</div>",
		'<div class="race-side">',
		'<aside class="race-runner-form meta is-clock-only" aria-live="polite">',
		'<div class="race-card-header">',
		'<span class="race-card-eyebrow race-card-eyebrow-slot">Form</span>',
		CLOCK_HTML,
		"</div>",
		'<div class="race-card-body"></div>',
		"</aside>",
		'<button type="button" class="btn race-cancel-bet" hidden>Clear bets</button>',
		"</div>",
		"</div>",
		INFO_TOGGLE_HTML,
	].join("");
}

/**
 * @param {HTMLElement} track
 * @param {RaceViewModel["runners"]} runners
 * @param {string} stage
 * @param {boolean} pickEnabled
 * @param {boolean} canUnstakePending
 */
function syncTrack(track, runners, stage, pickEnabled, canUnstakePending) {
	const need = runners.map((r) => r.id).join("|");
	if (track.dataset.sig !== need) {
		track.dataset.sig = need;
		track.replaceChildren();
		for (let i = 0; i < runners.length; i++) {
			const r = runners[i];
			const lane = document.createElement("div");
			lane.className = "race-lane";
			lane.dataset.runner = r.id;
			if (r.out) lane.classList.add("race-lane-out");
			const nameWrap = document.createElement("span");
			nameWrap.className = "race-lane-name-wrap";
			const name = document.createElement("span");
			name.className = "race-lane-name";
			name.textContent = r.name;
			const tip = document.createElement("span");
			tip.className = "race-lane-form-tip meta";
			tip.setAttribute("role", "tooltip");
			fillFormCard(tip, r.formTip);
			nameWrap.append(name, tip);
			const odds = document.createElement("span");
			odds.className = "race-lane-odds meta";
			odds.textContent = r.winOdds;
			const stakeChip = document.createElement("span");
			stakeChip.className = "race-lane-stake meta";
			stakeChip.setAttribute("aria-hidden", "true");
			const stakeCoins = document.createElement("span");
			stakeCoins.className = "race-lane-stake-coins";
			stakeChip.append(stakeCoins);
			const row = document.createElement("div");
			row.className = "race-lane-track";
			const rail = document.createElement("div");
			rail.className = "race-marker-rail";
			const marker = document.createElement("span");
			marker.className = "race-marker";
			marker.innerHTML = RACE_MARKER_SVG;
			if (r.leader) marker.classList.add("race-marker-lead");
			rail.append(marker);
			row.append(rail);
			lane.append(nameWrap, stakeChip, odds, row);
			lane.insertAdjacentHTML("afterbegin", '<span class="visually-hidden race-lane-act">Back </span>');
			track.appendChild(lane);
		}
	}
	for (const r of runners) {
		const lane = track.querySelector(`.race-lane[data-runner="${CSS.escape(r.id)}"]`);
		if (!(lane instanceof HTMLElement)) continue;
		lane.dataset.heat = String(r.out ? 4 : Math.min(4, Math.round(r.heat * 4)));
		const tip = lane.querySelector(".race-lane-form-tip");
		if (tip instanceof HTMLElement) fillFormCard(tip, r.formTip);
		const rail = lane.querySelector(".race-marker-rail");
		if (rail instanceof HTMLElement) {
			const pos = Math.max(0, Math.min(1, r.lane));
			rail.style.setProperty("--s", String(pos));
			rail.classList.toggle("race-marker-rail-lead", r.leader);
			const marker = rail.querySelector(".race-marker");
			if (marker instanceof HTMLElement) {
				if (!marker.querySelector(".race-marker-svg")) marker.innerHTML = RACE_MARKER_SVG;
				marker.classList.toggle("race-marker-lead", r.leader);
			}
		}
		const oddsEl = lane.querySelector(".race-lane-odds");
		if (oddsEl) {
			oddsEl.textContent = r.winOdds;
		}
		const stakeEl = lane.querySelector(".race-lane-stake");
		if (stakeEl instanceof HTMLElement) {
			const stake = Math.floor(r.stake ?? 0);
			const pending = Math.floor(r.stakePending ?? 0);
			const coinsEl = stakeEl.querySelector(".race-lane-stake-coins");
			if (stake > 0) {
				stakeEl.classList.add("has-stake");
				stakeEl.removeAttribute("aria-hidden");
				const settle = r.stakeSettle;
				if (settle === "won" || settle === "lost" || settle === "void") {
					stakeEl.dataset.settle = settle;
				} else {
					delete stakeEl.dataset.settle;
				}
				const sig = String(stake);
				if (coinsEl instanceof HTMLElement && coinsEl.dataset.sig !== sig) {
					const prevAmount = Number(coinsEl.dataset.sig || "0");
					coinsEl.dataset.sig = sig;
					coinsEl.innerHTML = stakePiecesMarkup(stake, {
						prevAmount: Number.isFinite(prevAmount) ? prevAmount : 0,
						animate: !prefersReducedMotion(),
					});
				}
				const returnable = canUnstakePending && pending > 0;
				stakeEl.classList.toggle("is-returnable", returnable);
				stakeEl.classList.toggle("is-next-race", Boolean(r.nextStake));
				const label = returnable ? `${pending} next on ${r.name} — tap back` : `${stake} on ${r.name}`;
				stakeEl.title = label;
				stakeEl.setAttribute("aria-label", label);
			} else {
				stakeEl.classList.remove("has-stake");
				stakeEl.setAttribute("aria-hidden", "true");
				if (coinsEl instanceof HTMLElement) {
					coinsEl.replaceChildren();
					delete coinsEl.dataset.sig;
				}
				stakeEl.classList.remove("is-returnable", "is-bump", "is-next-race");
				delete stakeEl.dataset.settle;
				stakeEl.removeAttribute("title");
				stakeEl.removeAttribute("aria-label");
			}
		}
		lane.classList.remove("race-lane-podium-1", "race-lane-podium-2", "race-lane-podium-3");
		if (stage === "RESULT" && r.place === 1 && !r.out) lane.classList.add("race-lane-podium-1");
		lane.classList.toggle("race-lane-out", r.out);
		const pickable = pickEnabled && !r.out;
		lane.classList.toggle("race-lane-pick", pickable);
		lane.classList.toggle("is-selected", r.selected);
		if (pickable) {
			lane.setAttribute("role", "button");
			lane.tabIndex = 0;
			lane.setAttribute("aria-pressed", r.selected ? "true" : "false");
		} else {
			lane.removeAttribute("role");
			lane.tabIndex = -1;
			lane.removeAttribute("aria-pressed");
		}
		lane.querySelector(".race-lane-act")?.toggleAttribute("hidden", !pickable);
	}
	track.dataset.stage = stage;
}

/**
 * Minute clock: wedge + hand show the time left before the next race starts.
 * @param {HTMLElement} root
 * @param {Pick<RaceViewModel, "clockMs" | "clockLabel" | "stage" | "trackClosed" | "hasOpenBet">} m
 */
function paintRaceClock(root, m) {
	const clock = (root.closest(".race-board") || root).querySelector(".race-clock");
	if (!(clock instanceof HTMLElement)) return;
	const racing = m.stage === "RUNNING";
	const secs = racing || m.trackClosed ? 0 : Math.max(0, Math.min(60, (m.clockMs || 0) / 1000));
	// Elapsed angle so the hand sweeps clockwise toward 12 as time runs out.
	const elapsed = 60 - secs;
	const hand = clock.querySelector(".race-clock-hand");
	if (hand instanceof SVGElement) hand.style.transform = `rotate(${(elapsed / 60) * 360}deg)`;
	const left = clock.querySelector(".race-clock-left");
	if (left instanceof SVGElement) {
		// Remaining gold from the hand clockwise back to 12 (path starts at 12).
		left.setAttribute("stroke-dasharray", `${secs.toFixed(2)} 60`);
		left.setAttribute("stroke-dashoffset", `${(-elapsed).toFixed(2)}`);
	}
	clock.classList.toggle("is-racing", racing);
	clock.classList.toggle("is-closed", Boolean(m.trackClosed));
	clock.classList.toggle("is-final", !racing && !m.trackClosed && secs > 0 && secs <= 10);
	const label = clock.querySelector(".race-clock-label");
	if (label && label.textContent !== m.clockLabel) label.textContent = m.clockLabel;
	const whole = Math.ceil(secs);
	const spoken = racing || m.trackClosed || !whole ? m.clockLabel : `${m.clockLabel} in ${whole} seconds`;
	if (clock.getAttribute("aria-label") !== spoken) clock.setAttribute("aria-label", spoken);
}

/**
 * @param {HTMLElement} root
 * @param {RaceViewModel} m
 */
export function paintRaceView(root, m) {
	ensureRaceShell(root);
	root.classList.toggle("race-closed", m.trackClosed);
	root.dataset.stage = m.stage;
	root.dataset.pointerEnabled = m.pointerEnabled ? "1" : "0";

	paintRaceClock(root, m);
	root.classList.toggle(
		"has-pending-stakes",
		m.runners.some((r) => r.stakePending > 0),
	);

	syncBankBalance(root, m.credits);
	const track = root.querySelector(".race-track");
	if (track instanceof HTMLElement) {
		syncTrack(track, m.runners, m.stage, m.canBet, Boolean(m.canBet));
	}

	syncBackPointer(root, m);
	syncSelectedForm(root, m);

	const pill = root.querySelector(".race-raise-pill");
	if (pill instanceof HTMLButtonElement) {
		pill.classList.toggle("is-empty", !m.canAddToPot);
		pill.setAttribute("aria-disabled", m.canAddToPot ? "false" : "true");
	}
	const cancelBtn = root.querySelector(".race-cancel-bet");
	if (cancelBtn instanceof HTMLButtonElement) {
		cancelBtn.hidden = !m.canCancel;
		cancelBtn.disabled = !m.canCancel;
	}

	root.classList.toggle("race-outcome-win", m.outcomeCue === "win");
	root.classList.toggle("race-outcome-lose", m.outcomeCue === "lose");
	root.querySelector(".race-bank-amount")?.classList.toggle("is-payout", m.outcomeCue === "win");

	const liveRegion = document.getElementById("race-live");
	if (m.stage === "RESULT" && m.resultSrText && liveRegion) liveRegion.textContent = m.resultSrText;

	focusStageIfControlLost(root);
}

/**
 * Runner card: first line is the title, "label\tvalue[\texplanation]" lines become a two-column grid;
 * the explanation shows on hover.
 * @param {HTMLElement} tip
 * @param {string} text
 */
const SEGMENT_VALUE_LABELS = new Set(["p50/95/99", "Jitter"]);

/**
 * @param {string} value
 * @returns {DocumentFragment}
 */
function segmentCardValue(value) {
	const frag = document.createDocumentFragment();
	const parts = value.split(/\s·\s/);
	for (let i = 0; i < parts.length; i += 1) {
		if (i > 0) {
			const sep = document.createElement("span");
			sep.className = "race-card-v-sep";
			sep.setAttribute("aria-hidden", "true");
			sep.textContent = "\u00a0·\u00a0";
			frag.append(sep);
		}
		const seg = document.createElement("span");
		seg.className = "race-card-v-seg";
		seg.textContent = parts[i].replace(/ /g, "\u00a0");
		frag.append(seg);
	}
	return frag;
}

/**
 * @param {HTMLElement} host
 * @param {string} label
 * @param {string} value
 * @param {string} [why]
 * @param {string} [tone]
 */
function appendFormCardRow(host, label, value, why, tone) {
	const k = document.createElement("span");
	k.className = "race-card-k";
	k.textContent = label;
	const v = document.createElement("span");
	v.className = "race-card-v";
	if (SEGMENT_VALUE_LABELS.has(label)) {
		v.classList.add("race-card-v-wrap");
		v.append(segmentCardValue(value));
	} else {
		v.textContent = value;
	}
	if (why) {
		k.dataset.explain = why;
		v.dataset.explain = why;
		k.classList.add("race-card-explain");
		v.classList.add("race-card-explain");
		k.tabIndex = 0;
		k.setAttribute("aria-describedby", FORM_ROW_TIP_ID);
		v.setAttribute("aria-describedby", FORM_ROW_TIP_ID);
	}
	if (tone) {
		k.classList.add(`race-tone-${tone}`);
		v.classList.add(`race-tone-${tone}`);
	}
	host.append(k, v);
}

export function fillFormCard(tip, text) {
	const mainForm = tip.classList.contains("race-runner-form");
	const host = mainForm ? formCardBody(tip) : tip;
	if (host.dataset.text === text) return;
	host.dataset.text = text;
	if (mainForm) {
		delete tip.dataset.score;
		tip.classList.remove("is-scorecard");
		setFormEyebrow(tip, "Form");
	}
	host.replaceChildren();
	if (!mainForm) {
		const eyebrow = document.createElement("span");
		eyebrow.className = "race-card-eyebrow";
		eyebrow.textContent = "Form";
		host.append(eyebrow);
	}
	let sawTitle = false;
	let sawHost = false;
	text.split("\n").forEach((line) => {
		const tab = line.indexOf("\t");
		if (tab < 0) {
			const p = document.createElement("span");
			if (!sawTitle) {
				p.className = "race-card-title";
				sawTitle = true;
			} else if (!sawHost) {
				p.className = "race-card-host";
				sawHost = true;
			} else {
				p.className = "race-card-note";
			}
			p.textContent = line;
			// Ellipsis on title/host: keep the full string on hover.
			if (p.classList.contains("race-card-title") || p.classList.contains("race-card-host")) {
				p.title = line;
			}
			host.append(p);
			return;
		}
		const [label, value, why, tone] = line.split("\t");
		appendFormCardRow(host, label, value, why, tone);
	});
}

/** @param {string} name */
export function escapeRunnerName(name) {
	return escapeHtml(name);
}

/**
 * @param {EventTarget | null} target
 * @returns {string | null}
 */
export function pickRunnerIdFromEvent(target) {
	if (!target || typeof target !== "object" || typeof (/** @type {{ closest?: unknown }} */ (target).closest) !== "function") {
		return null;
	}
	const lane = /** @type {Element} */ (target).closest(".race-lane-pick");
	if (!lane || typeof (/** @type {HTMLElement} */ (lane).dataset?.runner) !== "string") return null;
	const id = /** @type {HTMLElement} */ (lane).dataset.runner;
	return id.length > 0 ? id : null;
}

/**
 * @param {HTMLElement} root
 * @param {number} credits
 */
function syncBankBalance(root, credits) {
	const cred = root.querySelector(".race-credits-num");
	if (cred) cred.textContent = formatCredits(credits);
}

/**
 * Lane stake chip under an event target (only when stakes can be taken back).
 * @param {EventTarget | null} target
 * @returns {string | null}
 */
export function unstakeRunnerIdFromEvent(target) {
	if (!target || typeof (/** @type {{ closest?: unknown }} */ (target).closest) !== "function") return null;
	const chip = /** @type {Element} */ (target).closest(".race-lane-stake.is-returnable");
	if (!chip) return null;
	const lane = chip.closest(".race-lane");
	const id = lane instanceof HTMLElement ? lane.dataset.runner : "";
	return id ? id : null;
}

/** @param {number | null | undefined} place */
export function placeOrdinal(place) {
	const n = Math.floor(Number(place));
	if (!Number.isFinite(n) || n <= 0) return "—";
	const mod100 = n % 100;
	if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
	switch (n % 10) {
		case 1:
			return `${n}st`;
		case 2:
			return `${n}nd`;
		case 3:
			return `${n}rd`;
		default:
			return `${n}th`;
	}
}

/**
 * Profit/loss for one settled ticket (payout already includes stake on a win).
 * @param {number} stake
 * @param {number} payout
 * @param {"won" | "lost" | "void"} outcome
 */
export function betMoneyDelta(stake, payout, outcome) {
	const s = Math.floor(stake);
	const p = Math.floor(payout);
	if (outcome === "won") return p - s;
	if (outcome === "void") return 0;
	return -s;
}

/** @param {number} n */
function signedCredits(n) {
	const v = Math.floor(n);
	if (v > 0) return `+${formatCredits(v)}`;
	if (v < 0) return `−${formatCredits(Math.abs(v))}`;
	return "0";
}

/**
 * Settle board in the form slot: winner, then each ticket as place · name · ±money.
 * Stake/Won/Lost words are dropped — the signed total already says what happened,
 * and the narrow form slot was clipping “Lost” into “L…”.
 * Callers only pass a card when the player had open bets.
 * @param {HTMLElement} formEl
 * @param {RaceScorecard} card
 */
export function fillScorecard(formEl, card) {
	const sig = JSON.stringify(card);
	const mainForm = formEl.classList.contains("race-runner-form");
	const tip = mainForm ? formCardBody(formEl) : formEl;
	if (formEl.dataset.score === sig) return;
	formEl.dataset.score = sig;
	// fillFormCard caches the runner text on the card body (the host), not the
	// card: clear both, or the form never redraws after the scorecard.
	delete formEl.dataset.text;
	delete tip.dataset.text;
	if (mainForm) {
		formEl.classList.add("is-scorecard");
		formEl.classList.remove("is-clock-only");
		setFormEyebrow(formEl, "Result");
	} else {
		tip.classList.add("is-scorecard");
	}
	tip.replaceChildren();

	const winLabel = document.createElement("span");
	winLabel.className = "race-score-k";
	winLabel.textContent = "Winner";
	const winName = document.createElement("span");
	winName.className = "race-score-winner-name";
	winName.textContent = card.winnerName || "—";
	tip.append(winLabel, winName);

	let net = 0;
	for (const bet of card.bets) {
		const delta = betMoneyDelta(bet.stake, bet.payout, bet.outcome);
		net += delta;
		const row = document.createElement("div");
		row.className = "race-score-row";
		row.dataset.outcome = bet.outcome;
		const place = document.createElement("span");
		place.className = "race-score-place";
		place.textContent = placeOrdinal(bet.place);
		const detail = document.createElement("span");
		detail.className = "race-score-name";
		detail.textContent = bet.name;
		const money = document.createElement("span");
		money.className = "race-score-money";
		money.textContent = signedCredits(delta);
		row.append(place, detail, money);
		tip.append(row);
	}

	const netRow = document.createElement("div");
	netRow.className = "race-score-net";
	netRow.dataset.sign = net > 0 ? "up" : net < 0 ? "down" : "flat";
	const netK = document.createElement("span");
	netK.className = "race-score-k";
	netK.textContent = "Net";
	const netV = document.createElement("span");
	netV.className = "race-score-money";
	netV.textContent = signedCredits(net);
	netRow.append(netK, netV);
	tip.append(netRow);
}

/**
 * Form panel beside the track — runner card while picking, scorecard after the race.
 * @param {HTMLElement} root
 * @param {RaceViewModel} m
 */
function syncSelectedForm(root, m) {
	const form = root.querySelector(".race-runner-form");
	if (!(form instanceof HTMLElement)) return;
	if (m.scorecard) {
		fillScorecard(form, m.scorecard);
		form.hidden = false;
		form.classList.remove("is-clock-only");
		form.dataset.runner = m.scorecard.winnerId || "";
		delete form.dataset.heat;
		root.classList.add("has-runner-form");
		return;
	}
	form.classList.remove("is-scorecard");
	delete form.dataset.score;
	const selected = m.runners.find((r) => r.selected && !r.out);
	const text = typeof selected?.formTip === "string" ? selected.formTip : "";
	if (!selected || !text) {
		form.classList.add("is-clock-only");
		form.classList.remove("is-scorecard");
		form.hidden = false;
		const body = formCardBody(form);
		body.replaceChildren();
		delete body.dataset.text;
		delete form.dataset.text;
		delete form.dataset.score;
		delete form.dataset.runner;
		delete form.dataset.heat;
		setFormEyebrow(form, "Form");
		root.classList.remove("has-runner-form");
		return;
	}
	form.classList.remove("is-clock-only");
	fillFormCard(form, text);
	form.dataset.runner = selected.id;
	form.dataset.heat = String(Math.min(4, Math.round(selected.heat * 4)));
	form.hidden = false;
	root.classList.add("has-runner-form");
}

/**
 * Lane pick (click, tap, Enter/Space) + coin take-back.
 * Form follows selection via paintRaceView → syncSelectedForm (no hover pop / scroll jump).
 * @param {HTMLElement} root
 * @param {{ onPick: (runnerId: string) => void; onUnstake?: (runnerId: string) => void }} handlers
 */
export function bindRunnerTrack(root, handlers) {
	if (root.dataset.trackBound === "1") return;
	root.dataset.trackBound = "1";
	const track = root.querySelector(".race-track");
	if (!(track instanceof HTMLElement)) return;

	const pickFromEvent = (ev) => {
		const back = unstakeRunnerIdFromEvent(ev.target);
		if (back && handlers.onUnstake) {
			ev.preventDefault();
			ev.stopPropagation();
			handlers.onUnstake(back);
			return;
		}
		const id = pickRunnerIdFromEvent(ev.target);
		if (!id) return;
		ev.preventDefault();
		handlers.onPick(id);
	};

	track.addEventListener("click", pickFromEvent);
	track.addEventListener("keydown", (ev) => {
		if (ev.key !== "Enter" && ev.key !== " ") return;
		pickFromEvent(ev);
	});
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
function syncBackPointer(root, m) {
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

/** @param {HTMLElement} root */
export function focusStageIfControlLost(root) {
	const active = document.activeElement;
	if (!(active instanceof HTMLElement) || !root.contains(active)) return;
	if (!(active instanceof HTMLButtonElement || active instanceof HTMLInputElement) || !active.disabled) return;
	const pick = root.querySelector(".race-raise-pill");
	if (pick instanceof HTMLButtonElement && !pick.hidden) pick.focus();
}

/** @returns {HTMLElement} */
function formRowTipEl() {
	let el = document.getElementById(FORM_ROW_TIP_ID);
	if (!(el instanceof HTMLElement)) {
		el = document.createElement("div");
		el.id = FORM_ROW_TIP_ID;
		el.className = "race-form-row-tip meta";
		el.setAttribute("role", "tooltip");
		el.hidden = true;
		document.body.append(el);
	}
	return el;
}

/** @param {HTMLElement | null} anchor */
function hideFormRowTip(anchor) {
	const tip = formRowTipEl();
	tip.hidden = true;
	tip.textContent = "";
	if (anchor instanceof HTMLElement) anchor.removeAttribute("aria-describedby");
}

/**
 * @param {HTMLElement} anchor
 * @param {string} text
 */
function showFormRowTip(anchor, text) {
	const tip = formRowTipEl();
	tip.textContent = text;
	tip.hidden = false;
	tip.style.visibility = "hidden";
	tip.style.left = "0";
	tip.style.top = "0";
	anchor.setAttribute("aria-describedby", FORM_ROW_TIP_ID);
	const margin = 8;
	// Use the whole row (label + value) so the tip never covers its own row,
	// even when the value sits on its own line under the label.
	const rects = [anchor.getBoundingClientRect()];
	for (const sib of [anchor.previousElementSibling, anchor.nextElementSibling]) {
		if (sib instanceof HTMLElement && sib.classList.contains("race-card-explain") && sib.dataset.explain === anchor.dataset.explain) {
			rects.push(sib.getBoundingClientRect());
		}
	}
	const anchorRect = {
		top: Math.min(...rects.map((r) => r.top)),
		bottom: Math.max(...rects.map((r) => r.bottom)),
		left: Math.min(...rects.map((r) => r.left)),
		right: Math.max(...rects.map((r) => r.right)),
	};
	const tipRect = tip.getBoundingClientRect();
	tip.style.visibility = "";
	const vw = window.innerWidth;
	const vh = window.innerHeight;
	const below = anchorRect.bottom + margin;
	const above = anchorRect.top - margin - tipRect.height;
	let top;
	if (below + tipRect.height <= vh - margin) top = below;
	else if (above >= margin) top = above;
	else top = Math.max(margin, vh - margin - tipRect.height);
	// Prefer the left side of the form card on wide screens when there is room.
	const card = anchor.closest(".race-runner-form");
	const cardRect = card instanceof HTMLElement ? card.getBoundingClientRect() : null;
	let left;
	if (cardRect && cardRect.left - margin - tipRect.width >= margin) {
		left = cardRect.left - margin - tipRect.width;
		// Beside the card: vertically centred on the row, clamped to the viewport.
		top = Math.max(margin, Math.min(anchorRect.top + (anchorRect.bottom - anchorRect.top) / 2 - tipRect.height / 2, vh - margin - tipRect.height));
	} else if (cardRect) {
		// Phones: the card spans the width, so put the tip clear of the whole card.
		left = cardRect.left;
		const cardBelow = cardRect.bottom + margin;
		const cardAbove = cardRect.top - margin - tipRect.height;
		if (cardBelow + tipRect.height <= vh - margin) top = cardBelow;
		else if (cardAbove >= margin) top = cardAbove;
	} else {
		left = anchorRect.left;
	}
	left = Math.max(margin, Math.min(left, vw - margin - tipRect.width));
	tip.style.top = `${top}px`;
	tip.style.left = `${left}px`;
}

/**
 * Custom row tips for the form card (and lane peek cards): fixed to the viewport so
 * overflow on .race-game does not clip them.
 * @param {Document | ParentNode} doc
 */
export function bindFormCardTips(doc) {
	const scope = doc ?? document;
	if (!scope || typeof scope.addEventListener !== "function") return;
	const flagHost = scope instanceof Document ? scope.documentElement : scope instanceof HTMLElement ? scope : null;
	if (!flagHost || flagHost.dataset.formTipBound === "1") return;
	flagHost.dataset.formTipBound = "1";
	formRowTipEl();

	/** @type {HTMLElement | null} */
	let openAnchor = null;
	/** @type {HTMLElement | null} */
	let tapAnchor = null;
	let openedAt = 0;

	const anchorFromTarget = (target) => {
		if (!(target instanceof Element)) return null;
		const el = target.closest(".race-card-explain");
		return el instanceof HTMLElement ? el : null;
	};

	const openTip = (anchor, tapped) => {
		const text = anchor.dataset.explain;
		if (!text) return;
		openAnchor = anchor;
		openedAt = performance.now();
		showFormRowTip(anchor, text);
		if (tapped) tapAnchor = anchor;
	};

	const hoverOk = () => typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;

	scope.addEventListener("mouseover", (ev) => {
		if (!hoverOk()) return;
		const anchor = anchorFromTarget(ev.target);
		if (!anchor) return;
		openTip(anchor, false);
	});
	scope.addEventListener("mouseout", (ev) => {
		if (!hoverOk()) return;
		const anchor = anchorFromTarget(ev.target);
		if (!anchor) return;
		const rel = /** @type {MouseEvent} */ (ev).relatedTarget;
		if (rel instanceof Node && anchor.contains(rel)) return;
		if (openAnchor === anchor && tapAnchor !== anchor) hideFormRowTip(anchor);
	});

	scope.addEventListener("focusin", (ev) => {
		const anchor = anchorFromTarget(ev.target);
		if (anchor) openTip(anchor, false);
	});
	scope.addEventListener("focusout", (ev) => {
		const anchor = anchorFromTarget(ev.target);
		if (!anchor || anchor !== openAnchor) return;
		const next = /** @type {FocusEvent} */ (ev).relatedTarget;
		if (next instanceof Node && anchor.contains(next)) return;
		if (tapAnchor !== anchor) hideFormRowTip(anchor);
	});

	scope.addEventListener(
		"click",
		(ev) => {
			const anchor = anchorFromTarget(ev.target);
			if (anchor) {
				ev.preventDefault();
				ev.stopPropagation();
				if (tapAnchor === anchor) {
					tapAnchor = null;
					hideFormRowTip(anchor);
					openAnchor = null;
				} else {
					openTip(anchor, true);
				}
				return;
			}
			if (tapAnchor) {
				hideFormRowTip(tapAnchor);
				tapAnchor = null;
				openAnchor = null;
			}
		},
		true,
	);

	scope.addEventListener("keydown", (ev) => {
		if (/** @type {KeyboardEvent} */ (ev).key === "Escape" && openAnchor) {
			hideFormRowTip(openAnchor);
			openAnchor = null;
			tapAnchor = null;
		}
	});

	// Scroll events land a frame late: one from a scroll that finished just
	// before the hover (wheel, scroll-into-view) must not close the tip it opened.
	const SCROLL_GRACE_MS = 150;
	const hideOnScroll = () => {
		if (!openAnchor) return;
		if (performance.now() - openedAt < SCROLL_GRACE_MS) return;
		hideFormRowTip(openAnchor);
		openAnchor = null;
		tapAnchor = null;
	};
	scope.addEventListener("scroll", hideOnScroll, true);
	window.addEventListener("scroll", hideOnScroll, true);
}

/**
 * Home board: the race fold is always open (its summary is hidden); keep it open.
 * @param {Document} doc
 */
export function bindRaceBoardFold(doc) {
	const fold = doc.querySelector("#board .race-board details.scene-fold");
	if (!(fold instanceof HTMLDetailsElement) || fold.dataset.foldBound === "1") return;
	fold.dataset.foldBound = "1";
	fold.open = true;
}

/**
 * “About the race” under the track: toggles the race info cards (and opens the fold when it opens).
 * @param {Document} doc
 */
export function bindRaceInfo(doc) {
	const btn = doc.getElementById("race-info-toggle");
	const panel = doc.getElementById("race-info");
	if (!(btn instanceof HTMLButtonElement && panel instanceof HTMLElement) || btn.dataset.bound === "1") return;
	btn.dataset.bound = "1";
	const setOpen = (open) => {
		btn.setAttribute("aria-expanded", open ? "true" : "false");
		panel.hidden = !open;
		if (open) {
			btn.classList.add("is-seen");
			const fold = btn.closest("details");
			if (fold instanceof HTMLDetailsElement) fold.open = true;
		}
	};
	btn.addEventListener("click", (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		setOpen(btn.getAttribute("aria-expanded") !== "true");
	});
	doc.addEventListener("keydown", (ev) => {
		if (ev.key === "Escape" && btn.getAttribute("aria-expanded") === "true") {
			setOpen(false);
			ev.preventDefault();
		}
	});
}
