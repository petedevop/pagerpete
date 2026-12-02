import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import {
	_resetWalletModuleForTests,
	applyDailyRefill,
	applySettlement,
	BROKE_TOP_UP,
	cancelBet,
	DAILY_REFILL,
	ensurePlayableBalance,
	loadWallet,
	localDay,
	placeBet,
	placeBets,
	START_BALANCE,
	savePendingStakes,
	saveSelectedRunner,
	settlementKey,
	WALLET_KEY,
	WALLET_VERSION,
} from "../public/js/race-wallet.js";

/** @returns {import("../public/js/race-wallet.js").RaceStorage & { writes: string[] }} */
function mockStorage(initial = null) {
	/** @type {Map<string, string>} */
	const map = new Map();
	if (initial) map.set(WALLET_KEY, initial);
	return {
		writes: [],
		getItem(key) {
			return map.get(key) ?? null;
		},
		setItem(key, value) {
			this.writes.push(value);
			map.set(key, value);
		},
	};
}

describe("loadWallet", () => {
	beforeEach(() => {
		_resetWalletModuleForTests();
	});

	it("does not write on load", () => {
		const storage = mockStorage();
		loadWallet(storage);
		assert.equal(storage.writes.length, 0);
	});

	it("resets safely on corrupt data without writing", () => {
		const storage = mockStorage("{not json");
		const { wallet } = loadWallet(storage);
		assert.equal(wallet.balance, START_BALANCE);
		assert.equal(storage.writes.length, 0);
	});

	it("rejects negative, NaN and huge balances", () => {
		for (const raw of [
			JSON.stringify({
				balance: -1,
				openBets: [],
				results: [],
				wins: 0,
				losses: 0,
			}),
			JSON.stringify({
				balance: NaN,
				openBets: [],
				results: [],
				wins: 0,
				losses: 0,
			}),
			JSON.stringify({
				balance: 9e9,
				openBets: [],
				results: [],
				wins: 0,
				losses: 0,
			}),
		]) {
			const storage = mockStorage(raw);
			const { wallet } = loadWallet(storage);
			assert.equal(wallet.balance, START_BALANCE);
		}
	});

	it("tops up stored zero balance on load", () => {
		const storage = mockStorage(
			JSON.stringify({
				balance: 0,
				openBets: [],
				results: [],
				wins: 0,
				losses: 0,
				settledKeys: [],
			}),
		);
		const { wallet } = loadWallet(storage);
		assert.equal(wallet.balance, BROKE_TOP_UP);
		assert.ok(storage.writes.length >= 1);
	});

	it("persists selectedRunner in pp-race-v1", () => {
		const storage = mockStorage();
		let { wallet, storage: st } = loadWallet(storage);
		wallet = saveSelectedRunner(wallet, "drpc", st);
		const reloaded = loadWallet(storage).wallet;
		assert.equal(reloaded.selectedRunner, "drpc");
	});

	it("falls back to memory when storage throws", () => {
		const storage = {
			getItem() {
				throw new Error("blocked");
			},
			setItem() {
				throw new Error("blocked");
			},
		};
		const a = loadWallet(storage);
		assert.equal(a.writesBlocked, true);
		const bet = {
			raceKey: "r1",
			serviceId: "drpc",
			stake: 10,
			kind: "win",
			winOdds: 2,
			placedAt: "t",
		};
		const placed = placeBet(a.wallet, bet, null);
		const b = loadWallet(storage);
		assert.equal(b.wallet.balance, placed.wallet.balance);
	});
});

