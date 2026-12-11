// @ts-check
/** Browser-only virtual credits (see race-game.js). */

/** @typedef {import("./race-engine.js").RaceBet} RaceBet */

export const WALLET_KEY = "pp-race-v1";
export const START_BALANCE = 100;
/** Legacy saves (no v) above this are reset once on load. */
export const BANK_DISPLAY_CAP = 100;
export const WALLET_VERSION = 2;
export const BROKE_TOP_UP = 100;
/** First visit each local day tops the bank back up to this (never takes coins away). */
export const DAILY_REFILL = 100;
export const MAX_BALANCE = 1_000_000;
export const MAX_STAKE = 100_000;
export const MAX_RESULTS = 10;
export const MAX_OPEN_BETS = 12;

/**
 * @typedef {{
 *   balance: number;
 *   openBets: RaceBet[];
 *   pendingStakes: Record<string, number>;
 *   results: Array<{ outcome: string; payout: number; stake: number; at: string }>;
 *   wins: number;
 *   losses: number;
 *   settledKeys: string[];
 *   selectedRunner: string | null;
 *   refillDay: string | null;
 *   v: number;
 * }} WalletState
 */

/**
 * @typedef {{
 *   getItem: (key: string) => string | null;
 *   setItem: (key: string, value: string) => void;
 * }} RaceStorage
 */

/** @type {WalletState | null} */
let memoryWallet = null;
/** @type {boolean} */
let storageBlocked = false;

/**
 * @returns {WalletState}
 */
export function freshWallet() {
	return {
		balance: START_BALANCE,
		openBets: [],
		pendingStakes: {},
		results: [],
		wins: 0,
		losses: 0,
		settledKeys: [],
		selectedRunner: null,
		refillDay: localDay(),
		v: WALLET_VERSION,
	};
}

/**
 * Visitor's local calendar day, e.g. "2026-12-01".
 * @param {Date} [now]
 */
export function localDay(now = new Date()) {
	const p = (/** @type {number} */ n) => String(n).padStart(2, "0");
	return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/**
 * @param {unknown} n
 * @returns {number | null}
 */
function finiteInt(n) {
	if (typeof n !== "number" || !Number.isFinite(n)) return null;
	const v = Math.floor(n);
	if (v !== n) return null;
	return v;
}

/**
 * @param {unknown} raw
 * @returns {RaceBet | null}
 */
function parseRaceBet(raw) {
	if (!raw || typeof raw !== "object") return null;
	const b = /** @type {Record<string, unknown>} */ (raw);
	const stake = finiteInt(b.stake);
	const winOdds = typeof b.winOdds === "number" && Number.isFinite(b.winOdds) ? b.winOdds : null;
	if (typeof b.raceKey !== "string" || typeof b.serviceId !== "string" || typeof b.placedAt !== "string" || (b.kind !== "win" && b.kind !== "place") || stake == null || stake <= 0 || stake > MAX_STAKE || winOdds == null) {
		return null;
	}
	/** @type {RaceBet} */
	const bet = {
		raceKey: b.raceKey,
		serviceId: b.serviceId,
		stake,
		kind: b.kind,
		winOdds,
		placedAt: b.placedAt,
	};
	if (b.placeOdds != null) {
		if (typeof b.placeOdds !== "number" || !Number.isFinite(b.placeOdds)) return null;
		bet.placeOdds = b.placeOdds;
	}
	return bet;
}

/**
 * @param {unknown} raw
 * @returns {Record<string, number> | null}
 */
function parsePendingStakes(raw) {
	if (raw == null) return {};
	if (typeof raw !== "object" || Array.isArray(raw)) return null;
	const out = /** @type {Record<string, number>} */ ({});
	for (const [key, val] of Object.entries(/** @type {Record<string, unknown>} */ (raw))) {
		if (typeof key !== "string" || key.length <= 0 || key.length > 64) return null;
		const stake = finiteInt(val);
		if (stake == null || stake <= 0 || stake > MAX_STAKE) return null;
		out[key] = stake;
	}
	return out;
}

/**
 * @param {unknown} raw
 * @returns {WalletState | null}
 */
export function parseWallet(raw) {
	if (!raw || typeof raw !== "object") return null;
	const o = /** @type {Record<string, unknown>} */ (raw);
	const balance = finiteInt(o.balance);
	if (balance == null || balance < 0 || balance > MAX_BALANCE) return null;
	const wins = finiteInt(o.wins);
	const losses = finiteInt(o.losses);
	if (wins == null || wins < 0 || losses == null || losses < 0) return null;

	/** @type {RaceBet[]} */
	const openBets = [];
	if (Array.isArray(o.openBets)) {
		for (const row of o.openBets.slice(0, MAX_OPEN_BETS)) {
			const bet = parseRaceBet(row);
			if (!bet) return null;
			openBets.push(bet);
		}
	} else if (o.openBet != null) {
		const bet = parseRaceBet(o.openBet);
		if (!bet) return null;
		openBets.push(bet);
	}

	const pendingStakes = parsePendingStakes(o.pendingStakes);
	if (pendingStakes == null) return null;

	if (!Array.isArray(o.results)) return null;
	/** @type {WalletState["results"]} */
	const results = [];
	for (const row of o.results.slice(0, MAX_RESULTS)) {
		if (!row || typeof row !== "object") return null;
		const r = /** @type {Record<string, unknown>} */ (row);
		const payout = finiteInt(r.payout);
		const stake = finiteInt(r.stake);
		if (typeof r.outcome !== "string" || typeof r.at !== "string" || payout == null || stake == null) {
			return null;
		}
		results.push({ outcome: r.outcome, payout, stake, at: r.at });
	}
	const settledKeys = Array.isArray(o.settledKeys) ? o.settledKeys.filter((k) => typeof k === "string").slice(0, 20) : [];
	let selectedRunner = null;
	if (typeof o.selectedRunner === "string" && o.selectedRunner.length > 0 && o.selectedRunner.length <= 64) {
		selectedRunner = o.selectedRunner;
	}
	return {
		balance,
		openBets,
		pendingStakes,
		results,
		wins,
		losses,
		settledKeys,
		selectedRunner,
		refillDay: typeof o.refillDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.refillDay) ? o.refillDay : null,
		v: finiteInt(o.v) ?? 1,
	};
}

