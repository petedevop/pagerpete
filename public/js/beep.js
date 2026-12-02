// @ts-check

let enabled = false;
/** @type {AudioContext | null} */
let ctx = null;

const STORAGE_KEY = "pagerpete-beeps";

/**
 * @returns {boolean}
 */
export function beepsEnabled() {
	return enabled;
}

export function loadBeepPref() {
	try {
		enabled = localStorage.getItem(STORAGE_KEY) === "1";
	} catch {
		enabled = false;
	}
}

function ensureContext() {
	if (!enabled) return;
	const w = /** @type {Window & { webkitAudioContext?: typeof AudioContext }} */ (window);
	const AC = window.AudioContext || w.webkitAudioContext;
	if (!AC) return;
	if (!ctx) ctx = new AC();
}

/**
 * Resume AudioContext after user gesture (MODE toggle).
 */
export function resumeAudioContext() {
	ensureContext();
	if (ctx?.state === "suspended") {
		ctx.resume()?.catch(() => {}); // on→off mid-resume rejects: fine
	}
}

/**
 * @param {boolean} on
 */
export function setBeepsEnabled(on) {
	enabled = on;
	try {
		localStorage.setItem(STORAGE_KEY, on ? "1" : "0");
	} catch {
		/* ignore */
	}
	if (!on && ctx) {
		ctx.close()?.catch(() => {});
		ctx = null;
	}
}

/**
 * Play a short two-tone square wave (only if enabled).
 */
export function playBeep() {
	if (!enabled) return;
	ensureContext();
	if (!ctx) return;
	if (ctx.state === "suspended") {
		ctx.resume()?.catch(() => {});
	}
	const t0 = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "square";
	gain.gain.value = 0.04;
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.frequency.setValueAtTime(880, t0);
	osc.frequency.setValueAtTime(660, t0 + 0.08);
	osc.start(t0);
	osc.stop(t0 + 0.15);
}

export function hasAudioContext() {
	return ctx != null;
}