describe("betting flow", () => {
	beforeEach(() => {
		_resetWalletModuleForTests();
	});

	it("place and cancel persist without resetting balance", () => {
		const storage = mockStorage();
		let { wallet, storage: st } = loadWallet(storage);
		const bet = {
			raceKey: "2026-01-01T00:00:00.000Z",
			serviceId: "drpc",
			stake: 50,
			kind: "win",
			winOdds: 2.5,
			placedAt: "2026-01-01T00:00:00.000Z",
		};
		const placed = placeBet(wallet, bet, st);
		assert.ok(placed.ok);
		wallet = placed.wallet;
		assert.equal(wallet.balance, START_BALANCE - 50);
		wallet = cancelBet(wallet, st);
		assert.equal(wallet.balance, START_BALANCE);
		const reloaded = loadWallet(storage).wallet;
		assert.equal(reloaded.balance, START_BALANCE);
	});

	it("settles on race finish with a suffixed race key (<race>|fin|<id>)", () => {
		const storage = mockStorage();
		let { wallet, storage: st } = loadWallet(storage);
		const raceKey = "2026-01-01T00:00:00.000Z";
		const placed = placeBet(
			wallet,
			{
				raceKey,
				serviceId: "drpc",
				stake: 2,
				kind: "win",
				winOdds: 1.4,
				placedAt: raceKey,
			},
			st,
		);
		assert.ok(placed.ok);
		wallet = placed.wallet;
		assert.equal(wallet.balance, START_BALANCE - 2);
		const key = settlementKey(`${raceKey}|fin`, "drpc");
		wallet = applySettlement(
			wallet,
			{ outcome: "won", payout: 2, rank: 1 },
			key,
			st,
		);
		assert.equal(wallet.openBets.length, 0);
		assert.equal(wallet.balance, START_BALANCE);
		assert.equal(wallet.wins, 1);
		// Same key again (e.g. a second tab) must not pay twice.
		assert.equal(
			applySettlement(wallet, { outcome: "won", payout: 2, rank: 1 }, key, st)
				.balance,
			START_BALANCE,
		);
		assert.equal(loadWallet(storage).wallet.balance, START_BALANCE);
	});

	it("ensurePlayableBalance tops up only at zero and clears pending gold", () => {
		const storage = mockStorage();
		let { wallet, storage: st } = loadWallet(storage);
		wallet = ensurePlayableBalance({ ...wallet, balance: 5 }, st);
		assert.equal(wallet.balance, 5);
		wallet = ensurePlayableBalance(
			{ ...wallet, balance: 0, pendingStakes: { drpc: 40 } },
			st,
		);
		assert.equal(wallet.balance, BROKE_TOP_UP);
		assert.deepEqual(wallet.pendingStakes, {});
	});

	it("clamps pending stakes that exceed the bank on load", () => {
		const storage = mockStorage(
			JSON.stringify({
				balance: 10,
				openBets: [],
				pendingStakes: { drpc: 40, helius: 20 },
				results: [],
				wins: 0,
				losses: 0,
				settledKeys: [],
				v: WALLET_VERSION,
			}),
		);
		const { wallet } = loadWallet(storage);
		assert.equal(wallet.balance, 10);
		assert.equal(
			Object.values(wallet.pendingStakes).reduce((a, b) => a + b, 0),
			10,
		);
	});

	it("double settlement pays once", () => {
		const storage = mockStorage();
		let { wallet, storage: st } = loadWallet(storage);
		const bet = {
			raceKey: "2026-01-01T00:00:00.000Z",
			serviceId: "drpc",
			stake: 100,
			kind: "win",
			winOdds: 2,
			placedAt: "2026-01-01T00:00:00.000Z",
		};
		wallet = placeBet(wallet, bet, st).wallet;
		const key = settlementKey("2026-01-01T00:02:00.000Z", "drpc");
		const settlement = { outcome: "won", payout: 200, rank: 1 };
		wallet = applySettlement(wallet, settlement, key, st);
		assert.equal(wallet.balance, START_BALANCE - 100 + 200);
		wallet = applySettlement(wallet, settlement, key, st);
		assert.equal(wallet.balance, START_BALANCE - 100 + 200);
		assert.equal(wallet.openBets.length, 0);
	});

	it("placeBets stacks more chips onto an open ticket", () => {
		const storage = mockStorage();
		let { wallet, storage: st } = loadWallet(storage);
		const first = {
			raceKey: "2026-01-01T00:00:00.000Z",
			serviceId: "drpc",
			stake: 10,
			kind: "win",
			winOdds: 4,
			placedAt: "2026-01-01T00:00:00.000Z",
		};
		wallet = placeBets(wallet, [first], st).wallet;
		assert.equal(wallet.openBets.length, 1);
		assert.equal(wallet.balance, START_BALANCE - 10);
		const more = {
			...first,
			stake: 5,
			winOdds: 6,
			placedAt: "2026-01-01T00:00:10.000Z",
		};
		const added = placeBets(wallet, [more], st);
		assert.equal(added.ok, true);
		wallet = added.wallet;
		assert.equal(wallet.openBets.length, 1);
		assert.equal(wallet.openBets[0].stake, 15);
		assert.equal(wallet.openBets[0].winOdds, 4);
		assert.equal(wallet.balance, START_BALANCE - 15);
	});

	it("caps inflated bank balance on load", () => {
		const storage = mockStorage(
			JSON.stringify({
				balance: 999_950,
				openBets: [],
				results: [],
				wins: 0,
				losses: 0,
				settledKeys: [],
			}),
		);
		const { wallet } = loadWallet(storage);
		assert.equal(wallet.balance, 100);
		assert.ok(storage.writes.length >= 1);
	});

	it("keeps winnings above the cap for current wallets", () => {
		const storage = mockStorage(
			JSON.stringify({
				balance: 140,
				openBets: [],
				results: [],
				wins: 1,
				losses: 0,
				settledKeys: [],
				v: WALLET_VERSION,
			}),
		);
		assert.equal(loadWallet(storage).wallet.balance, 140);
		_resetWalletModuleForTests();
		assert.equal(loadWallet(storage).wallet.balance, 140);
	});

	it("caps a legacy wallet once, then lets it grow", () => {
		const storage = mockStorage(
			JSON.stringify({
				balance: 900,
				openBets: [],
				results: [],
				wins: 0,
				losses: 0,
				settledKeys: [],
			}),
		);
		let { wallet, storage: st } = loadWallet(storage);
		assert.equal(wallet.balance, 100);
		assert.equal(wallet.v, WALLET_VERSION);
		wallet = savePendingStakes({ ...wallet, balance: 150 }, {}, st);
		_resetWalletModuleForTests();
		assert.equal(loadWallet(storage).wallet.balance, 150);
	});

	it("replaces an unreadable save on the next write", () => {
		const storage = mockStorage("{not json");
		const { wallet, storage: st, writesBlocked } = loadWallet(storage);
		assert.equal(writesBlocked, false);
		assert.ok(st);
		savePendingStakes(wallet, { drpc: 3 }, st);
		const saved = JSON.parse(storage.getItem(WALLET_KEY) ?? "");
		assert.deepEqual(saved.pendingStakes, { drpc: 3 });
	});

	it("migrates legacy openBet field into openBets", () => {
		const storage = mockStorage(
			JSON.stringify({
				balance: 900,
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
			}),
		);
		const { wallet } = loadWallet(storage);
		assert.equal(wallet.balance, 100);
		assert.equal(wallet.openBets.length, 1);
		assert.equal(wallet.openBets[0].stake, 100);
	});
});

