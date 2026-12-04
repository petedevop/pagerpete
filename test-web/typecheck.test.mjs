import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

function tsc(args) {
	return execFileSync(
		process.execPath,
		["node_modules/typescript/lib/tsc.js", ...args],
		{
			cwd: root,
			encoding: "utf8",
		},
	);
}

describe("worker typecheck", () => {
	it("checks src and test under the worker lib and leaves public/js out", () => {
		const cfg = JSON.parse(tsc(["--showConfig", "--pretty", "false"]));
		const files = cfg.files.map((file) => file.replaceAll("\\", "/"));
		assert.ok(files.includes("./src/index.ts"));
		assert.ok(files.includes("./test/health.test.ts"));
		assert.deepEqual(
			files.filter((file) => file.includes("public/js/")),
			[],
		);
		assert.equal(cfg.compilerOptions.strict, true);
		assert.deepEqual(cfg.compilerOptions.lib, ["es2022"]);
		assert.equal(cfg.compilerOptions.types, undefined);
		assert.equal(tsc(["--noEmit", "--pretty", "false"]), "");
	});
});
