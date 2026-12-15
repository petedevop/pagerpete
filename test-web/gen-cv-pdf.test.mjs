import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	buildPrintHtml,
	displayUrl,
	normalizePdfText,
	REQUIRED_SNIPPETS,
	validatePdfText,
} from "../scripts/gen-cv-pdf.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CV_JSON = path.join(ROOT, "public/cv/cv.json");

/** @returns {import('../scripts/gen-cv-pdf.mjs').CvJson} */
function loadCv() {
	return JSON.parse(readFileSync(CV_JSON, "utf8"));
}

describe("gen-cv-pdf.mjs", () => {
	it("buildPrintHtml inlines print CSS and uses EXPERIENCE heading", () => {
		const html = buildPrintHtml(loadCv());
		assert.match(html, /<style>[\s\S]*system-ui[\s\S]*<\/style>/);
		assert.doesNotMatch(html, /<link[^>]+cv-print\.css/i);
		assert.match(html, /<h2>EXPERIENCE<\/h2>/);
		assert.doesNotMatch(html, /<strong>Roles:<\/strong>/);
		assert.match(
			html,
			/<p class="cv-skill-label">Observability &amp; AIOps<\/p>/,
		);
		assert.match(html, /<p class="cv-job-title">DevOps Engineer<\/p>/);
		assert.doesNotMatch(html, /<p class="cv-headline">/);
	});

	it("buildPrintHtml lists incidents after experience, with links to the site", () => {
		const html = buildPrintHtml(loadCv());
		assert.match(
			html,
			/<h2>EXPERIENCE<\/h2>[\s\S]*<h2>SELECTED INCIDENTS<\/h2>/,
		);
		assert.match(
			html,
			/<a href="https:\/\/pagerpete\.com\/sre\/#incident-argo-cd-deleted-production">/,
		);
		assert.match(html, />pagerpete\.com\/sre<\/a>/);
	});

	it("buildPrintHtml renders the stats strip and bolds key figures", () => {
		const html = buildPrintHtml(loadCv());
		assert.match(html, /<ul class="cv-stats">/);
		assert.match(html, /<strong>50 ms p99<\/strong>/);
	});

	it("buildPrintHtml escapes emphasis terms", () => {
		const cv = loadCv();
		const html = buildPrintHtml({
			...cv,
			pdf_emphasis: ["<b>"],
			roles: [{ ...cv.roles[0], pdf_summary: "x <b> y" }],
		});
		assert.match(html, /<strong>&lt;b&gt;<\/strong>/);
		assert.doesNotMatch(html, /x <b> y/);
	});

	it("displayUrl drops scheme, www and trailing slash", () => {
		assert.equal(
			displayUrl("https://www.linkedin.com/in/peter-gilham/"),
			"linkedin.com/in/peter-gilham",
		);
		assert.equal(displayUrl("https://pagerpete.com/sre/"), "pagerpete.com/sre");
	});

	it("normalizePdfText collapses whitespace and normalizes dashes", () => {
		const norm = normalizePdfText("Jun 2024 \u2013 Oct 2026\n\nRemote");
		assert.equal(norm, "Jun 2024 - Oct 2026 Remote");
	});

	it("validatePdfText accepts normalized Paradigm date range", () => {
		const sample = [
			"Peter Gilham",
			...REQUIRED_SNIPPETS,
			"MEV-protection and block-building",
		].join("\n");
		assert.doesNotThrow(() => validatePdfText(sample));
	});

	it("validatePdfText rejects hobbies and living in Mexico", () => {
		const base = ["Peter Gilham", ...REQUIRED_SNIPPETS, "MEV-protection"].join(
			"\n",
		);
		assert.throws(() => validatePdfText(`${base} hobbies`), /hobb/i);
		assert.throws(
			() => validatePdfText(`${base} living in Mexico`),
			/living in Mexico/i,
		);
	});

	it("validatePdfText rejects missing EXPERIENCE", () => {
		const sample = REQUIRED_SNIPPETS.filter((s) => s !== "EXPERIENCE").join(
			" ",
		);
		assert.throws(() => validatePdfText(sample), /EXPERIENCE/);
	});

	it("importing gen-cv-pdf does not run main", () => {
		assert.equal(typeof buildPrintHtml, "function");
		assert.equal(typeof validatePdfText, "function");
	});
});
