import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resetGSequence, shouldIgnoreKeyEvent } from "../public/js/keys.js";

describe("keys.js", () => {
	it("ignores modified keys", () => {
		assert.equal(
			shouldIgnoreKeyEvent(
				/** @type {KeyboardEvent} */ ({ metaKey: true, key: "r" }),
			),
			true,
		);
		assert.equal(
			shouldIgnoreKeyEvent(
				/** @type {KeyboardEvent} */ ({ ctrlKey: true, key: "p" }),
			),
			true,
		);
	});

	it("ignores typing in inputs", () => {
		assert.equal(
			shouldIgnoreKeyEvent(
				/** @type {KeyboardEvent} */ ({
					key: "p",
					target: { tagName: "TEXTAREA", isContentEditable: false },
				}),
			),
			true,
		);
	});

	it("handler would run for plain p key", () => {
		assert.equal(
			shouldIgnoreKeyEvent(
				/** @type {KeyboardEvent} */ ({ key: "p", target: { tagName: "DIV" } }),
			),
			false,
		);
		resetGSequence();
	});
});
