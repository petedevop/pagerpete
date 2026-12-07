import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shouldDeploy } from "../scripts/ci-deploy-paths.mjs";

describe("ci-deploy-paths", () => {
	it("deploys when public, worker, or package paths change", () => {
		assert.equal(shouldDeploy(["public/index.html"]), true);
		assert.equal(shouldDeploy(["src/index.ts"]), true);
		assert.equal(shouldDeploy(["migrations/0007_x.sql"]), true);
		assert.equal(shouldDeploy(["wrangler.jsonc"]), true);
		assert.equal(shouldDeploy(["package.json"]), true);
		assert.equal(shouldDeploy(["package-lock.json"]), true);
		assert.equal(shouldDeploy(["Makefile"]), true);
	});

	it("skips docs-only and test-only commits", () => {
		assert.equal(
			shouldDeploy(["docs/deploy.md", "AGENTS.md", "GATE.md"]),
			false,
		);
		assert.equal(
			shouldDeploy(["test/budget.test.ts", "test-web/ci-guard.test.mjs"]),
			false,
		);
		assert.equal(shouldDeploy([".github/workflows/ci.yml"]), false);
		assert.equal(shouldDeploy(["README.md", "docs/ai/README.md"]), false);
	});

	it("deploys when a shipping path is mixed with docs", () => {
		assert.equal(shouldDeploy(["docs/deploy.md", "public/css/race.css"]), true);
	});
});
