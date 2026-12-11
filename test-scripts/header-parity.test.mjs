import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const PARITY_HEADERS = [
	"Strict-Transport-Security",
	"X-Content-Type-Options",
	"Referrer-Policy",
	"Cross-Origin-Opener-Policy",
	"Permissions-Policy",
];

function parseHeadersBlock(text, headerNames) {
	const out = {};
	for (const name of headerNames) {
		const re = new RegExp(
			`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\s*(.+)$`,
			"m",
		);
		const m = text.match(re);
		assert.ok(m, `missing ${name}`);
		out[name] = m[1].trim();
	}
	return out;
}

function exportString(src, name) {
	const re = new RegExp(`export const ${name} = "([^"]+)"`);
	const m = src.match(re);
	assert.ok(m, `missing export ${name}`);
	return m[1];
}

describe("worker vs static header parity", () => {
	it("matches public/_headers global block for selected security headers", () => {
		const headersFile = readFileSync(
			path.join(ROOT, "public/_headers"),
			"utf8",
		);
		const globalBlock = headersFile.split(/\n(?=\S)/)[0];
		const staticHeaders = parseHeadersBlock(globalBlock, PARITY_HEADERS);

		const workerSrc = readFileSync(
			path.join(ROOT, "src/security-headers.ts"),
			"utf8",
		);
		const permMatch = workerSrc.match(
			/export const PERMISSIONS_POLICY =\s*\n?\s*"([^"]+)"/,
		);
		assert.ok(permMatch, "PERMISSIONS_POLICY export");

		const workerHeaders = {
			"Strict-Transport-Security": exportString(workerSrc, "HSTS_VALUE"),
			"X-Content-Type-Options": exportString(
				workerSrc,
				"X_CONTENT_TYPE_OPTIONS",
			),
			"Referrer-Policy": exportString(workerSrc, "REFERRER_POLICY"),
			"Cross-Origin-Opener-Policy": exportString(workerSrc, "COOP_VALUE"),
			"Permissions-Policy": permMatch[1],
		};

		for (const name of PARITY_HEADERS) {
			assert.equal(
				workerHeaders[name],
				staticHeaders[name],
				`${name} drift between Worker and _headers`,
			);
		}
	});
});
