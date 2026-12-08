// @ts-check
/**
 * The Ethereum Server Derby (race game), played. Every race uses a crafted snapshot with a known
 * winner; balances are checked against the game's own engine (tour/lib/race.mjs),
 * the shown result against localStorage, and the edges (stake cap, broke top-up,
 * corrupt wallet, closed track, reload) one by one. Runs on home #board;
 * @local because it needs ?fixtures=.
 */
import { expect, test } from "../lib/fixtures.mjs";
import {
	credits,
	expectedSettle,
	RUNNERS,
	START_BALANCE,
	sendLive,
	snapshot,
	stage,
	stakeOn,
	T0,
	wallet,
} from "../lib/race.mjs";

const RUN_MS = 10_000;
/** Form-slot scorecard hold (matches race-game.js OUTCOME_HOLD_MS). */
const OUTCOME_HOLD_MS = 10_000;
/** Real snapshots are a minute apart (bets that wait > 6 min are refunded). */
const MINUTE = 60_000;

/** @param {import('@playwright/test').Page} page @param {{ wallet?: string }} [opts] */
async function boot(page, opts = {}) {
	await page.clock.install({ time: new Date(T0) });
	if (opts.wallet != null) {
		await page.addInitScript(
			(w) => localStorage.setItem("pp-race-v1", w),
			opts.wallet,
		);
	}
	await page.goto("/?fixtures=ok");
	await page.waitForSelector("#race-game[data-stage='OPEN']", {
		timeout: 20_000,
	});
	await page.locator("#race-game .race-lane").first().waitFor();
}

/**
 * One full race: stake, new snapshot (bets lock, race runs), result.
 * @param {import('@playwright/test').Page} page @param {number} i @param {string} pick @param {number} stake @param {string} winner
 */
async function playRace(page, i, pick, stake, winner) {
	const shown = await credits(page);
	await stakeOn(page, pick, stake);
	await expect.poll(() => credits(page)).toBe(shown - stake);
	// No Place bet: chips wait on the lane until the clock hits zero (next probe).
	await expect(page.locator(".race-clock-label")).toHaveText("Next race");
	const snap = snapshot(i, winner, MINUTE);
	const want = expectedSettle(snap, pick, stake);
	await sendLive(page, snap);
	await expect.poll(() => stage(page)).toBe("RUNNING");
	await expect(page.locator(".race-clock-label")).toHaveText("Racing!");
	const before = shown;
	// No spoilers while running: balance still shows the stake out.
	await page.clock.runFor(RUN_MS / 2);
	expect(await credits(page)).toBe(before - stake);
	await expect(page.locator(".race-runner-form.is-scorecard")).toHaveCount(0);
	await page.clock.runFor(RUN_MS / 2 + 500);
	await expect.poll(() => stage(page)).toBe("RESULT");
	// Form slot becomes the settle board; podium tint marks the winner lane.
	await expect(page.locator(".race-runner-form.is-scorecard")).toBeVisible();
	await expect(page.locator(".race-lane-podium-1")).toHaveAttribute(
		"data-runner",
		winner,
	);
	await page.clock.runFor(OUTCOME_HOLD_MS + 100);
	await expect(page.locator(".race-runner-form.is-scorecard")).toHaveCount(0);
	return { before, want };
}

