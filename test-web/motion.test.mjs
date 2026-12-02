import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scrollNearestIfNeeded } from "../public/js/motion.js";

describe("scrollNearestIfNeeded", () => {
	const prev = globalThis.window;

	it("no-ops without an element", () => {
		assert.equal(scrollNearestIfNeeded(null), false);
		assert.equal(scrollNearestIfNeeded(undefined), false);
	});

	it("skips scroll when the box is fully on screen", () => {
		globalThis.window = /** @type {any} */ ({
			innerHeight: 800,
			innerWidth: 390,
		});
		let scrolled = false;
		const el = {
			getBoundingClientRect: () => ({
				top: 40,
				bottom: 120,
				left: 10,
				right: 200,
			}),
			scrollIntoView() {
				scrolled = true;
			},
		};
		assert.equal(scrollNearestIfNeeded(el), false);
		assert.equal(scrolled, false);
		globalThis.window = prev;
	});

	it("scrolls nearest when the box sits past the viewport", () => {
		globalThis.window = /** @type {any} */ ({
			innerHeight: 800,
			innerWidth: 390,
		});
		/** @type {{ block?: string; behavior?: string } | null} */
		let opts = null;
		const el = {
			getBoundingClientRect: () => ({
				top: 750,
				bottom: 920,
				left: 10,
				right: 200,
			}),
			scrollIntoView(o) {
				opts = o;
			},
		};
		assert.equal(scrollNearestIfNeeded(el), true);
		assert.equal(opts?.block, "nearest");
		assert.equal(opts?.behavior, "instant");
		globalThis.window = prev;
	});
});
