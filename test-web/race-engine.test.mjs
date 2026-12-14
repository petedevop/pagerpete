import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import liveBurn from "../public/dev/fixtures/live-burn.json" with {
	type: "json",
};
import liveDegraded from "../public/dev/fixtures/live-degraded.json" with {
	type: "json",
};
import liveOk from "../public/dev/fixtures/live-ok.json" with { type: "json" };
import liveStale from "../public/dev/fixtures/live-stale.json" with {
	type: "json",
};
import {
	buildFormCardText,
	clampOdds,
	formFigures,
	formMs,
	hasDualGear,
	isNewerRace,
	isStaleRunner,
	latencySpread,
	oddsFor,
	oddsLabel,
	PHOTO_FINISH_MS,
	raceKey,
	raceWaypoints,
	rankRace,
	runnerGear,
	settleBet,
	snapStrikeOdds,
	swingPct,
	trackGoing,
} from "../public/js/race-engine.js";

/** @param {Record<string, unknown>} o */
function svc(o) {
	return {
		id: "x",
		name: "X",
		status: "up",
		latency_ms: 100,
		lag: 0,
		chain_ok: true,
		recent: [],
		...o,
	};
}

/** @param {typeof liveOk} base @param {string} iso */
function withGeneratedAt(base, iso) {
	return { ...base, generated_at: iso };
}

describe("raceKey and isNewerRace", () => {
	it("ignores null and duplicate snapshots", () => {
		assert.equal(raceKey(null), "");
		assert.equal(isNewerRace("", liveOk), false);
		assert.equal(isNewerRace(liveOk.generated_at, null), false);
		assert.equal(isNewerRace(liveOk.generated_at, liveOk), false);
		const older = withGeneratedAt(liveOk, "2020-01-01T00:00:00.000Z");
		const newer = withGeneratedAt(liveOk, "2020-01-01T00:02:00.000Z");
		assert.equal(isNewerRace(older.generated_at, newer), true);
		assert.equal(isNewerRace(newer.generated_at, older), false);
	});
});

