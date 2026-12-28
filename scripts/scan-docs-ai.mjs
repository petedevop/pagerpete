#!/usr/bin/env node
/**
 * Sensitive-content guard for docs/ai, AGENTS.md and CLAUDE.md (hashed banned words; no match echo).
 */
import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PHONE_RE } from "./checks/common.mjs";
import {
	loadBannedHashes,
	loadPrivateRepoSlug,
	noticeBannedSkipped,
	privateRepoRefRe,
} from "./lib/banned-hashes.mjs";
import { textMatchesMessagingBan } from "./lib/banned-word-scan.mjs";

const DEFAULT_ROOT = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);

/** @returns {{ hashes: Set<string>, skipped: boolean }} */
export function getBannedWordHashes() {
	return loadBannedHashes("word");
}

const POSTAL_RE =
	/\b(P\.?\s*O\.?\s*Box|Post\s*Office\s*Box|Suite\s+[0-9]+|Ste\.?\s+[0-9]+|[0-9]+\s+[A-Za-z]+\s+(Street|St\.|Road|Rd\.|Avenue|Ave\.|Boulevard|Blvd\.))\b/i;

const EMAIL_RE =
	/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]*[A-Za-z][A-Za-z0-9.-]*\.[A-Za-z]{2,}\b/gi;

const TOKEN_RES = [
	{ re: /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16,}/g, minBody: 16 },
	{ re: /(?<![A-Za-z0-9])ghp_[A-Za-z0-9]{4,}/g, minBody: 4 },
	{ re: /(?<![A-Za-z0-9])github_pat_[A-Za-z0-9_]{4,}/g, minBody: 4 },
	{ re: /(?<![A-Za-z0-9])sk-[A-Za-z0-9]{16,}/g, minBody: 16 },
	{ re: /(?<![A-Za-z0-9])xox[baprs]-[A-Za-z0-9-]{4,}/g, minBody: 4 },
];

const UUID_RE =
	/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

const CV_FILENAME = "Peter-Gilham-CV.pdf";
const ISO_DATE_RE = /\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?/g;

/**
 * @param {string} line
 */
export function scrubLineForMatching(line) {
	let s = line.split(CV_FILENAME).join("");
	s = s.replace(ISO_DATE_RE, "");
	return s;
}

/**
 * @param {string} text
 * @param {{ bannedHashes?: Set<string>, fileLabel?: string }} [opts]
 * @returns {{ file: string, line: number, category: string }[]}
 */
export function scanText(text, opts = {}) {
	const banned =
		opts.bannedHashes ??
		(opts.bannedSkipped ? new Set() : getBannedWordHashes().hashes);
	const fileLabel = opts.fileLabel ?? "-";
	/** @type {{ file: string, line: number, category: string }[]} */
	const hits = [];
	const lines = text.split("\n");
	for (let i = 0; i < lines.length; i++) {
		const lineNo = i + 1;
		const raw = lines[i];
		const line = scrubLineForMatching(raw);
		scanLineContent(line, fileLabel, lineNo, banned, hits, opts.privateRepoRe);
	}
	return hits;
}

/** @param {string} token */
export function tokenBodyLength(token) {
	if (token.startsWith("AKIA")) return token.length - 4;
	if (token.startsWith("sk-")) return token.length - 3;
	const xox = token.match(/^xox[baprs]-/);
	if (xox) return token.length - xox[0].length;
	const us = token.indexOf("_");
	if (us >= 0) return token.length - us - 1;
	return token.length;
}

/**
 * @param {string} line
 * @param {string} fileLabel
 * @param {number} lineNo
 * @param {Set<string>} banned
 * @param {{ file: string, line: number, category: string }[]} hits
 * @param {RegExp | null | undefined} privateRepoRe
 */
function scanLineContent(line, fileLabel, lineNo, banned, hits, privateRepoRe) {
	const push = (category) => {
		hits.push({ file: fileLabel, line: lineNo, category });
	};

	PHONE_RE.lastIndex = 0;
	if (PHONE_RE.test(line)) push("phone");

	if (POSTAL_RE.test(line)) push("street-address");

	const lower = line.toLowerCase();
	const tokens = lower.match(/[a-z]+/g) ?? [];
	for (let t = 0; t < tokens.length; t++) {
		const w = tokens[t];
		if (w.length >= 3) {
			const h = createHash("sha256").update(w).digest("hex");
			if (banned.has(h)) push("banned-word");
		}
		if (t + 1 < tokens.length) {
			const pair = `${tokens[t]} ${tokens[t + 1]}`;
			const h2 = createHash("sha256").update(pair).digest("hex");
			if (banned.has(h2)) push("banned-word");
		}
	}

	if (textMatchesMessagingBan(line, banned)) push("messaging-link");

	EMAIL_RE.lastIndex = 0;
	let em;
	while ((em = EMAIL_RE.exec(line))) {
		if (em[0].toLowerCase() === "pete@pagerpete.com") continue;
		push("email");
	}

	if (privateRepoRe) {
		privateRepoRe.lastIndex = 0;
		if (privateRepoRe.test(line)) push("private-repo-ref");
	}

	for (const { re, minBody } of TOKEN_RES) {
		re.lastIndex = 0;
		let m;
		while ((m = re.exec(line))) {
			if (tokenBodyLength(m[0]) >= minBody) push("token");
		}
	}

	UUID_RE.lastIndex = 0;
	if (UUID_RE.test(line)) push("uuid");
}

