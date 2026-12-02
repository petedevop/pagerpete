import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	loadBannedHashes,
	loadPrivateRepoSlug,
	privateRepoRefRe,
} from "../scripts/lib/banned-hashes.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const GUARD_FILES = [
	"scripts/checks/common.mjs",
	"scripts/scan-docs-ai.mjs",
	"scripts/githook-banned-hash-scan.mjs",
	"scripts/lib/banned-word-scan.mjs",
	"scripts/githook-lib.sh",
];

const HEX_LITERAL = /"[a-f0-9]{64}"/;

describe("banned-hashes loader", () => {
	it("reports skipped when env and local file are absent", () => {
		const saved = {
			BANNED_WORD_HASHES: process.env.BANNED_WORD_HASHES,
			BANNED_HASHES_LOCAL_FILE: process.env.BANNED_HASHES_LOCAL_FILE,
		};
		delete process.env.BANNED_WORD_HASHES;
		process.env.BANNED_HASHES_LOCAL_FILE = "";
		try {
			const word = loadBannedHashes("word");
			assert.equal(word.skipped, true);
			assert.equal(word.hashes.size, 0);
		} finally {
			for (const [k, v] of Object.entries(saved)) {
				if (v === undefined) delete process.env[k];
				else process.env[k] = v;
			}
		}
	});

	it("skips local file when useLocalFile is false", () => {
		const saved = {
			BANNED_WORD_HASHES: process.env.BANNED_WORD_HASHES,
			BANNED_HASHES_LOCAL_FILE: process.env.BANNED_HASHES_LOCAL_FILE,
		};
		delete process.env.BANNED_WORD_HASHES;
		delete process.env.BANNED_HASHES_LOCAL_FILE;
		try {
			const { skipped, hashes } = loadBannedHashes("word", {
				useLocalFile: false,
			});
			assert.equal(skipped, true);
			assert.equal(hashes.size, 0);
		} finally {
			for (const [k, v] of Object.entries(saved)) {
				if (v === undefined) delete process.env[k];
				else process.env[k] = v;
			}
		}
	});

	it("loads hashes from env for checks", () => {
		const w = "zz" + "q" + "test" + "word";
		const hex = createHash("sha256").update(w).digest("hex");
		const saved = process.env.BANNED_WORD_HASHES;
		process.env.BANNED_WORD_HASHES = hex;
		try {
			const { hashes, skipped } = loadBannedHashes("word");
			assert.equal(skipped, false);
			assert.ok(hashes.has(hex));
		} finally {
			if (saved === undefined) delete process.env.BANNED_WORD_HASHES;
			else process.env.BANNED_WORD_HASHES = saved;
		}
	});

	it("loadPrivateRepoSlug reads PRIVATE_REPO_SLUG", () => {
		const saved = process.env.PRIVATE_REPO_SLUG;
		process.env.PRIVATE_REPO_SLUG = "acme" + "/" + "widget-private";
		try {
			assert.equal(loadPrivateRepoSlug(), "acme/widget-private");
		} finally {
			if (saved === undefined) delete process.env.PRIVATE_REPO_SLUG;
			else process.env.PRIVATE_REPO_SLUG = saved;
		}
	});

	it("privateRepoRefRe matches slug but not slug.com", () => {
		const owner = "acme";
		const repo = "widget-private";
		const slug = `${owner}/${repo}`;
		const re = privateRepoRefRe(slug);
		assert.ok(re);
		assert.ok(re.test(`fork ${slug} settings`));
		assert.equal(
			re.test(`public mirror at ${slug}.com/docs`),
			false,
			"must not match slug.com",
		);
	});

	it("guard scripts contain no committed 64-hex literals", () => {
		for (const rel of GUARD_FILES) {
			const text = readFileSync(path.join(ROOT, rel), "utf8");
			assert.doesNotMatch(text, HEX_LITERAL, rel);
		}
		const hookDir = path.join(ROOT, ".githooks");
		for (const name of readdirSync(hookDir)) {
			const text = readFileSync(path.join(hookDir, name), "utf8");
			assert.doesNotMatch(text, HEX_LITERAL, `.githooks/${name}`);
		}
	});
});
