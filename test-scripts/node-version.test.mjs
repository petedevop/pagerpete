import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const nvmrcMajor = readFileSync(path.join(ROOT, ".nvmrc"), "utf8")
	.trim()
	.replace(/^v/, "")
	.split(".")[0];
const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));

describe("node version pin", () => {
	it(".nvmrc is a bare major", () => {
		assert.match(nvmrcMajor, /^\d+$/);
	});

	it("package.json engines matches .nvmrc", () => {
		assert.equal(pkg.engines?.node, `>=${nvmrcMajor}`);
	});

	it("tests run on the pinned major", () => {
		assert.equal(process.versions.node.split(".")[0], nvmrcMajor);
	});
});