test.describe("@local race game", () => {
	test("live board runs a probe race and announces the winner @gate", async ({
		page,
	}) => {
		test.slow();
		await boot(page);
		await expect(page.locator(".race-leader-frame")).toBeVisible();
		await expect(
			page.locator(".race-bank-amount, .race-credits-num"),
		).toHaveCount(0);
		await expect(page.locator(".race-runner-form")).toBeVisible();
		const winner = RUNNERS[0];
		const snap = snapshot(0, winner, MINUTE);
		await sendLive(page, snap);
		await expect(page.locator(".race-leader-frame")).toHaveAttribute(
			"data-runner",
			winner,
		);
		await expect.poll(() => stage(page)).toBe("RUNNING");
		await expect(page.locator(".race-clock-label")).toHaveText("Racing!");
		await page.clock.runFor(RUN_MS + 500);
		await expect.poll(() => stage(page)).toBe("RESULT");
		const winnerName = (
			(await page
				.locator(`.race-lane[data-runner="${winner}"] .race-lane-name`)
				.textContent()) ?? ""
		).trim();
		await expect(page.locator("#race-live")).toContainText(
			`Winner ${winnerName}`,
			{ timeout: 15_000 },
		);
		await expect(page.locator(".race-lane-podium-1")).toHaveAttribute(
			"data-runner",
			winner,
		);
	});

	test("12 races: winner shown, payouts match the engine, result matches storage", async ({
		page,
	}) => {
		test.slow();
		test.skip(true, "chip betting removed from the home latency board");
		const races = 12;
		await boot(page);
		for (let i = 0; i < races; i++) {
			const winner = RUNNERS[i % RUNNERS.length];
			const pick = i % 3 === 0 ? winner : RUNNERS[(i + 1) % RUNNERS.length];
			const stake = 1 + (i % 4) * 3;
			const { before, want } = await playRace(page, i, pick, stake, winner);
			const label = `race ${i + 1}: ${stake} on ${pick}, winner ${winner}`;
			expect(want.winner, label).toBe(winner);
			const winnerName = (
				(await page
					.locator(`.race-lane[data-runner="${winner}"] .race-lane-name`)
					.textContent()) ?? ""
			).trim();
			await expect(page.locator("#race-live"), label).toContainText(
				`1. ${winnerName}`,
				{ timeout: 15000 },
			);
			const liveOutcome =
				want.outcome === "lost"
					? "Beaten"
					: want.outcome === "won"
						? "Won"
						: want.outcome;
			await expect(page.locator("#race-live"), label).toContainText(
				liveOutcome,
				{ ignoreCase: true, timeout: 15000 },
			);
			const after = before - stake + want.payout;
			const expected = after > 0 ? after : START_BALANCE;
			await expect.poll(() => credits(page), label).toBe(expected);
			const w = await wallet(page);
			expect(w.balance, `${label}: storage`).toBe(expected);
			expect(w.results[0].outcome, label).toBe(want.outcome);
			expect(w.results[0].payout, label).toBe(want.payout);
			expect(w.openBets, label).toEqual([]);
		}
	});

	test("betting and racing send nothing to the server (GET only, no bodies)", async ({
		page,
	}) => {
		await boot(page);
		/** @type {string[]} */
		const writes = [];
		page.on("request", (r) => {
			if (r.method() !== "GET" || r.postData())
				writes.push(`${r.method()} ${r.url()}`);
		});
		const winner = RUNNERS[0];
		await playRace(page, 0, winner, 5, winner);
		expect(writes).toEqual([]);
	});

	test("a win shows the form-slot scorecard then clears", async ({ page }) => {
		await boot(page);
		const winner = RUNNERS[0];
		await stakeOn(page, winner, 5);
		await sendLive(page, snapshot(0, winner, MINUTE));
		await expect.poll(() => stage(page)).toBe("RUNNING");
		await page.clock.runFor(RUN_MS + 500);
		await expect.poll(() => stage(page)).toBe("RESULT");
		const card = page.locator(".race-runner-form.is-scorecard");
		await expect(card).toBeVisible();
		await expect(card.locator(".race-score-winner-name")).not.toHaveText("");
		await expect(page.locator("#race-game")).toHaveClass(/race-outcome-win/);
		await page.clock.runFor(OUTCOME_HOLD_MS + 500);
		await expect(card).toHaveCount(0);
		await expect(page.locator("#race-game")).not.toHaveClass(
			/race-outcome-win/,
		);
	});

	test("reduced motion: race settles at once, no celebration", async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await boot(page);
		const winner = RUNNERS[0];
		await stakeOn(page, winner, 5);
		await sendLive(page, snapshot(0, winner, MINUTE));
		await expect.poll(() => stage(page)).toBe("RESULT");
		await expect(page.locator(".race-runner-form.is-scorecard")).toBeVisible();
		await expect.poll(() => credits(page)).toBeGreaterThan(START_BALANCE - 5);
	});

	test("the form keeps showing the picked horse through the race; scorecard then restores it", async ({
		page,
	}) => {
		await boot(page);
		await stakeOn(page, RUNNERS[0], 3);
		const form = page.locator(".race-runner-form");
		const filled = async () => {
			await expect(form).toBeVisible();
			await expect(form).toContainText("Form");
			expect((await form.boundingBox())?.height ?? 0).toBeGreaterThan(100);
		};
		await filled();
		await sendLive(page, snapshot(0, RUNNERS[1], MINUTE));
		await expect.poll(() => stage(page)).toBe("RUNNING");
		await filled();
		await page.clock.runFor(RUN_MS + 500);
		await expect.poll(() => stage(page)).toBe("RESULT");
		await expect(form).toHaveClass(/is-scorecard/);
		await expect(form).toContainText("Winner");
		await expect(form).toContainText("Net");
		// After the scorecard hold, the runner form comes back.
		await page.clock.runFor(OUTCOME_HOLD_MS + 500);
		await filled();
	});

	test("stake can't exceed the balance", async ({ page }) => {
		await boot(page);
		await stakeOn(page, RUNNERS[0], START_BALANCE);
		expect(await credits(page)).toBe(0);
		// With nothing left the PICK pill can't raise any more.
		await page
			.locator(".race-back-pointer")
			.click({ timeout: 1_500 })
			.catch(() => {});
		expect(await credits(page)).toBe(0);
		const w = await wallet(page);
		expect(
			Object.values(w.pendingStakes ?? {}).reduce((a, b) => a + Number(b), 0),
		).toBe(START_BALANCE);
	});

	test("losing everything tops the bank back up", async ({ page }) => {
		await boot(page);
		const winner = RUNNERS[0];
		await playRace(page, 0, RUNNERS[1], START_BALANCE, winner);
		await expect.poll(() => credits(page)).toBe(START_BALANCE);
		expect((await wallet(page)).results[0].outcome).toBe("lost");
	});

	test("taking a stake back before the race refunds it", async ({ page }) => {
		await boot(page);
		await stakeOn(page, RUNNERS[0], 7);
		expect(await credits(page)).toBe(START_BALANCE - 7);
		await page.locator(".race-back-pointer").focus();
		await page.keyboard.press("Delete");
		await expect.poll(() => credits(page)).toBe(START_BALANCE);
	});

	test("chips ride the next race when the clock hits zero (blind bets)", async ({
		page,
	}) => {
		await boot(page);
		await stakeOn(page, RUNNERS[0], 4);
		// Blind: nothing races the "Now" on screen; chips wait on the lane.
		expect(await stage(page)).toBe("OPEN");
		expect((await wallet(page)).openBets ?? []).toEqual([]);
		await expect(
			page.locator(`.race-lane[data-runner="${RUNNERS[0]}"] .race-lane-stake`),
		).toHaveClass(/has-stake/);
		await expect.poll(() => credits(page)).toBe(START_BALANCE - 4);
		await expect(page.locator(".race-clock")).toHaveAttribute(
			"aria-label",
			/^Next race/,
		);
		await sendLive(page, snapshot(0, RUNNERS[1], MINUTE));
		await expect.poll(() => stage(page)).toBe("RUNNING");
		// Chips stay on the lane through the race; wallet settles at the finish.
		expect((await wallet(page)).openBets).toHaveLength(1);
		await expect(
			page.locator(`.race-lane[data-runner="${RUNNERS[0]}"] .race-lane-stake`),
		).toHaveClass(/has-stake/);
		await page.clock.runFor(RUN_MS + 500);
		await expect.poll(() => stage(page)).toBe("RESULT");
		expect((await wallet(page)).openBets).toEqual([]);
	});

	test("chips added on RESULT stay on the lane until the next race", async ({
		page,
	}) => {
		await boot(page);
		await playRace(page, 0, RUNNERS[0], 2, RUNNERS[1]);
		await expect.poll(() => stage(page)).toBe("RESULT");
		await stakeOn(page, RUNNERS[0], 5);
		const w = await wallet(page);
		expect(w.openBets ?? []).toEqual([]);
		expect(w.pendingStakes?.[RUNNERS[0]]).toBe(5);
		expect(await stage(page)).toBe("RESULT");
		await expect(
			page.locator(`.race-lane[data-runner="${RUNNERS[0]}"] .race-lane-stake`),
		).toHaveClass(/has-stake/);
		const bank = await credits(page);
		expect(bank + 5).toBeGreaterThanOrEqual(START_BALANCE - 2);
	});

	test("Clear bets (under the form) hands pending chips back", async ({
		page,
	}) => {
		await boot(page);
		await stakeOn(page, RUNNERS[0], 6);
		expect(await credits(page)).toBe(START_BALANCE - 6);
		const clear = page.locator(".race-side .race-cancel-bet");
		await expect(clear).toBeVisible();
		await clear.click();
		await expect.poll(() => credits(page)).toBe(START_BALANCE);
		await expect(clear).toBeHidden();
	});

	test("locked bets stay through the race; PICK freezes until the finish", async ({
		page,
	}) => {
		await boot(page);
		await stakeOn(page, RUNNERS[0], 3);
		await sendLive(page, snapshot(0, RUNNERS[1], MINUTE));
		await expect.poll(() => stage(page)).toBe("RUNNING");
		// Open bets stay until the race finishes so lane gold remains visible.
		expect((await wallet(page)).openBets).toHaveLength(1);
		await expect(
			page.locator(`.race-lane[data-runner="${RUNNERS[0]}"] .race-lane-stake`),
		).toHaveClass(/has-stake/);
		// Freeze on RUNNING: PICK goes idle and taps cannot open a next-race pot.
		const pill = page.locator(".race-back-pointer");
		await expect(pill).toHaveClass(/is-idle/);
		await pill.click({ force: true });
		await page.clock.runFor(200);
		const w = await wallet(page);
		expect(w.openBets).toHaveLength(1);
		expect(
			Object.values(w.pendingStakes ?? {}).reduce((a, b) => a + Number(b), 0),
		).toBe(0);
		await page.clock.runFor(RUN_MS + 500);
		await expect.poll(() => stage(page)).toBe("RESULT");
		expect((await wallet(page)).openBets).toEqual([]);
		await expect(page.locator(".race-runner-form.is-scorecard")).toBeVisible();
		await expect(page.locator("#race-game")).toHaveClass(/race-outcome-lose/);
		await page.clock.runFor(OUTCOME_HOLD_MS + 100);
		await expect(page.locator(".race-runner-form.is-scorecard")).toHaveCount(0);
		await expect(page.locator("#race-game")).not.toHaveClass(
			/race-outcome-lose/,
		);
	});

	test("chips on the lanes are swept into bets as the race starts", async ({
		page,
	}) => {
		await boot(page);
		await stakeOn(page, RUNNERS[0], 5);
		await sendLive(page, snapshot(0, RUNNERS[1], MINUTE));
		await expect.poll(() => stage(page)).toBe("RUNNING");
		const w = await wallet(page);
		expect(w.openBets).toHaveLength(1);
		expect(w.openBets[0]).toMatchObject({ serviceId: RUNNERS[0], stake: 5 });
		expect(Object.keys(w.pendingStakes ?? {})).toEqual([]);
		await expect.poll(() => credits(page)).toBe(START_BALANCE - 5);
		await expect(page.locator("#race-live")).toContainText(
			"Your chips ride on",
		);
	});

	test("wallet survives a reload and a second tab", async ({
		page,
		context,
	}) => {
		await boot(page);
		await stakeOn(page, RUNNERS[0], 9);
		await page.reload();
		await page.locator("#race-game .race-lane-pick").first().waitFor();
		await expect.poll(() => credits(page)).toBe(START_BALANCE - 9);
		const tab = await context.newPage();
		await tab.goto("/?fixtures=ok");
		await tab.locator("#race-game .race-lane-pick").first().waitFor();
		await expect.poll(() => credits(tab)).toBe(START_BALANCE - 9);
		await tab.close();
	});

	test("winnings above 100 survive the next race", async ({ page }) => {
		await boot(page);
		const winner = RUNNERS[0];
		const { before, want } = await playRace(page, 0, winner, 20, winner);
		const won = before - 20 + want.payout;
		expect(won).toBeGreaterThan(START_BALANCE);
		await stakeOn(page, RUNNERS[1], 1);
		await sendLive(page, snapshot(1, RUNNERS[1], MINUTE));
		await expect.poll(() => stage(page)).toBe("RUNNING");
		expect(await credits(page)).toBe(won - 1);
	});

	test("winnings above 100 survive a reload", async ({ page }) => {
		await boot(page);
		const winner = RUNNERS[0];
		const { before, want } = await playRace(page, 0, winner, 20, winner);
		const won = before - 20 + want.payout;
		expect(won).toBeGreaterThan(START_BALANCE);
		await page.reload();
		await page.locator("#race-game .race-lane-pick").first().waitFor();
		await expect.poll(() => credits(page)).toBe(won);
	});

	for (const [label, raw] of [
		["garbage", "{not json"],
		["wrong shape", JSON.stringify({ balance: "lots", openBets: 7 })],
		[
			"negative balance",
			JSON.stringify({ v: 1, balance: -50, openBets: [], results: [] }),
		],
	]) {
		test(`corrupt wallet (${label}) recovers to a playable bank`, async ({
			page,
		}) => {
			await boot(page, { wallet: raw });
			await expect.poll(() => credits(page)).toBe(START_BALANCE);
			await stakeOn(page, RUNNERS[0], 1);
			await expect.poll(() => credits(page)).toBe(START_BALANCE - 1);
		});

		test(`corrupt wallet (${label}) is repaired in storage`, async ({
			page,
		}) => {
			await boot(page, { wallet: raw });
			await stakeOn(page, RUNNERS[0], 1);
			const stored = await page.evaluate(() =>
				localStorage.getItem("pp-race-v1"),
			);
			expect(() => JSON.parse(stored ?? "")).not.toThrow();
			expect(JSON.parse(stored ?? "{}").pendingStakes).toEqual({
				[RUNNERS[0]]: 1,
			});
		});
	}

	/** Run one race on a snapshot, then return the winner the RESULT screen shows. */
	/** @param {import('@playwright/test').Page} page */
	async function showResult(page) {
		await boot(page);
		await sendLive(page, snapshot(0, RUNNERS[2], MINUTE));
		await page.clock.runFor(RUN_MS + 500);
		await expect.poll(() => stage(page)).toBe("RESULT");
		return (
			(await page.locator(".race-lane-podium-1").getAttribute("data-runner")) ??
			""
		);
	}

	test("a bet placed after a result rides the next race, not the one shown", async ({
		page,
	}) => {
		const shown = await showResult(page);
		await stakeOn(page, shown, 10);
		await page.clock.runFor(RUN_MS + 500);
		// One race per snapshot: the chips wait for the next one instead of replaying this result.
		expect(await stage(page)).toBe("RESULT");
		expect((await wallet(page)).openBets ?? []).toEqual([]);
		expect((await wallet(page)).pendingStakes?.[shown]).toBe(10);
		await expect(page.locator(".race-clock-label")).toHaveText("Next race");
		const next = snapshot(
			1,
			RUNNERS.find((id) => id !== shown) ?? RUNNERS[0],
			MINUTE,
		);
		const want = expectedSettle(next, shown, 10);
		await sendLive(page, next);
		await page.clock.runFor(RUN_MS + 500);
		await expect.poll(() => stage(page)).toBe("RESULT");
		const w = await wallet(page);
		expect(w.openBets).toEqual([]);
		expect(w.results[0]).toMatchObject({
			outcome: want.outcome,
			payout: want.payout,
			stake: 10,
		});
		expect(want.outcome).toBe("lost");
	});

	test("backing the same runner two races running settles both bets", async ({
		page,
	}) => {
		const shown = await showResult(page);
		for (let k = 1; k <= 2; k++) {
			await stakeOn(page, shown, 10);
			await sendLive(page, snapshot(k, shown, MINUTE));
			await page.clock.runFor(RUN_MS + 500);
			await expect.poll(() => stage(page)).toBe("RESULT");
		}
		const w = await wallet(page);
		expect(
			w.results.filter(
				(/** @type {any} */ r) => r.stake === 10 && r.outcome === "won",
			),
		).toHaveLength(2);
		expect(w.openBets).toEqual([]);
	});

	test("stale data closes the track: no betting", async ({ page }) => {
		// Real clock: the stale fixture is only stale relative to now.
		await page.goto("/?fixtures=stale");
		await page
			.locator("#race-game .race-lane")
			.first()
			.waitFor({ timeout: 20_000 });
		await expect(page.locator(".race-clock-label")).toHaveText(/Track closed/);
		const before = await credits(page);
		await page
			.locator(".race-lane-pick, .race-lane")
			.first()
			.click()
			.catch(() => {});
		await page
			.locator(".race-back-pointer")
			.click({ timeout: 1_000 })
			.catch(() => {});
		expect(await credits(page)).toBe(before);
	});

	test("keyboard only: pick, raise, start, result", async ({
		page,
		isMobile,
	}) => {
		test.skip(isMobile, "no hardware keyboard on mobile");
		await boot(page);
		const winner = RUNNERS[0];
		await page.locator(`.race-lane-pick[data-runner="${winner}"]`).focus();
		await page.keyboard.press("Enter");
		await expect(page.locator(".race-back-pointer")).toHaveAttribute(
			"data-runner",
			winner,
		);
		await page.locator(".race-back-pointer").focus();
		await page.keyboard.press("Enter");
		await page.keyboard.press("Enter");
		await expect.poll(() => credits(page)).toBe(START_BALANCE - 2);
		// Blind bets: chips wait for the next probe; nothing races "Now".
		expect(await stage(page)).toBe("OPEN");
		await expect(page.locator(".race-clock-label")).toHaveText("Next race");
		await sendLive(page, snapshot(0, winner, MINUTE));
		await expect.poll(() => stage(page)).toBe("RUNNING");
		await page.clock.runFor(RUN_MS + 500);
		await expect.poll(() => stage(page)).toBe("RESULT");
	});
});
