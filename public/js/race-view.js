// @ts-check
// Race DOM: shell, lanes, paint and lane events.
import { escapeHtml } from "./escape.js?v=83de26f862d2";
import { prefersReducedMotion } from "./motion.js?v=439279e0bba4";
import { CLOCK_HTML, fillFormCard, paintRaceClock, syncSelectedForm } from "./race-card.js?v=3d4628b7a129";
import { formatCredits, stakePiecesMarkup, syncBackPointer } from "./race-pointer.js?v=0c9f8c5bafb7";

/** @typedef {import("./race-pointer.js").RaceViewModel} RaceViewModel */

export { betMoneyDelta, bindFormCardTips, fillFormCard, fillScorecard, placeOrdinal } from "./race-card.js?v=3d4628b7a129";
export { oddsLabel as formatOdds } from "./race-engine.js?v=ddd087f72553";
export { bindBackPointer, flyCoins, formatCredits, nearestPickableRunner, POT_CHIP, potAddAmount, stakePiecesForAmount, stakePiecesMarkup, stakePileCounts, tokenChipSvg } from "./race-pointer.js?v=0c9f8c5bafb7";

/** @param {number} ms */
export function formatCountdown(ms) {
	if (!Number.isFinite(ms) || ms <= 0) return "0s";
	return `${Math.ceil(ms / 1000)}s`;
}

/** game-icons horse-head (Delapouite) CC BY 3.0 */
const RACE_MARKER_SVG =
	'<svg class="race-marker-svg" viewBox="0 0 512 512" aria-hidden="true" focusable="false"><path fill="currentColor" d="M400 16c-21.3 9.7-58.2 17.3-73.1 48.2-22.4 1.9-72.8 10.7-122.2 40.2-58.1 34.7-116.0 97.4-131.8 213.7l-.5 3.5-2.8 2.2c-30.9 25.0-40.7 38.9-44.4 61.2-3.5 20.9-.7 51.5-.4 101.9H328.4c3.5-16.9 10.4-29.2 12.5-41.6 2.3-14.2.2-29.9-20.8-58.5-43.1-58.7-46.9-129.5-12.9-171.3-8.7-2.8-15.1-6.9-19.5-12.5-6.1-7.9-7.4-17.0-8.6-25.9l17.8-2.4c1.1 8.4 2.4 13.9 5.0 17.2 2.6 3.4 7.3 6.5 19.6 8.5l.0.1.2-.2 6.0 9.4c20.0 31.4 42.8 51.3 73.3 54.4l6.5.7 1.4 6.4c2.7 12.8 8.6 19.1 15.1 22.2 6.5 3.1 14.2 2.9 20.5.2 9.3-4.1 14.5-11.3 16.7-22.7 2.1-11.1.5-25.8-5.1-42.1-33.5-38.2-44.5-87.3-63.9-128.8-6.1-9.9-12.4-18.5-20.4-24.9C376.8 55.1 386.5 34.9 400 16zM214.1 35.0C179.6 35.1 146.1 43.1 96 58.6c31.1 9.9 70.4 18.9 86.0 39.0 4.5-3.0 8.9-5.9 13.4-8.6 40.5-24.2 80.4-35.3 108.2-40.0-35.9-9.5-63.0-14.1-89.6-14.0zM157.2 96.7c-1.1.0-2.3.0-3.4.0-30.4.4-63.1 9.7-96.6 31.3 27.2 3.7 54.7 3.7 72.6 15.4 15.9-17.9 33.1-32.6 50.7-44.7a151.9 151.9 0 0 0-23.2-2.0zM368 128a13.2 13.2 0 0 1 13.2 13.2A13.2 13.2 0 0 1 368 154.4a13.2 13.2 0 0 1-13.2-13.2A13.2 13.2 0 0 1 368 128zm-238.9 16.1c-36.4 1.5-68.9 6.5-104.8 24.8 33.2 7.1 50.9 13.5 65.0 33.8 11.5-22.5 25.0-41.9 39.7-58.6zM74.5 201.5C53.5 201.7 36.6 213.1 16 224c27.9 0 46.1 3.9 58.7 12.1 4.3-11.7 9.2-22.6 14.4-32.9-5.1-1.2-10.0-1.7-14.6-1.7zm-.6 36.8c-17.9 5.8-35.5 7.2-54.2 22.3 17.6 4.6 34.8 9.6 41.4 22.0 3.5-15.8 7.8-30.5 12.8-44.3zm370.1 8.6a42.4 42.4 0 0 1 4.8.2l-1.6 17.9c-3.9-.4-5.5.4-5.6.5-.1.0-1.0.7-.6 5.9l-17.9 1.4c-.6-8.3 1.3-16.2 7.0-21.0 4.2-3.6 9.2-4.7 14.1-4.8zM52.2 290.7c-10.4.1-23.8 5.6-34.7 12.3 12.2 6.8 12.4 23.5 8.9 37.7 7.3-9.1 16.9-18.3 29.2-28.5 1.0-7.0 2.2-13.9 3.5-20.6-2.1-.7-4.4-1.0-6.9-.9z"/></svg>';

/** Under the track: opens the race info cards (#race-info sits right below the game). */
const INFO_TOGGLE_HTML = `<button type="button" id="race-info-toggle" class="race-info-toggle" aria-expanded="false" aria-controls="race-info"><span class="race-info-toggle-label">About the measurement</span><svg class="race-info-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5 12 15.5 18 9.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;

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

/** @param {HTMLElement} root */
export function focusStageIfControlLost(root) {
	const active = document.activeElement;
	if (!(active instanceof HTMLElement) || !root.contains(active)) return;
	if (!(active instanceof HTMLButtonElement || active instanceof HTMLInputElement) || !active.disabled) return;
	const pick = root.querySelector(".race-raise-pill");
	if (pick instanceof HTMLButtonElement && !pick.hidden) pick.focus();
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
