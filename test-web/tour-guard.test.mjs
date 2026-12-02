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

	it("pre-push runs make check then the tour gate", () => {
		const hook = read(".githooks/pre-push");
		assert.match(hook, /make check/);
		assert.match(hook, /make tour-gate-full/);
	});

	it("CI browser job: pinned Playwright image, image browsers, tour gate", () => {
		assert.match(workflow, /^\s+browser:/m);
		assert.match(workflow, /needs: \[gates, site-changed\]/);
		assert.match(
			workflow,
			/mcr\.microsoft\.com\/playwright:v1\.65\.1-noble@sha256:[0-9a-f]{64}/,
		);
		assert.match(workflow, /SKIP_PW_INSTALL: "1"/);
		assert.match(workflow, /su pwuser -s \/bin\/bash -c/);
		assert.match(workflow, /make tour-gate-full/);
		assert.doesNotMatch(workflow, /npx playwright install/);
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
