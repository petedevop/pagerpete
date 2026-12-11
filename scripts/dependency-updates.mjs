#!/usr/bin/env node
/**
 * Weekly minor/patch dependency bumps for pagerpete (no PRs).
 * - Direct devDependencies: latest minor/patch only (never major); Playwright npm packages skipped.
 * - Transitive lockfile packages: minor/patch with Playwright packages skipped.
 * - GitHub Actions uses: SHA pins, minor/patch within same major; version comment updated.
 *   DEPS_SKIP_ACTIONS=1 skips this (CI: GITHUB_TOKEN may not push workflow edits;
 *   Dependabot opens those as PRs instead).
 * - Skips versions published less than 3 days ago (matches .github/dependabot.yml cooldown).
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOWS_DIR = join(ROOT, ".github/workflows");
const COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;
const PLAYWRIGHT_RE = /^(playwright|@playwright\/test|playwright-core)$/i;
const USES_RE =
	/uses:\s*([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)@([0-9a-f]{40})\s*(?:#\s*(v[^\s]+))?/g;

function log(msg) {
	console.log(`dependency-updates: ${msg}`);
}

function run(cmd, args, opts = {}) {
	return execFileSync(cmd, args, {
		cwd: ROOT,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		...opts,
	});
}

function runInherit(cmd, args) {
	execFileSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
}

function parseSemver(v) {
	const m = String(v)
		.replace(/^v/i, "")
		.match(/^(\d+)\.(\d+)\.(\d+)/);
	if (!m) return null;
	return { major: +m[1], minor: +m[2], patch: +m[3] };
}

function semverGt(a, b) {
	if (a.major !== b.major) return a.major > b.major;
	if (a.minor !== b.minor) return a.minor > b.minor;
	return a.patch > b.patch;
}

function isMinorOrPatchBump(fromVer, toVer) {
	const from = parseSemver(fromVer);
	const to = parseSemver(toVer);
	if (!from || !to) return false;
	if (from.major !== to.major) return false;
	return semverGt(to, from);
}

function skipPlaywright(name) {
	return PLAYWRIGHT_RE.test(name);
}

async function npmPublishAgeMs(pkg, version) {
	try {
		const out = run("npm", ["view", `${pkg}@${version}`, "time", "--json"]);
		const data = JSON.parse(out);
		const t =
			typeof data === "string"
				? data
				: (data[version] ?? data.published ?? Object.values(data).pop());
		if (!t) return Number.POSITIVE_INFINITY;
		return Date.now() - Date.parse(t);
	} catch {
		return Number.POSITIVE_INFINITY;
	}
}

async function passesCooldown(pkg, version) {
	const age = await npmPublishAgeMs(pkg, version);
	if (age < COOLDOWN_MS) {
		log(
			`skip ${pkg}@${version} (published ${Math.round(age / 86400000)}d ago)`,
		);
		return false;
	}
	return true;
}

function loadPackageJson() {
	return JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
}

function savePackageJson(pkg) {
	writeFileSync(
		join(ROOT, "package.json"),
		`${JSON.stringify(pkg, null, "\t")}\n`,
	);
}

async function updateDirectDevDependencies() {
	const pkg = loadPackageJson();
	const deps = pkg.devDependencies ?? {};
	let ncuJson;
	try {
		ncuJson = run("npx", [
			"--yes",
			"npm-check-updates",
			"--target",
			"minor",
			"--reject",
			"playwright,@playwright/test",
			"--jsonUpgraded",
		]);
	} catch (e) {
		const err = e instanceof Error ? e : new Error(String(e));
		if (err.stdout) ncuJson = err.stdout;
		else throw err;
	}
	const upgrades = JSON.parse(ncuJson || "{}");
	let changed = 0;
	for (const [name, newRange] of Object.entries(upgrades)) {
		if (skipPlaywright(name)) continue;
		const newVer = String(newRange).replace(/^[\^~>=<]+/, "");
		if (!(await passesCooldown(name, newVer))) continue;
		const cur = deps[name];
		if (!cur) continue;
		if (!isMinorOrPatchBump(cur, newVer)) {
			log(`skip ${name} ${cur} -> ${newVer} (not minor/patch)`);
			continue;
		}
		log(`package.json ${name}: ${cur} -> ${newVer}`);
		deps[name] = newVer;
		changed++;
	}
	if (changed > 0) savePackageJson(pkg);
	return changed > 0;
}

async function updateTransitiveLockfile() {
	let outdatedRaw;
	try {
		outdatedRaw = run("npm", ["outdated", "--json"]);
	} catch (e) {
		const err = e instanceof Error ? e : new Error(String(e));
		outdatedRaw = err.stdout ?? "{}";
	}
	let outdated;
	try {
		outdated = JSON.parse(outdatedRaw || "{}");
	} catch {
		return false;
	}
	let changed = false;
	for (const [name, info] of Object.entries(outdated)) {
		if (!info || typeof info !== "object") continue;
		if (skipPlaywright(name)) continue;
		const current = info.current ?? info.wanted;
		const latest = info.latest;
		if (!current || !latest || current === latest) continue;
		if (!isMinorOrPatchBump(current, latest)) continue;
		if (!(await passesCooldown(name, latest))) continue;
		log(`npm update ${name} (${current} -> ${latest})`);
		try {
			runInherit("npm", ["update", name]);
			changed = true;
		} catch {
			log(`warn: npm update ${name} failed`);
		}
	}
	return changed;
}

async function applyCompatibleAuditFixes() {
	// Compatible security fixes in the lockfile (e.g. transitive terser).
	// Do not use --force: that can jump majors.
	let before = "";
	try {
		before = run("git", ["diff", "--", "package-lock.json", "package.json"]);
	} catch {
		before = "";
	}
	try {
		runInherit("npm", ["audit", "fix"]);
	} catch {
		log("warn: npm audit fix reported remaining vulnerabilities");
	}
	let after = "";
	try {
		after = run("git", ["diff", "--", "package-lock.json", "package.json"]);
	} catch {
		after = "";
	}
	return before !== after;
}

function githubHeaders() {
	const h = {
		Accept: "application/vnd.github+json",
		"User-Agent": "pagerpete-dependency-updates",
		"X-GitHub-Api-Version": "2022-11-28",
	};
	let token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
	if (!token) {
		try {
			token = run("gh", ["auth", "token"]).trim();
		} catch {
			token = "";
		}
	}
	if (token) h.Authorization = `Bearer ${token}`;
	return h;
}

async function githubJson(url) {
	const res = await fetch(url, { headers: githubHeaders() });
	if (!res.ok) throw new Error(`GitHub API ${res.status} ${url}`);
	return res.json();
}

async function releasePublishedMs(owner, repo, tag) {
	try {
		const release = await githubJson(
			`https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`,
		);
		const t = release.published_at;
		if (t) return Date.now() - Date.parse(t);
	} catch {
		/* tag may not be a GitHub Release */
	}
	try {
		const commit = await githubJson(
			`https://api.github.com/repos/${owner}/${repo}/commits/${encodeURIComponent(tag)}`,
		);
		const t = commit.commit?.committer?.date ?? commit.commit?.author?.date;
		if (t) return Date.now() - Date.parse(t);
	} catch {
		/* ignore */
	}
	return Number.POSITIVE_INFINITY;
}

