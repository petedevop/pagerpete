import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** @param {string} html */
function extractBodyText(html) {
	return html
		.replace(/<nav[\s\S]*?<\/nav>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** @param {string} html */
function normalizeBoardNavLabel(html) {
	return html.replace(
		/(<a[^>]*href="\/#board"[^>]*>)([^<]+)(<\/a>)/gi,
		"$1__BOARD_NAV__$3",
	);
}

const NAV_PAGES = [
	"public/404.html",
	"public/security/index.html",
	"public/dev/template.html",
	"public/status/index.html",
];

describe("nav labels", () => {
	for (const rel of NAV_PAGES) {
		it(`${rel} primary nav shows Derby, not Board tab`, () => {
			const html = readFileSync(path.join(ROOT, rel), "utf8");
			const nav =
				html.match(/<nav aria-label="Primary">[\s\S]*?<\/nav>/i)?.[0] ?? "";
			assert.match(nav, />Derby</);
			assert.doesNotMatch(nav, />Board</);
			assert.doesNotMatch(nav, />Live board</);
			assert.match(nav, /href="\/#board"/);
		});
	}

	it("owned pages prose unchanged aside from nav label (vs 1eff1bf)", () => {
		const prosePages = NAV_PAGES.filter(
			(p) =>
				p !== "public/status/index.html" &&
				// 404 gained a "Page Pete" button next to Home (sales pass, 2026-11).
				p !== "public/404.html" &&
				// Privacy statement deliberately updated for cookie-free counts + form leads (2026-11).
				// Its exact text is pinned in DOCS_MAIN_TEXT_BASELINE instead.
				p !== "public/security/index.html" &&
				// Footer gained Message → /#page (compose focus), 2026-11.
				p !== "public/dev/template.html",
		);
		for (const rel of prosePages) {
			const current = normalizeBoardNavLabel(
				readFileSync(path.join(ROOT, rel), "utf8"),
			);
			const baseline = normalizeBoardNavLabel(
				execFileSync("git", ["show", `1eff1bf:${rel}`], {
					cwd: ROOT,
					encoding: "utf8",
				}),
			);
			const curText = extractBodyText(current);
			const baseText = extractBodyText(baseline);
			assert.equal(
				curText,
				baseText,
				`${rel}: body text changed beyond nav label`,
			);
		}
	});
});

describe("rpc game integration grep checks", () => {
	it("no diff on public/_headers since the 1eff1bf release (on main; fe4c950 was a dropped PR commit)", () => {
		const out = execFileSync(
			"git",
			["diff", "--name-only", "1eff1bf", "HEAD", "--", "public/_headers"],
			{ cwd: ROOT, encoding: "utf8" },
		).trim();
		assert.equal(
			out,
			"",
			`public/_headers: unexpected diff from 1eff1bf:\n${out}`,
		);
	});
});
