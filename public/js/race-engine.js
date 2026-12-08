// @ts-check

/** Form (24h median, or recent median) never counts as faster than this. */
export const FORM_FLOOR_MS = 10;
export const ODDS_SOFTEN_K = 0.7;
/** Payout quote above fair 1/p so wins land a bit player-favourable. */
export const PLAYER_PAYOUT_K = 1.12;
export const ODDS_MIN = 1.1;
export const ODDS_MAX = 50;
export const ODDS_STEP = 0.1;
/** Decimal win price at or under which a non-favourite is a Contender (11 = 10/1). */
export const CONTENDER_MAX_WIN = 11;
const FRAC = "1/10,1/9,1/8,1/7,1/6,1/5,1/4,1/3,1/2,2/5,4/5,1/1,2/1,5/2,3/1,4/1,6/1,8/1,10/1,12/1,14/1,16/1,20/1,25/1,33/1,40/1";
/** Fractional odds ladder, shortest first. */
const LADDER = FRAC.split(",").map((t) => {
	const [n, d] = t.split("/").map(Number);
	return { n, d, x: 1 + n / d };
});
export function clampOdds(raw) {
	const v = Math.max(ODDS_MIN, Math.min(ODDS_MAX, raw));
	return Math.round((v + 1e-9) / ODDS_STEP) * ODDS_STEP;
}
export function snapStrikeOdds(raw) {
	const c = clampOdds(raw);
	let best = LADDER[0];
	let dist = Infinity;
	for (const e of LADDER) {
		const d = Math.abs(e.x - c);
		if (d < dist) {
			best = e;
			dist = d;
		}
	}
	return best.x;
}
export function oddsLabel(decimal) {
	if (!Number.isFinite(decimal)) return "—";
	const e = LADDER.find((f) => Math.abs(f.x - decimal) < 1e-9);
	if (!e) return "—";
	return e.n === 1 && e.d === 1 ? "evens" : `${e.n}/${e.d}`;
}
export const RECENT_SAMPLES_FOR_ODDS = 10;
/** Void settlement if the deciding snapshot is this many ms after the bet race. */
export const SETTLE_VOID_AFTER_MS = 6 * 60 * 1000;
/** Photo finish / score blur window in ms. */
export const PHOTO_FINISH_MS = 5;
export const SCORE_BLUR_MS = PHOTO_FINISH_MS;
export const WAYPOINT_COUNT = 4;

/**
 * @typedef {import("./api.js").LivePayload} LivePayload
 * @typedef {{
 *   id: string;
 *   score: number;
 *   formMs: number;
 *   block: number | null;
 *   photo: boolean;
 * }} RankedRunner
 * @typedef {{
 *   order: RankedRunner[];
 *   out: string[];
 *   margin: number | null;
 *   photoFinish: boolean;
 * }} RankResult
 * @typedef {{
 *   id: string;
 *   p: number;
 *   win: number;
 * }} RunnerOdds
 * @typedef {{
 *   raceKey: string;
 *   serviceId: string;
 *   stake: number;
 *   kind: "win" | "place";
 *   winOdds: number;
 *   placeOdds?: number;
 *   placedAt: string;
 * }} RaceBet
 * @typedef {{
 *   outcome: "won" | "lost" | "void";
 *   payout: number;
 *   rank: number | null;
 *   reason?: string;
 * }} SettlementResult
 * @typedef {"firm" | "good" | "soft" | "heavy"} Going
 * @typedef {"fast" | "steady" | "slow" | "unknown"} Gear
 */

/**
 * @param {LivePayload | null | undefined} live
 * @returns {string}
 */
export function raceKey(live) {
	const g = live?.generated_at;
	return typeof g === "string" ? g : "";
}

/**
 * @param {string} key
 * @param {LivePayload | null | undefined} live
 * @returns {boolean}
 */
export function isNewerRace(key, live) {
	if (!key || !live?.generated_at) return false;
	const prev = Date.parse(key);
	const next = Date.parse(live.generated_at);
	if (Number.isNaN(prev) || Number.isNaN(next)) return false;
	return next > prev;
}

/**
 * @param {{ status?: string; block?: number; lag?: number | null }} s
 * @param {number | undefined} head
 * @returns {number | null}
 */
export function serviceBlock(s, head) {
	if (s.status === "down") return null;
	if (s.block != null && Number.isFinite(s.block)) return s.block;
	if (head != null && s.lag != null && Number.isFinite(s.lag)) return head - s.lag;
	return null;
}

