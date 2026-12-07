import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("board.js boot", () => {
	it("mounts the RPC game from race-game.js", async () => {
		const src = await readFile(path.join(ROOT, "public/js/board.js"), "utf8");
		assert.match(src, /mountRaceGame/);
		assert.match(src, /race-game\.js/);
		assert.match(src, /getElementById\("race-game"\)/);
	});
});
