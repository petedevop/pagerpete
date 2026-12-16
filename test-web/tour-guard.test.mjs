import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (/** @type {string} */ rel) =>
	readFileSync(path.join(ROOT, rel), "utf8");

describe("browser tour wiring", () => {
	const workflow = read(".github/workflows/ci.yml");
	const pkg = JSON.parse(read("package.json"));

	it("pre-push runs make check; the tour gate is opt-in locally", () => {
		const hook = read(".githooks/pre-push");
		assert.match(hook, /make check/);
		assert.match(hook, /RUN_TOUR_GATE[\s\S]*make tour-gate/);
	});

	it("CI browser job: pinned Playwright image, image browsers, tour gate", () => {
		assert.match(workflow, /^\s+browser:/m);
		// Parallel with gates, and on pushes to main too (Deploy waits for CI).
		assert.match(workflow, /needs: \[site-changed\]/);
		assert.doesNotMatch(workflow, /needs\.gates\.result/);
		assert.match(
			workflow,
			/mcr\.microsoft\.com\/playwright:v1\.65\.1-noble@sha256:[0-9a-f]{64}/,
		);
		assert.match(workflow, /SKIP_PW_INSTALL: "1"/);
		assert.match(workflow, /su pwuser -s \/bin\/bash -c/);
		// Desktop Chromium only in CI; iPhone and the macOS line-break checks
		// run locally in `make slow`.
		assert.match(workflow, /make tour-gate"/);
		assert.doesNotMatch(workflow, /tour-gate-full/);
		assert.doesNotMatch(workflow, /^\s+line-breaks:/m);
		assert.doesNotMatch(workflow, /runs-on: macos-/);
		// The browser job uses the image's browsers.
		const browserJob = workflow.slice(workflow.indexOf("  browser:"));
		assert.doesNotMatch(browserJob, /npx playwright install/);
		const gatesBlock = workflow.slice(
			workflow.indexOf("  gates:"),
			workflow.indexOf("  browser:"),
		);
		assert.doesNotMatch(gatesBlock, /tour-gate|playwright:v1/);
	});

	it("Playwright and @playwright/test are pinned to the same version", () => {
		assert.equal(pkg.devDependencies?.playwright, "1.65.1");
		assert.equal(pkg.devDependencies?.["@playwright/test"], "1.65.1");
	});
});
