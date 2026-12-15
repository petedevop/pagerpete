import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	COPY_GROUP_WARN_RATIO,
	copyGroups,
	copyGroupWarnings,
	raceInfoDrift,
} from "../scripts/checks/check-service-cards.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const indexHtml = readFileSync(
	path.join(ROOT, "public/sre/index.html"),
	"utf8",
);

describe("other home card groups (make site, warn-only)", () => {
	it("finds every group with the expected box count", () => {
		for (const g of copyGroups(indexHtml))
			assert.equal(g.cards.length, g.expected, g.label);
	});

	it("warns when a group drifts past the ratio", () => {
		const drifted = indexHtml.replace(
			/(class="race-info-title">The measurement<\/h3>\s*<p>)[\s\S]*?(<\/p>)/,
			"$1Short.$2",
		);
		const warns = copyGroupWarnings(drifted);
		assert.ok(warns.some((w) => w.startsWith("race info uneven")));
		assert.ok(COPY_GROUP_WARN_RATIO > 0 && COPY_GROUP_WARN_RATIO < 1);
	});

	it("warns when a box goes missing", () => {
		const trimmed = indexHtml.replace(
			/<li class="proof-item">[\s\S]*?<\/li>/,
			"",
		);
		assert.ok(
			copyGroupWarnings(trimmed).some((w) =>
				/track record: expected 3/.test(w),
			),
		);
	});
});

describe("race info copy (make site)", () => {
	it("home ships the race-info grid", () => {
		assert.equal(raceInfoDrift(indexHtml), null);
	});

	it("fails when the grid is missing", () => {
		const trimmed = indexHtml.replace(
			/<div class="race-info-grid">[\s\S]*?<\/div>/,
			"",
		);
		assert.match(raceInfoDrift(trimmed) ?? "", /missing/);
	});
});