/**
 * @param {LivePayload["services"][0]} s
 * @returns {boolean}
 */
export function isOutOfRace(s) {
	const lat = s.latency_ms;
	return s.status === "down" || s.status === "limited" || s.chain_ok === false || lat == null || !(lat > 0);
}

/**
 * @param {LivePayload["services"][0]} s
 * @param {number | undefined} head
 */
export function isStaleRunner(s, head) {
	// One block behind is normal timing between probes; stale means 2+ blocks behind.
	const lag = s.lag ?? 0;
	if (lag >= 2) return true;
	if (head != null && Number.isFinite(head)) {
		const block = serviceBlock(s, head);
		if (block != null && head - block >= 2) return true;
	}
	return false;
}

/**
 * Good probe times from `recent` (oldest first).
 * @param {LivePayload["services"][0]} s
 * @returns {number[]}
 */
function goodMs(s) {
	/** @type {number[]} */
	const ms = [];
	for (const row of s.recent ?? []) {
		if (!row || row[0] !== 1) continue;
		const v = row[1];
		if (v != null && Number.isFinite(v) && v > 0) ms.push(v);
	}
	return ms;
}

/**
 * Runner form: 24-hour median response (`form_ms` from the probe job), floored.
 * Falls back to the median of recent good probes (~30 min), then to the current
 * response when there is no history.
 * @param {LivePayload["services"][0]} s
 * @returns {number}
 */
export function formMs(s) {
	const day = s.form_ms;
	if (day != null && Number.isFinite(day) && day > 0) return Math.max(FORM_FLOOR_MS, day);
	const ms = goodMs(s);
	const base = ms.length ? median(ms) : (s.latency_ms ?? 0);
	return Math.max(FORM_FLOOR_MS, base);
}

/**
 * Flat sprint: lowest latency_ms wins. Score is the ping in ms.
 * @param {LivePayload | null | undefined} live
 * @returns {RankResult}
 */
export function rankRace(live) {
	const head = live?.head?.block;
	const services = live?.services ?? [];
	/** @type {RankedRunner[]} */
	const order = [];
	/** @type {string[]} */
	const out = [];
	for (const s of services) {
		if (isOutOfRace(s)) {
			out.push(s.id);
			continue;
		}
		const lat = /** @type {number} */ (s.latency_ms);
		order.push({
			id: s.id,
			score: lat,
			formMs: formMs(s),
			block: serviceBlock(s, head),
			photo: false,
		});
	}
	const svcById = new Map(services.map((s) => [s.id, s]));
	order.sort((a, b) => {
		const aStale = isStaleRunner(/** @type {LivePayload["services"][0]} */ (svcById.get(a.id)), head);
		const bStale = isStaleRunner(/** @type {LivePayload["services"][0]} */ (svcById.get(b.id)), head);
		if (aStale !== bStale) return aStale ? 1 : -1;
		if (a.score !== b.score) return a.score - b.score;
		const ab = a.block ?? -Infinity;
		const bb = b.block ?? -Infinity;
		if (ab !== bb) return bb - ab;
		return a.id.localeCompare(b.id);
	});
	let margin = null;
	let photoFinish = false;
	if (order.length >= 2) {
		margin = order[1].score - order[0].score;
		photoFinish = margin <= PHOTO_FINISH_MS;
	}
	if (order.length) {
		const winMs = order[0].score;
		for (const r of order) {
			r.photo = r.score - winMs <= PHOTO_FINISH_MS;
		}
	}
	return { order, out, margin, photoFinish };
}

/**
 * @param {number[]} values
 * @returns {number}
 */
