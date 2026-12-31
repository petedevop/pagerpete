import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const PLANT_PREFIX = ["gh", "p_"].join("");
const PLANT_TOKEN = `${PLANT_PREFIX}${"A".repeat(36)}`;

/** Strip inherited GIT_* from hook/pre-push environments; git uses cwd only. */
function isolatedEnv(extra = {}) {
	const env = {};
	for (const [k, v] of Object.entries(process.env)) {
		if (!k.startsWith("GIT_")) env[k] = v;
	}
	return {
		...env,
		GIT_AUTHOR_NAME: "scan-test",
		GIT_AUTHOR_EMAIL: "scan@test.local",
		GIT_COMMITTER_NAME: "scan-test",
		GIT_COMMITTER_EMAIL: "scan@test.local",
		...extra,
	};
}

function runScanHistory(repoRoot, extraEnv = {}) {
	return spawnSync("bash", ["scripts/scan-history.sh"], {
		cwd: repoRoot,
		encoding: "utf8",
		env: isolatedEnv({ REPO_ROOT: repoRoot, ...extraEnv }),
		timeout: 60_000,
	});
}

function git(repoRoot, args, extraEnv = {}) {
	const r = spawnSync("git", args, {
		cwd: repoRoot,
		encoding: "utf8",
		env: isolatedEnv(extraEnv),
	});
	assert.equal(r.status, 0, r.stderr || r.stdout);
}

function seedMinimalRepo(dir) {
	mkdirSync(path.join(dir, "scripts/lib"), { recursive: true });
	mkdirSync(path.join(dir, "scripts/checks"), { recursive: true });
	for (const f of [
		"scan-history.sh",
		"scan-history-scan.mjs",
		"check-site.mjs",
		"lib/banned-hashes.mjs",
		"checks/common.mjs",
	]) {
		cpSync(path.join(ROOT, "scripts", f), path.join(dir, "scripts", f));
	}
	git(dir, ["init", "-b", "main"]);
	git(dir, ["config", "user.email", "scan@test.local"]);
	git(dir, ["config", "user.name", "scan-test"]);
	writeFileSync(path.join(dir, "README.md"), "seed\n");
	git(dir, ["add", "."]);
	git(dir, ["commit", "-m", "seed"]);
}