/**
 * @param {WalletState} w
 * @returns {string}
 */
function serializeWallet(w) {
	return JSON.stringify(w);
}

/**
 * @param {Record<string, number>} stakes
 * @returns {number}
 */
export function totalPendingStakes(stakes) {
	let sum = 0;
	for (const v of Object.values(stakes)) {
		if (Number.isFinite(v) && v > 0) sum += Math.floor(v);
	}
	return sum;
}

/**
 * @param {WalletState} wallet
 * @returns {boolean}
 */
export function hasOpenBets(wallet) {
	return wallet.openBets.length > 0;
}

/**
 * @param {RaceStorage | null | undefined} storage
 * @returns {{ wallet: WalletState; storage: RaceStorage | null; writesBlocked: boolean }}
 */
export function loadWallet(storage) {
	if (storageBlocked || !storage) {
		if (!memoryWallet) memoryWallet = freshWallet();
		return {
			wallet: structuredClone(memoryWallet),
			storage: null,
			writesBlocked: storageBlocked,
		};
	}
	/** @type {string | null} */
	let raw;
	try {
		raw = storage.getItem(WALLET_KEY);
	} catch {
		storageBlocked = true;
		return loadWallet(null);
	}
	let json = null;
	try {
		json = raw && JSON.parse(raw);
	} catch {} // unreadable: start fresh
	const parsed = parseWallet(json);
	if (!parsed) return { wallet: freshWallet(), storage, writesBlocked: false };
	return {
		wallet: ensurePlayableBalance({ ...capInflatedBank(parsed, storage), v: WALLET_VERSION }, storage),
		storage,
		writesBlocked: false,
	};
}

/**
 * @param {WalletState} wallet
 * @param {RaceStorage | null} storage
 */
function persist(wallet, storage) {
	const snap = structuredClone(wallet);
	if (!storage || storageBlocked) {
		memoryWallet = snap;
		return;
	}
	try {
		storage.setItem(WALLET_KEY, serializeWallet(snap));
	} catch {
		storageBlocked = true;
		memoryWallet = snap;
	}
}

