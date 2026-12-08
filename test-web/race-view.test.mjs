import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { oddsLabel, snapStrikeOdds } from "../public/js/race-engine.js";
import {
	escapeRunnerName,
	formatOdds,
	stakePiecesForAmount,
	stakePiecesMarkup,
	stakePileCounts,
} from "../public/js/race-view.js";

const XSS = "<img onerror=alert(1) src=x>";
const root = path.dirname(fileURLToPath(import.meta.url));
const viewSrc = readFileSync(
	path.join(root, "../public/js/race-view.js"),
	"utf8",
);
const raceCss = readFileSync(path.join(root, "../public/css/race.css"), "utf8");

describe("race-view.js", () => {
	it("formatOdds shows fractional prices from struck decimals", () => {
		assert.equal(formatOdds(2), "evens");
		assert.equal(formatOdds(1.5), "1/2");
		const snapped = snapStrikeOdds(3.44);
		assert.equal(formatOdds(snapped), oddsLabel(snapped));
	});

	it("escapeRunnerName neutralizes markup", () => {
		const out = escapeRunnerName(XSS);
		assert.doesNotMatch(out, /</);
		assert.match(out, /&lt;img/);
	});

	it("runner labels use textContent not raw HTML", () => {
		assert.match(viewSrc, /race-lane-name/);
		assert.match(viewSrc, /race-marker-rail/);
		assert.doesNotMatch(viewSrc, /innerHTML = r\.name/);
	});

	it("stakePileCounts / stakePiecesForAmount use greedy gold-10 / silver-1 piles", () => {
		assert.deepEqual(stakePileCounts(0), { ones: 0, tens: 0 });
		assert.deepEqual(stakePileCounts(4), { ones: 4, tens: 0 });
		assert.deepEqual(stakePileCounts(5), { ones: 5, tens: 0 });
		assert.deepEqual(stakePileCounts(9), { ones: 9, tens: 0 });
		assert.deepEqual(stakePileCounts(10), { ones: 0, tens: 1 });
		assert.deepEqual(stakePileCounts(16), { ones: 6, tens: 1 });
		assert.deepEqual(stakePileCounts(100), { ones: 0, tens: 10 });
		assert.deepEqual(stakePiecesForAmount(0), []);
		assert.deepEqual(stakePiecesForAmount(1), [{ kind: "token", value: 1 }]);
		assert.deepEqual(stakePiecesForAmount(5), [
			{ kind: "token", value: 1 },
			{ kind: "token", value: 1 },
			{ kind: "token", value: 1 },
			{ kind: "token", value: 1 },
			{ kind: "token", value: 1 },
		]);
		assert.deepEqual(stakePiecesForAmount(10), [{ kind: "token", value: 10 }]);
		assert.deepEqual(stakePiecesForAmount(16), [
			{ kind: "token", value: 10 },
			{ kind: "token", value: 1 },
			{ kind: "token", value: 1 },
			{ kind: "token", value: 1 },
			{ kind: "token", value: 1 },
			{ kind: "token", value: 1 },
			{ kind: "token", value: 1 },
		]);
	});

	it("stakePiecesMarkup builds silver stacks of ≤5 and gold tens", () => {
		const four = stakePiecesMarkup(4, { animate: false });
		assert.match(four, /race-stake-pile[^>]*data-value="1"[^>]*data-count="4"/);
		assert.doesNotMatch(four, /race-token-label/);
		assert.doesNotMatch(four, /data-value="5"/);
		const nine = stakePiecesMarkup(9, { prevAmount: 8, animate: true });
		assert.match(
			nine,
			/race-stake-pile-group[^>]*data-value="1"[^>]*data-count="9"/,
		);
		assert.match(nine, /is-landing/);
		assert.doesNotMatch(nine, /data-value="5"/);
		const ten = stakePiecesMarkup(10, { prevAmount: 9, animate: true });
		assert.match(ten, /data-value="10"[^>]*data-count="1"/);
		assert.doesNotMatch(ten, /data-value="1"/);
		assert.match(ten, /is-landing/);
		const hundred = stakePiecesMarkup(100, { animate: false });
		assert.match(
			hundred,
			/race-stake-pile-group[^>]*data-value="10"[^>]*data-count="10"/,
		);
	});

	it("shell uses riderless horse marker and minute clock above the track", () => {
		assert.match(viewSrc, /horse-head.*Delapouite/i);
		assert.match(viewSrc, /race-clock/);
		assert.match(viewSrc, /function paintRaceClock/);
		assert.match(viewSrc, /race-controls-dock">',\s*CLOCK_HTML,\s*"<\/div>"/);
		assert.match(viewSrc, /aria-label="Live latency board"><\/div>/);
		const raceShell =
			viewSrc.match(/export function ensureRaceShell[\s\S]*?^}/m)?.[0] ?? "";
		assert.match(raceShell, /race-leader-frame/);
		assert.match(raceShell, /race-runner-form/);
		assert.doesNotMatch(
			raceShell,
			/race-bank-amount|race-raise-pill|<button[^>]*race-back-pointer/,
		);
		assert.doesNotMatch(viewSrc, /race-lane-place|\$\{r\.latencyMs\}ms/);
		assert.match(viewSrc, /race-lane-podium-1/);
	});

	it("board helpers stay importable for wallet tests and tooltips", () => {
		assert.match(viewSrc, /export function unstakeRunnerIdFromEvent/);
		assert.match(viewSrc, /export function flyCoins/);
		assert.match(viewSrc, /fillFormCard/);
		assert.match(viewSrc, /race-lane-form-tip/);
	});

	it("race board does not trap vertical page scroll (trackpad up from the derby)", () => {
		// overflow-x:auto alone forces overflow-y:auto → a nested scrollport;
		// a both-axes overscroll contain then eats the first upward gesture.
		const block = raceCss.match(/\.race-game\s*\{[^}]+\}/s)?.[0] ?? "";
		assert.match(block, /overflow-x:\s*auto/);
		assert.match(block, /overflow-y:\s*clip/);
		assert.match(block, /overscroll-behavior-x:\s*contain/);
		assert.doesNotMatch(block, /(?<!-)\boverscroll-behavior:\s*contain/);
	});

	it("scorecard and next-race stakes have distinct styles", () => {
		assert.match(raceCss, /\.race-runner-form\.is-scorecard/);
		assert.match(raceCss, /\.race-score-winner-name/);
		assert.match(raceCss, /\.race-lane-stake\.is-next-race/);
		assert.match(raceCss, /\[data-settle="won"\]/);
		assert.match(raceCss, /\[data-settle="lost"\]/);
		assert.match(raceCss, /@keyframes race-stake-collect/);
		assert.match(raceCss, /@keyframes race-stake-sweep/);
		assert.doesNotMatch(raceCss, /\.race-lane-place/);
	});

	it("form tips stay on lanes without hover popovers", () => {
		assert.doesNotMatch(viewSrc, /FORM_POP_ZONE/);
		assert.doesNotMatch(viewSrc, /race-form-pop/);
		assert.match(viewSrc, /race-lane-name-wrap/);
		assert.match(viewSrc, /race-card-eyebrow/);
		assert.match(viewSrc, /textContent = "Form"/);
	});

	it("race info fold and tooltips stay wired", () => {
		assert.match(viewSrc, /export function bindRaceInfo/);
		assert.match(viewSrc, /bindRaceBoardFold/);
	});

	it("settle board replaces the form with winner + tickets (no on-track overlay)", () => {
		assert.match(viewSrc, /export function fillScorecard/);
		assert.match(viewSrc, /export function placeOrdinal/);
		assert.match(viewSrc, /export function betMoneyDelta/);
		assert.match(viewSrc, /detail\.textContent = bet\.name/);
		assert.doesNotMatch(viewSrc, /Your bets/);
		assert.doesNotMatch(viewSrc, /outcomeWord|stakeTxt/);
		assert.match(viewSrc, /race-score-winner-name/);
		assert.doesNotMatch(viewSrc, /No bets this race/);
		assert.doesNotMatch(viewSrc, /race-score-winner-icon|outcomeMark/);
		assert.doesNotMatch(
			viewSrc,
			/race-result-overlay|Beaten by a nose|First past the post/,
		);
		assert.match(raceCss, /\.race-score-winner-name/);
		assert.match(raceCss, /\.race-score-net/);
		assert.doesNotMatch(raceCss, /\.race-score-section/);
		assert.doesNotMatch(raceCss, /\.race-score-tag|\.race-score-winner-icon/);
		assert.doesNotMatch(raceCss, /\.race-result-overlay|race-confetti-burst/);
		assert.match(raceCss, /user-select:\s*none/);
	});

	it("spectator paint clears betting classes from the game root", () => {
		assert.match(viewSrc, /root\.classList\.remove\("has-pending-stakes"/);
		assert.match(viewSrc, /in \$\{whole\} seconds/);
	});

	it("spectator leader frame follows rank order via leaderId", () => {
		assert.match(viewSrc, /function syncBackPointer/);
		assert.match(viewSrc, /m\.leaderId/);
		assert.match(viewSrc, /function syncLeaderForm/);
		assert.doesNotMatch(viewSrc, /syncBackPointer[\s\S]*?race-bank-amount/s);
	});
});
