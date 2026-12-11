// @ts-check
/**
 * Race game helpers: crafted live snapshots with a chosen winner, and the
 * expected settlement computed by the game's own engine (public/js/race-engine.js)
 * so the tour checks the UI against the same maths, not a copy of it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect } from "@playwright/test";

const ROOT = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
	"..",
);
const FIXTURE = JSON.parse(
	readFileSync(path.join(ROOT, "public/dev/fixtures/live-ok.json"), "utf8"),
);

/** @type {typeof import("../../public/js/race-engine.js")} */
export const engine = await import(
	pathToFileURL(path.join(ROOT, "public/js/race-engine.js")).href
);

export const START_BALANCE = 100;
/** Clock start for every race test (fixture generated_at is refreshed to "now"). */
export const T0 = Date.parse("2026-06-01T12:00:00.000Z");

/** Runners that can race in the ok fixture (not out). */
export const RUNNERS = FIXTURE.services
	.filter((/** @type {any} */ s) => !engine.isOutOfRace(s))
	.map((/** @type {any} */ s) => s.id)
	.sort();

/**
 * A newer snapshot where `winner` is fastest; the rest keep a fixed order.
 * Keys are days after T0 so the page's own fixture polls (≈ T0 + minutes) are never newer.
 * Bets placed in RESULT settle on the next snapshot only if it's < 6 min later
 * (SETTLE_VOID_AFTER_MS): pass stepMs = 60_000 for those, like the real minute cadence.
 * @param {number} i @param {string} winner @param {number} [stepMs]
 */
export function snapshot(i, winner, stepMs = 86_400_000) {
	const snap = structuredClone(FIXTURE);
	snap.generated_at = new Date(T0 + (i + 1) * stepMs).toISOString();
	let k = 0;
	for (const s of snap.services) {
		if (engine.isOutOfRace(s)) continue;
		s.latency_ms = s.id === winner ? 90 : 120 + 7 * k++;
	}
	return snap;
}

/**
 * What the game should pay for a win bet on `runner` in `snap`.
 * @param {any} snap @param {string} runner @param {number} stake
 */
export function expectedSettle(snap, runner, stake) {
	const row = engine.oddsFor(snap).find((r) => r.id === runner);
	if (!row) throw new Error(`no odds for ${runner}`);
	const ranking = engine.rankRace(snap);
	const res = engine.settleFromRanking(
		{
			raceKey: snap.generated_at,
			serviceId: runner,
			stake,
			kind: "win",
			winOdds: row.win,
			placedAt: "",
		},
		ranking,
	);
	return { ...res, winner: ranking.order[0]?.id ?? "" };
}

/** @param {import('@playwright/test').Page} page */
export async function credits(page) {
	return Number(
		((await page.locator(".race-credits-num").textContent()) ?? "").replace(
			/[^\d]/g,
			"",
		),
	);
}

/** @param {import('@playwright/test').Page} page */
export const stage = (page) =>
	page.locator("#race-game").getAttribute("data-stage");

/** @param {import('@playwright/test').Page} page */
export async function wallet(page) {
	return page.evaluate(() =>
		JSON.parse(localStorage.getItem("pp-race-v1") ?? "null"),
	);
}

/** Pick a runner and put `stake` credits on it (one chip per PICK tap). */
/** @param {import('@playwright/test').Page} page @param {string} runner @param {number} stake */
export async function stakeOn(page, runner, stake) {
	const lane = page.locator(`.race-lane-pick[data-runner="${runner}"]`);
	const pill = page.locator(".race-back-pointer");
	// Confirm the pick took before staking: on mobile WebKit a tap can land
	// while an earlier scroll is still settling and hit the neighbouring lane
	// (finding 13). Re-tap until PICK points at the runner we meant. The 30s
	// window also outlasts a race the page's own 60s poll can start mid-test
	// (no bets on it; PICK is frozen for its ~10s run).
	await expect(async () => {
		await lane.click();
		await expect(pill).toHaveAttribute("data-runner", runner, {
			timeout: 1_000,
		});
	}).toPass({ timeout: 30_000 });
	// Keep PICK clear of the sticky header; force bypasses rare intercepts while
	// aria-disabled still stops raises once the bank is empty.
	await pill.evaluate((el) =>
		el.scrollIntoView({ block: "center", behavior: "instant" }),
	);
	// Let the scroll settle (two frames) before tapping at fresh coordinates.
	await pill.evaluate(
		() =>
			new Promise((r) =>
				requestAnimationFrame(() => requestAnimationFrame(() => r(null))),
			),
	);
	for (let i = 0; i < stake; i++) {
		if ((await pill.getAttribute("aria-disabled")) === "true") break;
		await pill.click({ force: true });
	}
	await expect(pill, `stake meant for ${runner}`).toHaveAttribute(
		"data-runner",
		runner,
	);
}

/** Dispatch a live snapshot the way api.js does. */
/** @param {import('@playwright/test').Page} page @param {any} snap */
export async function sendLive(page, snap) {
	await page.evaluate(
		(s) => document.dispatchEvent(new CustomEvent("pp-live", { detail: s })),
		snap,
	);
}
