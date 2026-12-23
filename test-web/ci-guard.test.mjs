import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOWS = path.join(ROOT, ".github/workflows");

const DEPLOY_SECRET_WORKFLOWS = new Set([
	"deploy.yml",
	"rollback.yml",
	"preview.yml",
]);
const CI_ALLOWED_HASH_SECRETS = /secrets\.BANNED_WORD_HASHES/g;

function readRepo(rel) {
	return readFileSync(path.join(ROOT, rel), "utf8");
}

function listWorkflows() {
	return readdirSync(WORKFLOWS).filter(
		(f) => f.endsWith(".yml") || f.endsWith(".yaml"),
	);
}

function secretsAllowedInWorkflow(filename) {
	return (
		DEPLOY_SECRET_WORKFLOWS.has(filename) && listWorkflows().includes(filename)
	);
}

function runBlocks(text) {
	const blocks = [];
	const re =
		/^\s+run:\s*(?:\|\s*\n([\s\S]*?)(?=\n\s{4,6}[A-Za-z#-])|\n\s+([^\n|#]+))/gm;
	let m;
	while ((m = re.exec(text)) !== null) {
		blocks.push(m[1] ?? m[2] ?? "");
	}
	return blocks;
}

function auditWorkflow(filename, text) {
	const errors = [];
	if (/pull_request_target/.test(text)) {
		errors.push(`${filename}: pull_request_target forbidden`);
	}
	if (!/^permissions:/m.test(text)) {
		errors.push(`${filename}: missing explicit permissions block`);
	}
	for (const block of runBlocks(text)) {
		if (/\$\{\{\s*github\.event/.test(block)) {
			errors.push(`${filename}: github.event in run block (use env:)`);
		}
	}
	if (!secretsAllowedInWorkflow(filename)) {
		const scrubbed = text.replace(CI_ALLOWED_HASH_SECRETS, "");
		if (/secrets\./.test(scrubbed))
			errors.push(`${filename}: secrets.* not allowed`);
		if (/CLOUDFLARE_/.test(text))
			errors.push(`${filename}: CLOUDFLARE_ not allowed`);
	}
	const usesRe = /uses:\s*([^\s#]+)/g;
	let m;
	while ((m = usesRe.exec(text))) {
		const ref = m[1];
		if (!/@[0-9a-f]{40}$/.test(ref)) {
			errors.push(`${filename}: unpinned uses ${ref}`);
		}
	}
	return errors;
}

describe("ci guardrails", () => {
	const workflow = readRepo(".github/workflows/ci.yml");
	const tourConfig = readRepo("tour/playwright.config.mjs");
	const wrangler = readRepo("wrangler.jsonc");

	it("workflow has read-only permissions and only the banned-word secret", () => {
		assert.match(workflow, /^permissions:\s*\n\s*contents: read/m);
		const otherSecrets = workflow
			.replace(CI_ALLOWED_HASH_SECRETS, "")
			.replace(/secrets\.GITHUB_TOKEN/g, "");
		assert.doesNotMatch(otherSecrets, /secrets\./);
		assert.doesNotMatch(workflow, /BANNED_TOKEN_HASHES/);
		assert.match(
			workflow,
			/BANNED_WORD_HASHES:\s*\$\{\{\s*secrets\.BANNED_WORD_HASHES\s*\}\}/,
		);
		assert.doesNotMatch(workflow, /pull_request_target/);
		assert.doesNotMatch(workflow, /deploy\.jsonc/);
		assert.doesNotMatch(workflow, /CLOUDFLARE_/);
		assert.doesNotMatch(workflow, /wrangler deploy/);
		assert.doesNotMatch(workflow, /8798/);
	});

	it("ci.yml gates job runs test-hooks and scan-history with full history", () => {
		assert.match(workflow, /fetch-depth: 0/);
		assert.match(workflow, /make test-hooks/);
		assert.match(workflow, /make scan-history/);
		assert.match(workflow, /cancel-in-progress: true/);
		assert.match(workflow, /branches: \[main\]/);
	});

	it("ci.yml runs each suite once per time zone, coverage as the UTC run", () => {
		const runs = [...workflow.matchAll(/^\s+(?:- )?run: (.*make .*)$/gm)].map(
			(m) => m[1],
		);
		assert.deepEqual(runs, [
			"make check VITEST_GATE=coverage",
			"TZ=America/Mexico_City make test test-web test-scripts",
			"make test-hooks",
			"make scan-history",
		]);
		assert.doesNotMatch(workflow, /node --test/);
		const makefile = readRepo("Makefile");
		assert.match(makefile, /^VITEST_GATE \?= test$/m);
		assert.match(
			makefile,
			/^check: lint typecheck \$\(VITEST_GATE\) test-web test-scripts schema site dist dryrun$/m,
		);
	});

	it("make help and .PHONY cover every target", () => {
		const makefile = readRepo("Makefile");
		const targets = [...makefile.matchAll(/^([a-z0-9][a-z0-9-]*):(?!=)/gm)].map(
			(m) => m[1],
		);
		const phony = makefile.match(/^\.PHONY: (.*)$/m)?.[1].split(/\s+/) ?? [];
		const help = new Set(
			[...makefile.matchAll(/^\t@echo " {2}make ([a-z0-9-]+)/gm)].map(
				(m) => m[1],
			),
		);
		assert.deepEqual([...phony].sort(), [...targets].sort());
		assert.deepEqual(
			targets.filter((t) => t !== "help" && !help.has(t)),
			[],
		);
	});

	it("tour config avoids deploy and secrets; keeps Telegram off", () => {
		assert.doesNotMatch(tourConfig, /wrangler deploy/);
		assert.doesNotMatch(tourConfig, /CLOUDFLARE_/);
		assert.doesNotMatch(tourConfig, /deploy\.jsonc/);
		assert.match(
			tourConfig,
			/--var TELEGRAM_BOT_TOKEN: --var TELEGRAM_CHAT_ID:/,
		);
		assert.match(tourConfig, /x-pp-tour/);
	});

	it("wrangler.jsonc carries the real D1 id (committed on purpose; not a secret)", () => {
		assert.match(
			wrangler,
			/"database_id":\s*"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"/i,
		);
		assert.doesNotMatch(wrangler, /FILL AT DEPLOY/);
	});

	it("pre-commit hook still runs the banned-word scan", () => {
		assert.match(
			readRepo("scripts/githook-lib.sh"),
			/githook-banned-hash-scan\.mjs/,
		);
		assert.match(
			readRepo("scripts/githook-banned-hash-scan.mjs"),
			/loadBannedHashes\("word"\)/,
		);
	});

	it("every workflow file passes guard audit", () => {
		for (const file of listWorkflows()) {
			const text = readFileSync(path.join(WORKFLOWS, file), "utf8");
			const errors = auditWorkflow(file, text);
			assert.deepEqual(errors, [], errors.join("; "));
		}
	});

	it("live-checks workflow schedule and permissions", () => {
		const live = readRepo(".github/workflows/live-checks.yml");
		assert.match(live, /cron: "11 13 \* \* 1"/);
		assert.match(live, /cancel-in-progress: true/);
		assert.match(live, /workflow_dispatch:/);
		assert.match(live, /^permissions:\s*\n\s*contents: read/m);
		assert.match(live, /issues: write/);
		assert.doesNotMatch(live, /secrets\./);
		assert.match(live, /live-check-failed/);
		assert.match(live, /gh label create live-check-failed/);
		assert.match(live, /GITHUB_STEP_SUMMARY/);
		assert.match(live, /live-posture-reports/);
	});

	it("dependency-updates lands minor patch on main and flags failures", () => {
		const wf = readRepo(".github/workflows/dependency-updates.yml");
		assert.match(wf, /cron: "23 14 \* \* 1"/);
		assert.match(wf, /workflow_dispatch:/);
		assert.match(wf, /cancel-in-progress: true/);
		assert.match(wf, /^permissions:\s*\{\}/m);
		assert.match(wf, /contents: write/);
		assert.match(wf, /issues: write/);
		assert.match(wf, /dependabot-automerge-failed/);
		assert.match(wf, /gh label create dependabot-automerge-failed/);
		assert.match(wf, /gh issue create/);
		assert.match(wf, /gh issue close/);
		assert.match(wf, /npm-minor-patch/);
		assert.match(wf, /github-actions/);
		assert.match(wf, /scripts\/dependency-updates\.mjs/);
		// Bumps, then format, then check, so a formatter upgrade cannot block them.
		assert.match(
			wf,
			/dependency-updates\.mjs[\s\S]*make format && make check\n\s+echo "exit=\$\?"/,
		);
		assert.match(wf, /deps: weekly minor and patch updates/);
		assert.doesNotMatch(wf, /secrets\./);
		assert.doesNotMatch(wf, /pull-requests:/);
		assert.doesNotMatch(wf, /gh pr merge/);
		assert.doesNotMatch(wf, /pull_request_target/);
		const script = readRepo("scripts/dependency-updates.mjs");
		assert.match(script, /@playwright\/test/);
		assert.match(script, /playwright-core/);
	});

	it("codeql and scorecard workflows exist", () => {
		const names = listWorkflows();
		assert.ok(
			names.includes("codeql.yml"),
			"missing .github/workflows/codeql.yml",
		);
		assert.ok(
			names.includes("scorecard.yml"),
			"missing .github/workflows/scorecard.yml",
		);
	});

	it("deploy.yml ships only after green CI push to main", () => {
		const deploy = readRepo(".github/workflows/deploy.yml");
		assert.match(deploy, /workflow_run:/);
		assert.match(deploy, /workflows:\s*\[CI\]/);
		assert.match(deploy, /branches:\s*\[main\]/);
		assert.match(deploy, /workflow_dispatch:/);
		assert.match(deploy, /environment:\s*production/);
		assert.match(deploy, /npx wrangler deploy/);
		assert.match(deploy, /scripts\/ci-deploy-paths\.mjs/);
		assert.match(deploy, /CLOUDFLARE_API_TOKEN/);
		assert.match(deploy, /CLOUDFLARE_ACCOUNT_ID/);
		assert.match(deploy, /cancel-in-progress:\s*false/);
		assert.doesNotMatch(deploy, /pull_request_target/);
		assert.deepEqual(auditWorkflow("deploy.yml", deploy), []);
	});

	it("ci.yml is push-to-main (+ dispatch), skips docs-only paths, runs tour gate", () => {
		const wf = readRepo(".github/workflows/ci.yml");
		assert.match(wf, /paths-ignore:\s*\["docs\/\*\*\/\*\.md"\]/);
		assert.doesNotMatch(wf, /^\s*pull_request:/m);
		assert.match(wf, /make tour-gate/);
		// Heavy runs (iPhone, macOS line breaks) live in `make slow`, not CI.
		assert.doesNotMatch(wf, /tour-gate-full|runs-on: macos/);
	});

	it("package.json pins devDependencies and lists MIT metadata", () => {
		const pkg = JSON.parse(readRepo("package.json"));
		assert.equal(pkg.license, "MIT");
		assert.match(pkg.repository?.url || "", /petedevop\/pagerpete/);
		for (const [, ver] of Object.entries(pkg.devDependencies || {})) {
			assert.doesNotMatch(
				String(ver),
				/^\^/,
				"devDependencies must be exact pins",
			);
		}
	});

	it("auditWorkflow flags unpinned uses and secrets in ci-like workflows", () => {
		const bad = [
			"name: bad",
			"on: push",
			"permissions:",
			"  contents: read",
			"jobs:",
			"  x:",
			"    runs-on: ubuntu-latest",
			"    steps:",
			"      - uses: actions/checkout@v4",
			"      - run: echo secrets.GITHUB_TOKEN",
		].join("\n");
		const errors = auditWorkflow("ci.yml", bad);
		assert.ok(errors.some((e) => e.includes("unpinned")));
		assert.ok(errors.some((e) => e.includes("secrets")));
	});
});
