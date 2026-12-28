import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	chmod,
	mkdir,
	mkdtemp,
	readFile,
	symlink,
	writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { privateRepoRefRe } from "../scripts/lib/banned-hashes.mjs";
import {
	formatFindings,
	getBannedWordHashes,
	scanAgentFiles,
	scanText,
	scanTree,
} from "../scripts/scan-docs-ai.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("scan-docs-ai.mjs", () => {
	it("loads banned-word hashes from local file when present", async () => {
		const w = "yy" + "fixture" + "scanword";
		const hex = createHash("sha256").update(w).digest("hex");
		const dir = await mkdtemp(path.join(os.tmpdir(), "banned-local-"));
		const localFile = path.join(dir, "banned-hashes.json");
		await writeFile(
			localFile,
			`${JSON.stringify({ wordHashes: [hex] })}\n`,
			"utf8",
		);
		const saved = {
			BANNED_WORD_HASHES: process.env.BANNED_WORD_HASHES,
			BANNED_HASHES_LOCAL_FILE: process.env.BANNED_HASHES_LOCAL_FILE,
		};
		delete process.env.BANNED_WORD_HASHES;
		process.env.BANNED_HASHES_LOCAL_FILE = localFile;
		try {
			const { hashes, skipped } = getBannedWordHashes();
			assert.equal(skipped, false);
			assert.ok(hashes.has(hex));
			for (const h of hashes) {
				assert.match(h, /^[a-f0-9]{64}$/);
			}
		} finally {
			for (const [k, v] of Object.entries(saved)) {
				if (v === undefined) delete process.env[k];
				else process.env[k] = v;
			}
		}
	});

	it("scans root agent files and tolerates a missing one", async () => {
		const pair = "zz" + "private agentname";
		const hex = createHash("sha256").update(pair).digest("hex");
		const dir = await mkdtemp(path.join(os.tmpdir(), "agent-files-"));
		await writeFile(path.join(dir, "AGENTS.md"), `ok\nAsk ${pair}\n`, "utf8");
		const hits = await scanAgentFiles(dir, { bannedHashes: new Set([hex]) });
		assert.deepEqual(
			hits.map((h) => [path.basename(h.file), h.line, h.category]),
			[["AGENTS.md", 2, "banned-word"]],
		);
	});

	it("negative allowlist lines stay clean", () => {
		const lines = [
			"Contact pete@pagerpete.com for pager ops.",
			"Repo acme/widget-private.com is public.",
			"Attach Peter-Gilham-CV.pdf when applying.",
			"Commit 6e05342052e4f5ae88ad5ecba0ae8f2ba7236caa landed 2026-11-02.",
			"Use risk-free wording in copy reviews.",
			"Playwright playwright@1.65.1 is pinned in CI.",
			"Plain prose about uptime and board polish.",
		];
		for (const line of lines) {
			assert.equal(scanText(line, { fileLabel: "neg.md" }).length, 0, line);
		}
	});

	it("detects every category with runtime-built payloads", async () => {
		const w1 = "cry" + "pto";
		const w2 = "in" + "fra";
		const synthetic = new Set([
			createHash("sha256").update(w1).digest("hex"),
			createHash("sha256").update(`${w1} ${w2}`).digest("hex"),
		]);
		const phoneLine = "+1 (" + "555" + ") 123-4567";
		const streetLine = "Ship to " + "123" + " Main " + "St" + "reet" + " today";
		const msgLink = "https://" + "wa" + ".me/" + "12345";
		const owner = "acme";
		const repo = "widget" + "-private";
		const repoRef = `fork ${owner}/${repo} settings`;
		const cases = [
			{ line: phoneLine, category: "phone" },
			{ line: streetLine, category: "street-address" },
			{ line: `Discuss ${w1} ${w2} stacks`, category: "banned-word" },
			{ line: msgLink, category: "messaging-link" },
			{ line: "reach me at " + "a" + "@" + "b.co", category: "email" },
			{ line: repoRef, category: "private-repo-ref" },
			{ line: `ghp_${"A".repeat(24)}`, category: "token" },
			{
				line: "00000000-" + "0000-" + "4000-" + "8000-" + "000000000000",
				category: "uuid",
			},
		];
		const privateRepoRe = privateRepoRefRe(`${owner}/${repo}`);
		for (const { line, category } of cases) {
			const hits = scanText(line, {
				fileLabel: "pos.md",
				bannedHashes: synthetic,
				privateRepoRe,
			});
			const match = hits.find((h) => h.category === category);
			assert.ok(match, `missing ${category} for synthetic line`);
			assert.equal(match.line, 1);
		}
	});

	it("detects AKIA, sk-, and xox token prefixes (runtime-built)", () => {
		const akia = `AKIA${"A".repeat(16)}`;
		const sk = `sk-${"a".repeat(16)}`;
		const xox = "xox" + "b-" + "abcd" + "efgh";
		for (const line of [akia, sk, xox]) {
			const hits = scanText(line, { fileLabel: "tok.md" });
			assert.ok(
				hits.some((h) => h.category === "token"),
				line.slice(0, 8),
			);
		}
	});

	it("allowlist isolation still reports real hits on same line", () => {
		const w = "cry" + "pto";
		const synthetic = new Set([createHash("sha256").update(w).digest("hex")]);
		const line = `Peter-Gilham-CV.pdf mentions ${w} infra`;
		const hits = scanText(line, {
			fileLabel: "mix.md",
			bannedHashes: synthetic,
		});
		assert.ok(hits.some((h) => h.category === "banned-word"));
	});

	it("CLI prints file:line category only (no synthetic echo)", async () => {
		const dir = await mkdtemp(path.join(os.tmpdir(), "scan-docs-"));
		const secret = `ghp_${"Z".repeat(30)}`;
		await writeFile(path.join(dir, "probe.md"), `${secret}\n`, "utf8");
		const cli = spawnSync(
			process.execPath,
			[path.join(ROOT, "scripts/scan-docs-ai.mjs"), dir],
			{
				encoding: "utf8",
			},
		);
		assert.equal(cli.status, 1);
		assert.match(cli.stdout, /probe\.md:1 token/);
		assert.doesNotMatch(
			cli.stdout + cli.stderr,
			new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
		);
	});

	it("fail-closed: symlink, NUL file, missing root", async () => {
		const dir = await mkdtemp(path.join(os.tmpdir(), "scan-tree-"));
		const sentinel = path.join(dir, "secret.txt");
		await writeFile(sentinel, `ghp_${"Q".repeat(30)}`, "utf8");
		await symlink(sentinel, path.join(dir, "link.md"));
		const hits = await scanTree(dir);
		assert.ok(hits.some((h) => h.category === "symlink"));

		const nulDir = await mkdtemp(path.join(os.tmpdir(), "scan-nul-"));
		await writeFile(path.join(nulDir, "bad.bin"), Buffer.from([0x61, 0, 0x62]));
		const nulHits = await scanTree(nulDir);
		assert.ok(nulHits.some((h) => h.category === "unscannable"));

		const missing = spawnSync(
			process.execPath,
			[path.join(ROOT, "scripts/scan-docs-ai.mjs"), path.join(dir, "nope")],
			{ encoding: "utf8" },
		);
		assert.equal(missing.status, 2);
	});

	it("CLI refuses roots under .pagerpete (exit 2)", async () => {
		const dir = await mkdtemp(path.join(os.tmpdir(), "scan-pagerpete-"));
		const badRoot = path.join(dir, ".pagerpete", "notes");
		await mkdir(badRoot, { recursive: true });
		await writeFile(path.join(badRoot, "x.md"), "hello\n", "utf8");
		const cli = spawnSync(
			process.execPath,
			[path.join(ROOT, "scripts/scan-docs-ai.mjs"), badRoot],
			{
				encoding: "utf8",
			},
		);
		assert.equal(cli.status, 2);
	});

	it("unreadable files are reported as unscannable", async () => {
		const dir = await mkdtemp(path.join(os.tmpdir(), "scan-unread-"));
		const secret = path.join(dir, "locked.md");
		await writeFile(secret, `ghp_${"Y".repeat(30)}\n`, "utf8");
		await chmod(secret, 0o000);
		try {
			let stillReadable = false;
			try {
				await readFile(secret, "utf8");
				stillReadable = true;
			} catch {
				stillReadable = false;
			}
			if (stillReadable) {
				if (process.getuid?.() === 0 && process.env.CI !== "true") {
					return;
				}
				assert.fail("mode 000 file must be unreadable for unscannable test");
			}
			const hits = await scanTree(dir);
			assert.ok(
				hits.some((h) => h.category === "unscannable" && h.file === secret),
			);
			assert.equal(hits.filter((h) => h.category === "token").length, 0);
		} finally {
			await chmod(secret, 0o644);
		}
	});

	it("symlink target content is not read", async () => {
		const dir = await mkdtemp(path.join(os.tmpdir(), "scan-symlink-"));
		const outside = await mkdtemp(path.join(os.tmpdir(), "scan-out-"));
		const target = path.join(outside, "target.md");
		await writeFile(target, `ghp_${"X".repeat(30)}`, "utf8");
		await symlink(target, path.join(dir, "alias.md"));
		const hits = await scanTree(dir);
		assert.equal(hits.filter((h) => h.category === "token").length, 0);
		assert.ok(hits.some((h) => h.category === "symlink"));
	});

	it("formatFindings uses path:line category shape", () => {
		const formatted = formatFindings([
			{ file: "/tmp/a.md", line: 3, category: "phone" },
		]);
		assert.equal(formatted, "/tmp/a.md:3 phone");
	});
});

describe("scan-docs-ai repo tree", () => {
	it("docs/ai reviews pass default scan", async () => {
		const hits = await scanTree(path.join(ROOT, "docs/ai"));
		assert.equal(hits.length, 0, formatFindings(hits));
	});
});