describe("rankRace flat sprint", () => {
	it("live-ok → drpc (lowest ping)", () => {
		assert.equal(rankRace(liveOk).order[0]?.id, "drpc");
		assert.equal(rankRace(liveOk).order[0]?.score, 118);
	});

	it("live-degraded → mevblocker", () => {
		const { order } = rankRace(liveDegraded);
		assert.equal(order[0]?.id, "mevblocker");
		assert.equal(order[0]?.score, 125);
	});

	it("live-burn → equal ms break on block then id", () => {
		const { order } = rankRace(liveBurn);
		const drpc = order.find((r) => r.id === "drpc");
		const zan = order.find((r) => r.id === "zan");
		assert.ok(drpc && zan);
		assert.equal(drpc.score, zan.score);
		assert.ok(order.indexOf(drpc) < order.indexOf(zan));
	});

	it("lowest ping wins even if the runner is usually slow", () => {
		const live = {
			generated_at: "2026-01-01T00:00:00.000Z",
			head: { block: 100, agree: 1 },
			services: [
				svc({
					id: "fast",
					latency_ms: 140,
					form_ms: 100,
					recent: [
						[1, 100],
						[1, 100],
						[1, 100],
					],
				}),
				svc({
					id: "slow",
					latency_ms: 90,
					form_ms: 150,
					recent: [
						[1, 150],
						[1, 150],
						[1, 150],
					],
				}),
			],
		};
		const { order } = rankRace(live);
		assert.equal(order[0]?.id, "slow");
		assert.equal(order[0]?.score, 90);
	});

	it("marks photo finishes within PHOTO_FINISH_MS", () => {
		const live = {
			generated_at: "2026-01-01T00:00:00.000Z",
			head: { block: 100, agree: 1 },
			services: [
				svc({ id: "a", latency_ms: 40 }),
				svc({ id: "b", latency_ms: 40 + PHOTO_FINISH_MS }),
				svc({ id: "c", latency_ms: 40 + PHOTO_FINISH_MS + 1 }),
			],
		};
		const { order, photoFinish, margin } = rankRace(live);
		assert.equal(order[0]?.id, "a");
		assert.equal(photoFinish, true);
		assert.equal(margin, PHOTO_FINISH_MS);
		assert.equal(order[0]?.photo, true);
		assert.equal(order[1]?.photo, true);
		assert.equal(order[2]?.photo, false);
	});

	it("score is absolute latency_ms", () => {
		const live = {
			generated_at: "2026-01-01T00:00:00.000Z",
			head: { block: 100, agree: 1 },
			services: [svc({ id: "a", latency_ms: 100, lag: 2, recent: [[1, 100]] })],
		};
		assert.equal(rankRace(live).order[0]?.score, 100);
	});

	it("formMs still reports 24h form for the card", () => {
		const live = {
			generated_at: "2026-01-01T00:00:00.000Z",
			head: { block: 100, agree: 1 },
			services: [
				svc({
					id: "a",
					latency_ms: 100,
					form_ms: 200,
					recent: [
						[1, 50],
						[1, 50],
					],
				}),
			],
		};
		const [r] = rankRace(live).order;
		assert.equal(r?.formMs, 200);
		assert.equal(r?.score, 100);
		assert.equal(formMs(live.services[0]), 200);
	});

	it("missing or zero form_ms falls back to the recent median", () => {
		for (const form_ms of [null, 0, undefined]) {
			const live = {
				generated_at: "2026-01-01T00:00:00.000Z",
				head: { block: 100, agree: 1 },
				services: [
					svc({
						id: "a",
						latency_ms: 100,
						form_ms,
						recent: [
							[1, 50],
							[1, 50],
						],
					}),
				],
			};
			assert.equal(rankRace(live).order[0]?.formMs, 50);
		}
	});

	it("live-stale → drpc", () => {
		assert.equal(rankRace(liveStale).order[0]?.id, "drpc");
	});

	it("ranks fresh runners ahead of stale at equal or better latency", () => {
		const live = {
			generated_at: "2026-01-01T00:00:00.000Z",
			head: { block: 100, agree: 6 },
			summary: { total: 8 },
			services: [
				svc({ id: "stale", latency_ms: 50, lag: 2, block: 98 }),
				svc({ id: "fresh", latency_ms: 80, lag: 0, block: 100 }),
			],
		};
		assert.equal(isStaleRunner(live.services[0], 100), true);
		assert.equal(isStaleRunner(live.services[1], 100), false);
		const { order } = rankRace(live);
		assert.equal(order[0]?.id, "fresh");
		assert.equal(order[1]?.id, "stale");
	});

	it("one block behind is normal timing, not stale; 2+ blocks behind is stale", () => {
		assert.equal(
			isStaleRunner(svc({ id: "a", latency_ms: 50, lag: 1, block: 99 }), 100),
			false,
		);
		assert.equal(
			isStaleRunner(svc({ id: "b", latency_ms: 50, lag: 2, block: 98 }), 100),
			true,
		);
		const live = {
			generated_at: "2026-01-01T00:00:00.000Z",
			head: { block: 100, agree: 6 },
			summary: { total: 8 },
			services: [
				svc({ id: "one-behind-fast", latency_ms: 40, lag: 1, block: 99 }),
				svc({ id: "at-head-slower", latency_ms: 90, lag: 0, block: 100 }),
			],
		};
		const { order } = rankRace(live);
		assert.equal(order[0]?.id, "one-behind-fast");
	});

	it("down service with latency_ms 0 cannot win", () => {
		const live = {
			generated_at: "2026-01-01T00:00:00.000Z",
			head: { block: 100, agree: 1 },
			services: [
				svc({ id: "down", status: "down", latency_ms: 0, lag: 0 }),
				svc({ id: "up", latency_ms: 500, lag: 0, block: 99 }),
			],
		};
		assert.equal(rankRace(live).order[0]?.id, "up");
		assert.deepEqual(rankRace(live).out, ["down"]);
	});
});

