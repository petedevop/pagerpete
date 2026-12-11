import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

function localBannedFilePath() {
	const override = process.env.BANNED_HASHES_LOCAL_FILE;
	if (override === "") return null;
	if (override?.trim()) return path.resolve(override.trim());
	return path.join(ROOT, ".local/banned-hashes.json");
}

/** @typedef {"word"} BannedHashKind */

const ENV_BY_KIND = {
	word: "BANNED_WORD_HASHES",
};

const FILE_KEY_BY_KIND = {
	word: "wordHashes",
};

const HEX64 = /^[a-f0-9]{64}$/;

/**
 * @param {string} raw
 * @returns {Set<string>}
 */
function parseCommaHexList(raw) {
	/** @type {Set<string>} */
	const out = new Set();
	for (const part of raw.split(",")) {
		const h = part.trim().toLowerCase();
		if (HEX64.test(h)) out.add(h);
	}
	return out;
}

/**
 * @param {unknown} list
 * @returns {Set<string>}
 */
function normalizeHashList(list) {
	/** @type {Set<string>} */
	const out = new Set();
	if (!Array.isArray(list)) return out;
	for (const item of list) {
		if (typeof item !== "string") continue;
		const h = item.trim().toLowerCase();
		if (HEX64.test(h)) out.add(h);
	}
	return out;
}

/**
 * @param {BannedHashKind} kind
 * @param {{ useLocalFile?: boolean }} [opts]
 * @returns {{ hashes: Set<string>, skipped: boolean }}
 */
export function loadBannedHashes(kind, opts = {}) {
	const useLocalFile = opts.useLocalFile !== false;
	const envKey = ENV_BY_KIND[kind];
	const fromEnv = process.env[envKey]?.trim();
	if (fromEnv) {
		const hashes = parseCommaHexList(fromEnv);
		if (hashes.size > 0) return { hashes, skipped: false };
	}

	if (!useLocalFile) {
		return { hashes: new Set(), skipped: true };
	}

	const localFile = localBannedFilePath();
	if (localFile && existsSync(localFile)) {
		try {
			const data = JSON.parse(readFileSync(localFile, "utf8"));
			const fileKey = FILE_KEY_BY_KIND[kind];
			const hashes = normalizeHashList(data?.[fileKey]);
			if (hashes.size > 0) return { hashes, skipped: false };
		} catch {
			// fall through
		}
	}

	return { hashes: new Set(), skipped: true };
}

/** One-line skip notice (GitHub Actions + local). */
export function noticeBannedSkipped(label) {
	const localFile = localBannedFilePath();
	const localHint = localFile
		? path.relative(ROOT, localFile)
		: ".local/banned-hashes.json";
	console.error(
		`::notice:: ${label} skipped (set ${ENV_BY_KIND.word} or ${localHint})`,
	);
}

/**
 * @returns {string | null}
 */
export function loadPrivateRepoSlug() {
	const fromEnv = process.env.PRIVATE_REPO_SLUG?.trim();
	if (fromEnv?.includes("/")) return fromEnv;

	const localFile = localBannedFilePath();
	if (localFile && existsSync(localFile)) {
		try {
			const data = JSON.parse(readFileSync(localFile, "utf8"));
			const slug = data?.privateRepoSlug;
			if (typeof slug === "string" && slug.includes("/")) return slug.trim();
		} catch {
			// fall through
		}
	}
	return null;
}

/**
 * @param {string} slug `owner/repo`
 * @returns {RegExp | null}
 */
export function privateRepoRefRe(slug) {
	if (!slug?.includes("/")) return null;
	const parts = slug.split("/");
	if (parts.length !== 2) return null;
	const [owner, repo] = parts.map((p) =>
		p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
	);
	return new RegExp(`(?<![A-Za-z0-9])${owner}\\/${repo}(?!\\.com\\b)`, "gi");
}
