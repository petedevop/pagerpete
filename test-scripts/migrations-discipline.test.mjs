import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import checksums from "../test/fixtures/migration-checksums.json" with {
	type: "json",
};
import {
	INIT_MIGRATION_FILES,
	migrationQueriesFromFiles,
} from "../test/fixtures/migration-split.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function sha256(body) {
	return createHash("sha256").update(body).digest("hex");
}

const FILE_BODIES = Object.fromEntries(
	INIT_MIGRATION_FILES.map((f) => [
		f,
		readFileSync(join(ROOT, "migrations", f), "utf8"),
	]),
);

describe("migrations discipline", () => {
	it("derives migration queries from migrations/ SQL files", () => {
		const fromFiles = migrationQueriesFromFiles(FILE_BODIES);
		assert.ok(fromFiles.some((q) => q.includes("incidents_ref_unique")));
		assert.ok(fromFiles.length >= 7);
	});

	it("guards checksums of applied baseline migrations", () => {
		for (const [file, expected] of Object.entries(checksums)) {
			const body = FILE_BODIES[file];
			assert.ok(body, `missing SQL for ${file}`);
			assert.equal(sha256(body), expected);
		}
	});

	it("documents forward-only rules in migrations/README.md", () => {
		const readme = readFileSync(join(ROOT, "migrations/README.md"), "utf8");
		assert.match(readme, /Never edit a migration/);
		assert.match(readme, /IF NOT EXISTS/);
	});

	it("forbids IF NOT EXISTS in migrations after 0002", () => {
		const files = readdirSync(join(ROOT, "migrations"))
			.filter((f) => f.endsWith(".sql") && f > "0002_gas_hourly.sql")
			.sort();
		assert.ok(files.includes("0003_incidents_ref_unique.sql"));
		for (const file of files) {
			const body = readFileSync(join(ROOT, "migrations", file), "utf8");
			assert.doesNotMatch(
				body,
				/IF\s+NOT\s+EXISTS/i,
				`${file} must not use IF NOT EXISTS`,
			);
		}
	});
});
