import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { parseJsonc } from "../scripts/jsonc-strip.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const WRANGLER = path.join(ROOT, "wrangler.jsonc");

describe("wrangler.jsonc assets routing", () => {
	it("runs worker first for HTML and API paths but not static asset prefixes", () => {
		const cfg = parseJsonc(readFileSync(WRANGLER, "utf8"));
		assert.deepEqual(cfg.assets.run_worker_first, [
			"/*",
			"!/css/*",
			"!/js/*",
			"!/img/*",
			"!/fonts/*",
		]);
	});

	it("keeps compatibility_date current enough for runtime defaults", () => {
		const cfg = parseJsonc(readFileSync(WRANGLER, "utf8"));
		assert.match(cfg.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
		const bumped = Date.parse(`${cfg.compatibility_date}T00:00:00Z`);
		const floor = Date.parse("2025-10-11T00:00:00Z");
		assert.ok(
			bumped >= floor,
			"compatibility_date should be on or after 2025-10-11",
		);
	});
});