function median(values) {
	if (!values.length) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	if (sorted.length % 2 === 1) return sorted[mid];
	return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Linear interpolation between order statistics.
 * @param {number[]} sorted ascending
 * @param {number} p percentile in (0, 1]
 */
function percentile(sorted, p) {
	if (!sorted.length) return 0;
	if (sorted.length === 1) return sorted[0];
	const pos = (sorted.length - 1) * p;
	const lo = Math.floor(pos);
	const hi = Math.ceil(pos);
	if (lo === hi) return sorted[lo];
	const w = pos - lo;
	return sorted[lo] * (1 - w) + sorted[hi] * w;
}

/**
 * @param {LivePayload["services"][0]} s
 * @returns {{ p50: number; p95: number; p99: number; jitterMs: number | null } | null}
 */
export function latencySpread(s) {
	const ms = goodMs(s);
	if (ms.length < 2) return null;
	const sorted = [...ms].sort((a, b) => a - b);
	const mid = median(sorted);
	const jitterMs = sorted.length >= 3 ? Math.round(median(sorted.map((v) => Math.abs(v - mid)))) : null;
	return {
		p50: Math.round(percentile(sorted, 0.5)),
		p95: Math.round(percentile(sorted, 0.95)),
		p99: Math.round(percentile(sorted, 0.99)),
		jitterMs,
	};
}

/**
 * Recent good pings + reliability for odds.
 * @param {LivePayload["services"][0]} s
 * @returns {{ samples: number[]; reliability: number }}
 */
function recentPace(s) {
	const recent = s.recent ?? [];
	const good = recent.filter((row) => row && row[0] === 1).length;
	const reliability = recent.length ? good / recent.length : 1;
	const tail = goodMs(s).slice(-RECENT_SAMPLES_FOR_ODDS);
	const samples = tail.length ? tail : [formMs(s)];
	return { samples, reliability };
}

/**
 * @param {number} p
 * @returns {number}
 */
function quoteOdds(p) {
	if (!(p > 0)) return snapStrikeOdds(ODDS_MAX);
	return snapStrikeOdds((1 / p) * PLAYER_PAYOUT_K);
}

/**
 * @param {number[]} rawP
 * @returns {number[]}
 */
function softenProbabilities(rawP) {
	const k = ODDS_SOFTEN_K;
	const softened = rawP.map((p) => (p > 0 ? p ** k : 0));
	const sum = softened.reduce((a, b) => a + b, 0) || 1;
	return softened.map((p) => p / sum);
}

/** @param {number[]} samples @param {number} r */
function shareSlower(samples, r) {
	let n = 0;
	for (const x of samples) n += 1 / (1 + Math.exp(-(x - r) / SCORE_BLUR_MS));
	return n / samples.length;
}

/**
 * Flat win odds from recent absolute pings (player-favourable quote).
 * @param {LivePayload | null | undefined} live
 * @returns {RunnerOdds[]}
 */
export function oddsFor(live) {
	const services = (live?.services ?? []).filter((s) => !isOutOfRace(s));
	const meta = services.map((s) => ({ id: s.id, ...recentPace(s) }));
	const rawWin = meta.map((me, i) => {
		let sum = 0;
		for (const r of me.samples) {
			let beatAll = 1;
			for (let j = 0; j < meta.length; j += 1) {
				if (j === i) continue;
				const o = meta[j];
				beatAll *= o.reliability * shareSlower(o.samples, r) + (1 - o.reliability);
			}
			sum += beatAll;
		}
		return (me.reliability * sum) / me.samples.length || 1e-9;
	});
	const total = rawWin.reduce((a, x) => a + x, 0) || 1;
	const rawP = rawWin.map((x) => x / total);
	const softP = softenProbabilities(rawP);
	return meta.map(({ id }, i) => ({ id, p: softP[i], win: quoteOdds(softP[i]) }));
}

/**
 * Settle a bet against a finished ranking (same race the player just watched).
 * @param {RaceBet} bet
 * @param {RankResult | null | undefined} ranking
 * @returns {SettlementResult}
 */
export function settleFromRanking(bet, ranking) {
	if (!bet || !ranking?.order?.length) {
		return {
			outcome: "void",
			payout: bet?.stake ?? 0,
			rank: null,
			reason: "refund",
		};
	}
	if (ranking.out?.includes(bet.serviceId)) {
		return { outcome: "lost", payout: 0, rank: null, reason: "Fell" };
	}
	const idx = ranking.order.findIndex((r) => r.id === bet.serviceId);
	if (idx < 0) {
		return { outcome: "void", payout: bet.stake, rank: null, reason: "refund" };
	}
	const rank = idx + 1;
	if (bet.kind === "win") {
		if (rank === 1) {
			return {
				outcome: "won",
				payout: Math.floor(bet.stake * bet.winOdds),
				rank,
			};
		}
		return { outcome: "lost", payout: 0, rank };
	}
	if (bet.kind === "place") {
		if (bet.placeOdds == null) {
			return { outcome: "void", payout: bet.stake, rank, reason: "refund" };
		}
		const placeOdds = bet.placeOdds;
		if (rank <= 3) {
			return {
				outcome: "won",
				payout: Math.floor(bet.stake * placeOdds),
				rank,
			};
		}
		return { outcome: "lost", payout: 0, rank };
	}
	return { outcome: "void", payout: bet.stake, rank, reason: "refund" };
}

/**
 * @param {RaceBet} bet
 * @param {LivePayload | null | undefined} nextLive
 * @param {number} [nowMs]
 * @returns {SettlementResult}
 */
export function settleBet(bet, nextLive, nowMs = Date.now()) {
	if (!bet || !nextLive?.generated_at) {
		return {
			outcome: "void",
			payout: bet?.stake ?? 0,
			rank: null,
			reason: "refund",
		};
	}
	const betAt = Date.parse(bet.raceKey);
	const nextAt = Date.parse(nextLive.generated_at);
	if (Number.isNaN(betAt) || Number.isNaN(nextAt) || nextAt <= betAt) {
		return { outcome: "void", payout: bet.stake, rank: null, reason: "refund" };
	}
	if (nextAt - betAt > SETTLE_VOID_AFTER_MS) {
		return { outcome: "void", payout: bet.stake, rank: null, reason: "late" };
	}
	return settleFromRanking(bet, rankRace(nextLive));
}

/**
 * @param {number} seed
 * @returns {() => number}
 */
function mulberry32(seed) {
	let t = seed >>> 0;
	return () => {
		t += 0x6d2b79f5;
		let r = Math.imul(t ^ (t >>> 15), 1 | t);
		r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
		return ((r ^ (r >>> 14)) >>> 0) / 2 ** 32;
	};
}

/**
 * @param {string} text
 * @returns {number}
 */
function hashSeed(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i += 1) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}

