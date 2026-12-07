import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gitReadinessErrors } from "../scripts/deploy-git-check.mjs";

const ok = { status: "", branch: "main", head: "abc", upstream: "abc" };

describe("deploy-git-check", () => {
	it("passes on clean main matching origin/main", () => {
		assert.deepEqual(gitReadinessErrors(ok), []);
	});

	it("fails on uncommitted or untracked files", () => {
		const errs = gitReadinessErrors({
			...ok,
			status: " M public/index.html\n?? public/new.html",
		});
		assert.ok(errs.some((e) => e.includes("2 uncommitted/untracked")));
	});

	it("fails when HEAD differs from origin/main", () => {
		assert.ok(
			gitReadinessErrors({ ...ok, upstream: "def" }).some((e) =>
				e.includes("push"),
			),
		);
	});

	it("fails off main or when origin/main is unreadable", () => {
		assert.ok(
			gitReadinessErrors({ ...ok, branch: "feature" }).some((e) =>
				e.includes("deploy from main"),
			),
		);
		assert.ok(
			gitReadinessErrors({ ...ok, upstream: null }).some((e) =>
				e.includes("origin/main"),
			),
		);
	});
});
