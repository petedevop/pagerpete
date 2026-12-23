import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	nearestPickableRunner,
	pickRunnerIdFromEvent,
} from "../public/js/race-view.js";

const viewSrc = ["view", "card", "pointer"]
	.map((m) =>
		readFileSync(
			path.join(
				path.dirname(fileURLToPath(import.meta.url)),
				`../public/js/race-${m}.js`,
			),
			"utf8",
		),
	)
	.join("\n");
const gameSrc = readFileSync(
	path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"../public/js/race-game.js",
	),
	"utf8",
);
const raceCss = readFileSync(
	path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"../public/css/race.css",
	),
	"utf8",
);

/** Minimal DOM shim for closest() delegation tests. */
class LaneStub {
	/** @param {string} id */
	constructor(id) {
		this.dataset = { runner: id };
		this.className = "race-lane race-lane-pick";
		this.parent = null;
	}
	/** @param {string} sel */
	closest(sel) {
		if (sel === ".race-lane-pick") return this;
		return this.parent?.closest(sel) ?? null;
	}
}

class ChildStub {
	/** @param {LaneStub} lane */
	constructor(lane) {
		this.parent = lane;
	}
	closest(sel) {
		return this.parent.closest(sel);
	}
}

describe("race runner pick", () => {
	it("pickRunnerIdFromEvent resolves a pickable lane", () => {
		const lane = new LaneStub("drpc");
		const child = new ChildStub(lane);
		assert.equal(pickRunnerIdFromEvent(child), "drpc");
		assert.equal(pickRunnerIdFromEvent(lane), "drpc");
		assert.equal(pickRunnerIdFromEvent(null), null);
	});

	it("track binding picks a lane; form follows selection in paint", () => {
		assert.match(viewSrc, /export function bindRunnerTrack/);
		assert.match(viewSrc, /pickRunnerIdFromEvent/);
		assert.match(viewSrc, /syncSelectedForm/);
		assert.match(viewSrc, /race-runner-form/);
		assert.match(viewSrc, /track\.addEventListener\("click", pickFromEvent\)/);
		assert.match(gameSrc, /bindRunnerTrack\(root/);
		assert.doesNotMatch(viewSrc, /hidePeek\(/);
		assert.doesNotMatch(viewSrc, /scrollNearestIfNeeded/);
		assert.doesNotMatch(
			gameSrc,
			/const lane = t\.closest\("\.race-lane-pick"\)/,
		);
	});

	it("pickable lane cells use pointer cursor", () => {
		assert.match(raceCss, /\.race-lane-pick \.race-lane-name-wrap/);
		assert.doesNotMatch(
			raceCss,
			/\.race-lane-name-wrap\s*\{[^}]*cursor:\s*help/s,
		);
	});

	it("back pointer bridges panel and track on wide layouts", () => {
		assert.match(viewSrc, /bindBackPointer/);
		assert.match(viewSrc, /setPointerCapture/);
		assert.match(viewSrc, /DRAG_SLOP_PX/);
		assert.match(viewSrc, /handlers\.onRaise/);
		assert.match(raceCss, /\.race-back-pointer/);
		assert.match(raceCss, /race-lane-aim/);
		assert.match(raceCss, /race-raise-pill/);
		assert.match(raceCss, /race-track-pointer-rail/);
		// Hollow PICK frame overlays names on touch and desktop (no gutter park).
		assert.match(raceCss, /\.race-raise-pill-frame/);
		assert.match(raceCss, /\.race-raise-pill-window/);
		assert.match(viewSrc, /race-lane-name/);
		assert.match(viewSrc, /race-lane-name-wrap/);
		assert.doesNotMatch(viewSrc, /POINTER_MOBILE_MQ/);
		assert.doesNotMatch(viewSrc, /if \(mobile\(\)\) return/);
		assert.doesNotMatch(
			raceCss,
			/@media \(max-width:\s*899px\)\s*\{\s*\.race-back-pointer\.race-raise-pill/,
		);
	});

	it("nearestPickableRunner snaps drag to the closest lane", () => {
		class LaneEl {
			/** @param {string} id @param {number} midY */
			constructor(id, midY) {
				this.className = "race-lane-pick";
				this.dataset = { runner: id };
				this._midY = midY;
			}
			getBoundingClientRect() {
				return { top: this._midY - 10, height: 20 };
			}
		}
		const track = {
			querySelectorAll() {
				return [
					new LaneEl("a", 100),
					new LaneEl("b", 200),
					new LaneEl("c", 300),
				];
			},
		};
		assert.equal(nearestPickableRunner(/** @type {*} */ (track), 205), "b");
		assert.equal(nearestPickableRunner(/** @type {*} */ (track), 130), "a");
	});

	it("mount builds the shell before binding track and pill handlers", () => {
		const mount = gameSrc.indexOf("ensureRaceShell(root)");
		assert.ok(mount > 0 && mount < gameSrc.indexOf("bindRunnerTrack(root"));
	});

	it("pointer pick on lane row updates backing target", () => {
		assert.match(gameSrc, /bindRunnerTrack\(root/);
		assert.match(gameSrc, /bindBackPointer\(root/);
		assert.match(gameSrc, /pickRunnerId\(id/);
	});
});