/**
 * @param {string} raceKeyStr
 * @param {RankResult["order"]} ranking
 * @returns {Record<string, number[]>}
 */
export function raceWaypoints(raceKeyStr, ranking) {
	/** @type {Record<string, number[]>} */
	const out = {};
	const n = ranking.length;
	for (let idx = 0; idx < ranking.length; idx += 1) {
		const r = ranking[idx];
		const finish = n <= 1 ? 1 : 1 - idx / (n - 1);
		const rnd = mulberry32(hashSeed(`${raceKeyStr}|${r.id}`));
		/** @type {number[]} */
		const pts = [0.05];
		for (let i = 1; i < WAYPOINT_COUNT - 1; i += 1) {
			const t = i / (WAYPOINT_COUNT - 1);
			const target = 0.05 + (finish - 0.05) * t;
			const jitter = (rnd() - 0.5) * 0.06;
			const next = Math.max(pts[pts.length - 1], Math.min(finish - 0.02, target + jitter));
			pts.push(next);
		}
		pts.push(finish);
		out[r.id] = pts;
	}
	return out;
}

/**
 * Racecard form figures: flat finishing places from recent probes (lowest ms wins).
 * Oldest first; "x" = scratched; minutes without data are skipped.
 * @param {LivePayload | null | undefined} live
 * @param {string} id
 * @param {number} [n]
 */
export function formFigures(live, id, n = 5) {
	const services = live?.services ?? [];
	const out = [];
	for (let k = n + 1; k >= 2; k -= 1) {
		/** @type {{ id: string; v: number }[]} */
		const field = [];
		let mine = "-";
		for (const s of services) {
			const row = (s.recent ?? [])[(s.recent ?? []).length - k];
			if (!row) continue;
			if (row[0] === 1 && row[1] != null && row[1] > 0) field.push({ id: s.id, v: row[1] });
			else if (s.id === id) mine = "x";
		}
		field.sort((a, b) => a.v - b.v);
		const i = field.findIndex((r) => r.id === id);
		out.push(i >= 0 ? String(i + 1) : mine);
	}
	return out.filter((f) => f !== "-").join("-");
}

/**
 * Typical swing around form: median absolute deviation of recent good probes, as % of their median.
 * @param {LivePayload["services"][0]} s
 */
export function swingPct(s) {
	const ms = goodMs(s);
	if (ms.length < 3) return null;
	const mid = median(ms);
	return mid > 0 ? Math.round((median(ms.map((v) => Math.abs(v - mid))) / mid) * 100) : null;
}

