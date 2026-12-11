// Loads every *.test.mjs in this folder (for `node --test test-web/`).
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
for (const f of readdirSync(dir).filter((name) => name.endsWith(".test.mjs"))) {
	await import(pathToFileURL(join(dir, f)).href);
}
