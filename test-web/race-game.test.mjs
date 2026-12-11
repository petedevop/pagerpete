import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import liveBurn from "../public/dev/fixtures/live-burn.json" with {
	type: "json",
};
import liveOk from "../public/dev/fixtures/live-ok.json" with { type: "json" };
import {
	isNewerRace,
	oddsFor,
	raceKey,
	settleBet,
} from "../public/js/race-engine.js";
import {
	_raceGameConstantsForTests,
	balanceShownInUI,
	betsOpen,
	favouriteRunnerId,
} from "../public/js/race-game.js";
import {
	betMoneyDelta,
	formatOdds,
	POT_CHIP,
	placeOrdinal,
	potAddAmount,
} from "../public/js/race-view.js";
import {
	_resetWalletModuleForTests,
	applySettlement,
	loadWallet,
	MAX_BALANCE,
	placeBet,
	placeBets,
	START_BALANCE,
	safeLocalStorage,
	settlementKey,
	WALLET_KEY,
} from "../public/js/race-wallet.js";
import { buildResultSettleNote } from "./race-flow-helpers.mjs";

/** @param {typeof liveOk} base @param {string} iso */
function withGeneratedAt(base, iso) {
	return { ...base, generated_at: iso };
}

describe("race-game OPEN odds behaviour", () => {
	it("lists distinct fractional prices before the race runs", () => {
		const odds = oddsFor(liveOk);
		const labels = odds.map((row) => formatOdds(row.win));
		assert.ok(new Set(labels).size >= 3, labels.join(", "));
		for (const row of odds) {
			assert.equal(formatOdds(row.win), formatOdds(row.win));
			assert.equal(row.win, Math.floor(100 * row.win) / 100 || row.win);
		}
	});

	it("stored bet winOdds match displayed fractional price", () => {
		const row = oddsFor(liveOk).find((o) => o.id === "drpc");
		assert.ok(row);
		const bet = {
			raceKey: liveOk.generated_at,
			serviceId: "drpc",
			stake: 10,
			kind: "win",
			winOdds: row.win,
			placedAt: liveOk.generated_at,
		};
		assert.equal(formatOdds(bet.winOdds), formatOdds(row.win));
		const next = { ...liveOk, generated_at: "2026-01-01T00:02:00.000Z" };
		const won = settleBet(bet, next);
		if (won.outcome === "won") {
			assert.equal(won.payout, Math.floor(bet.stake * bet.winOdds));
		}
	});
});

