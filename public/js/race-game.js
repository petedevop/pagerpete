// @ts-check
import { getCachedLive, nextPollAt, shouldShowQuota, shouldShowStale } from "./api.js?v=8cd448347fb8";
import { prefersReducedMotion } from "./motion.js?v=439279e0bba4";
import { bindFormCardTips } from "./race-card.js?v=3d4628b7a129";
import { buildFormCardText, CONTENDER_MAX_WIN, isNewerRace, oddsFor, oddsLabel, raceKey, raceWaypoints, rankRace, settleFromRanking } from "./race-engine.js?v=ddd087f72553";
import { bindBackPointer, flyCoins, formatCredits, POT_CHIP, potAddAmount } from "./race-pointer.js?v=0c9f8c5bafb7";
import { bindRaceBoardFold, bindRaceInfo, bindRunnerTrack, ensureRaceShell, paintRaceView } from "./race-view.js?v=fdd014825c34";
import { applyDailyRefill, applySettlement, cancelBet, hasOpenBets, loadWallet, placeBets, safeLocalStorage, savePendingStakes, saveSelectedRunner, settlementKey, totalPendingStakes, WALLET_KEY } from "./race-wallet.js?v=1c62d5fbc6d2";

const LOCK_LEAD_MS = 0;
const RUN_MS = 10_000;
/** How long the form-slot scorecard holds before the runner form returns. */
const OUTCOME_HOLD_MS = 10_000;
const OUTCOME_HOLD_REDUCED_MS = 2200;

/** @typedef {import("./api.js").LivePayload} LivePayload */

/** @param {LivePayload | null | undefined} live */
function trackClosed(live) {
	return shouldShowQuota() || shouldShowStale(live);
}

/** Short labels for race UI only (upstream ids unchanged). */
const RUNNER_DISPLAY = {
	zan: "ZAN",
	mevblocker: "MEV Blocker",
	tenderly: "Tenderly",
	drpc: "dRPC",
	flashbots_protect: "Flashbots",
	blastapi: "Blast API",
	// PublicNode and MeowRPC brand as one word; the status table uses the same names.
	publicnode: "PublicNode",
	meowrpc: "MeowRPC",
};

/** @param {LivePayload | null | undefined} live @param {string} id */
function svcName(live, id) {
	const short = RUNNER_DISPLAY[id];
	if (short) return short;
	const s = live?.services?.find((x) => x.id === id);
	return s?.name ?? id;
}

/** @param {boolean} closed @param {string} stage @param {boolean} [_hasOpen] */
export function betsOpen(closed, stage, _hasOpen = false) {
	if (closed) return false;
	// Stake and read form until the race actually starts; freeze on RUNNING.
	return stage === "OPEN" || stage === "LOCKED" || stage === "RESULT";
}

/** @param {string} stage @param {number} walletBalance @param {number | null} pendingDisplayBalance */
export function balanceShownInUI(stage, walletBalance, pendingDisplayBalance) {
	if ((stage === "LOCKED" || stage === "RUNNING") && pendingDisplayBalance != null) {
		return pendingDisplayBalance;
	}
	return walletBalance;
}

/**
 * Shortest win odds (favourite) among pickable runners.
 * @param {Array<{ id: string }>} pickable
 * @param {ReturnType<typeof oddsFor>} oddsRows
 */
export function favouriteRunnerId(pickable, oddsRows) {
	let bestId = "";
	let bestWin = Infinity;
	for (const r of pickable) {
		const o = oddsRows.find((x) => x.id === r.id);
		if (!o || !Number.isFinite(o.win)) continue;
		if (o.win < bestWin) {
			bestWin = o.win;
			bestId = r.id;
		}
	}
	return bestId || pickable[0]?.id || "";
}

/** @param {number | null} rank */
function placeWord(rank) {
	if (rank === 1) return "first";
	if (rank === 2) return "second";
	if (rank === 3) return "third";
	if (rank != null) return `place ${rank}`;
	return "";
}