describe("race-wallet.js isolation", () => {
	it("does not use network or DOM globals", () => {
		const src = readFileSync(
			new URL("../public/js/race-wallet.js", import.meta.url),
			"utf8",
		);
		for (const re of [
			/\bfetch\s*\(/,
			/\bXMLHttpRequest\b/,
			/\bsendBeacon\b/,
			/\bWebSocket\b/,
			/\bEventSource\b/,
			/\bdocument\.cookie\b/,
		]) {
			assert.equal(re.test(src), false, String(re));
		}
	});
});

describe("daily refill", () => {
	beforeEach(() => {
		_resetWalletModuleForTests();
	});

	it("tops a low bank up to DAILY_REFILL once per day", () => {
		const storage = mockStorage();
		const base = {
			...loadWallet(storage).wallet,
			balance: 30,
			refillDay: "2026-11-30",
		};
		const first = applyDailyRefill(base, storage, "2026-12-01");
		assert.equal(first.added, DAILY_REFILL - 30);
		assert.equal(first.wallet.balance, DAILY_REFILL);
		assert.equal(first.wallet.refillDay, "2026-12-01");
		const spent = { ...first.wallet, balance: 5 };
		const again = applyDailyRefill(spent, storage, "2026-12-01");
		assert.equal(again.added, 0);
		assert.equal(again.wallet.balance, 5);
		assert.equal(
			applyDailyRefill(spent, storage, "2026-12-02").wallet.balance,
			DAILY_REFILL,
		);
	});

	it("never takes coins from a bank above the refill", () => {
		const storage = mockStorage();
		const rich = {
			...loadWallet(storage).wallet,
			balance: 450,
			refillDay: null,
		};
		const r = applyDailyRefill(rich, storage, "2026-12-01");
		assert.equal(r.added, 0);
		assert.equal(r.wallet.balance, 450);
		assert.equal(r.wallet.refillDay, "2026-12-01");
	});

	it("persists refillDay so a reload the same day does not refill again", () => {
		const storage = mockStorage();
		const low = { ...loadWallet(storage).wallet, balance: 10, refillDay: null };
		applyDailyRefill(low, storage, localDay());
		const reloaded = loadWallet(storage).wallet;
		assert.equal(reloaded.refillDay, localDay());
		assert.equal(applyDailyRefill(reloaded, storage).added, 0);
	});

	it("fresh wallets count as refilled today", () => {
		assert.equal(loadWallet(mockStorage()).wallet.refillDay, localDay());
	});
});
