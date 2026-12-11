import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
	EMAIL,
	GITHUB,
	isValidTelegramUrl,
	LINKEDIN,
	MAILTO,
	MAILTO_SUBJECT,
	showToast,
	TELEGRAM_URL,
} from "../public/js/contact.js";

describe("contact.js", () => {
	it("TELEGRAM_URL is t.me/pagerpete", () => {
		assert.equal(TELEGRAM_URL, "https://t.me/pagerpete");
		assert.equal(isValidTelegramUrl(TELEGRAM_URL), true);
		assert.equal(isValidTelegramUrl("https://t.me/other"), false);
	});

	it("exports required contact URLs", () => {
		assert.equal(LINKEDIN, "https://www.linkedin.com/in/peter-gilham/");
		assert.equal(GITHUB, "https://github.com/petedevop");
		assert.equal(EMAIL, "pete@pagerpete.com");
		assert.equal(MAILTO_SUBJECT, "Hello Pete");
		assert.match(MAILTO, /^mailto:pete@pagerpete\.com/);
		assert.match(MAILTO, /subject=Hello(%20|\+)Pete/);
	});

	it("exports showToast for Copied feedback", () => {
		assert.equal(typeof showToast, "function");
	});

	it("long-press Copy uses pointer hold + toast; click copies without toast spam", () => {
		const src = readFileSync(
			new URL("../public/js/contact.js", import.meta.url),
			"utf8",
		);
		assert.match(src, /pointerdown/);
		assert.match(
			src,
			/setTimeout\(\(\) => \{[\s\S]*?held = true[\s\S]*?copyEmail\(btn, true\)/,
		);
		assert.match(src, /480/);
		assert.match(src, /else void copyEmail\(btn, false\)/);
	});
});
