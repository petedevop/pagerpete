import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");

const BEACON_PATTERNS = [
	/static\.cloudflareinsights\.com/i,
	/beacon\.min\.js/i,
	/cloudflareinsights\.com\/beacon/i,
];

function walkPublic(dir, out = []) {
	for (const name of readdirSync(dir)) {
		const full = path.join(dir, name);
		const st = statSync(full);
		if (st.isDirectory()) walkPublic(full, out);
		else out.push(full);
	}
	return out;
}

function relativePublic(file) {
	return path.relative(PUBLIC, file).replaceAll("\\", "/");
}

describe("beacon guard", () => {
	it("public/_headers must not mention cloudflareinsights", () => {
		const headers = readFileSync(path.join(PUBLIC, "_headers"), "utf8");
		assert.doesNotMatch(
			headers,
			/cloudflareinsights/i,
			"_headers must not allow cloudflareinsights",
		);
	});

	it("public HTML and JS do not ship Cloudflare beacon scripts", () => {
		for (const file of walkPublic(PUBLIC)) {
			const rel = relativePublic(file);
			if (!/\.(html?|js|mjs)$/i.test(rel)) continue;
			const text = readFileSync(file, "utf8");
			for (const re of BEACON_PATTERNS) {
				assert.doesNotMatch(
					text,
					re,
					`${rel} must not reference beacon / cloudflareinsights scripts`,
				);
			}
		}
	});

	it("shipped HTML loads scripts only from same-origin paths", () => {
		const scriptSrcRe = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi;
		for (const file of walkPublic(PUBLIC)) {
			if (!/\.html?$/i.test(file)) continue;
			const rel = relativePublic(file);
			const text = readFileSync(file, "utf8");
			let m;
			while ((m = scriptSrcRe.exec(text))) {
				const src = m[1];
				assert.ok(
					src.startsWith("/") && !src.startsWith("//"),
					`${rel}: third-party or protocol-relative script src ${src}`,
				);
			}
		}
	});
});
