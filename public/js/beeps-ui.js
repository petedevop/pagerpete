// @ts-check
import { beepsEnabled, loadBeepPref, playBeep, resumeAudioContext, setBeepsEnabled } from "./beep.js?v=82944581c5f5";

/**
 * @param {HTMLElement | null | undefined} btn
 */
export function initBeeps(btn) {
	loadBeepPref();
	updateBeepsButton(btn);
	btn?.addEventListener("click", () => beepToggle(btn));
}

/**
 * @param {HTMLElement | null | undefined} btn
 */
export function beepToggle(btn) {
	const next = !beepsEnabled();
	setBeepsEnabled(next);
	if (next) resumeAudioContext();
	updateBeepsButton(btn);
	if (next) playBeep();
}

/**
 * @param {HTMLElement | null | undefined} btn
 */
export function updateBeepsButton(btn) {
	if (!btn) return;
	const on = beepsEnabled();
	btn.setAttribute("aria-pressed", on ? "true" : "false");
	btn.setAttribute("aria-label", on ? "Sound alert on" : "Sound alert off");
	if (btn.querySelector("img")) return;
	btn.textContent = "Sound";
}
