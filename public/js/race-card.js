// @ts-check
// Form card beside the track: minute clock, runner form, settle board and row tips.
import { formatCredits } from "./race-pointer.js?v=0c9f8c5bafb7";

/** @typedef {import("./race-pointer.js").RaceViewModel} RaceViewModel */
/** @typedef {import("./race-pointer.js").RaceScorecard} RaceScorecard */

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
export const CLOCK_HTML = [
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

/**
 * Minute clock: wedge + hand sweep clockwise from 12 as the minute elapses.
 * @param {HTMLElement} root
 * @param {Pick<RaceViewModel, "clockMs" | "clockLabel" | "stage" | "trackClosed" | "hasOpenBet">} m
 */
export function paintRaceClock(root, m) {
	const clock = (root.closest(".race-board") || root).querySelector(".race-clock");
	if (!(clock instanceof HTMLElement)) return;
	const racing = m.stage === "RUNNING";
	const secs = racing || m.trackClosed ? 0 : Math.max(0, Math.min(60, (m.clockMs || 0) / 1000));
	// Normal-clock sweep: as the minute elapses, hand and gold advance clockwise from 12.
	const elapsed = 60 - secs;
	const hand = clock.querySelector(".race-clock-hand");
	if (hand instanceof SVGElement) hand.style.transform = `rotate(${(elapsed / 60) * 360}deg)`;
	const left = clock.querySelector(".race-clock-left");
	if (left instanceof SVGElement) {
		// Gold = elapsed wedge from 12 clockwise to the hand (not remaining-behind-hand).
		left.setAttribute("stroke-dasharray", `${elapsed.toFixed(2)} 60`);
		left.removeAttribute("stroke-dashoffset");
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
export function syncSelectedForm(root, m) {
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
