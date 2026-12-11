import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** @param {string} cmd @param {string[]} args */
function runNodeScript(script, args = []) {
	return spawnSync(
		process.execPath,
		[path.join(ROOT, "scripts", script), ...args],
		{
			cwd: ROOT,
			encoding: "utf8",
		},
	);
}

/** @param {string} text */
function parseCheckSiteOk(text) {
	/** @type {{ home?: number, js?: number }} */
	const out = {};
	for (const line of text.split("\n")) {
		const mPage = line.match(/^ok: index\.html gzip (\d+) B/);
		if (mPage) out.home = Number(mPage[1]);
		const mJs = line.match(/^ok: JS gzip total (\d+) B/);
		if (mJs) out.js = Number(mJs[1]);
	}
	return out;
}

describe("size-report.mjs", () => {
	it("home and JS bytes match check-site ok lines", () => {
		const check = runNodeScript("check-site.mjs");
		assert.equal(check.status, 0, check.stderr);
		const expected = parseCheckSiteOk(check.stdout);

		const report = spawnSync(
			process.execPath,
			[path.join(ROOT, "scripts/size-report.mjs")],
			{
				cwd: ROOT,
				encoding: "utf8",
			},
		);
		assert.equal(report.status, 0, report.stderr);
		const homeLine = report.stdout.match(/home \(index\.html\): (\d+) B/);
		const jsLine = report.stdout.match(
			/JS gzip total \(public\/js\/\*\.js\): (\d+) B/,
		);
		assert.ok(homeLine && jsLine);
		assert.equal(Number(homeLine[1]), expected.home);
		assert.equal(Number(jsLine[1]), expected.js);
	});
});