describe("scan-history reporting", () => {
	it("clean temp repo passes scan-history", () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), "scan-clean-"));
		seedMinimalRepo(dir);
		const r = runScanHistory(dir);
		assert.equal(r.status, 0, r.stderr || r.stdout);
		assert.match(`${r.stdout}\n${r.stderr}`, /scan-history: ok/);
	});

	it("allows street addresses only inside the public dataset sample", () => {
		const addr = "FAA, 1600 Stewart Avenue, Suite 410, Westbury, NY\n";
		const ok = mkdtempSync(path.join(os.tmpdir(), "scan-addr-ok-"));
		seedMinimalRepo(ok);
		const sample = path.join(ok, "public/ai/sample/x");
		mkdirSync(sample, { recursive: true });
		writeFileSync(path.join(sample, "rows.jsonl"), addr);
		git(ok, ["add", "."]);
		git(ok, ["commit", "-m", "sample"]);
		const r1 = runScanHistory(ok);
		assert.equal(r1.status, 0, r1.stderr || r1.stdout);

		const bad = mkdtempSync(path.join(os.tmpdir(), "scan-addr-bad-"));
		seedMinimalRepo(bad);
		writeFileSync(path.join(bad, "notes.txt"), addr);
		git(bad, ["add", "notes.txt"]);
		git(bad, ["commit", "-m", "notes"]);
		const r2 = runScanHistory(bad);
		assert.notEqual(r2.status, 0);
		assert.match(
			`${r2.stdout}\n${r2.stderr}`,
			/FAIL: category=postal-marker commit=[0-9a-f]{40} file=notes\.txt/,
		);
	});

	it("allows a data centre named after its street, and no other address beside it", () => {
		const scan = (text) => {
			const dir = mkdtempSync(path.join(os.tmpdir(), "scan-named-"));
			seedMinimalRepo(dir);
			mkdirSync(path.join(dir, "content/capex"), { recursive: true });
			writeFileSync(path.join(dir, "content/capex/t.csv"), text);
			git(dir, ["add", "."]);
			git(dir, ["commit", "-m", "table"]);
			return runScanHistory(dir).status;
		};
		const named = "DC1,3301 Hibbetts Road Data Center,2024-02-20\n";
		assert.equal(scan(named), 0);
		assert.notEqual(scan(`${named}DC2,12 Example Road Data Center,x\n`), 0);
	});

	it("detects planted secret in commit message without printing it", () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), "scan-hist-"));
		seedMinimalRepo(dir);
		writeFileSync(path.join(dir, "leak.txt"), "clean\n");
		git(dir, ["add", "leak.txt"]);
		git(dir, ["commit", "-m", `add file token ${PLANT_TOKEN} in message`]);
		const r = runScanHistory(dir);
		assert.notEqual(r.status, 0);
		const combined = `${r.stdout}\n${r.stderr}`;
		assert.match(
			combined,
			/FAIL: category=secret-pattern commit=[0-9a-f]{40} file=/,
		);
		assert.doesNotMatch(
			combined,
			new RegExp(PLANT_TOKEN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
		);
	});

	it("allows a UUID in a source URL only in data files, context lines included", () => {
		// Built at run time so this file holds no UUID literal.
		const uuid = ["1".repeat(8), "2222", "3333", "4444", "5".repeat(12)].join(
			"-",
		);
		const row = `    "https://video.example.org/mp4:${uuid}.mp4"`;
		const scan = (file, message = "add") => {
			const dir = mkdtempSync(path.join(os.tmpdir(), "scan-uuid-"));
			seedMinimalRepo(dir);
			const target = path.join(dir, file);
			mkdirSync(path.dirname(target), { recursive: true });
			// The second commit puts the unchanged row in a diff context line.
			for (const tail of ["a", "b"]) {
				writeFileSync(target, `[\n${row},\n    "${tail}"\n]\n`);
				git(dir, ["add", "."]);
				git(dir, ["commit", "-m", message]);
			}
			return runScanHistory(dir);
		};

		const ok = scan("content/capex/data.json");
		assert.equal(ok.status, 0, ok.stderr || ok.stdout);

		const saved = scan("content/weekly/state/2026-01-05/campuses.csv");
		assert.equal(saved.status, 0, saved.stderr || saved.stdout);

		const elsewhere = scan("notes/data.json");
		assert.notEqual(elsewhere.status, 0);
		assert.match(
			elsewhere.stderr,
			/FAIL: category=uuid-leak commit=[0-9a-f]{40} file=notes\/data\.json/,
		);
		assert.doesNotMatch(elsewhere.stderr, new RegExp(uuid));

		const inMessage = scan("content/capex/data.json", `see ${uuid}`);
		assert.notEqual(inMessage.status, 0);
		assert.match(
			inMessage.stderr,
			/FAIL: category=uuid-leak commit=[0-9a-f]{40} file=commit-message/,
		);
	});

	it("scanner crash fails the script (does not print ok)", () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), "scan-crash-"));
		seedMinimalRepo(dir);
		const r = runScanHistory(dir, { SCAN_HISTORY_SCANNER_CRASH: "1" });
		assert.notEqual(r.status, 0);
		const combined = `${r.stdout}\n${r.stderr}`;
		assert.doesNotMatch(combined, /scan-history: ok/);
		assert.match(combined, /scanner failed|forced crash/i);
	});

	it("does not mutate a decoy repo when GIT_DIR is inherited", () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), "scan-decoy-"));
		seedMinimalRepo(dir);
		const decoy = mkdtempSync(path.join(os.tmpdir(), "scan-decoy-git-"));
		const decoyObjects = path.join(decoy, "objects");
		mkdirSync(decoyObjects, { recursive: true });
		writeFileSync(path.join(decoy, "HEAD"), "ref: refs/heads/main\n");
		writeFileSync(
			path.join(decoy, "config"),
			"[core]\n\trepositoryformatversion = 0\n",
		);
		const beforeConfig = readFileSync(path.join(decoy, "config"), "utf8");
		const saved = {
			GIT_DIR: process.env.GIT_DIR,
			GIT_WORK_TREE: process.env.GIT_WORK_TREE,
			GIT_INDEX_FILE: process.env.GIT_INDEX_FILE,
		};
		process.env.GIT_DIR = decoy;
		process.env.GIT_WORK_TREE = dir;
		process.env.GIT_INDEX_FILE = path.join(decoy, "index");
		try {
			const r = runScanHistory(dir);
			assert.equal(r.status, 0, r.stderr || r.stdout);
		} finally {
			for (const [k, v] of Object.entries(saved)) {
				if (v === undefined) delete process.env[k];
				else process.env[k] = v;
			}
		}
		assert.equal(
			readFileSync(path.join(decoy, "config"), "utf8"),
			beforeConfig,
		);
		assert.doesNotMatch(
			readFileSync(path.join(decoy, "config"), "utf8"),
			/bare\s*=\s*true/,
		);
		const objects = readdirSync(decoyObjects);
		assert.equal(
			objects.length,
			0,
			`decoy objects dir must stay empty, got ${objects.join(",")}`,
		);
	});
});