/**
 * @param {WalletState} wallet
 * @param {RaceBet[]} bets
 * @param {RaceStorage | null} storage
 * @returns {{ ok: boolean; wallet: WalletState; error?: string }}
 */
export function placeBets(wallet, bets, storage) {
	if (!bets.length || bets.length > MAX_OPEN_BETS) return { ok: false, wallet, error: "stake" };
	let total = 0;
	/** @type {Map<string, RaceBet>} */
	const byId = new Map();
	for (const existing of wallet.openBets) {
		byId.set(existing.serviceId, { ...existing });
	}
	for (const bet of bets) {
		if (bet.kind === "place" && bet.placeOdds == null) {
			return { ok: false, wallet, error: "place" };
		}
		const stake = finiteInt(bet.stake);
		if (stake == null || stake <= 0 || stake > MAX_STAKE) return { ok: false, wallet, error: "stake" };
		total += stake;
		const prev = byId.get(bet.serviceId);
		if (prev) {
			const merged = prev.stake + stake;
			if (merged > MAX_STAKE) return { ok: false, wallet, error: "stake" };
			// Keep the odds from the first place; new chips stack onto that ticket.
			byId.set(bet.serviceId, { ...prev, stake: merged, placedAt: bet.placedAt });
		} else {
			byId.set(bet.serviceId, { ...bet, stake });
		}
	}
	if (byId.size > MAX_OPEN_BETS) return { ok: false, wallet, error: "stake" };
	if (total > wallet.balance) return { ok: false, wallet, error: "balance" };
	const next = structuredClone(wallet);
	next.balance -= total;
	next.openBets = [...byId.values()];
	next.pendingStakes = {};
	persist(next, storage);
	return { ok: true, wallet: next };
}

/**
 * @param {WalletState} wallet
 * @param {RaceBet} bet
 * @param {RaceStorage | null} storage
 * @returns {{ ok: boolean; wallet: WalletState; error?: string }}
 */
export function placeBet(wallet, bet, storage) {
	return placeBets(wallet, [bet], storage);
}

/**
 * @param {WalletState} wallet
 * @param {RaceStorage | null} storage
 * @returns {WalletState}
 */
export function cancelBet(wallet, storage) {
	if (wallet.openBets.length === 0) return wallet;
	const next = structuredClone(wallet);
	const refund = next.openBets.reduce((sum, b) => sum + b.stake, 0);
	next.balance += refund;
	next.openBets = [];
	persist(next, storage);
	return next;
}

/**
 * @param {string} raceKey
 * @param {string} serviceId
 * @returns {string}
 */
export function settlementKey(raceKey, serviceId) {
	return `${raceKey}|${serviceId}`;
}

/**
 * @param {WalletState} wallet
 * @param {{ outcome: "won" | "lost" | "void"; payout: number; rank: number | null; reason?: string }} settlement
 * @param {string} decideKey
 * @param {RaceStorage | null} storage
 * @returns {WalletState}
 */
export function applySettlement(wallet, settlement, decideKey, storage) {
	// Runner id is the last segment: race keys may carry their own suffix (e.g. "<race>|fin|<id>").
	const serviceId = decideKey.slice(decideKey.lastIndexOf("|") + 1);
	const betIdx = wallet.openBets.findIndex((b) => b.serviceId === serviceId);
	if (wallet.settledKeys.includes(decideKey)) {
		if (betIdx < 0) return wallet;
		const next = structuredClone(wallet);
		next.openBets = next.openBets.filter((_, i) => i !== betIdx);
		persist(next, storage);
		return next;
	}
	if (betIdx < 0) return wallet;
	const bet = wallet.openBets[betIdx];
	const next = structuredClone(wallet);
	next.balance = Math.min(MAX_BALANCE, next.balance + settlement.payout);
	if (settlement.outcome === "won") next.wins += 1;
	if (settlement.outcome === "lost") next.losses += 1;
	next.results.unshift({
		outcome: settlement.outcome,
		payout: settlement.payout,
		stake: bet.stake,
		at: decideKey,
	});
	if (next.results.length > MAX_RESULTS) next.results.length = MAX_RESULTS;
	next.settledKeys.unshift(decideKey);
	if (next.settledKeys.length > 20) next.settledKeys.length = 20;
	next.openBets = next.openBets.filter((_, i) => i !== betIdx);
	persist(next, storage);
	return ensurePlayableBalance(next, storage);
}