/**
 * @param {string} name
 * @param {string} dirPrefix
 * @param {Set<string>} banned
 * @param {{ file: string, line: number, category: string }[]} hits
 */
function scanBasename(name, dirPrefix, banned, hits, privateRepoRe) {
	const fake = scrubLineForMatching(name.toLowerCase());
	const localHits = [];
	scanLineContent(
		fake,
		`${dirPrefix}/<redacted>`,
		0,
		banned,
		localHits,
		privateRepoRe,
	);
	for (const h of localHits) {
		hits.push({ file: h.file, line: 0, category: h.category });
	}
}

/**
 * @param {string} root
 * @param {{ bannedHashes?: Set<string> }} [opts]
 */
export async function scanTree(root, opts = {}) {
	const loaded = opts.bannedHashes
		? { hashes: opts.bannedHashes, skipped: false }
		: getBannedWordHashes();
	const banned = loaded.hashes;
	const privateRepoRe =
		opts.privateRepoRe ??
		(opts.privateRepoSlug === null
			? null
			: privateRepoRefRe(loadPrivateRepoSlug()));
	const absRoot = path.resolve(root);
	if (absRoot.split(path.sep).includes(".pagerpete")) {
		throw new Error("forbidden .pagerpete segment");
	}
	/** @type {{ file: string, line: number, category: string }[]} */
	const hits = [];

	async function walk(dir) {
		if (dir.split(path.sep).includes(".pagerpete")) {
			throw new Error("forbidden .pagerpete segment");
		}
		for (const ent of await readdir(dir, { withFileTypes: true })) {
			if (ent.name === ".pagerpete") continue;
			const full = path.join(dir, ent.name);
			if (full.split(path.sep).includes(".pagerpete")) continue;
			const rel = path.relative(absRoot, full) || ent.name;
			const label = path.join(absRoot, rel);
			if (ent.isSymbolicLink()) {
				hits.push({ file: label, line: 0, category: "symlink" });
				continue;
			}
			if (ent.isDirectory()) {
				if (rel === "plans") continue;
				scanBasename(
					ent.name,
					path.dirname(label),
					banned,
					hits,
					privateRepoRe,
				);
				await walk(full);
				continue;
			}
			scanBasename(ent.name, path.dirname(label), banned, hits, privateRepoRe);
			let buf;
			try {
				buf = await readFile(full);
			} catch {
				hits.push({ file: label, line: 0, category: "unscannable" });
				continue;
			}
			if (buf.includes(0)) {
				hits.push({ file: label, line: 0, category: "unscannable" });
				continue;
			}
			const text = buf.toString("utf8");
			for (const h of scanText(text, {
				bannedHashes: banned,
				bannedSkipped: loaded.skipped,
				privateRepoRe,
				fileLabel: label,
			})) {
				hits.push(h);
			}
		}
	}

	await walk(absRoot);
	return hits;
}

/**
 * Root agent instructions are public too, so they get the same scan.
 * @param {string} [root]
 * @param {{ bannedHashes?: Set<string> }} [opts]
 */
export async function scanAgentFiles(root = DEFAULT_ROOT, opts = {}) {
	const hits = [];
	for (const name of ["AGENTS.md", "CLAUDE.md"]) {
		const file = path.join(root, name);
		let text;
		try {
			text = await readFile(file, "utf8");
		} catch (e) {
			if (e?.code === "ENOENT") continue;
			throw e;
		}
		hits.push(
			...scanText(text, {
				bannedHashes: opts.bannedHashes,
				privateRepoRe: privateRepoRefRe(loadPrivateRepoSlug()),
				fileLabel: file,
			}),
		);
	}
	return hits;
}

/**
 * @param {{ file: string, line: number, category: string }[]} hits
 */
export function formatFindings(hits) {
	return hits.map((h) => `${h.file}:${h.line} ${h.category}`).join("\n");
}

async function main() {
	const rootArg = process.argv[2] ?? path.join(DEFAULT_ROOT, "docs/ai");
	let abs;
	try {
		abs = path.resolve(rootArg);
		const st = await lstat(abs);
		if (!st.isDirectory()) {
			console.error("scan-docs-ai: not a directory");
			process.exit(2);
		}
	} catch {
		console.error("scan-docs-ai: missing root");
		process.exit(2);
	}
	const wordLoad = getBannedWordHashes();
	if (wordLoad.skipped) {
		noticeBannedSkipped("banned-word");
	}
	let hits;
	try {
		hits = await scanTree(abs);
		if (!process.argv[2]) hits.push(...(await scanAgentFiles()));
	} catch (e) {
		console.error(String(e?.message ?? e));
		process.exit(2);
	}
	if (hits.length) {
		console.log(formatFindings(hits));
		process.exit(1);
	}
}

const isMain =
	path.resolve(process.argv[1] ?? "") ===
	path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
	main();
}
