import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	COPY_GROUP_WARN_RATIO,
	copyGroups,
	copyGroupWarnings,
	OFFER_BODY_MAX_DELTA,
	OFFER_BODY_WARN_DELTA,
	offerCardBalanceViolations,
	offerCardBalanceWarnings,
	parseOfferCards,
	raceInfoDrift,
} from "../scripts/checks/check-service-cards.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const indexHtml = readFileSync(path.join(ROOT, "public/index.html"), "utf8");
const statusHtml = readFileSync(
	path.join(ROOT, "public/status/index.html"),
	"utf8",
);

describe("offer card balance (make site)", () => {
	it("passes against current index.html", () => {
		assert.deepEqual(offerCardBalanceViolations(indexHtml), []);
		assert.deepEqual(offerCardBalanceWarnings(indexHtml), []);
		assert.equal(parseOfferCards(indexHtml).length, 3);
	});

	it("warns when offer bodies drift before the hard fail band", () => {
		const drifted = indexHtml.replace(
			/(<h3 class="offer-title">Platform builds or full-time<\/h3>[\s\S]*?<p class="offer-body">)[\s\S]*?(<\/p>)/,
			`$1${"x".repeat(190)}$2`,
		);
		assert.deepEqual(offerCardBalanceViolations(drifted), []);
		const warns = offerCardBalanceWarnings(drifted);
		assert.ok(warns.some((e) => e.includes("drifting")));
		assert.ok(warns.some((e) => e.includes(`> ${OFFER_BODY_WARN_DELTA}`)));
	});

	it("fails when one offer body is much shorter than the longest", () => {
		const short = indexHtml.replace(
			/(<h3 class="offer-title">Platform builds or full-time<\/h3>[\s\S]*?<p class="offer-body">)[\s\S]*?(<\/p>)/,
			"$1Too short.$2",
		);
		const errs = offerCardBalanceViolations(short);
		assert.ok(errs.some((e) => e.includes("delta")));
		assert.ok(errs.some((e) => e.includes(`> ${OFFER_BODY_MAX_DELTA}`)));
	});
});

describe("other home card groups (make site, warn-only)", () => {
	it("finds every group with the expected box count", () => {
		for (const g of copyGroups(indexHtml))
			assert.equal(g.cards.length, g.expected, g.label);
	});

	it("warns when a group drifts past the ratio", () => {
		const drifted = indexHtml.replace(
			/(<dt>Terms<\/dt><dd>)[\s\S]*?(<\/dd>)/,
			"$1Short.$2",
		);
		const warns = copyGroupWarnings(drifted);
		assert.ok(warns.some((w) => w.startsWith("on-call row 2 uneven")));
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
	it("matches between / and /status/", () => {
		assert.equal(raceInfoDrift(indexHtml, statusHtml), null);
	});

	it("fails when one page's copy changes", () => {
		const edited = statusHtml.replace("The runners", "The horses");
		assert.match(raceInfoDrift(indexHtml, edited) ?? "", /differ/);
	});
});
