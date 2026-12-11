import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIX = path.join(ROOT, "public/dev/fixtures");

/** @param {import('../../config/upstreams.json')} config */
function probedIds(config) {
	return config.rpc
		.filter((r) => r.keyless === true && r.enabled !== false)
		.map((r) => r.id)
		.sort();
}

describe("fixtures vs config/upstreams.json", () => {
	it("live fixtures list every probed keyless RPC", async () => {
		const config = JSON.parse(
			await readFile(path.join(ROOT, "config/upstreams.json"), "utf8"),
		);
		const expected = probedIds(config);
		assert.ok(expected.length >= 1);
		for (const name of [
			"live-ok.json",
			"live-degraded.json",
			"live-burn.json",
			"live-stale.json",
		]) {
			const live = JSON.parse(await readFile(path.join(FIX, name), "utf8"));
			const ids = live.services.map((s) => s.id).sort();
			assert.deepEqual(ids, expected);
			assert.equal(live.summary.total, expected.length);
			assert.ok(live.summary.up <= live.summary.total);
		}
	});
});
