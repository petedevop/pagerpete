import { readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC, ROOT } from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkFixturesAgainstConfig(ctx) {
	const config = JSON.parse(
		await readFile(path.join(ROOT, "config/upstreams.json"), "utf8"),
	);
	const expected = config.rpc
		.filter((r) => r.keyless === true && r.enabled !== false)
		.map((r) => r.id)
		.sort();
	for (const name of [
		"live-ok.json",
		"live-degraded.json",
		"live-burn.json",
		"live-stale.json",
		"live-photo.json",
	]) {
		const live = JSON.parse(
			await readFile(path.join(PUBLIC, "dev/fixtures", name), "utf8"),
		);
		const ids = live.services.map((s) => s.id).sort();
		if (JSON.stringify(ids) !== JSON.stringify(expected)) {
			ctx.fail(`${name} service ids mismatch config probed set`);
		}
		if (live.summary.total !== expected.length) {
			ctx.fail(
				`${name} summary.total must equal probed rpc count (${expected.length})`,
			);
		}
	}
	ctx.ok(`fixtures match ${expected.length} probed rpcs`);
}
