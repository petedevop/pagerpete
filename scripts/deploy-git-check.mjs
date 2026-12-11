#!/usr/bin/env node
/**
 * Release gate: deploy uploads whatever is on disk, so refuse unless the tree
 * is exactly what's on origin/main (clean, on main, nothing unpushed or behind).
 * Untracked files count as dirty — anything under public/ would ship.
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/**
 * @param {{ status: string; branch: string; head: string; upstream: string | null }} s
 * @returns {string[]}
 */
export function gitReadinessErrors({ status, branch, head, upstream }) {
	const errs = [];
	if (branch !== "main") errs.push(`on branch "${branch}", deploy from main`);
	const dirty = status
		.split("\n")
		.map((l) => l.trimEnd())
		.filter(Boolean);
	if (dirty.length) {
		errs.push(
			`${dirty.length} uncommitted/untracked path(s) — commit or remove them:\n  ${dirty.slice(0, 10).join("\n  ")}`,
		);
	}
	if (!upstream) errs.push("could not read origin/main (git fetch failed?)");
	else if (head !== upstream)
		errs.push("HEAD is not origin/main — push (or pull) first");
	return errs;
}

/** @param {string[]} args */
function git(args) {
	return execFileSync("git", args, {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
	}).trim();
}

function main() {
	// CI predeploy / Deploy workflow skip this Mac-only tree check.
	if (process.env.CI === "true") {
		console.log("deploy-git-check: skipped (CI)");
		return;
	}
	let upstream = null;
	try {
		git(["fetch", "--quiet", "origin", "main"]);
		upstream = git(["rev-parse", "origin/main"]);
	} catch {}
	const errs = gitReadinessErrors({
		status: git(["status", "--porcelain", "--untracked-files=all"]),
		branch: git(["rev-parse", "--abbrev-ref", "HEAD"]),
		head: git(["rev-parse", "HEAD"]),
		upstream,
	});
	if (errs.length) {
		for (const e of errs) console.error(`deploy-git-check: FAIL ${e}`);
		process.exit(1);
	}
	console.log("deploy-git-check: ok (clean main == origin/main)");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