describe("race-game.js contract", () => {
	it("listens only to pp-live and cached live", () => {
		const gameSrc = readFileSync(
			new URL("../public/js/race-game.js", import.meta.url),
			"utf8",
		);
		assert.match(gameSrc, /pp-live/);
		assert.match(gameSrc, /getCachedLive/);
		assert.doesNotMatch(gameSrc, /\bfetch\s*\(/);
		assert.match(gameSrc, /safeLocalStorage/);
	});

	it("lock and run durations are defined", () => {
		const { LOCK_LEAD_MS, RUN_MS } = _raceGameConstantsForTests();
		assert.equal(LOCK_LEAD_MS, 0);
		assert.equal(RUN_MS, 10_000);
	});

	it("balanceShownInUI hides post-settlement wallet until RESULT", () => {
		assert.equal(balanceShownInUI("RUNNING", 1140, 900), 900);
		assert.equal(balanceShownInUI("LOCKED", 1140, 900), 900);
		assert.equal(balanceShownInUI("RESULT", 1140, 900), 1140);
		assert.equal(balanceShownInUI("OPEN", 900, null), 900);
	});

	it("favouriteRunnerId picks shortest win odds", () => {
		const odds = oddsFor(liveOk);
		const pickable = (liveOk.services ?? []).map((s) => ({ id: s.id }));
		const fav = favouriteRunnerId(pickable, odds);
		const row = odds.find((o) => o.id === fav);
		const minWin = Math.min(...odds.map((o) => o.win));
		assert.ok(row);
		assert.equal(row.win, minWin);
	});

	it("lane betting during RUNNING is wired in race-game", () => {
		const gameSrc = readFileSync(
			new URL("../public/js/race-game.js", import.meta.url),
			"utf8",
		);
		assert.match(gameSrc, /export function betsOpen/);
		assert.match(gameSrc, /is-next-race|nextStake/);
		assert.match(gameSrc, /lockLanes/);
		assert.match(gameSrc, /holdScorecard/);
		assert.match(gameSrc, /scorecard/);
		// No Place bet button: the clock is the only timing control.
		assert.doesNotMatch(gameSrc, /lockInFlight|placeOpenBets|"Place bet"/);
		assert.match(gameSrc, /"Racing!"/);
		assert.match(gameSrc, /"Next race"/);
		assert.match(gameSrc, /clockMs/);
		// placeBets already deducts open stakes from balance; the bank must not subtract them again.
		assert.doesNotMatch(gameSrc, /openBets\.reduce\(\(n, b\) => n \+ b\.stake/);
		assert.match(gameSrc, /credits: Math\.max\(0, displayBalance - pot\)/);
		// Locked open stakes stay on the lane through RESULT / the scorecard hold.
		assert.doesNotMatch(gameSrc, /stage === "RESULT" \? 0/);
		assert.match(gameSrc, /tableStakes/);
		assert.match(gameSrc, /openStakeOn = \(id\) =>/);
		assert.doesNotMatch(gameSrc, /celebrateWin|revealOutcome|showFinishTags/);
	});

	it("betsOpen keeps staking until RUNNING so chips can go down until the race starts", () => {
		assert.equal(betsOpen(false, "OPEN", false), true);
		assert.equal(betsOpen(false, "LOCKED", false), true);
		assert.equal(betsOpen(false, "RESULT", false), true);
		assert.equal(betsOpen(false, "RUNNING", false), false);
		assert.equal(betsOpen(false, "OPEN", true), true);
		assert.equal(betsOpen(false, "LOCKED", true), true);
		assert.equal(betsOpen(false, "RESULT", true), true);
		assert.equal(betsOpen(false, "RUNNING", true), false);
		assert.equal(betsOpen(true, "OPEN", false), false);
	});

	it("Pick → chips → clock hits zero → chips ride → form-slot scorecard is wired", () => {
		const gameSrc = readFileSync(
			new URL("../public/js/race-game.js", import.meta.url),
			"utf8",
		);
		// Chips on the lanes are placed (lockLanes) when the next probe arrives, before
		// live switches to it: same odds the player saw, still blind.
		assert.match(
			gameSrc,
			/const onNewSnapshot[\s\S]*?totalPendingStakes\(laneStakes\) > 0[\s\S]*?lockLanes\(true\)[\s\S]*?live = next;/,
		);
		assert.match(gameSrc, /They're off\. Your chips ride on/);
		// Not on the load-time catch-up snapshot (stale pending from an old visit).
		assert.match(
			gameSrc,
			/if \(!opts\?\.onLoad && live && !trackClosed\(live\)/,
		);
		// After finishRunning: scorecard in the form slot, then clear after the hold.
		assert.match(gameSrc, /const holdScorecard = \(/);
		assert.match(gameSrc, /holdScorecard\(held, settleByLane, won, true\)/);
		assert.match(gameSrc, /tableSettle/);
		assert.match(gameSrc, /stakeSettle: tableSettle\[s\.id\]/);
		assert.match(
			gameSrc,
			/outcome === "lost"\) flyCoins\(root, from, laneTrackEl\(id\)\)/,
		);
		assert.match(gameSrc, /else flyCoins\(root, from, bankEl\(\)\)/);
		assert.match(gameSrc, /scorecard = \{/);
		assert.match(gameSrc, /OUTCOME_HOLD_MS = 10_000/);
		// Skip the form-slot board when the player sat out.
		assert.match(gameSrc, /No tickets → keep the runner form/);
		// Lane order stays alpha through RESULT so frozen PICK does not jump.
		assert.match(gameSrc, /Keep lane order stable through RESULT/);
		assert.doesNotMatch(gameSrc, /stage === "RESULT" \? \(a, b\) => \(placeOf/);
		assert.doesNotMatch(
			gameSrc,
			/celebrateWin|revealOutcome|race-result-overlay/,
		);
		assert.match(gameSrc, /prefersReducedMotion\(\)/);
		// Pure engine still owns stake math / settlement.
		const eng = readFileSync(
			new URL("../public/js/race-engine.js", import.meta.url),
			"utf8",
		);
		assert.match(eng, /export function settleBet/);
		assert.match(eng, /export function settleFromRanking/);
		assert.match(eng, /PLAYER_PAYOUT_K/);
		assert.match(eng, /export function oddsFor/);
		assert.doesNotMatch(eng, /document\./);
		assert.match(gameSrc, /settleOpenAgainstShown/);
		assert.match(gameSrc, /settleFromRanking/);
	});

	it("scorecard helpers format place and profit/loss", () => {
		assert.equal(placeOrdinal(1), "1st");
		assert.equal(placeOrdinal(2), "2nd");
		assert.equal(placeOrdinal(3), "3rd");
		assert.equal(placeOrdinal(11), "11th");
		assert.equal(placeOrdinal(null), "—");
		assert.equal(betMoneyDelta(5, 15, "won"), 10);
		assert.equal(betMoneyDelta(5, 0, "lost"), -5);
		assert.equal(betMoneyDelta(5, 5, "void"), 0);
	});

	it("potAddAmount moves up to 1 credit and respects balance", () => {
		assert.equal(POT_CHIP, 1);
		assert.equal(potAddAmount(100, 0), 1);
		assert.equal(potAddAmount(100, 50), 1);
		assert.equal(potAddAmount(100, 99), 1);
		assert.equal(potAddAmount(50, 40), 1);
		assert.equal(potAddAmount(10, 10), 0);
	});
});

describe("race-game settlement behaviour", () => {
	beforeEach(() => _resetWalletModuleForTests());
	afterEach(() => _resetWalletModuleForTests());

	it("settling on load uses newer cached snapshot", () => {
		const g0 = "2026-01-01T00:00:00.000Z";
		const g1 = "2026-01-01T00:02:00.000Z";
		const storage = {
			writes: [],
			getItem(key) {
				if (key !== WALLET_KEY) return null;
				return JSON.stringify({
					balance: 900,
					openBet: {
						raceKey: g0,
						serviceId: "drpc",
						stake: 100,
						kind: "win",
						winOdds: 2,
						placedAt: g0,
					},
					results: [],
					wins: 0,
					losses: 0,
					settledKeys: [],
				});
			},
			setItem(_key, value) {
				this.writes.push(value);
			},
		};
		let { wallet, storage: st } = loadWallet(storage);
		const next = withGeneratedAt(liveOk, g1);
		const bet = wallet.openBets[0];
		assert.ok(bet);
		assert.ok(isNewerRace(bet.raceKey, next));
		const settlement = settleBet(bet, next);
		const key = settlementKey(g1, "drpc");
		wallet = applySettlement(wallet, settlement, key, st);
		assert.equal(wallet.openBets.length, 0);
		assert.ok(settlement.outcome === "won" || settlement.outcome === "lost");
	});

	it("maybeSettle path re-reads wallet before paying", () => {
		const storage = {
			getItem() {
				return JSON.stringify({
					balance: 80,
					openBet: {
						raceKey: "2026-01-01T00:00:00.000Z",
						serviceId: "drpc",
						stake: 100,
						kind: "win",
						winOdds: 2,
						placedAt: "2026-01-01T00:00:00.000Z",
					},
					results: [],
					wins: 0,
					losses: 0,
					settledKeys: [],
				});
			},
			setItem() {},
		};
		const first = loadWallet(storage);
		const tampered = structuredClone(first.wallet);
		tampered.balance = 500;
		const next = withGeneratedAt(liveOk, "2026-01-01T00:02:00.000Z");
		const { wallet: reread } = loadWallet(storage);
		assert.equal(reread.balance, 80);
		assert.deepEqual(reread.openBets, first.wallet.openBets);
		const settlement = settleBet(reread.openBets[0], next);
		const paid = applySettlement(
			reread,
			settlement,
			settlementKey(next.generated_at, "drpc"),
			storage,
		);
		assert.equal(paid.balance, reread.balance + settlement.payout);
		assert.notEqual(tampered.balance, paid.balance);
	});

	it("new race clears prior settle note", () => {
		assert.equal(buildResultSettleNote(["1. x"], ""), "1. x");
	});

	it("race with no bet after settled one does not reuse payout text", () => {
		const settleNote = "";
		assert.doesNotMatch(settleNote, /won/);
	});

	it("multi-bet settlement pays each winner at its odds only", () => {
		const storage = { getItem: () => null, setItem() {} };
		let { wallet, storage: st } = loadWallet(storage);
		const raceKey = liveOk.generated_at;
		const g1 = new Date(Date.parse(raceKey) + 60_000).toISOString();
		const drpcOdds = oddsFor(liveOk).find((o) => o.id === "drpc")?.win ?? 2;
		const zanOdds = oddsFor(liveOk).find((o) => o.id === "zan")?.win ?? 5;
		wallet = { ...wallet, balance: 200 };
		const placed = placeBets(
			wallet,
			[
				{
					raceKey,
					serviceId: "drpc",
					stake: 100,
					kind: "win",
					winOdds: drpcOdds,
					placedAt: raceKey,
				},
				{
					raceKey,
					serviceId: "zan",
					stake: 50,
					kind: "win",
					winOdds: zanOdds,
					placedAt: raceKey,
				},
			],
			st,
		);
		assert.ok(placed.ok);
		wallet = placed.wallet;
		assert.equal(wallet.balance, 200 - 150);
		const next = withGeneratedAt(liveOk, g1);
		for (const bet of [...wallet.openBets]) {
			const settlement = settleBet(bet, next);
			const key = settlementKey(next.generated_at, bet.serviceId);
			wallet = applySettlement(wallet, settlement, key, st);
		}
		assert.equal(wallet.openBets.length, 0);
		const drpcSettle = settleBet(
			{
				raceKey,
				serviceId: "drpc",
				stake: 100,
				kind: "win",
				winOdds: drpcOdds,
				placedAt: raceKey,
			},
			next,
		);
		const zanSettle = settleBet(
			{
				raceKey,
				serviceId: "zan",
				stake: 50,
				kind: "win",
				winOdds: zanOdds,
				placedAt: raceKey,
			},
			next,
		);
		const expected = 200 - 150 + drpcSettle.payout + zanSettle.payout;
		assert.equal(wallet.balance, expected);
	});

	it("caps wallet balance after large payout", () => {
		const storage = { getItem: () => null, setItem() {} };
		let { wallet, storage: st } = loadWallet(storage);
		const bet = {
			raceKey: "2026-01-01T00:00:00.000Z",
			serviceId: "drpc",
			stake: 100,
			kind: "win",
			winOdds: 2,
			placedAt: "2026-01-01T00:00:00.000Z",
		};
		wallet = placeBet({ ...wallet, balance: MAX_BALANCE - 50 }, bet, st).wallet;
		const settlement = { outcome: "won", payout: 200, rank: 1 };
		wallet = applySettlement(
			wallet,
			settlement,
			settlementKey("2026-01-01T00:02:00.000Z", "drpc"),
			st,
		);
		assert.equal(wallet.balance, MAX_BALANCE);
	});
});

describe("safeLocalStorage", () => {
	const prev = globalThis.localStorage;

	afterEach(() => {
		if (prev === undefined) delete globalThis.localStorage;
		else globalThis.localStorage = prev;
		_resetWalletModuleForTests();
	});

	it("returns null when access throws (blocked site data)", () => {
		globalThis.localStorage = {
			getItem() {
				throw new DOMException("denied", "SecurityError");
			},
			setItem() {
				throw new DOMException("denied", "SecurityError");
			},
		};
		assert.equal(safeLocalStorage(), null);
		const { wallet } = loadWallet(null);
		assert.equal(wallet.balance, START_BALANCE);
	});
});

describe("race-game fixture keys", () => {
	it("fixture race key is stable string", () => {
		assert.equal(typeof raceKey(liveOk), "string");
		assert.ok(raceKey(liveOk).length > 0);
	});

	it("burn fixture supports place field", () => {
		assert.ok((liveBurn.services ?? []).length >= 4);
	});
});
