#!/usr/bin/env node
import { readFileSync } from "node:fs";
import path from "node:path";

const UUID_RE =
	/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g;

if (process.env.SCAN_HISTORY_SCANNER_CRASH === "1") {
	console.error("scan-history-scan: forced crash for tests");
	process.exit(1);
}

const _root = process.env.REPO_ROOT || process.cwd();
/** The D1 id is committed on purpose in wrangler.jsonc (not a secret); any other UUID still flags. */
let committedD1Id = "";
try {
	committedD1Id = (
		readFileSync(path.join(_root, "wrangler.jsonc"), "utf8").match(
			/"database_id"\s*:\s*"([0-9a-fA-F-]{36})"/,
		)?.[1] ?? ""
	).toLowerCase();
} catch {}
const patchPath = process.env.PATCH_FILE;
if (!patchPath) {
	console.error("scan-history-scan: PATCH_FILE required");
	process.exit(1);
}

const patch = readFileSync(patchPath, "utf8");
const lines = patch.split("\n");

const commits = [];
for (let i = 0; i < lines.length; i++) {
	const m = lines[i].match(/^commit ([0-9a-f]{40})$/);
	if (m) commits.push({ hash: m[1], line: i + 1 });
}

function commitForLine(lineNo) {
	let h = "unknown";
	for (const c of commits) {
		if (c.line <= lineNo) h = c.hash;
		else break;
	}
	return h;
}

function fileForLine(lineNo) {
	for (let i = lineNo - 1; i >= 0; i--) {
		const m = lines[i].match(/^\+\+\+ b\/(.+)$/);
		if (m) return m[1];
	}
	return "unknown";
}

const SKIP_LINE =
	/^(commit [0-9a-f]{40}|Author:|Date:|Merge:|diff --git |index [0-9a-f]|--- a\/|\+\+\+ b\/|@@ |\\ No newline|\\|\*\*\* |---$|\+{3}$)/;

const SECRET_PATTERNS = [
	{ cat: "secret-pattern", re: /AKIA[0-9A-Z]{16}/ },
	{ cat: "secret-pattern", re: /ghp_[A-Za-z0-9]{20,}/ },
	{ cat: "secret-pattern", re: /github_pat_[A-Za-z0-9_]{20,}/ },
	{ cat: "secret-pattern", re: /sk-[A-Za-z0-9]{20,}/ },
	{ cat: "secret-pattern", re: /xox[baprs]-[A-Za-z0-9-]{10,}/ },
];

function isSensitiveEnvPath(file) {
	if (file === ".dev.vars.example") return false;
	if (
		file === ".dev.vars" ||
		(file.startsWith(".dev.vars.") && file !== ".dev.vars.example")
	) {
		return true;
	}
	if (file === "wrangler.deploy.jsonc") return true;
	if (file === ".env" || file.startsWith(".env.")) return true;
	if (file.includes("/.env")) return true;
	return false;
}

const phoneRe =
	/^\+[^+].*(\+?[0-9]{1,3}[\s().-][0-9]{3}[\s().-][0-9]{3,4}[\s().-][0-9]{3,4})/;
const skipPhoneRe =
	/registry\.npmjs\.org|@cloudflare\/workerd|miniflare|workers-types/;
const postalRe =
	/^\+[^+].*\b(P\.?\s*O\.?\s*Box|Post\s*Office\s*Box|Suite\s+[0-9]+|Ste\.?\s+[0-9]+|[0-9]+\s+[A-Za-z]+\s+(Street|St\.|Road|Rd\.|Avenue|Ave\.|Boulevard|Blvd\.))\b/i;

/** Third-party dataset sample served at /ai/sample/ (formerly /training-data/sample/, still in history). */
const DATASET_SAMPLE_DIRS = [
	"public/ai/sample/",
	"public/training-data/sample/",
];
const isDatasetSample = (f) => DATASET_SAMPLE_DIRS.some((d) => f.startsWith(d));

/** Capex case-study data cites public source URLs, some with UUIDs in the path (council video IDs). */
const SOURCE_URL_DIRS = [
	"capex/",
	"content/capex/",
	"public/case-studies/",
];
const isSourceUrlData = (f) => SOURCE_URL_DIRS.some((d) => f.startsWith(d));

const hits = [];
const MAX = 20;

function pushHit(cat, lineNo, file = fileForLine(lineNo)) {
	if (hits.length >= MAX) return;
	hits.push(`${cat}\t${commitForLine(lineNo)}\t${file}`);
}

function isTestFixtureSecret(file, body) {
	return (
		file === "test-web/scan-history.test.mjs" &&
		/ghp_A[A-Z_a-z]{20,}/.test(body)
	);
}

function scanText(_cat, lineNo, text, file) {
	if (isTestFixtureSecret(file, text)) return;
	for (const { cat: c, re } of SECRET_PATTERNS) {
		if (re.test(text)) {
			pushHit(c, lineNo, file);
			return;
		}
	}
	// The public dataset sample is Kubernetes docs text, whose examples carry
	// made-up UUIDs. Secret patterns above still apply to it.
	if (isDatasetSample(file)) return;
	const scanned = isSourceUrlData(file)
		? text.replace(/https?:\/\/[^\s"']+/g, "")
		: text;
	const uuids = scanned.match(UUID_RE) ?? [];
	if (uuids.some((u) => u.toLowerCase() !== committedD1Id)) {
		pushHit("uuid-leak", lineNo, file);
	}
}

for (let i = 0; i < lines.length; i++) {
	const line = lines[i];
	const lineNo = i + 1;

	if (line.startsWith("+++ b/")) {
		const m = line.match(/^\+\+\+ b\/(.+)$/);
		if (m && isSensitiveEnvPath(m[1])) {
			pushHit("env-path", lineNo, m[1]);
		}
		continue;
	}

	if (line.startsWith("+++ b/")) continue;
	if (SKIP_LINE.test(line)) continue;

	let body = null;
	let file = "commit-message";

	if (line.startsWith("+") && !line.startsWith("+++ b/")) {
		body = line.slice(1);
		file = fileForLine(lineNo);
	} else if (line.startsWith("-") && !line.startsWith("--- a/")) {
		body = line.slice(1);
		file = fileForLine(lineNo);
	} else if (line.startsWith("    ")) {
		body = line.slice(4);
		file = "commit-message";
	} else if (line.startsWith(" ")) {
		body = line.slice(1);
		file = fileForLine(lineNo);
	} else if (line.length > 0) {
		body = line;
		file = "commit-message";
	} else {
		continue;
	}

	if (body === null) continue;

	scanText("secret-pattern", lineNo, body, file);

	let phoneLine = body;
	if (line.startsWith("+") || line.startsWith("-")) {
		phoneLine = body
			.replace(/[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9:.]+Z)?/g, "")
			.replace(/0x[0-9a-f]+/gi, "")
			.replace(/#[0-9a-f]{40}/gi, "");
	}
	if (phoneRe.test(phoneLine) && !skipPhoneRe.test(phoneLine)) {
		pushHit("phone-like", lineNo, file);
	}
	// The public dataset sample quotes Federal Register notices, which carry
	// government office addresses; those are public, not personal data. The
	// scanner's own test plants a fixture address, like its fixture token.
	if (
		!isDatasetSample(file) &&
		file !== "test-web/scan-history.test.mjs" &&
		postalRe.test(
			line.startsWith("+") || line.startsWith("-") ? line : `+${body}`,
		)
	) {
		pushHit("postal-marker", lineNo, file);
	}
}

for (const row of hits) {
	console.log(row);
}
process.exit(hits.length > 0 ? 2 : 0);