async function resolveTagSha(owner, repo, tag) {
	const data = await githubJson(
		`https://api.github.com/repos/${owner}/${repo}/commits/${encodeURIComponent(tag)}`,
	);
	return data.sha;
}

async function listVersionTags(owner, repo) {
	const tags = [];
	for (let page = 1; page <= 10; page++) {
		const batch = await githubJson(
			`https://api.github.com/repos/${owner}/${repo}/tags?per_page=100&page=${page}`,
		);
		if (!Array.isArray(batch) || batch.length === 0) break;
		for (const t of batch) {
			const m = t.name.match(/^v?(\d+\.\d+\.\d+)$/);
			if (m) tags.push({ name: t.name, version: m[1] });
		}
		if (batch.length < 100) break;
	}
	return tags;
}

function normalizeActionVersion(commentVer) {
	if (!commentVer) return null;
	const cleaned = commentVer.replace(/^v/i, "");
	if (/^\d+$/.test(cleaned)) return `${cleaned}.0.0`;
	const m = cleaned.match(/^(\d+)\.(\d+)\.(\d+)/);
	if (m) return `${m[1]}.${m[2]}.${m[3]}`;
	const m2 = cleaned.match(/^(\d+)\.(\d+)$/);
	if (m2) return `${m2[1]}.${m2[2]}.0`;
	return null;
}

