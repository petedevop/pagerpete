import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deployBase, shouldDeploy } from "../scripts/ci-deploy-paths.mjs";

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

	describe("deployBase", () => {
		const head = "b".repeat(40);
		const base = "a".repeat(40);

		it("judges everything since the last deploy, not just the last commit", () => {
			// edd5516 (site change, CI red) then 8e11108 (scripts only):
			// the range must include both.
			const plan = deployBase({ base, head, isAncestor: () => true });
			assert.equal(plan.range, `${base}..${head}`);
			assert.equal(plan.force, undefined);
		});

		it("deploys when the recorded deploy is not in this history", () => {
			const plan = deployBase({ base, head, isAncestor: () => false });
			assert.equal(plan.force, true);
		});

		it("falls back to the last commit when nothing was ever deployed", () => {
			const plan = deployBase({ head, isAncestor: () => true });
			assert.equal(plan.range, undefined);
			assert.equal(plan.force, undefined);
		});

		it("an already deployed HEAD diffs to nothing", () => {
			const plan = deployBase({ base: head, head, isAncestor: () => true });
			assert.equal(plan.range, `${head}..${head}`);
		});
	});
});
