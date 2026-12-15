// @ts-check
import { scrollNearestIfNeeded } from "./motion.js?v=439279e0bba4";

/** Tooltip placement: below #pay-tip-btn (see .face-pay-tip in home.css). */
export const PAY_TIP_PLACEMENT = "below";

/**
 * @param {boolean} open
 * @param {HTMLElement} root
 * @param {HTMLButtonElement} btn
 */
export function setPayTipOpen(open, root, btn) {
	root.classList.toggle("is-open", open);
	btn.setAttribute("aria-expanded", open ? "true" : "false");
	if (open) {
		root.classList.remove("is-dismissed");
	}
}

/**
 * @param {HTMLElement} root
 * @param {HTMLButtonElement} btn
 */
export function dismissPayTip(root, btn) {
	root.classList.remove("is-open");
	root.classList.add("is-dismissed");
	btn.setAttribute("aria-expanded", "false");
}

/**
 * @param {HTMLElement} root
 * @param {HTMLButtonElement} btn
 */
export function togglePayTip(root, btn) {
	if (root.classList.contains("is-open")) {
		dismissPayTip(root, btn);
	} else {
		root.classList.remove("is-dismissed");
		setPayTipOpen(true, root, btn);
	}
}

/**
 * @param {HTMLElement} root
 * @param {Node | null} target
 * @returns {boolean}
 */
export function shouldClosePayTipOnOutside(root, target) {
	if (!root.classList.contains("is-open")) return false;
	if (target != null && root.contains(target)) return false;
	return true;
}

/**
 * @param {HTMLElement} root
 * @returns {boolean}
 */
export function payTipIsExpanded(root) {
	return root.classList.contains("is-open") || root.classList.contains("is-pointer-hover") || root.classList.contains("is-keyboard-focus");
}

/**
 * @param {string} key
 * @param {HTMLElement} root
 * @returns {boolean}
 */
export function shouldDismissPayTipOnEscape(key, root) {
	if (key !== "Escape") return false;
	return payTipIsExpanded(root) || root.classList.contains("is-open");
}

/**
 * Keep the open tip on screen. Near the bottom of a phone screen the tip would
 * open below the fold: after a tap, nudge it into view; on hover or focus,
 * flip it above the button instead (scrolling under a mouse would end the hover).
 * @param {HTMLElement} root
 * @param {boolean} tapped
 */
export function fitPayTip(root, tapped) {
	const tip = /** @type {HTMLElement | null | undefined} */ (root.querySelector?.(".face-pay-tip"));
	if (!tip || typeof tip.getBoundingClientRect !== "function") return;
	const btn = /** @type {HTMLButtonElement | null} */ (root.querySelector?.(".face-pay-btn"));
	tip.style.top = "";
	tip.style.bottom = "";
	if (!tapped) return;
	scrollNearestIfNeeded(btn);
	scrollNearestIfNeeded(tip);
}

/**
 * @param {Document | ParentNode} doc
 * @param {{ root?: HTMLElement | null; btn?: HTMLButtonElement | null }} [pick]
 */
export function bindPaymentsTip(doc, pick) {
	const scope = doc ?? (typeof document !== "undefined" ? document : null);
	if (!scope || typeof scope.addEventListener !== "function") return;
	const idBtn = "getElementById" in scope && typeof scope.getElementById === "function" ? scope.getElementById("pay-tip-btn") : null;
	const btn = pick?.btn ?? /** @type {HTMLButtonElement | null} */ (idBtn ?? scope.querySelector?.("#pay-tip-btn") ?? null);
	const root = pick?.root ?? /** @type {HTMLElement | null} */ (btn?.closest?.(".face-pay") ?? null);
	if (!root || !btn) return;

	btn.addEventListener("click", (event) => {
		event.stopPropagation();
		togglePayTip(root, btn);
		if (root.classList.contains("is-open")) fitPayTip(root, true);
	});

	// Hover open only on real hover pointers — touch uses tap/click alone.
	const hoverOk = () => typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;
	root.addEventListener("mouseenter", () => {
		if (!hoverOk() || root.classList.contains("is-dismissed")) return;
		root.classList.add("is-pointer-hover");
		fitPayTip(root, false);
	});
	root.addEventListener("mouseleave", () => {
		root.classList.remove("is-pointer-hover");
	});

	root.addEventListener("focusin", () => {
		if (root.classList.contains("is-dismissed")) return;
		root.classList.add("is-keyboard-focus");
		fitPayTip(root, false);
	});
	root.addEventListener("focusout", (event) => {
		const next = /** @type {FocusEvent} */ (event).relatedTarget;
		if (next instanceof Node && root.contains(next)) return;
		root.classList.remove("is-keyboard-focus");
	});

	const onDocClick = (event) => {
		if (shouldClosePayTipOnOutside(root, event.target)) {
			dismissPayTip(root, btn);
		}
	};

	const onDocKey = (event) => {
		if (!shouldDismissPayTipOnEscape(event.key, root)) return;
		event.preventDefault();
		dismissPayTip(root, btn);
		root.classList.remove("is-keyboard-focus", "is-pointer-hover");
		btn.focus({ preventScroll: true });
	};

	scope.addEventListener("click", onDocClick);
	scope.addEventListener("keydown", onDocKey);
}

if (typeof document !== "undefined") {
	for (const el of document.querySelectorAll(".face-pay")) {
		if (!(el instanceof HTMLElement)) continue;
		const btn = el.querySelector(".face-pay-btn");
		if (btn instanceof HTMLButtonElement) {
			bindPaymentsTip(document, { root: el, btn });
		}
	}
}
