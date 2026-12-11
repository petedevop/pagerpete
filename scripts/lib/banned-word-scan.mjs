import { createHash } from "node:crypto";

/** @typedef {Set<string>} WordHashSet */

const WA_ME = ["wa", ".", "me"].join("");

/**
 * @param {string} text
 * @param {WordHashSet} wordHashes
 */
export function textMatchesBannedWordHashes(text, wordHashes) {
	if (!wordHashes?.size) return false;
	const lower = text.toLowerCase();
	for (const w of lower.match(/[a-z]{3,}/g) || []) {
		if (wordHashes.has(createHash("sha256").update(w).digest("hex")))
			return true;
	}
	return false;
}

/**
 * @param {string} text
 */
export function textHasWaMePath(text) {
	return text.toLowerCase().includes(WA_ME);
}

/**
 * Messaging references: wa.me path or a hashed banned word (e.g. app name) when configured.
 * @param {string} text
 * @param {WordHashSet} wordHashes
 */
export function textMatchesMessagingBan(text, wordHashes) {
	if (textHasWaMePath(text)) return true;
	return textMatchesBannedWordHashes(text, wordHashes);
}
