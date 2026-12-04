import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	cssHexTokenViolations,
	lightThemeRawHexViolation,
	REQUIRED_TOKENS,
	tokensCssPolicyViolations,
} from "../scripts/css-token-policy.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const tokensCss = path.join(ROOT, "public/css/tokens.css");

describe("css token policy", () => {
	it("tokens.css defines required custom properties", async () => {
		const css = await readFile(tokensCss, "utf8");
		assert.equal(tokensCssPolicyViolations(css), null);
		for (const t of REQUIRED_TOKENS) {
			assert.match(
				css,
				new RegExp(`${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:`),
			);
		}
	});

	it("rejects raw hex inside light theme media block", () => {
		const bad = `@media (prefers-color-scheme: light) { :root { --bg: #fff; } }`;
		assert.match(lightThemeRawHexViolation(bad), /light theme must remap/);
	});

	it("tokens.css has no hex outside the first :root block", async () => {
		const css = await readFile(tokensCss, "utf8");
		const err = cssHexTokenViolations(css, "css/tokens.css");
		assert.equal(err, null, err ?? undefined);
	});
});
