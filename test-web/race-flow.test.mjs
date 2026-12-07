import assert from "node:assert/strict";
import { describe, it } from "node:test";
import liveOk from "../public/dev/fixtures/live-ok.json" with { type: "json" };
import {
	betKindForOffer,
	buildRaceAnnounce,
	buildResultSettleNote,
	laneServiceOrder,
	syncStageFromClock,
} from "./race-flow-helpers.mjs";

describe("race stage flow helpers", () => {
	it("holds LOCKED until a newer snapshot clears lockedHeld", () => {
		const base = {
			stage: "LOCKED",
			lockedHeld: true,
			awaitingJudges: false,
			settleNote: "",
			trackClosed: false,
			lockAtMs: 0,
			nextPollAtMs: 1000,
		};
		assert.deepEqual(syncStageFromClock({ ...base, now: 500 }), {
			stage: "LOCKED",
			lockedHeld: true,
			awaitingJudges: false,
		});
		assert.deepEqual(syncStageFromClock({ ...base, now: 1500 }), {
			stage: "LOCKED",
			lockedHeld: true,
			awaitingJudges: true,
		});
	});

	it("does not leave RESULT for OPEN when poll is due", () => {
		const r = syncStageFromClock({
			stage: "RESULT",
			lockedHeld: false,
			awaitingJudges: false,
			settleNote: "won",
			trackClosed: false,
			now: 999_999,
			lockAtMs: 0,
			nextPollAtMs: 1,
		});
		assert.equal(r.stage, "RESULT");
	});

	it("clears payout copy for a new race", () => {
		const line = buildResultSettleNote(["1. A"], "won · +50 credits");
		assert.match(line, /won/);
		assert.equal(buildResultSettleNote(["1. A"], ""), "1. A");
	});

	it("combines bet and result announcements", () => {
		const msg = buildRaceAnnounce("won · +10 credits", "drpc");
		assert.match(msg, /Race settled/);
		assert.match(msg, /Winner drpc/);
	});

	it("keeps alpha service order through RESULT", () => {
		const services = [{ id: "b" }, { id: "a" }];
		const rank = [{ id: "a" }, { id: "b" }];
		assert.deepEqual(
			laneServiceOrder(services, rank, "OPEN").map((s) => s.id),
			["a", "b"],
		);
		assert.deepEqual(
			laneServiceOrder(services, rank, "RESULT").map((s) => s.id),
			["a", "b"],
		);
	});

	it("resets place kind when field is too small", () => {
		assert.equal(betKindForOffer(false, "place"), "win");
	});

	it("live-ok has enough runners for place", () => {
		assert.ok((liveOk.services ?? []).length >= 4);
	});
});
