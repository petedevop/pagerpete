// @ts-check

/**
 * @returns {boolean}
 */
export function prefersReducedMotion() {
	return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * @param {Element | null | undefined} el
 */
export function scrollIntoViewRespectingMotion(el) {
	if (!el) return;
	el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/**
 * After a tap opens UI, nudge into view only when it sits off-screen.
 * Always instant — this is a correction, not a tour.
 * @param {Element | null | undefined} el
 * @param {{ margin?: number }} [opts]
 * @returns {boolean} true if a scroll was requested
 */
export function scrollNearestIfNeeded(el, opts = {}) {
	if (!el || typeof el.getBoundingClientRect !== "function" || typeof el.scrollIntoView !== "function") {
		return false;
	}
	const margin = Number.isFinite(opts.margin) ? /** @type {number} */ (opts.margin) : 8;
	const box = el.getBoundingClientRect();
	const vh = typeof window !== "undefined" ? window.innerHeight || 0 : 0;
	const vw = typeof window !== "undefined" ? window.innerWidth || 0 : 0;
	const off = box.bottom > vh - margin || box.top < margin || box.right > vw - margin || box.left < margin;
	if (!off) return false;
	el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
	return true;
}
