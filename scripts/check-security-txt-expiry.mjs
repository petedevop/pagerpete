#!/usr/bin/env node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const file =
	process.argv[2] || path.join(root, "public", ".well-known", "security.txt");

const text = readFileSync(file, "utf8");
const m = text.match(/^Expires:\s*(.+)$/m);
if (!m) {
	console.error("check-security-txt-expiry: no Expires field in security.txt");
	process.exit(1);
}

const expiresRaw = m[1].trim();
const expiresMs = Date.parse(expiresRaw);
if (!Number.isFinite(expiresMs)) {
	console.error("check-security-txt-expiry: could not parse Expires value");
	process.exit(1);
}

const nowMs = Date.now();
const expiresEpoch = Math.floor(expiresMs / 1000);
const nowEpoch = Math.floor(nowMs / 1000);

if (nowEpoch >= expiresEpoch) {
	console.error("check-security-txt-expiry: Expires date is in the past");
	process.exit(1);
}

const secondsLeft = expiresEpoch - nowEpoch;
const daysLeft = Math.floor(secondsLeft / 86400);

if (daysLeft < 60) {
	console.log(
		`::warning file=public/.well-known/security.txt,title=security.txt Expires soon::Expires in ${daysLeft} day(s) — renew before ${expiresRaw}`,
	);
}

console.log(`check-security-txt-expiry: ok (${daysLeft} days until expiry)`);
