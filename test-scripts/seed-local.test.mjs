import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSeedStatements } from "../scripts/seed-local.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("seed-local scenarios", () => {
	it("--scenario=stale keeps old generated_at and stale job meta", () => {
		const now = new Date("2026-11-03T18:00:00.000Z");
		const { staleBoard, stmts } = buildSeedStatements("stale", now, ROOT);
		assert.equal(staleBoard, true);
		const liveStmt = stmts.find(
			(s) => s.includes("key, json, generated_at") && s.includes("'live'"),
		);
		assert.ok(liveStmt);
		assert.ok(liveStmt.includes("2026-11-01T17:00:00.000Z"));
		assert.ok(!liveStmt.includes(now.toISOString()));
		const probeMeta = stmts.find((s) => s.includes("'probe'"));
		assert.ok(probeMeta);
		const m = probeMeta.match(/'probe', '([^']+)'/);
		assert.ok(m);
		const probeLastOk = Date.parse(m[1]);
		// PROBE_STALE_MS in src/contract.ts (5 min at a 1-minute cadence)
		assert.ok(now.getTime() - probeLastOk > 5 * 60_000);
	});

	it("ok scenario refreshes generated_at to now", () => {
		const now = new Date("2026-11-03T18:00:00.000Z");
		const { staleBoard, stmts } = buildSeedStatements("ok", now, ROOT);
		assert.equal(staleBoard, false);
		const liveStmt = stmts.find((s) => s.includes("'live'"));
		assert.ok(liveStmt?.includes(now.toISOString()));
	});
});
