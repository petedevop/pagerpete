// @ts-check
import { beepsEnabled, playBeep } from "./beep.js?v=82944581c5f5";

const TZ = "America/Mexico_City";

let downProbeReady = false;

/**
 * @param {string[]} prevDown
 * @param {import("./api.js").LivePayload | null} live
 * @returns {string[]}
 */
export function detectNewDown(prevDown, live) {
	if (!live?.services) return prevDown;
	const now = live.services.filter((s) => s.status === "down").map((s) => s.id);
	if (!downProbeReady) {
		downProbeReady = true;
		return now;
	}
	for (const id of now) {
		if (!prevDown.includes(id) && beepsEnabled()) playBeep();
	}
	return now;
}

export { TZ };
