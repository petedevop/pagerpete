import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { rotate } from "../tour/rotate.mjs";

test("tour screenshots and runs are never tracked by git", () => {
	const tracked = execFileSync("git", ["ls-files", "tour", ".browser-verify"], {
		encoding: "utf8",
	})
		.split("\n")
		.filter(Boolean);
	const images = tracked.filter(
		(f) =>
			/\.(png|jpe?g|webp|zip)$/i.test(f) || f.startsWith(".browser-verify/"),
	);
	assert.deepEqual(images, []);
	assert.match(readFileSync(".gitignore", "utf8"), /^\.browser-verify\/$/m);
});

test("rotate keeps only latest and previous runs", () => {
	const dir = mkdtempSync(path.join(tmpdir(), "tour-rotate-"));
	const runs = path.join(dir, "runs");
	const mark = (/** @type {string} */ name) => {
		mkdirSync(path.join(runs, "latest"), { recursive: true });
		writeFileSync(path.join(runs, "latest", "run.txt"), name);
	};
	mark("one");
	rotate(dir);
	mark("two");
	rotate(dir);
	mark("three");
	mkdirSync(path.join(runs, "stray"));
	rotate(dir);
	assert.equal(
		readFileSync(path.join(runs, "previous", "run.txt"), "utf8"),
		"three",
	);
	assert.equal(existsSync(path.join(runs, "latest", "run.txt")), false);
	assert.equal(existsSync(path.join(runs, "stray")), false);
});
