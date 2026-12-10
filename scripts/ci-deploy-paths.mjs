#!/usr/bin/env node
/**
 * Decide whether a push should trigger a production Worker deploy.
 * Docs / agent notes / tests-only changes skip deploy; shipping paths do not.
 *
 * The diff runs from the last commit that actually reached production
 * (DEPLOYED_SHA, from GitHub's production deployments) to HEAD, not just
 * HEAD^..HEAD: otherwise a site change whose CI failed, followed by a
 * scripts-only fix, would never ship. Unknown baseline -> deploy.
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Paths that change what production serves or how the Worker runs. */
export const DEPLOY_PATH_RE =
	/^(public\/|src\/|migrations\/|wrangler\.jsonc|package\.json|package-lock\.json|Makefile)/;

/**
 * @param {string[]} files
 * @returns {boolean}
 */
export function shouldDeploy(files) {
	return files.some((f) => DEPLOY_PATH_RE.test(f.replace(/^\.\//, "")));
}

/**
 * @param {string} [range] git diff range (default: HEAD^ HEAD; single-commit fallback empty)
 * @returns {string[]}
 */
export function changedFiles(range) {
	const args = range
		? ["diff", "--name-only", range]
		: ["diff", "--name-only", "HEAD^", "HEAD"];
	try {
		return execFileSync("git", args, {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
		})
			.trim()
			.split("\n")
			.filter(Boolean);
	} catch {
		// Root commit or shallow checkout without parent.
		return execFileSync("git", ["ls-files"], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
		})
			.trim()
			.split("\n")
			.filter(Boolean);
	}
}

/**
 * Which diff to judge, given the last deployed commit.
 * @param {{ base?: string, head: string, isAncestor: (base: string) => boolean }} o
 * @returns {{ range?: string, force?: boolean, reason: string }}
 */
export function deployBase({ base, head, isAncestor }) {
	if (!base) return { reason: "no recorded deploy; judging HEAD^..HEAD" };
	if (base === head)
		return { range: `${base}..${head}`, reason: "HEAD already deployed" };
	if (!isAncestor(base))
		return {
			force: true,
			reason: `deployed ${base.slice(0, 7)} is not an ancestor of HEAD`,
		};
	return {
		range: `${base}..${head}`,
		reason: `since deployed ${base.slice(0, 7)}`,
	};
}

function git(/** @type {string[]} */ args) {
	return execFileSync("git", args, {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
	}).trim();
}

function main() {
	const head = git(["rev-parse", "HEAD"]);
	const plan = deployBase({
		base: (process.env.DEPLOYED_SHA ?? "").trim() || undefined,
		head,
		isAncestor: (base) => {
			try {
				git(["merge-base", "--is-ancestor", base, head]);
				return true;
			} catch {
				return false;
			}
		},
	});
	console.error(`ci-deploy-paths: ${plan.reason}`);
	if (plan.force) {
		console.log("should_deploy=true");
		return;
	}
	const files = changedFiles(plan.range);
	const deploy = shouldDeploy(files);
	console.log(`should_deploy=${deploy}`);
	if (!deploy) {
		console.error(
			`ci-deploy-paths: skip (no shipping paths among ${files.length} file(s))`,
		);
	} else {
		console.error(
			`ci-deploy-paths: deploy (${files.filter((f) => DEPLOY_PATH_RE.test(f)).join(", ")})`,
		);
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
