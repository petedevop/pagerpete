import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { faqLayoutPolicyViolations } from "../scripts/checks/check-faq-layout.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const homeCss = readFileSync(path.join(ROOT, "public/css/home.css"), "utf8");

describe("FAQ layout policy (make site)", () => {
	it("passes against current home.css", () => {
		assert.deepEqual(faqLayoutPolicyViolations(homeCss), []);
	});

	it("fails when the panel max is missing or answers can inflate width", () => {
		const stripped = homeCss
			.replace(/--faq-panel-max:\s*[^;]+;/, "")
			.replace(/\bwidth:\s*0\b/g, "width: auto")
			.replace(/\bmin-width:\s*100%/g, "min-width: 0");
		const errs = faqLayoutPolicyViolations(stripped);
		assert.ok(errs.some((e) => e.includes("--faq-panel-max")));
		assert.ok(errs.some((e) => e.includes("width:0")));
	});

	it("fails when --faq-panel-max is a full-viewport-sized rem", () => {
		const bloated = homeCss.replace(
			/--faq-panel-max:\s*[^;]+;/,
			"--faq-panel-max: 96rem;",
		);
		const errs = faqLayoutPolicyViolations(bloated);
		assert.ok(errs.some((e) => e.includes("≤ 34rem")));
	});

	it("fails when --faq-panel-max uses a font-relative ch measure", () => {
		const bloated = homeCss.replace(
			/--faq-panel-max:\s*[^;]+;/,
			"--faq-panel-max: calc(96ch + 2 * var(--space-3));",
		);
		const errs = faqLayoutPolicyViolations(bloated);
		assert.ok(errs.some((e) => e.includes("plain <n>rem")));
	});
});
