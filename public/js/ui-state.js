// @ts-check

/**
 * @returns {string | null}
 */
export function activeElementId() {
	const el = document.activeElement;
	if (!(el instanceof HTMLElement) || !el.id) return null;
	return el.id;
}

/**
 * @param {string | null} id
 */
export function restoreFocusById(id) {
	if (!id) return;
	const el = document.getElementById(id);
	if (el instanceof HTMLElement) el.focus({ preventScroll: true });
}
