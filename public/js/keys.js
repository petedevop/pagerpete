// @ts-check

/** @type {((key: string) => void) | null} */
let handler = null;
let awaitingG = false;
/** @type {any} */
let back = null;

/** Focus Close, then back. @param {HTMLElement | null} el @param {boolean} open */
export function setHelpOpen(el, open) {
	if (!el || el.classList.contains("open") === open) return;
	el.classList.toggle("open", open);
	if (open) back = document.activeElement;
	/** @type {any} */ (open ? el.querySelector(".keys-close") : back)?.focus?.();
}

/**
 * @param {KeyboardEvent} ev
 * @returns {boolean}
 */
export function shouldIgnoreKeyEvent(ev) {
	if (ev.metaKey || ev.ctrlKey || ev.altKey) return true;
	const t = /** @type {HTMLElement} */ (ev.target);
	if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) {
		return true;
	}
	return false;
}

/**
 * @param {(key: string) => void} fn
 */
export function bindKeys(fn) {
	handler = fn;
	document.addEventListener("keydown", onKey);
}

/**
 * @param {KeyboardEvent} ev
 */
export function onKey(ev) {
	if (ev.defaultPrevented) return;
	const help = document.getElementById("keys-help");
	const open = !!help?.classList.contains("open");
	const k = ev.key.toLowerCase();
	if (k === "escape" ? open : k === "?" && !shouldIgnoreKeyEvent(ev)) {
		setHelpOpen(help, !open);
		ev.preventDefault();
		return;
	}
	if (shouldIgnoreKeyEvent(ev)) return;
	if (k === "g") {
		awaitingG = true;
		ev.preventDefault();
		return;
	}
	if (awaitingG) {
		awaitingG = false;
		if (k === "s") {
			location.href = "/status/";
			ev.preventDefault();
		}
		return;
	}
	if (handler) handler(k);
}

export function resetGSequence() {
	awaitingG = false;
}

/**
 * @param {HTMLElement} overlay
 */
export function initHelpOverlay(overlay) {
	overlay.querySelector(".keys-close")?.addEventListener("click", () => {
		setHelpOpen(overlay, false);
	});
}
