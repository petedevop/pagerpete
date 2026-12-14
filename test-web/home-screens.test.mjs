import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const homeCss = readFileSync(path.join(ROOT, "public/css/home.css"), "utf8");
const cvCss = readFileSync(path.join(ROOT, "public/css/cv.css"), "utf8");
const siteCss = readFileSync(path.join(ROOT, "public/css/site.css"), "utf8");

describe("home section screens (desktop)", () => {
	it("hero fills the first screen; spacing comes from the section tokens", () => {
		assert.match(
			homeCss,
			/@media \(min-width: 900px\) \{\s*\.page-home \.scene-hero \{[^}]*min-height:\s*100svh/,
		);
		for (const token of ["--section-pad", "--section-gap", "--card-pad"]) {
			assert.match(homeCss, new RegExp(`${token}:\\s*clamp\\(`));
		}
	});

	it("only the hero is a full-height screen (no dead gaps below it)", () => {
		const fullHeight = [
			...`${homeCss}\n${cvCss}`.matchAll(/min-height:\s*100svh/g),
		];
		assert.equal(fullHeight.length, 1);
		assert.doesNotMatch(homeCss, /max-height:\s*880px/);
	});

	it("CV section is always expanded (no scene-fold collapse band)", () => {
		assert.doesNotMatch(cvCss, /scene-fold\[open\]/);
		assert.match(cvCss, /\.cv-wrap/);
	});

	it("CV skills/education blocks keep a hairline without oversized gaps", () => {
		assert.match(
			cvCss,
			/\.page-home \.cv-block \+ \.cv-block \{[^}]*margin-top:\s*clamp\(1\.15rem/,
		);
		assert.match(
			cvCss,
			/\.page-home \.cv-block \+ \.cv-block \{[^}]*padding-top:\s*clamp\(1rem/,
		);
		assert.doesNotMatch(
			cvCss,
			/margin-top:\s*clamp\(2\.5rem,\s*5vw,\s*3\.75rem\)/,
		);
		assert.match(
			cvCss,
			/\.cv-timeline > \.cv-role-row:last-child \{[^}]*border-bottom:\s*0/,
		);
		assert.match(cvCss, /\.page-home \.cv-edu-list \{[^}]*border-top:\s*0/);
	});

	it("FAQ is one fixed column at --faq-panel-max (not hugged to the longest question)", async () => {
		assert.match(homeCss, /--faq-panel-max:\s*32rem;/);
		assert.match(homeCss, /\.faq-wrap\s*\{[^}]*width:\s*fit-content/);
		assert.match(
			homeCss,
			/\.faq-wrap\s*\{[^}]*max-width:\s*min\(\s*var\(--faq-panel-max\)/,
		);
		assert.match(homeCss, /\.faq-list\s*\{[^}]*display:\s*inline-flex/);
		assert.match(
			homeCss,
			/\.faq-list\s*\{[^}]*width:\s*var\(--faq-panel-max\)/,
		);
		assert.match(homeCss, /\.faq-list\s*\{[^}]*align-items:\s*stretch/);
		assert.match(homeCss, /\.faq-item\s*\{[^}]*width:\s*100%/);
		assert.match(homeCss, /\.faq-a\s*\{[^}]*width:\s*0/);
		assert.match(homeCss, /\.faq-a\s*\{[^}]*min-width:\s*100%/);
		const { faqLayoutPolicyViolations } = await import(
			"../scripts/checks/check-faq-layout.mjs"
		);
		assert.deepEqual(faqLayoutPolicyViolations(homeCss), []);
	});

	it("keeps the compact header band", () => {
		// Shared with the recruiters-style pages in site.css.
		const m = siteCss.match(
			/:is\(\.page-home, \.page-recruiters\) \.site-header \{([^}]*)\}/,
		);
		assert.ok(m);
		assert.match(m[1], /min-height:\s*36px/);
		// 5px band, but never under a notch or in-app browser bar.
		assert.match(m[1], /padding-block:\s*max\(5px, var\(--safe-top\)\) 5px/);
	});

	it("services CTAs use the body font", () => {
		assert.match(
			homeCss,
			/\.services-cta \.btn[\s\S]*?font-family:\s*var\(--font-body\)/,
		);
	});
});