/** @param {LivePayload["services"][0]} s */
export function runnerGear(s) {
	const ms = goodMs(s);
	const lastMs = ms.length ? ms[ms.length - 1] : s.latency_ms != null && s.latency_ms > 0 ? s.latency_ms : null;
	const medianMs = ms.length ? median(ms) : formMs(s);
	if (lastMs == null || !(medianMs > 0)) return { gear: /** @type {Gear} */ ("unknown"), lastMs: null, medianMs: null };
	/** @type {Gear} */
	const gear = lastMs < medianMs * 0.9 ? "fast" : lastMs > medianMs * 1.2 ? "slow" : "steady";
	return { gear, lastMs, medianMs };
}

/** @param {LivePayload["services"][0]} s */
export function hasDualGear(s) {
	const ms = goodMs(s);
	if (ms.length < 8) return false;
	const sorted = [...ms].sort((a, b) => a - b);
	const low = sorted.filter((v) => v <= sorted[Math.floor((sorted.length - 1) * 0.35)]);
	const high = sorted.filter((v) => v >= sorted[Math.floor((sorted.length - 1) * 0.65)]);
	if (low.length < 3 || high.length < 3) return false;
	const lo = median(low);
	return lo > 0 && median(high) >= lo * 2.2;
}

/** @param {LivePayload | null | undefined} live */
export function trackGoing(live) {
	const lats = (live?.services ?? []).filter((s) => !isOutOfRace(s)).map((s) => /** @type {number} */ (s.latency_ms));
	if (!lats.length) return null;
	const fieldMs = Math.round(median(lats));
	/** @type {Going} */
	const going = fieldMs < 50 ? "firm" : fieldMs < 100 ? "good" : fieldMs < 180 ? "soft" : "heavy";
	return { going, fieldMs };
}

/**
 * @param {string} label
 * @param {string} value
 * @param {string} why hover explanation
 * @param {"ok" | "warn" | "crit" | ""} [tone]
 */
function cardRow(label, value, why, tone = "") {
	return `${label}\t${value}\t${why}\t${tone}`;
}

/**
 * Tone for the form figures: average finishing place, any scratching is bad.
 * @param {string} figs e.g. "1-2-x-3"
 * @returns {"ok" | "warn" | "crit"}
 */
function figuresTone(figs) {
	const places = figs
		.split("-")
		.filter((f) => f !== "x")
		.map(Number);
	const scratched = figs.split("-").length - places.length;
	if (!places.length || scratched > 1) return "crit";
	const avg = places.reduce((a, b) => a + b, 0) / places.length;
	if (scratched === 0 && avg <= 2.5) return "ok";
	return avg <= 4.5 && scratched <= 1 ? "warn" : "crit";
}

/** @param {Going} g */
function goingLabel(g) {
	return g === "firm" ? "☀️ Firm" : g === "good" ? "🌤️ Good" : g === "soft" ? "🌫️ Soft" : "🌧️ Heavy";
}

/** @param {Gear} g */
function gearLabel(g) {
	return g === "fast" ? "⚡ Fast gear" : g === "slow" ? "🐢 Slow gear" : g === "steady" ? "🧘 Steady" : "❔ Warming up";
}

/**
 * Runner card: title, optional host, then `label\tvalue\twhy\ttone` rows.
 * @param {LivePayload["services"][0]} s
 * @param {number} rankIndex odds tier: 0 favourite, 1–2 contender, 3+ outsider
 * @param {LivePayload | null | undefined} [live]
 * @param {string} [winOdds]
 * @param {string} [displayName]
 */