/** @param {string} outcome @param {number} payout @param {number | null} rank @param {string | undefined} reason */
function settleLine(outcome, payout, rank, reason) {
	const place = placeWord(rank);
	if (outcome === "won") {
		const p = ["Won"];
		if (place) p.push(place);
		if (payout > 0) p.push(`+${payout} credits`);
		return p.join(" · ");
	}
	if (outcome === "lost") {
		const p = ["Beaten"];
		if (place) p.push(place);
		if (reason === "Fell") p.push("fell");
		else if (reason) p.push(String(reason));
		return p.join(" · ");
	}
	const p = ["Void"];
	if (reason === "refund") p.push("stake returned");
	else if (reason === "late") p.push("too late");
	else if (reason) p.push(String(reason));
	if (payout > 0) p.push(`+${payout} credits`);
	return p.join(" · ");
}

/** @param {HTMLElement} root */
export function mountRaceGame(root) {
	if (!root || root.dataset.mounted === "1") return;
	root.dataset.mounted = "1";
	// Build the DOM before binding handlers, or the track/pill listeners find nothing to attach to.
	ensureRaceShell(root);
	bindFormCardTips(document);
	bindRaceInfo(document);
	bindRaceBoardFold(document);
	const liveRegion = document.getElementById("race-live");
	let { wallet, storage } = loadWallet(safeLocalStorage());
	/** @type {LivePayload | null} */
	let live = getCachedLive();
	let stage = "OPEN";
	let activeKey = raceKey(live);
	let selectedId = wallet.selectedRunner ?? "";
	/** @type {Record<string, number>} */
	let laneStakes = { ...wallet.pendingStakes };
	let awaitingJudges = false;
	let lockedHeld = false;
	let settleNote = "";
	/** @type {number | null} */
	let pendingDisplayBalance = null;
	/** @type {string} */
	let pendingSettleAnnounce = "";
	/** @type {ReturnType<typeof setTimeout> | null} */
	let runTimer = null;
	/** @type {ReturnType<typeof setTimeout> | null} */
	let outcomeTimer = null;
	let runStart = 0;
	/** @type {Record<string, number[]>} */
	let waypoints = {};
	/** @type {import("./race-engine.js").RankResult | null} */
	let ranking = null;
	/** Visual chips held on lanes after wallet settle until the scorecard clears. */
	/** @type {Record<string, number>} */
	let tableStakes = {};
	/** Per-lane settle cue while tableStakes are held (win→PICK, lose→track). */
	/** @type {Record<string, "won" | "lost" | "void">} */
	let tableSettle = {};
	/** @type {"win" | "lose" | null} */
	let outcomeCue = null;
	/**
	 * Form-slot settle board (winner + tickets). Cleared after OUTCOME_HOLD_MS.
	 * @type {{
	 *   winnerId: string;
	 *   winnerName: string;
	 *   winnerMs: number | null;
	 *   bets: Array<{
	 *     id: string;
	 *     name: string;
	 *     place: number | null;
	 *     stake: number;
	 *     payout: number;
	 *     outcome: "won" | "lost" | "void";
	 *   }>;
	 * } | null}
	 */
	let scorecard = null;

	const announce = (msg) => {
		if (liveRegion instanceof HTMLElement && msg) liveRegion.textContent = msg;
	};

	/** Daily refresh: first look each local day tops the bank back up (also catches tabs left open past midnight). */
	const dailyRefill = () => {
		const r = applyDailyRefill(wallet, storage);
		wallet = r.wallet;
		if (r.added > 0) announce(`Daily refill: +${r.added} credits.`);
	};
	dailyRefill();

	const pickRunnerId = (id, { persist = true } = {}) => {
		const next = id || "";
		if (next === selectedId) return;
		selectedId = next;
		if (persist) wallet = saveSelectedRunner(wallet, next || null, storage);
	};

	const lockAt = () => {
		const t = nextPollAt();
		if (t == null) return Date.now() + 60_000 - LOCK_LEAD_MS;
		return t - LOCK_LEAD_MS;
	};

	const applyClockStage = () => {
		const closed = trackClosed(live);
		const now = Date.now();
		const pollAt = nextPollAt();
		const lockMs = lockAt();
		let nextStage = stage;
		let nextHeld = lockedHeld;
		let nextAwait = awaitingJudges;
		if (closed) {
			nextStage = "OPEN";
			nextHeld = false;
			nextAwait = false;
		} else if (stage !== "RUNNING" && stage !== "RESULT") {
			if (lockedHeld || stage === "LOCKED") {
				nextStage = "LOCKED";
				nextHeld = true;
				nextAwait = pollAt != null && now >= pollAt + 2500;
			} else if (now >= lockMs) {
				nextStage = "LOCKED";
				nextHeld = true;
				nextAwait = false;
			} else {
				nextStage = "OPEN";
				nextHeld = false;
				nextAwait = false;
			}
		}
		stage = nextStage;
		lockedHeld = nextHeld;
		awaitingJudges = nextAwait;
	};

	const clearOutcomeTimers = () => {
		if (outcomeTimer) clearTimeout(outcomeTimer);
		outcomeTimer = null;
	};

	const clearOutcomeCue = () => {
		outcomeCue = null;
		scorecard = null;
		tableSettle = {};
		root.classList.remove("race-outcome-win", "race-outcome-lose", "race-bank-payout");
	};

	/**
	 * Settle `bets` into the wallet and queue the announcement.
	 * @param {import("./race-engine.js").RaceBet[]} bets
	 * @param {(bet: import("./race-engine.js").RaceBet) => import("./race-engine.js").SettlementResult} settle
	 * @param {string} keyPrefix
	 */
	const settleBets = (bets, settle, keyPrefix) => {
		pendingDisplayBalance = wallet.balance;
		if (!bets.length) return;
		const msg = bets
			.map((bet) => {
				const r = settle(bet);
				wallet = applySettlement(wallet, r, settlementKey(keyPrefix, bet.serviceId), storage);
				return settleLine(r.outcome, r.payout, r.rank, r.reason);
			})
			.join(" · ");
		// Broke top-up clears pending in the wallet — keep lane piles in sync.
		laneStakes = { ...wallet.pendingStakes };
		pendingSettleAnnounce = msg;
		settleNote = msg;
	};

	/** Pay open bets against the ranking just shown so the next race starts from a clean slate. */
	const settleOpenAgainstShown = () => {
		const shown = ranking;
		if (!hasOpenBets(wallet) || !shown) return;
		settleBets([...wallet.openBets], (bet) => settleFromRanking(bet, shown), `${activeKey}|fin`);
	};

	const laneStakeEl = (id) => root.querySelector(`.race-lane[data-runner="${CSS.escape(id)}"] .race-lane-stake`);
	const bankEl = () => root.querySelector(".race-bank-icon");
	const laneTrackEl = (id) => root.querySelector(`.race-lane[data-runner="${CSS.escape(id)}"] .race-marker`);

	/**
	 * Prefer won > void > lost when several tickets share a lane.
	 * @param {"won" | "lost" | "void"} a
	 * @param {"won" | "lost" | "void"} b
	 */
	const preferSettle = (a, b) => {
		const rank = { won: 2, void: 1, lost: 0 };
		return (rank[b] ?? 0) > (rank[a] ?? 0) ? b : a;
	};

	/**
	 * Hold the form-slot scorecard; win chips jump into PICK, lose chips onto the track.
	 * @param {Record<string, number>} held
	 * @param {Record<string, "won" | "lost" | "void">} settleByLane
	 * @param {boolean} won
	 * @param {boolean} hadOpen
	 */
	const holdScorecard = (held, settleByLane, won, hadOpen) => {
		tableSettle = { ...settleByLane };
		outcomeCue = hadOpen ? (won ? "win" : "lose") : null;
		root.classList.toggle("race-outcome-win", outcomeCue === "win");
		root.classList.toggle("race-outcome-lose", outcomeCue === "lose");
		const ids = Object.keys(held);
		const anyPay = ids.some((id) => {
			const o = settleByLane[id];
			return o === "won" || o === "void";
		});
		if (anyPay) {
			pendingDisplayBalance = null;
			root.classList.add("race-bank-payout");
		}
		if (!prefersReducedMotion()) {
			for (const id of ids) {
				const from = laneStakeEl(id);
				const outcome = settleByLane[id] ?? "lost";
				if (outcome === "lost") flyCoins(root, from, laneTrackEl(id));
				else flyCoins(root, from, bankEl());
			}
		}
		render();
		const hold = prefersReducedMotion() ? OUTCOME_HOLD_REDUCED_MS : OUTCOME_HOLD_MS;
		outcomeTimer = setTimeout(() => {
			tableStakes = {};
			clearOutcomeCue();
			pendingDisplayBalance = null;
			render();
			outcomeTimer = null;
		}, hold);
	};

	const finishRunning = () => {
		if (runTimer) clearTimeout(runTimer);
		runTimer = null;
		clearOutcomeTimers();
		clearOutcomeCue();
		stage = "RESULT";
		lockedHeld = false;
		awaitingJudges = false;
		const rank = ranking?.order ?? [];
		const orderTxt = rank.map((r, i) => `${i + 1}. ${svcName(live, r.id)} ${r.score}ms`).join(" · ");
		wallet = savePendingStakes(wallet, laneStakes, storage);
		/** @type {Record<string, number>} */
		const held = {};
		/** @type {NonNullable<typeof scorecard>["bets"]} */
		const betRows = [];
		/** @type {Record<string, "won" | "lost" | "void">} */
		const settleByLane = {};
		for (const bet of wallet.openBets) {
			held[bet.serviceId] = Math.floor((held[bet.serviceId] ?? 0) + bet.stake);
			const settled = ranking ? settleFromRanking(bet, ranking) : { outcome: /** @type {const} */ ("void"), payout: bet.stake, rank: null };
			settleByLane[bet.serviceId] = settleByLane[bet.serviceId] ? preferSettle(settleByLane[bet.serviceId], settled.outcome) : settled.outcome;
			const placeIdx = rank.findIndex((r) => r.id === bet.serviceId);
			betRows.push({
				id: bet.serviceId,
				name: svcName(live, bet.serviceId),
				place: placeIdx >= 0 ? placeIdx + 1 : settled.rank,
				stake: bet.stake,
				payout: settled.payout,
				outcome: settled.outcome,
			});
		}
		const winnerId = rank[0]?.id ?? "";
		const wonOpen = Boolean(winnerId && wallet.openBets.some((b) => b.kind === "win" && b.serviceId === winnerId));
		const hadOpen = wallet.openBets.length > 0;
		settleOpenAgainstShown();
		settleNote = /won|lost|void|beaten/i.test(settleNote) ? `${orderTxt} · ${settleNote}` : orderTxt;
		const won = wonOpen || /\bwon\b/i.test(pendingSettleAnnounce);
		const winner = winnerId ? svcName(live, winnerId) : "";
		announce([pendingSettleAnnounce && `Race settled. ${pendingSettleAnnounce}`, winner && `Race result. Winner ${winner} ${rank[0]?.score}ms`].filter(Boolean).join(" "));
		pendingSettleAnnounce = "";
		// No tickets → keep the runner form; scorecard is only for races the player bet.
		if (!hadOpen) {
			tableStakes = {};
			tableSettle = {};
			pendingDisplayBalance = null;
			scorecard = null;
			outcomeCue = null;
			root.classList.remove("race-outcome-win", "race-outcome-lose", "race-bank-payout");
			render();
			return;
		}
		// Keep gold on the lanes through the scorecard hold.
		tableStakes = { ...held };
		scorecard = {
			winnerId,
			winnerName: winner || "—",
			winnerMs: rank[0]?.score ?? null,
			bets: betRows,
		};
		holdScorecard(held, settleByLane, won, true);
	};

	const startRunning = () => {
		clearOutcomeTimers();
		clearOutcomeCue();
		tableStakes = {};
		if (document.hidden || prefersReducedMotion()) {
			finishRunning();
			return;
		}
		ranking ??= live && rankRace(live);
		stage = "RUNNING";
		lockedHeld = false;
		awaitingJudges = false;
		runStart = Date.now();
		if (runTimer) clearTimeout(runTimer);
		runTimer = setTimeout(finishRunning, RUN_MS);
	};

	/** @param {boolean} [quiet] @returns {boolean} */
	const lockLanes = (quiet) => {
		if (!live || trackClosed(live) || totalPendingStakes(laneStakes) <= 0) return false;
		const rows = oddsFor(live);
		/** @type {import("./race-engine.js").RaceBet[]} */
		const bets = [];
		for (const [id, raw] of Object.entries(laneStakes)) {
			const stake = Math.floor(raw);
			const row = rows.find((x) => x.id === id);
			if (stake > 0 && row) bets.push({ raceKey: activeKey, serviceId: id, stake, kind: "win", winOdds: row.win, placedAt: new Date().toISOString() });
		}
		if (!bets.length) return false;
		const res = placeBets(wallet, bets, storage);
		if (!res.ok) return false;
		wallet = res.wallet;
		laneStakes = {};
		wallet = savePendingStakes(wallet, laneStakes, storage);
		if (!quiet) announce(`Placed: ${bets.map((b) => svcName(live, b.serviceId)).join(", ")}`);
		return true;
	};

	/** @param {LivePayload | null} next @param {{ onLoad?: boolean }} [opts] */
	const onNewSnapshot = (next, opts) => {
		if (!next?.generated_at) return;
		if (activeKey && !isNewerRace(activeKey, next)) return;
		settleNote = "";
		// The clock hit zero: chips on the lanes ride this race at the odds that were
		// on screen (same as pressing Place bet at the last second — still blind).
		if (!opts?.onLoad && live && !trackClosed(live) && totalPendingStakes(laneStakes) > 0) {
			const names = Object.keys(laneStakes).map((id) => svcName(live, id));
			if (lockLanes(true)) announce(`They're off. Your chips ride on ${names.join(", ")}.`);
		}
		// Defer wallet settle until finishRunning so locked chips stay on the lanes
		// through the race; settleOpenAgainstShown pays them when the animation ends.
		live = next;
		activeKey = raceKey(next);
		ranking = rankRace(next);
		waypoints = raceWaypoints(activeKey, ranking.order);
		lockedHeld = false;
		awaitingJudges = false;
		if (opts?.onLoad) {
			settleNote = "decided on load";
		}
		// Animate this probe (also for spectators with no chips down).
		startRunning();
	};

	/** @param {LivePayload | null} payload */
	const onLive = (payload) => {
		if (payload === null) {
			live = getCachedLive();
			render();
			return;
		}
		if (!payload.generated_at) return;
		const key = raceKey(payload);
		if (key === activeKey && stage !== "LOCKED") {
			live = payload;
			render();
			return;
		}
		if (activeKey && isNewerRace(activeKey, payload)) {
			onNewSnapshot(payload);
		} else if (!activeKey) {
			settleNote = "";
			live = payload;
			activeKey = key;
			ranking = rankRace(payload);
			waypoints = raceWaypoints(activeKey, ranking.order);
			stage = "OPEN";
			lockedHeld = false;
			render();
		} else {
			live = payload;
			if (stage === "LOCKED") awaitingJudges = true;
		}
		render();
	};

	const lanePos = (id) => {
		const idx = ranking?.order.findIndex((r) => r.id === id) ?? -1;
		const n = ranking?.order.length || 1;
		const finish = idx < 0 ? 0.05 : n <= 1 ? 1 : 1 - idx / (n - 1);
		if (stage === "OPEN" || stage === "LOCKED") return 0.05;
		if (stage === "RESULT") return finish;
		if (stage !== "RUNNING" || !ranking) return finish;
		const w = waypoints[id] ?? [0.15, 0.45, 0.7, finish];
		const t = Math.min(1, (Date.now() - runStart) / RUN_MS);
		const seg = Math.min(w.length - 1, Math.floor(t * w.length));
		const local = t * w.length - seg;
		const a = w[seg] ?? 0;
		const b = w[Math.min(seg + 1, w.length - 1)] ?? finish;
		return Math.max(0.05, a + (b - a) * local);
	};

	/** Open + held table stakes — visible through the race and the post-settle outcome beat. */
	const openStakeOn = (id) => Math.floor(tableStakes[id] ?? 0) + wallet.openBets.filter((b) => b.serviceId === id).reduce((sum, b) => sum + b.stake, 0);

	/**
	 * Odds, heat and runner cards only change with a new snapshot or ranking, but render runs every 250ms.
	 * @type {{ live: LivePayload | null | undefined; ranking: typeof ranking | undefined; rank: import("./race-engine.js").RankResult; rows: import("./race-engine.js").RunnerOdds[]; odds: Map<string, number>; heatOf: Map<string, number>; cards: Map<string, string> } | null}
	 */
	let derived = null;
	const derive = () => {
		if (derived && derived.live === live && derived.ranking === ranking) return derived;
		const rank = ranking ?? rankRace(live);
		const rows = oddsFor(live);
		const odds = new Map(rows.map((o) => [o.id, o.win]));
		// 0 = best chance (green) … 1 = worst (red); scratched runners are red.
		const heatOf = new Map([...rows].sort((x, y) => x.win - y.win).map((o, i, all) => [o.id, all.length > 1 ? i / (all.length - 1) : 0]));
		// Favourite/Contender/Outsider follow the odds (shortest price = favourite), not who leads the race.
		// Tier comes from the price: shortest = Favourite (0), 10/1 or shorter = Contender (1), longer = Outsider (3).
		const shortest = Math.min(...rows.map((o) => o.win));
		const oddsPlace = new Map(rows.map((o) => [o.id, o.win <= shortest ? 0 : o.win <= CONTENDER_MAX_WIN ? 1 : 3]));
		/** @type {Map<string, string>} */
		const cards = new Map();
		for (const s of live?.services ?? []) {
			const winLabel = odds.has(s.id) ? oddsLabel(/** @type {number} */ (odds.get(s.id))) : "—";
			cards.set(s.id, buildFormCardText(s, oddsPlace.get(s.id) ?? rows.length, live, winLabel, svcName(live, s.id)));
		}
		derived = { live, ranking, rank, rows, odds, heatOf, cards };
		return derived;
	};

	const render = () => {
		applyClockStage();
		const closed = trackClosed(live);
		const { rank, rows, odds, heatOf, cards } = derive();
		const leader = rank.order[0]?.id ?? "";
		const outSet = new Set(rank.out);
		const placeOf = new Map(rank.order.map((r, i) => [r.id, i]));
		const byId = (a, b) => String(a.id).localeCompare(String(b.id));
		// Keep lane order stable through RESULT so the frozen PICK does not
		// appear to jump horses when the field would otherwise reshuffle by place.
		const sortedServices = [...(live?.services ?? [])].sort(byId);
		const pickableIds = sortedServices.filter((s) => !outSet.has(s.id)).map((s) => ({ id: s.id }));
		if (pickableIds.length && !pickableIds.some((r) => r.id === selectedId)) {
			pickRunnerId(favouriteRunnerId(pickableIds, rows));
		}
		const hasOpen = hasOpenBets(wallet);
		const runners = sortedServices.map((s) => {
			const out = outSet.has(s.id);
			const placeIdx = placeOf.get(s.id) ?? -1;
			const ranked = placeIdx >= 0 ? rank.order[placeIdx] : null;
			const win = odds.get(s.id);
			const pending = Math.floor(laneStakes[s.id] ?? 0);
			return {
				id: s.id,
				name: svcName(live, s.id),
				winOdds: win != null ? oddsLabel(win) : "—",
				heat: heatOf.get(s.id) ?? 1,
				formTip: cards.get(s.id) ?? "",
				out,
				leader: s.id === leader && !out && (stage === "RUNNING" || stage === "RESULT"),
				lane: lanePos(s.id),
				place: stage === "RESULT" && placeIdx >= 0 ? placeIdx + 1 : null,
				photo: Boolean(ranked?.photo),
				latencyMs: ranked?.score ?? (s.latency_ms != null && s.latency_ms > 0 ? s.latency_ms : null),
				selected: s.id === selectedId,
				stake: Math.floor(openStakeOn(s.id)) + pending,
				stakePending: pending,
				nextStake: hasOpen && pending > 0,
				stakeSettle: tableSettle[s.id] ?? null,
			};
		});
		const now = Date.now();
		const toLock = Math.max(0, lockAt() - now);
		const canBet = betsOpen(closed, stage, hasOpen);
		const holdingTable = Object.keys(tableStakes).length > 0;
		const displayBalance = holdingTable && pendingDisplayBalance != null ? pendingDisplayBalance : balanceShownInUI(stage, wallet.balance, pendingDisplayBalance);
		// Chips stay pending on the lanes until the clock hits zero, then ride the race.
		const pot = totalPendingStakes(laneStakes);
		const clockMs = Math.max(0, (nextPollAt() ?? now + 60_000) - now);
		const clockLabel = closed ? "Track closed" : stage === "RUNNING" ? "Racing!" : awaitingJudges ? "Judging…" : "Next race";
		root.dataset.msToLock = String(toLock);
		paintRaceView(root, {
			stage,
			trackClosed: closed,
			runners,
			// placeBets already took open stakes out of the balance; only the unplaced pot is pending.
			credits: Math.max(0, displayBalance - pot),
			canAddToPot: canBet && potAddAmount(displayBalance, pot) > 0 && Boolean(selectedId),
			canBet,
			canCancel: (pot > 0 && canBet) || (hasOpen && stage !== "RUNNING"),
			hasOpenBet: hasOpen,
			outcomeCue,
			scorecard,
			resultSrText: stage === "RESULT" ? settleNote : "",
			pointerEnabled: canBet && runners.some((r) => r.id === selectedId),
			clockMs,
			clockLabel,
		});
	};

	const onStorage = (ev) => {
		if (ev.key != null && ev.key !== WALLET_KEY) return;
		({ wallet, storage } = loadWallet(safeLocalStorage()));
		laneStakes = { ...wallet.pendingStakes };
		if (wallet.selectedRunner) selectedId = wallet.selectedRunner;
		render();
	};

	const raiseOnSelected = () => {
		if (!selectedId) return;
		applyClockStage();
		const closed = trackClosed(live);
		const hasOpen = hasOpenBets(wallet);
		if (!betsOpen(closed, stage, hasOpen)) return;
		const pot = totalPendingStakes(laneStakes);
		const add = potAddAmount(balanceShownInUI(stage, wallet.balance, pendingDisplayBalance), pot, POT_CHIP);
		if (add <= 0) {
			announce("No credits left to raise.");
			return;
		}
		const id = selectedId;
		laneStakes = { ...laneStakes, [id]: Math.floor((laneStakes[id] ?? 0) + add) };
		wallet = savePendingStakes(wallet, laneStakes, storage);
		render();
		flyCoins(root, bankEl(), laneStakeEl(id));
		announce(`${formatCredits(laneStakes[id])} on ${svcName(live, id)}`);
	};

	/** @param {string} id */
	const takeBack = (id) => {
		if (!(laneStakes[id] > 0)) return;
		const ho = hasOpenBets(wallet);
		if (!betsOpen(trackClosed(live), stage, ho)) return;
		const from = laneStakeEl(id);
		const { [id]: _gone, ...rest } = laneStakes;
		laneStakes = rest;
		wallet = savePendingStakes(wallet, laneStakes, storage);
		flyCoins(root, from, bankEl());
		render();
		announce(`Credits on ${svcName(live, id)} returned`);
	};

	bindRunnerTrack(root, {
		onPick(id) {
			pickRunnerId(id);
			render();
		},
		onUnstake: takeBack,
	});
	bindBackPointer(root, {
		onPick(id) {
			pickRunnerId(id);
			render();
		},
		onRaise: raiseOnSelected,
		onUnstake: takeBack,
	});

	root.addEventListener("click", (ev) => {
		const t = ev.target;
		if (!(t instanceof Element)) return;
		if (t.closest(".race-cancel-bet")) {
			ev.preventDefault();
			const pending = totalPendingStakes(laneStakes);
			if (pending > 0 && !hasOpenBets(wallet)) {
				laneStakes = {};
				wallet = savePendingStakes(wallet, laneStakes, storage);
				announce("Bets cleared");
			} else {
				wallet = cancelBet(wallet, storage);
				laneStakes = {};
				wallet = savePendingStakes(wallet, laneStakes, storage);
				announce("Bets cleared");
			}
			render();
			return;
		}
	});

	document.addEventListener("pp-live", (ev) => {
		onLive(/** @type {CustomEvent} */ (ev).detail ?? null);
	});
	addEventListener("storage", onStorage);
	document.addEventListener("visibilitychange", () => {
		if (document.hidden && stage === "RUNNING") finishRunning();
		if (!document.hidden) dailyRefill();
		render();
	});

	// render() advances the clock stage itself; one pass per tick is enough.
	setInterval(() => {
		if (!document.hidden) render();
	}, 250);

	const cached = getCachedLive();
	if (hasOpenBets(wallet) && wallet.openBets.some((b) => isNewerRace(b.raceKey, cached))) {
		onNewSnapshot(cached, { onLoad: true });
	}
	onLive(live);
}

export function _raceGameConstantsForTests() {
	return { LOCK_LEAD_MS, RUN_MS, POT_CHIP };
}
