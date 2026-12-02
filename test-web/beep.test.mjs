import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	beepsEnabled,
	hasAudioContext,
	loadBeepPref,
	playBeep,
	setBeepsEnabled,
} from "../public/js/beep.js";

describe("beep.js", () => {
	it("does not create AudioContext when beeps off", () => {
		setBeepsEnabled(false);
		playBeep();
		assert.equal(hasAudioContext(), false);
	});

	it("still no context after load pref default", () => {
		loadBeepPref();
		if (!beepsEnabled()) {
			playBeep();
			assert.equal(hasAudioContext(), false);
		}
	});
});
