import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	composerHrefIsLocal,
	composeSubmitResult,
	isComposerHash,
	shouldRequestSubmitOnEnter,
} from "../public/js/pager-form.js";

describe("pager-form.js keyboard", () => {
	it("Enter without Shift requests submit", () => {
		assert.equal(
			shouldRequestSubmitOnEnter(
				/** @type {KeyboardEvent} */ ({
					key: "Enter",
					shiftKey: false,
					isComposing: false,
				}),
			),
			true,
		);
	});

	it("Shift+Enter does not submit", () => {
		assert.equal(
			shouldRequestSubmitOnEnter(
				/** @type {KeyboardEvent} */ ({
					key: "Enter",
					shiftKey: true,
					isComposing: false,
				}),
			),
			false,
		);
	});

	it("Enter during IME composition does not submit", () => {
		assert.equal(
			shouldRequestSubmitOnEnter(
				/** @type {KeyboardEvent} */ ({
					key: "Enter",
					shiftKey: false,
					isComposing: true,
				}),
			),
			false,
		);
	});
});

describe("pager-form.js composer targets", () => {
	it("treats #page and #compose-need as composer hashes", () => {
		assert.equal(isComposerHash("#page"), true);
		assert.equal(isComposerHash("#compose-need"), true);
		assert.equal(isComposerHash("#board"), false);
	});

	it("recognises local Message / Hire Pete hrefs", () => {
		assert.equal(composerHrefIsLocal("#page"), true);
		assert.equal(composerHrefIsLocal("#compose-need"), true);
		assert.equal(composerHrefIsLocal("/#page"), true);
		assert.equal(composerHrefIsLocal("https://example.com/#page"), false);
		assert.equal(composerHrefIsLocal("#board"), false);
	});
});

describe("pager-form.js submit", () => {
	it("empty need does not send", () => {
		const result = composeSubmitResult({ need: "  \n", tz: "UTC" });
		assert.equal(result.sent, false);
		assert.equal(result.liveMessage, "Type what you need first.");
		assert.equal(result.href, undefined);
	});

	it("missing or unreachable contact does not send", () => {
		for (const contact of ["", "hello", "@ab"]) {
			const result = composeSubmitResult({
				need: "Fix prod",
				contact,
				tz: "UTC",
			});
			assert.equal(result.sent, false);
			assert.equal(result.field, "compose-contact");
			assert.match(result.liveMessage || "", /email or @handle/);
		}
	});

	it("need + contact returns mailto fallback href with reply contact", () => {
		const result = composeSubmitResult({
			need: "Fix prod",
			contact: "cto@example.com",
			tz: "America/Mexico_City",
		});
		assert.match(
			decodeURIComponent(result.href || ""),
			/Reply to: cto@example\.com/,
		);
		assert.equal(result.sent, true);
		assert.match(result.href || "", /^mailto:pete@pagerpete\.com/);
		assert.match(result.href || "", /Fix%20prod/);
	});
});
