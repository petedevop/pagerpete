import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const NAV_PAGES = [
	"public/404.html",
	"public/security/index.html",
	"public/dev/template.html",
	"public/status/index.html",
	"public/recruiters/index.html",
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
});
