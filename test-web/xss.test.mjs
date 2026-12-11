import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { escapeRunnerName } from "../public/js/race-view.js";
import { pipelineSloHtml, serviceRowHtml } from "../public/js/render.js";
import { cvPageHtml } from "../scripts/lib/cv-render.mjs";

const XSS_NAME = "<img onerror=alert(1) src=x>";
const XSS_QUOTED = '"><img onerror=1 src=x>';
const XSS_LAST_OK = '2026-01-01T00:00:00Z"><img onerror=1 src=x>';

/** @param {string} html */
function assertNoUnescapedXss(html) {
	assert.doesNotMatch(html, /<img\b[^>]*\bonerror/i);
	assert.doesNotMatch(html, /<script[\s/>]/i);
	assert.doesNotMatch(html, /<\s*svg[^>]*onload/i);
	assert.doesNotMatch(html, /<\s*foreignObject[^>]*><div[^>]*><img\b/i);
}

/** @returns {import('../public/js/api.js').LivePayload['services'][0]} */
function maliciousService() {
	return {
		id: XSS_QUOTED,
		name: XSS_NAME,
		host: "evil",
		status: "down",
		latency_ms: XSS_QUOTED,
		lag: XSS_QUOTED,
		chain_ok: false,
		err: null,
		uptime_pct: 99,
		days: [],
		recent: [[0, XSS_QUOTED]],
	};
}

describe("XSS hardening", () => {
	it("service row escapes API strings", () => {
		const html = serviceRowHtml(maliciousService());
		assertNoUnescapedXss(html);
		assert.match(html, /&lt;img/);
	});

	it("pipeline SLO escapes last_ok_at", () => {
		const html = pipelineSloHtml({
			target_pct: 99,
			runs_ok_24h: 10,
			runs_expected_24h: 10,
			last_ok_at: XSS_LAST_OK,
		});
		assertNoUnescapedXss(html);
		assert.match(html, /&lt;img/);
	});

	it("offers screen has no unescaped markup", () => {
		const html = `<a class="hire-cartridge" href="#page">HIRE</a>`;
		assertNoUnescapedXss(html);
	});

	it("cv page html escapes role and summary content", () => {
		const html = cvPageHtml({
			name: "Test",
			headline: XSS_QUOTED,
			summary: XSS_QUOTED,
			location: "Mexico",
			contacts: {
				email: "pete@pagerpete.com",
				telegram: "https://t.me/pagerpete",
				linkedin: "https://www.linkedin.com/in/peter-gilham/",
			},
			roles: [
				{
					employer: XSS_QUOTED,
					title: "SRE",
					start: "2024",
					end: "2026",
					highlights: [XSS_QUOTED],
				},
			],
			skills: { technology_groups: [], builds: "" },
			education: [],
			pdf: "/cv/x.pdf",
		});
		assertNoUnescapedXss(html);
		assert.match(html, /&lt;img/);
	});

	it("escapeHtml neutralizes single quotes", async () => {
		const { escapeHtml } = await import("../public/js/escape.js");
		assert.equal(escapeHtml("a'b"), "a&#39;b");
	});

	it("race view escapes hostile provider names", () => {
		const out = escapeRunnerName(maliciousService().name);
		assertNoUnescapedXss(out);
		assert.match(out, /&lt;img/);
	});
});