export function buildFormCardText(s, rankIndex, live, winOdds, displayName) {
	const lat = s.latency_ms;
	const form = Math.round(formMs(s));
	const hour = s.hour_ms;
	const swing = swingPct(s);
	const up = s.uptime_pct;
	const hasLat = lat != null && lat > 0;
	const { gear } = runnerGear(s);
	const dual = hasDualGear(s);
	const track = trackGoing(live);
	const nowTone = !hasLat ? "crit" : lat <= form * 0.95 ? "ok" : lat <= form * 1.15 ? "warn" : "crit";
	const gearTone = gear === "fast" ? "ok" : gear === "slow" ? "crit" : gear === "steady" ? "ok" : "warn";
	/** @type {string[]} */
	const rows = [displayName || s.name || s.id];
	if (s.host) rows.push(s.host);
	rows.push(cardRow("Now", hasLat ? `⏱️ ${lat}ms` : "—", "Latest response time from this server.", nowTone));
	const figs = formFigures(live, s.id);
	if (figs) rows.push(cardRow("Last 5", `🏁 ${figs}`, "Place in each of the 5 races before the latest, oldest first. x = scratched.", figuresTone(figs)));
	rows.push(cardRow("Form", `📐 ${form}ms · 24h`, "Median response time over the last 24 hours.", hasLat && lat <= form ? "ok" : "warn"));
	const spread = latencySpread(s);
	const jitterTail = spread?.jitterMs != null ? ` · ±${spread.jitterMs} ms jitter` : "";
	if (spread) {
		rows.push(cardRow("p50/95/99", `p50 ${spread.p50} · p95 ${spread.p95} · p99 ${spread.p99} ms`, "Median (p50), p95 and p99 response times from this server's recent probes (up to 30).", spread.p95 <= form * 1.25 ? "ok" : "warn"));
	}
	if (live?.head) {
		const lag = s.lag ?? 0;
		const fresh = lag === 0 ? "at head" : `${lag} block${lag === 1 ? "" : "s"} behind`;
		const total = live.summary?.total ?? live.services?.length ?? 0;
		const agree = live.head.agree ?? 0;
		rows.push(cardRow("Fresh", `${fresh} · ${agree}/${total} agree`, "How many blocks behind the newest block this server is, and how many servers share that newest block.", lag === 0 ? "ok" : lag === 1 ? "warn" : "crit"));
	}
	rows.push(cardRow("Gear", gearLabel(gear), "Latest ping vs its recent median: fast if 10% quicker, slow if 20% slower.", gearTone));
	if (track) {
		const goingTone = track.going === "firm" || track.going === "good" ? "ok" : track.going === "soft" ? "warn" : "crit";
		rows.push(cardRow("Going", `${goingLabel(track.going)} · ${track.fieldMs}ms`, "Median latest ping of all servers racing. Firm under 50 ms, good under 100, soft under 180, heavy above.", goingTone));
	}
	if (hour != null && hour > 0) {
		const d = Math.round(((hour - form) / form) * 100);
		const hourTag = Math.abs(d) < 5 ? "😐 flat" : d > 0 ? `🐢 +${d}%` : `⚡ ${-d}%`;
		rows.push(cardRow("This hour", `${hour}ms/7d · ${hourTag}`, "This hour of the day over the last 7 days, compared with 24-hour form.", Math.abs(d) < 5 ? "warn" : d > 0 ? "crit" : "ok"));
	}
	// One always-same "Wobble" row so cards compare like for like (was Mood/Swing swapping in and out).
	if (dual) {
		rows.push(cardRow("Wobble", `🎲 Unpredictable${jitterTail}`, "Pings flip between quick and sluggish. Jitter is the typical swing in milliseconds.", "warn"));
	} else if (swing != null) {
		rows.push(cardRow("Wobble", `${swing >= 25 ? "🎢 Streaky" : "🧘 Steady"} · ±${swing}%${jitterTail}`, "How much its recent pings vary from its median. The percentage is the typical swing; jitter is that swing in milliseconds. Streaky = 25% or more.", swing >= 25 ? "warn" : "ok"));
	} else if (jitterTail) {
		rows.push(cardRow("Wobble", jitterTail.replace(/^ · /, ""), "Jitter is the typical swing of its recent pings, in milliseconds.", "warn"));
	}
	if (up != null) {
		rows.push(cardRow("Answered", `${up >= 99.9 ? "🟢" : up >= 99 ? "🟡" : "🔴"} ${up}% · 30d`, "Share of probes in 30 days that got a valid reply. Rate-limited probes are left out.", up >= 99.9 ? "ok" : up >= 99 ? "warn" : "crit"));
	}
	if (s.status === "limited") rows.push(cardRow("Status", "🚦 rate-limited", "Rate-limited (HTTP 429): scratched, not timed.", "warn"));
	const price = winOdds && winOdds !== "—" ? winOdds : "";
	const tier = rankIndex === 0 ? "Favourite" : rankIndex < 3 ? "Contender" : "Outsider";
	const per = price && /^\d+\/\d+$/.test(price) ? ` ${price} = win ${price.split("/")[0]} for every ${price.split("/")[1]} staked.` : "";
	const oddsWhy = (rankIndex === 0 ? "Favourite: shortest odds, likeliest winner." : rankIndex < 3 ? "Contender: among the shorter prices." : "Outsider: long odds, needs an upset.") + per;
	rows.push(cardRow("Payout", price ? `${price} · ${tier}` : tier, oddsWhy, rankIndex === 0 ? "ok" : rankIndex < 3 ? "warn" : "crit"));
	return rows.join("\n");
}