describe("oddsFor", () => {
	it("keeps odds in range and probabilities normalised", () => {
		for (const live of [liveOk, liveDegraded, liveBurn, liveStale]) {
			const odds = oddsFor(live);
			let implied = 0;
			let probSum = 0;
			for (const row of odds) {
				assert.ok(row.win >= 1.1 && row.win <= 50);
				assert.equal(row.win, snapStrikeOdds(row.win));
				implied += 1 / row.win;
				probSum += row.p;
			}
			assert.ok(Math.abs(probSum - 1) < 1e-6);
			assert.ok(Math.abs(implied - 1) < 0.2);
		}
	});

	it("clampOdds keeps 4.3", () => {
		assert.equal(clampOdds(4.3), 4.3);
	});

	it("oddsLabel uses standard ladder labels", () => {
		assert.equal(oddsLabel(2), "evens");
		assert.equal(oddsLabel(1.5), "1/2");
		assert.equal(oddsLabel(9), "8/1");
	});

	it("consistently fast recent pings get shorter odds than a slow pack", () => {
		const live = {
			generated_at: "2026-01-01T00:00:00.000Z",
			head: { block: 100, agree: 1 },
			services: [
				svc({
					id: "sprinter",
					latency_ms: 30,
					recent: [
						[1, 28],
						[1, 30],
						[1, 32],
						[1, 29],
					],
				}),
				svc({
					id: "mid",
					latency_ms: 80,
					recent: [
						[1, 75],
						[1, 80],
						[1, 85],
						[1, 78],
					],
				}),
				svc({
					id: "plodder",
					latency_ms: 200,
					recent: [
						[1, 190],
						[1, 200],
						[1, 210],
						[1, 205],
					],
				}),
				svc({
					id: "flaky",
					latency_ms: 90,
					recent: [
						[0, null],
						[0, null],
						[1, 90],
						[1, 95],
					],
				}),
			],
		};
		const odds = Object.fromEntries(oddsFor(live).map((o) => [o.id, o.win]));
		assert.ok(odds.sprinter < odds.mid, JSON.stringify(odds));
		assert.ok(odds.sprinter < odds.plodder, JSON.stringify(odds));
		assert.ok(odds.flaky > odds.sprinter, JSON.stringify(odds));
		assert.equal(odds.sprinter, snapStrikeOdds(odds.sprinter));
	});
});

describe("settleBet", () => {
	const baseBet = {
		raceKey: "2026-01-01T00:00:00.000Z",
		serviceId: "drpc",
		stake: 100,
		kind: "win",
		winOdds: 2,
		placedAt: "2026-01-01T00:00:00.000Z",
	};

	it("voids when deciding snapshot is more than six minutes later", () => {
		const next = withGeneratedAt(liveOk, "2026-01-01T00:07:01.000Z");
		const r = settleBet(baseBet, next);
		assert.equal(r.outcome, "void");
		assert.equal(r.payout, 100);
	});

	it("refunds when backed runner is missing", () => {
		const next = withGeneratedAt(liveOk, "2026-01-01T00:02:00.000Z");
		const r = settleBet({ ...baseBet, serviceId: "missing" }, next);
		assert.equal(r.outcome, "void");
		assert.equal(r.payout, 100);
	});

	it("refunds when no valid runners", () => {
		const next = {
			generated_at: "2026-01-01T00:02:00.000Z",
			head: { block: 1, agree: 1 },
			services: [svc({ status: "down", latency_ms: 0 })],
		};
		const r = settleBet(baseBet, next);
		assert.equal(r.outcome, "void");
	});

	it("lost with Fell when runner is out in deciding snapshot", () => {
		const next = {
			generated_at: "2026-01-01T00:02:00.000Z",
			head: { block: 100, agree: 1 },
			services: [
				svc({ id: "drpc", status: "down", latency_ms: 0 }),
				svc({ id: "mevblocker", latency_ms: 50, block: 100 }),
			],
		};
		const r = settleBet(baseBet, next);
		assert.equal(r.outcome, "lost");
		assert.equal(r.reason, "Fell");
		assert.equal(r.payout, 0);
	});

	it("pays win when backed runner ranks first", () => {
		const next = withGeneratedAt(liveOk, "2026-01-01T00:02:00.000Z");
		const r = settleBet(baseBet, next);
		assert.equal(r.outcome, "won");
		assert.equal(r.rank, 1);
		assert.equal(r.payout, 200);
	});

	it("voids place bet without stored place odds", () => {
		const next = withGeneratedAt(liveOk, "2026-01-01T00:02:00.000Z");
		const r = settleBet(
			{ ...baseBet, kind: "place", serviceId: "mevblocker" },
			next,
		);
		assert.equal(r.outcome, "void");
		assert.equal(r.payout, 100);
	});

	it("pays place for top three when place odds stored", () => {
		const next = withGeneratedAt(liveOk, "2026-01-01T00:02:00.000Z");
		const r = settleBet(
			{ ...baseBet, kind: "place", serviceId: "mevblocker", placeOdds: 1.5 },
			next,
		);
		assert.equal(r.outcome, "won");
		assert.equal(r.rank, 2);
		assert.equal(r.payout, 150);
	});
});

