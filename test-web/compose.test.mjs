import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	buildMailtoUrl,
	buildPageMessage,
	composeHasMessage,
	urlWithinCap,
} from "../public/js/compose.js";

describe("compose.js", () => {
	const fields = {
		need: "Need production help",
		tz: "America/Chicago",
	};

	it("subject is [PAGE] with no SEV tier", () => {
		const { subject } = buildPageMessage(fields);
		assert.equal(subject, "[PAGE]");
		assert.doesNotMatch(subject, /SEV/i);
	});

	it("body includes need and time zone", () => {
		const { body } = buildPageMessage(fields);
		assert.match(body, /Need production help/);
		assert.match(body, /America\/Chicago/);
	});

	it("body names a picked service and ignores unknown ones", () => {
		assert.match(
			buildPageMessage({ ...fields, service: "audit" }).body,
			/Service: Security, audit or recovery/,
		);
		assert.match(
			buildPageMessage({ ...fields, service: "nope" }).body,
			/Service: —/,
		);
	});

	it("uses encodeURIComponent spaces (%20 not +)", () => {
		const url = buildMailtoUrl({ ...fields, need: "hello world" });
		assert.match(url, /hello%20world/);
		assert.doesNotMatch(url, /\+/);
	});

	it("mailto stays within length cap", () => {
		const url = buildMailtoUrl({ ...fields, need: "x".repeat(5000) });
		assert.ok(urlWithinCap(url));
	});

	it("composeHasMessage rejects whitespace-only need", () => {
		assert.equal(composeHasMessage({ need: "   \n\t" }), false);
		assert.equal(composeHasMessage({ need: "ok" }), true);
	});

	it("mailto truncates by code point without throwing on emoji", () => {
		const emoji = "😀".repeat(300);
		const url = buildMailtoUrl({ need: emoji, tz: "UTC" });
		assert.ok(urlWithinCap(url));
		assert.doesNotMatch(url, /\uD800|\uDFFF/);
	});
});
