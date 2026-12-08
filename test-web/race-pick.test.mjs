import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	nearestPickableRunner,
	pickRunnerIdFromEvent,
} from "../public/js/race-view.js";

const viewSrc = readFileSync(
	path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"../public/js/race-view.js",
	),
	"utf8",
);
const gameSrc = readFileSync(
	path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"../public/js/race-game.js",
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

	it("home board mounts as a spectator race without pick handlers", () => {
		assert.match(viewSrc, /pickRunnerIdFromEvent/);
		assert.doesNotMatch(gameSrc, /bindRunnerTrack\(root/);
		assert.doesNotMatch(gameSrc, /bindBackPointer\(root/);
		assert.match(gameSrc, /paintRaceView\(root/);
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

	it("mount builds the shell before live polling hooks", () => {
		const mount = gameSrc.indexOf("ensureRaceShell(root)");
		const live = gameSrc.indexOf('addEventListener("pp-live"');
		assert.ok(mount > 0 && mount < live);
	});
});