async function latestMinorPatchTag(owner, repo, currentComment) {
	const currentNorm = normalizeActionVersion(currentComment);
	if (!currentNorm) return null;
	const cur = parseSemver(currentNorm);
	if (!cur) return null;
	const tags = await listVersionTags(owner, repo);
	let best = null;
	for (const t of tags) {
		const parsed = parseSemver(t.version);
		if (!parsed || parsed.major !== cur.major) continue;
		if (!semverGt(parsed, cur)) continue;
		if (!best || semverGt(parsed, parseSemver(best.version))) best = t;
	}
	if (!best || best.version === currentNorm) return null;
	const tagName = best.name.startsWith("v") ? best.name : `v${best.version}`;
	return { tag: tagName, version: best.version };
}

async function updateGithubActions() {
	const files = readdirSync(WORKFLOWS_DIR).filter((f) => f.endsWith(".yml"));
	let any = false;
	for (const file of files) {
		const path = join(WORKFLOWS_DIR, file);
		let text = readFileSync(path, "utf8");
		let fileChanged = false;
		const replacements = [];
		let m;
		USES_RE.lastIndex = 0;
		while ((m = USES_RE.exec(text)) !== null) {
			const [full, slug, sha, commentVer] = m;
			const [owner, repo] = slug.split("/");
			let next;
			try {
				next = await latestMinorPatchTag(owner, repo, commentVer ?? "");
			} catch (err) {
				log(
					`warn: could not list tags for ${owner}/${repo}: ${err instanceof Error ? err.message : err}`,
				);
				continue;
			}
			if (!next) continue;
			const age = await releasePublishedMs(owner, repo, next.tag);
			if (age < COOLDOWN_MS) {
				log(
					`skip ${slug} ${next.tag} (released ${Math.round(age / 86400000)}d ago)`,
				);
				continue;
			}
			const newSha = await resolveTagSha(owner, repo, next.tag);
			const major = parseSemver(next.version)?.major;
			const newComment =
				commentVer && /^v\d+$/i.test(commentVer.trim()) && major
					? `v${major}`
					: `v${next.version}`;
			const newUses = `uses: ${slug}@${newSha} # ${newComment}`;
			if (full !== newUses) {
				replacements.push({ from: full, to: newUses });
				log(
					`${file} ${slug}: ${commentVer ?? sha.slice(0, 7)} -> ${newComment}`,
				);
			}
		}
		for (const { from, to } of replacements) {
			if (text.includes(from)) {
				text = text.replace(from, to);
				fileChanged = true;
			}
		}
		if (fileChanged) {
			writeFileSync(path, text);
			any = true;
		}
	}
	return any;
}

async function main() {
	let changed = false;
	if (await updateDirectDevDependencies()) {
		runInherit("npm", ["install"]);
		changed = true;
	}
	if (await updateTransitiveLockfile()) changed = true;
	if (await applyCompatibleAuditFixes()) changed = true;
	if (process.env.DEPS_SKIP_ACTIONS === "1")
		log("skip GitHub Actions pins (DEPS_SKIP_ACTIONS=1)");
	else if (await updateGithubActions()) changed = true;
	if (!changed) log("no updates available");
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
