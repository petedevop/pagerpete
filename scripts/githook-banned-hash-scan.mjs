#!/usr/bin/env node
/** Pre-commit stdin scan: banned-word / messaging-link hashes (see lib/banned-hashes.mjs). */
import { loadBannedHashes } from "./lib/banned-hashes.mjs";
import { textMatchesMessagingBan } from "./lib/banned-word-scan.mjs";

let s = "";
process.stdin.on("data", (d) => {
	s += d;
});
process.stdin.on("end", () => {
	const word = loadBannedHashes("word");
	if (word.skipped) {
		console.error("GITHOOK_BANNED_SKIP");
		process.exit(1);
		return;
	}
	process.exit(textMatchesMessagingBan(s, word.hashes) ? 0 : 1);
});
