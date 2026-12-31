import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = readFileSync(path.join(ROOT, "scripts/weekly.sh"), "utf8");
/** The commands, without the comments that describe them. */
const CODE = SCRIPT.replace(/^\s*#.*$/gm, "");

/** A throwaway repo holding only the job, so nothing real can run. */
function sandbox(branch) {
	const dir = mkdtempSync(path.join(os.tmpdir(), "weekly-job-"));
	const git = (...args) =>
		execFileSync("git", ["-C", dir, ...args], { stdio: "pipe" });
	git("init", "-q", "-b", branch);
	mkdirSync(path.join(dir, "scripts"));
	cpSync(
		path.join(ROOT, "scripts/weekly.sh"),
		path.join(dir, "scripts/weekly.sh"),
	);
	writeFileSync(path.join(dir, ".gitignore"), "log\n");
	git("add", ".gitignore", "scripts/weekly.sh");
	git(
		"-c",
		"user.name=t",
		"-c",
		"user.email=t@example.com",
		"-c",
		"core.hooksPath=/dev/null",
		"commit",
		"-qm",
		"start",
	);
	return dir;
}

const run = (dir) =>
	spawnSync("bash", [path.join(dir, "scripts/weekly.sh")], {
		encoding: "utf8",
		env: {
			...process.env,
			PP_WEEKLY_LOG: path.join(dir, "log"),
			PP_WEEKLY_QUIET: "1",
		},
	});
const log = (dir) => readFileSync(path.join(dir, "log"), "utf8");

describe("the weekly job", () => {
	it("never pushes, skips no hook and stages by name", () => {
		assert.doesNotMatch(CODE, /git[^\n]*\bpush\b/);
		assert.doesNotMatch(CODE, /--no-verify/);
		assert.doesNotMatch(CODE, /git add (-A|--all|\.( |$))/);
		assert.doesNotMatch(CODE, /commit[^\n]* -\w*a/);
	});

	it("stops off main", () => {
		const dir = sandbox("side");
		assert.notEqual(run(dir).status, 0);
		assert.match(log(dir), /not on main/);
	});

	it("stops on a dirty tree and leaves it alone", () => {
		const dir = sandbox("main");
		writeFileSync(path.join(dir, "half-done.txt"), "mine\n");
		assert.notEqual(run(dir).status, 0);
		assert.match(log(dir), /tree is not clean/);
		assert.equal(
			readFileSync(path.join(dir, "half-done.txt"), "utf8"),
			"mine\n",
		);
	});

	it("runs on Monday at 06:00", () => {
		const plist = readFileSync(
			path.join(ROOT, "ops/launchd/com.pagerpete.weekly.plist"),
			"utf8",
		);
		for (const [key, value] of [
			["Weekday", 1],
			["Hour", 6],
			["Minute", 0],
		])
			assert.match(
				plist,
				new RegExp(`<key>${key}</key>\\s*<integer>${value}</integer>`),
			);
	});
});