/**
 * @param {WalletState} wallet
 * @param {RaceStorage | null} storage
 * @returns {WalletState}
 */
export function capInflatedBank(wallet, storage) {
	if (wallet.v >= WALLET_VERSION || wallet.balance <= BANK_DISPLAY_CAP) return wallet;
	const next = structuredClone(wallet);
	next.balance = BANK_DISPLAY_CAP;
	next.v = WALLET_VERSION;
	persist(next, storage);
	return next;
}

/**
 * Drop pending chips that exceed the free bank so Start Race can't brick.
 * @param {WalletState} wallet
 * @param {RaceStorage | null} storage
 * @returns {WalletState}
 */
export function clampPendingToBalance(wallet, storage) {
	const pot = totalPendingStakes(wallet.pendingStakes);
	if (pot <= wallet.balance) return wallet;
	const next = structuredClone(wallet);
	/** @type {Record<string, number>} */
	const trimmed = {};
	let left = Math.max(0, next.balance);
	for (const [id, raw] of Object.entries(next.pendingStakes)) {
		const want = Math.floor(raw);
		if (!Number.isFinite(want) || want <= 0 || left <= 0) continue;
		const keep = Math.min(want, left);
		trimmed[id] = keep;
		left -= keep;
	}
	next.pendingStakes = trimmed;
	persist(next, storage);
	return next;
}

/**
 * Broke bank: top up and clear pending gold so the next race starts clean.
 * @param {WalletState} wallet
 * @param {RaceStorage | null} storage
 * @returns {WalletState}
 */
export function ensurePlayableBalance(wallet, storage) {
	if (wallet.balance > 0 || wallet.openBets.length > 0) {
		return clampPendingToBalance(wallet, storage);
	}
	const next = structuredClone(wallet);
	next.balance = BROKE_TOP_UP;
	next.pendingStakes = {};
	persist(next, storage);
	return next;
}

/**
 * Daily refresh: once per local day, top the free bank up to DAILY_REFILL.
 * Players already at or above it keep what they have.
 * @param {WalletState} wallet
 * @param {RaceStorage | null} storage
 * @param {string} [day]
 * @returns {{ wallet: WalletState; added: number }}
 */
export function applyDailyRefill(wallet, storage, day = localDay()) {
	if (wallet.refillDay === day) return { wallet, added: 0 };
	const next = structuredClone(wallet);
	next.refillDay = day;
	const added = Math.max(0, DAILY_REFILL - next.balance);
	next.balance += added;
	persist(next, storage);
	return { wallet: next, added };
}

/**
 * @param {WalletState} wallet
 * @param {Record<string, number>} stakes
 * @param {RaceStorage | null} storage
 * @returns {WalletState}
 */
export function savePendingStakes(wallet, stakes, storage) {
	const next = structuredClone(wallet);
	next.pendingStakes = { ...stakes };
	persist(next, storage);
	return next;
}

/**
 * @param {WalletState} wallet
 * @param {string | null} runnerId
 * @param {RaceStorage | null} storage
 * @returns {WalletState}
 */
export function saveSelectedRunner(wallet, runnerId, storage) {
	const id = runnerId && runnerId.length <= 64 ? runnerId : null;
	if (wallet.selectedRunner === id) return wallet;
	const next = structuredClone(wallet);
	next.selectedRunner = id;
	persist(next, storage);
	return next;
}

/**
 * Returns localStorage when readable, otherwise null (blocked or unavailable).
 * @returns {RaceStorage | null}
 */
export function safeLocalStorage() {
	try {
		if (typeof localStorage === "undefined") return null;
		localStorage.getItem(WALLET_KEY);
		return localStorage;
	} catch {
		return null;
	}
}

/** Reset module singletons for tests. */
export function _resetWalletModuleForTests() {
	memoryWallet = null;
	storageBlocked = false;
}
