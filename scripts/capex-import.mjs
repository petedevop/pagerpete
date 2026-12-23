#!/usr/bin/env node
/**
 * Copy lane-A site-data into content/capex/ for production prerender.
 */
import { cpSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "capex/site-data");
const DEST = path.join(ROOT, "content/capex");
// DATA-DICTIONARY.md is edited in content/capex, so it is never copied back from here.
const FILES = ["capex-map.json", "capex-sites.csv", "pipeline.json", "tables"];

mkdirSync(DEST, { recursive: true });
for (const f of FILES) {
	cpSync(path.join(SRC, f), path.join(DEST, f), {
		force: true,
		recursive: true,
	});
}

const data = JSON.parse(
	readFileSync(path.join(DEST, "capex-map.json"), "utf8"),
);
if (data.schema !== 2) {
	console.error("capex-import: expected schema 2");
	process.exit(1);
}
if (Object.hasOwn(data, "fixture")) {
	console.error("capex-import: production JSON must not include a fixture key");
	process.exit(1);
}

console.log(
	`capex-import: ${data.sites?.length ?? 0} sites, as_of ${data.as_of ?? "?"}`,
);
