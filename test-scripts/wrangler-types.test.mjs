import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAKEFILE = path.join(ROOT, "Makefile");

describe("wrangler types --check gate", () => {
	it("Makefile typecheck does not regenerate worker-configuration.d.ts first", () => {
		const makefile = readFileSync(MAKEFILE, "utf8");
		const typecheckBlock =
			makefile.match(/^typecheck:[^\n]*\n(?:\t[^\n]*\n)*/m)?.[0] ?? "";
		assert.doesNotMatch(typecheckBlock, /wrangler-types/);
		assert.match(typecheckBlock, /wrangler types[^\n]*--check/);
	});
});
