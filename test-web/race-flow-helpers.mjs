/** Test mirror of race-game stage helpers (not shipped under public/js). Keep in sync with race-game.js. */

/** @typedef {{ stage: string; lockedHeld: boolean; awaitingJudges: boolean; settleNote: string }} RaceFlowSlice */

/** @param {RaceFlowSlice & { trackClosed: boolean; now: number; lockAtMs: number; nextPollAtMs: number | null }} ctx */
export function syncStageFromClock(ctx) {
	const {
		trackClosed,
		now,
		lockAtMs,
		nextPollAtMs,
		stage,
		lockedHeld,
		awaitingJudges,
	} = ctx;
	if (trackClosed)
		return { stage: "OPEN", lockedHeld: false, awaitingJudges: false };
	if (stage === "RUNNING" || stage === "RESULT")
		return { stage, lockedHeld, awaitingJudges };
	if (lockedHeld || stage === "LOCKED") {
		return {
			stage: "LOCKED",
			lockedHeld: true,
			awaitingJudges: nextPollAtMs != null && now >= nextPollAtMs,
		};
	}
	if (now >= lockAtMs)
		return { stage: "LOCKED", lockedHeld: true, awaitingJudges: false };
	return { stage: "OPEN", lockedHeld: false, awaitingJudges: false };
}

/** @param {string[]} orderLines @param {string} settleNote */
export function buildResultSettleNote(orderLines, settleNote) {
	const orderTxt = orderLines.join(" · ");
	return /won|lost|void/i.test(settleNote)
		? `${orderTxt} · ${settleNote}`
		: orderTxt;
}

/** @param {string} settleMsg @param {string} winnerName */
export function buildRaceAnnounce(settleMsg, winnerName) {
	return [
		settleMsg && `Race settled. ${settleMsg}`,
		winnerName && `Race result. Winner ${winnerName}`,
	]
		.filter(Boolean)
		.join(" ");
}

/** @param {boolean} placeOffered @param {"win"|"place"} betKind */
export function betKindForOffer(placeOffered, betKind) {
	return !placeOffered && betKind === "place" ? "win" : betKind;
}

/** @param {Array<{ id: string; name?: string | null }>} services @param {Array<{ id: string }>} _rankOrder @param {string} _stage */
export function laneServiceOrder(services, _rankOrder, _stage) {
	// Lane order stays alpha for every stage so PICK's frozen Y still aims at
	// the same horse after the race (RESULT used to reshuffle by place).
	const list = [...services];
	list.sort((a, b) => String(a.id).localeCompare(String(b.id)));
	return list;
}