describe("raceWaypoints", () => {
	it("is seeded and repeatable", () => {
		const ranking = rankRace(liveOk).order;
		const key = liveOk.generated_at;
		const a = raceWaypoints(key, ranking);
		const b = raceWaypoints(key, ranking);
		assert.deepEqual(a, b);
		assert.equal(Object.keys(a).length, ranking.length);
		for (const pts of Object.values(a)) {
			assert.equal(pts.length, 4);
		}
		const w = raceWaypoints(key, ranking);
		for (let i = 0; i < ranking.length; i += 1) {
			const finish = ranking.length <= 1 ? 1 : 1 - i / (ranking.length - 1);
			const pts = w[ranking[i].id];
			assert.ok(pts);
			assert.equal(pts[pts.length - 1], finish);
		}
	});
});

describe("race-engine.js isolation", () => {
	it("does not use network or DOM globals", () => {
		const src = readFileSync(
			new URL("../public/js/race-engine.js", import.meta.url),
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

describe("going, gear, dual gear", () => {
	it("trackGoing maps field median to firm/good/soft/heavy", () => {
		const firm = trackGoing({
			services: [
				svc({ id: "a", latency_ms: 30 }),
				svc({ id: "b", latency_ms: 40 }),
			],
		});
		assert.equal(firm?.going, "firm");
		const heavy = trackGoing({
			services: [
				svc({ id: "a", latency_ms: 200 }),
				svc({ id: "b", latency_ms: 220 }),
			],
		});
		assert.equal(heavy?.going, "heavy");
	});

	it("runnerGear classifies last ping vs median", () => {
		assert.equal(
			runnerGear(
				svc({
					recent: [
						[1, 100],
						[1, 100],
						[1, 100],
						[1, 70],
					],
				}),
			).gear,
			"fast",
		);
		assert.equal(
			runnerGear(
				svc({
					recent: [
						[1, 100],
						[1, 100],
						[1, 100],
						[1, 140],
					],
				}),
			).gear,
			"slow",
		);
	});

	it("hasDualGear detects split modes", () => {
		assert.equal(
			hasDualGear(
				svc({
					recent: [
						[1, 20],
						[1, 22],
						[1, 25],
						[1, 30],
						[1, 400],
						[1, 420],
						[1, 450],
						[1, 480],
						[1, 28],
						[1, 410],
					],
				}),
			),
			true,
		);
		assert.equal(
			hasDualGear(
				svc({
					recent: [
						[1, 40],
						[1, 42],
						[1, 38],
						[1, 41],
						[1, 39],
						[1, 43],
						[1, 40],
						[1, 41],
					],
				}),
			),
			false,
		);
	});
});

describe("runner form card", () => {
	const live = {
		generated_at: "2026-01-01T00:00:00.000Z",
		head: { block: 100, agree: 1 },
		summary: { total: 2 },
		services: [
			svc({
				id: "a",
				form_ms: 100,
				hour_ms: 130,
				lag: 0,
				recent: [
					[1, 90],
					[1, 90],
					[1, 200],
					[1, 90],
					[0, null],
					[1, 90],
					[1, 95],
				],
			}),
			svc({
				id: "b",
				form_ms: 100,
				recent: [
					[1, 95],
					[1, 95],
					[1, 95],
					[1, 95],
					[1, 95],
					[1, 95],
					[1, 95],
				],
			}),
		],
	};

	it("form figures replay the last 5 minutes flat, oldest first, x when scratched", () => {
		assert.equal(formFigures(live, "a"), "1-2-1-x-1");
		assert.equal(formFigures(live, "b"), "2-1-2-1-2");
	});

	it("form figures are empty without history", () => {
		assert.equal(formFigures({ services: [svc({ id: "n" })] }, "n"), "");
		assert.equal(
			formFigures(
				{
					services: [
						svc({
							id: "n",
							recent: [
								[1, 90],
								[1, 90],
							],
						}),
					],
				},
				"n",
			),
			"1",
		);
		assert.doesNotMatch(buildFormCardText(svc({ id: "n" }), 0, null), /Last 5/);
	});

	it("latencySpread interpolates percentiles and MAD jitter in ms", () => {
		const spread = latencySpread(
			svc({
				recent: [
					[1, 40],
					[1, 50],
					[1, 60],
					[1, 200],
				],
			}),
		);
		assert.ok(spread);
		assert.equal(spread.p50, 55);
		assert.ok(spread.p95 >= 150);
		assert.equal(spread.jitterMs, 10);
	});

	it("swing is null with fewer than 3 good probes", () => {
		assert.equal(
			swingPct(
				svc({
					recent: [
						[1, 50],
						[1, 60],
					],
				}),
			),
			null,
		);
		assert.equal(
			swingPct(
				svc({
					recent: [
						[1, 100],
						[1, 110],
						[1, 90],
					],
				}),
			),
			10,
		);
	});

	it("card order: Last 5, Now, Form, Jitter, p50/95/99, Going, Fresh (no Gear or This hour)", () => {
		const a = buildFormCardText(live.services[0], 0, live);
		assert.match(a, /^X/);
		assert.match(a, /Now\t⏱️ 100ms/);
		assert.match(a, /Last 5\t🏁 1-2-1-x-1/);
		assert.match(a, /Form\t📐 100ms\t/);
		assert.doesNotMatch(a, /24h/);
		assert.match(a, /p50\/95\/99\t\d+ · \d+ · \d+ ms/);
		assert.doesNotMatch(a, /p50\/95\/99\t[^\n]*jitter/);
		assert.match(a, /Fresh\tat head · 1\/2 agree/);
		assert.doesNotMatch(a, /Gear\t/);
		assert.match(a, /Going\t.+\d+ms/);
		assert.doesNotMatch(a, /field ~/);
		assert.doesNotMatch(a, /fast or slow/);
		assert.doesNotMatch(a, /This hour\t/);
		const order = ["Last 5", "Now", "Form", "p50/95/99", "Going", "Fresh"].map(
			(l) => a.indexOf(`${l}\t`),
		);
		assert.deepEqual(
			[...order].sort((x, y) => x - y),
			order,
		);
		assert.doesNotMatch(a, /Incident/);
		assert.doesNotMatch(
			buildFormCardText(live.services[1], 1, live),
			/Incident/,
		);
	});

	it("card always uses one Jitter row (no Mood/Swing) and no odds (they sit on the lane)", () => {
		const text = buildFormCardText(
			svc({
				recent: [
					[1, 100],
					[1, 110],
					[1, 90],
				],
			}),
			0,
			null,
			"8/1",
		);
		assert.match(text, /Jitter\t±10%( · ±\d+ ms)?/);
		assert.doesNotMatch(text, /Streaky|Steady/);
		assert.doesNotMatch(text, /\b(Mood|Swing)\t/);
		assert.doesNotMatch(text, /Payout|Favourite|Contender|Outsider|8\/1/);
	});

	it("card puts display name and host on separate lines", () => {
		const text = buildFormCardText(
			svc({
				id: "publicnode",
				name: "PublicNode",
				host: "ethereum-rpc.publicnode.com",
			}),
			0,
			null,
			"6/1",
			"PublicNode",
		);
		assert.match(text, /^PublicNode\nethereum-rpc\.publicnode\.com\n/);
		assert.doesNotMatch(text, /PublicNode · ethereum-rpc/);
	});
});
