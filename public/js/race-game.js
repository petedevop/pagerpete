// @ts-check
import { getCachedLive, nextPollAt, shouldShowQuota, shouldShowStale } from "./api.js?v=8cd448347fb8";
import { prefersReducedMotion } from "./motion.js?v=439279e0bba4";
import { buildFormCardText, CONTENDER_MAX_WIN, isNewerRace, oddsFor, oddsLabel, raceKey, raceWaypoints, rankRace } from "./race-engine.js?v=aae858b80d65";
import { bindRaceBoardFold, bindRaceInfo, ensureRaceShell, paintRaceView } from "./race-view.js?v=72827c119f00";

const LOCK_LEAD_MS = 0;
const RUN_MS = 10_000;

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

/** @param {HTMLElement} root */
export function mountRaceGame(root) {
	if (!root || root.dataset.mounted === "1") return;
	root.dataset.mounted = "1";
	ensureRaceShell(root);
	bindRaceInfo(document);
	bindRaceBoardFold(document);
	const liveRegion = document.getElementById("race-live");
	/** @type {LivePayload | null} */
	let live = getCachedLive();
	let stage = "OPEN";
	let activeKey = raceKey(live);
	let awaitingJudges = false;
	let lockedHeld = false;
	let settleNote = "";
	/** @type {ReturnType<typeof setTimeout> | null} */
	let runTimer = null;
	let runStart = 0;
	/** @type {Record<string, number[]>} */
	let waypoints = {};
	/** @type {import("./race-engine.js").RankResult | null} */
	let ranking = null;

	const announce = (msg) => {
		if (liveRegion instanceof HTMLElement && msg) liveRegion.textContent = msg;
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

	const finishRunning = () => {
		if (runTimer) clearTimeout(runTimer);
		runTimer = null;
		stage = "RESULT";
		lockedHeld = false;
		awaitingJudges = false;
		const rank = ranking?.order ?? [];
		const winner = rank[0];
		settleNote = winner ? `Race result. Winner ${svcName(live, winner.id)} ${winner.score}ms` : rank.map((r, i) => `${i + 1}. ${svcName(live, r.id)} ${r.score}ms`).join(" · ");
		announce(settleNote);
		render();
	};

	const startRunning = () => {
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

	/** @param {LivePayload | null} next @param {{ onLoad?: boolean }} [opts] */
	const onNewSnapshot = (next, opts) => {
		if (!next?.generated_at) return;
		if (activeKey && !isNewerRace(activeKey, next)) return;
		settleNote = "";
		live = next;
		activeKey = raceKey(next);
		ranking = rankRace(next);
		waypoints = raceWaypoints(activeKey, ranking.order);
		lockedHeld = false;
		awaitingJudges = false;
		if (opts?.onLoad) settleNote = "decided on load";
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

	/**
	 * @type {{ live: LivePayload | null | undefined; ranking: typeof ranking | undefined; rank: import("./race-engine.js").RankResult; rows: import("./race-engine.js").RunnerOdds[]; odds: Map<string, number>; heatOf: Map<string, number>; cards: Map<string, string> } | null}
	 */
	let derived = null;
	const derive = () => {
		if (derived && derived.live === live && derived.ranking === ranking) return derived;
		const rank = ranking ?? rankRace(live);
		const rows = oddsFor(live);
		const odds = new Map(rows.map((o) => [o.id, o.win]));
		const heatOf = new Map([...rows].sort((x, y) => x.win - y.win).map((o, i, all) => [o.id, all.length > 1 ? i / (all.length - 1) : 0]));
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
		const { rank, odds, heatOf, cards } = derive();
		const leaderId = rank.order[0]?.id ?? "";
		const outSet = new Set(rank.out);
		const placeOf = new Map(rank.order.map((r, i) => [r.id, i]));
		const byId = (a, b) => String(a.id).localeCompare(String(b.id));
		const sortedServices = [...(live?.services ?? [])].sort(byId);
		const runners = sortedServices.map((s) => {
			const out = outSet.has(s.id);
			const placeIdx = placeOf.get(s.id) ?? -1;
			const ranked = placeIdx >= 0 ? rank.order[placeIdx] : null;
			const win = odds.get(s.id);
			return {
				id: s.id,
				name: svcName(live, s.id),
				winOdds: win != null ? oddsLabel(win) : "—",
				heat: heatOf.get(s.id) ?? 1,
				formTip: cards.get(s.id) ?? "",
				out,
				leader: s.id === leaderId && !out && (stage === "RUNNING" || stage === "RESULT"),
				lane: lanePos(s.id),
				place: stage === "RESULT" && placeIdx >= 0 ? placeIdx + 1 : null,
				photo: Boolean(ranked?.photo),
				latencyMs: ranked?.score ?? (s.latency_ms != null && s.latency_ms > 0 ? s.latency_ms : null),
				selected: false,
				stake: 0,
				stakePending: 0,
				nextStake: false,
				stakeSettle: null,
			};
		});
		const now = Date.now();
		const clockMs = Math.max(0, (nextPollAt() ?? now + 60_000) - now);
		const clockLabel = closed ? "Track closed" : stage === "RUNNING" ? "Racing!" : awaitingJudges ? "Judging…" : "Next race";
		paintRaceView(root, {
			stage,
			trackClosed: closed,
			runners,
			credits: 0,
			canAddToPot: false,
			canBet: false,
			canCancel: false,
			hasOpenBet: false,
			outcomeCue: null,
			scorecard: null,
			resultSrText: stage === "RESULT" ? settleNote : "",
			pointerEnabled: false,
			leaderId,
			clockMs,
			clockLabel,
		});
	};

	document.addEventListener("pp-live", (ev) => {
		onLive(/** @type {CustomEvent} */ (ev).detail ?? null);
	});
	document.addEventListener("visibilitychange", () => {
		if (document.hidden && stage === "RUNNING") finishRunning();
		render();
	});

	setInterval(() => {
		if (!document.hidden) render();
	}, 250);

	onLive(live);
}

export function _raceGameConstantsForTests() {
	return { LOCK_LEAD_MS, RUN_MS, POT_CHIP: 1 };
}
