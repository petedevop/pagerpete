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
const viewSrc = ["view", "card", "pointer"]
	.map((m) =>
		readFileSync(path.join(root, `../public/js/race-${m}.js`), "utf8"),
	)
	.join("\n");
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

	it("shell uses riderless horse marker, BET control, and selected-form panel", () => {
		assert.match(viewSrc, /horse-head.*Delapouite/i);
		assert.match(viewSrc, /race-raise-word"><\/span>/);
		assert.match(viewSrc, /race-clock/);
		assert.match(viewSrc, /race-runner-form/);
		assert.match(viewSrc, /bindRunnerTrack/);
	});

	it("lane grid keeps a fixed stake column for preset chip piles", () => {
		assert.match(
			raceCss,
			/\.race-lane\s*\{[\s\S]*grid-template-columns:\s*[^;]+\s+var\(--race-stake-width\)\s/,
		);
		assert.match(raceCss, /\.race-lane-stake:not\(\.has-stake\)/);
		assert.match(raceCss, /\.race-stake-pile/);
		assert.match(raceCss, /\.race-stake-disc/);
		assert.match(raceCss, /race-chip-land/);
	});

	it("PICK bank pill, minute clock, and form-slot scorecard wiring", () => {
		assert.match(viewSrc, /race-raise-pill/);
		assert.doesNotMatch(viewSrc, /race-lock-in|raceLockInButton/);
		assert.match(viewSrc, /function paintRaceClock/);
		assert.match(
			viewSrc,
			/race-raise-pill-body" aria-hidden="true">.*race-bank-amount.*race-raise-pill-frame.*race-raise-pill-window.*race-raise-word/s,
		);
		assert.match(viewSrc, /race-back-pointer[^>]*aria-label="PICK"/);
		assert.match(raceCss, /\.race-raise-pill-frame/);
		assert.match(raceCss, /\.race-raise-pill-window/);
		assert.match(raceCss, /writing-mode:\s*vertical-rl/);
		assert.match(raceCss, /\.race-bank-icon::before/);
		assert.match(raceCss, /\.race-raise-word::before/);
		assert.match(
			raceCss,
			/\.race-raise-pill\.is-idle[\s\S]*pointer-events:\s*none/,
		);
		assert.doesNotMatch(
			raceCss,
			/\.race-game\.race-closed \.race-raise-pill,\s*\.race-game\.race-closed \.race-lane-pick\s*\{[^}]*opacity/s,
		);
		assert.doesNotMatch(viewSrc, /race-lane-place|\$\{r\.latencyMs\}ms/);
		assert.match(viewSrc, /race-lane-podium-1/);
		// Minute clock lives in the form card header (top right); Clear bets under the form.
		assert.match(
			viewSrc,
			/race-card-header">',\s*'<span class="race-card-eyebrow race-card-eyebrow-slot">Form<\/span>',\s*CLOCK_HTML/,
		);
		assert.doesNotMatch(viewSrc, /race-controls-dock/);
		assert.match(viewSrc, /export function bindFormCardTips/);
		assert.match(
			viewSrc,
			/'<aside class="race-runner-form meta is-clock-only" aria-live="polite">'/,
		);
		assert.match(
			viewSrc,
			/'<div class="race-card-body"><\/div>',\s*"<\/aside>",\s*'<button type="button" class="btn race-cancel-bet" hidden>Clear bets<\/button>'/,
		);
		assert.match(raceCss, /\.race-bank-amount[\s\S]*pointer-events:\s*none/);
		assert.match(raceCss, /\.race-bank-amount[\s\S]*user-select:\s*none/);
		assert.match(viewSrc, /fillScorecard/);
		assert.match(viewSrc, /is-scorecard/);
		assert.doesNotMatch(
			viewSrc,
			/showFinishTags|race-result-overlay|race-play-money/,
		);
	});

	it("lane coins can be taken back; selected form lives beside the track", () => {
		assert.match(viewSrc, /export function unstakeRunnerIdFromEvent/);
		assert.match(viewSrc, /race-lane-stake\.is-returnable/);
		assert.match(viewSrc, /syncSelectedForm/);
		assert.match(raceCss, /\.race-runner-form/);
		assert.match(viewSrc, /export function flyCoins/);
		assert.match(viewSrc, /stakeSettle/);
		assert.match(viewSrc, /dataset\.settle/);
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

	it("form follows the selected runner via paint, not hover popovers", () => {
		assert.match(viewSrc, /syncSelectedForm/);
		assert.match(viewSrc, /stage === "RUNNING"/);
		assert.match(viewSrc, /outcomeCue === "win"/);
		assert.doesNotMatch(viewSrc, /FORM_POP_ZONE/);
		assert.doesNotMatch(viewSrc, /race-form-pop/);
		assert.match(viewSrc, /race-lane-name-wrap/);
	});

	it("selected form sits in the layout (beside track from 700px)", () => {
		assert.match(viewSrc, /race-runner-form/);
		assert.match(raceCss, /\.race-game\.has-runner-form \.race-runner-form/);
		assert.match(raceCss, /@media \(min-width:\s*700px\)/);
		assert.match(raceCss, /grid-template-areas:\s*"track form"/);
		assert.match(raceCss, /\.race-card-eyebrow/);
		assert.match(viewSrc, /race-card-eyebrow/);
		assert.match(viewSrc, /textContent = "Form"/);
		assert.match(raceCss, /\.race-card-k\.race-tone-ok::before/);
		assert.match(raceCss, /@media \(pointer:\s*coarse\)/);
	});

	it("lane stakes show coin count only; no separate bet slip", () => {
		assert.match(viewSrc, /has-stake/);
		assert.match(viewSrc, /export function bindRaceInfo/);
		assert.match(viewSrc, /bindRaceBoardFold/);
	});

	it("exposes back pointer", () => {
		assert.match(viewSrc, /bindBackPointer/);
		assert.match(viewSrc, /race-back-pointer/);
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

	it("freezes BET arrow unless the player changes runner, and PICK keeps glowing", () => {
		assert.match(viewSrc, /dataset\.anchor/);
		assert.match(viewSrc, /is-tempting/);
		assert.match(viewSrc, /posFrozen/);
		// Freeze only while RUNNING — RESULT re-snaps so click stakes the shown horse.
		assert.match(viewSrc, /freezePos = m\.stage === "RUNNING"/);
		assert.doesNotMatch(
			viewSrc,
			/freezePos = m\.stage === "RUNNING" \|\| m\.stage === "RESULT"/,
		);
		// PICK never drops its pulse after the first touch.
		assert.doesNotMatch(viewSrc, /classList\.remove\("is-tempting"\)/);
		assert.match(raceCss, /--race-green/);
		assert.match(raceCss, /@keyframes race-pick-glow/);
		assert.match(raceCss, /race-bet-tempt/);
		assert.match(raceCss, /has-pending-stakes/);
		assert.match(raceCss, /race-stake-sweep/);
		assert.match(raceCss, /\[data-settle="lost"\]/);
		assert.match(viewSrc, /race-outcome-lose/);
		assert.match(viewSrc, /tokenChipSvg/);
		assert.match(viewSrc, /stakePileCounts/);
		assert.match(viewSrc, /in \$\{whole\} seconds/);
	});
});
