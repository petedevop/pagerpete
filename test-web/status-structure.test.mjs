import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const statusHtml = readFileSync(
	path.join(ROOT, "public/status/index.html"),
	"utf8",
);
const statusCss = readFileSync(
	path.join(ROOT, "public/css/status.css"),
	"utf8",
);
const statusMain = readFileSync(
	path.join(ROOT, "public/js/status-main.js"),
	"utf8",
);

describe("status page structure", () => {
	it("mounts race game before verdict and service data", () => {
		const raceIdx = statusHtml.indexOf('id="race-game"');
		const verdictIdx = statusHtml.indexOf('id="status-verdict"');
		const svcIdx = statusHtml.indexOf('id="svc-title"');
		assert.ok(raceIdx > 0 && verdictIdx > raceIdx && svcIdx > verdictIdx);
	});

	it("links race.css and keeps race-live", () => {
		assert.match(statusHtml, /race\.css\?v=/);
		assert.match(statusHtml, /id="race-live"/);
	});

	it("folds Services, Pipeline and Incidents in open details", () => {
		assert.match(statusHtml, /<details class="status-panel" open>/);
		assert.match(statusHtml, /id="svc-title"[^>]*>Services</);
		assert.match(statusHtml, /id="pipe-title"[^>]*>Pipeline</);
		assert.match(statusHtml, />Uptime 30d</);
		assert.match(statusHtml, /id="pipeline"/);
		assert.match(statusHtml, /id="svc-rows"/);
		assert.match(statusHtml, /id="toggle-beeps"/);
	});

	it("nav uses Derby to home board anchor", () => {
		assert.match(statusHtml, /href="\/#board"[^>]*>Derby</);
		assert.match(statusHtml, /href="\/status\/"[^>]*>Status</);
	});

	it("has no inline style attributes", () => {
		assert.doesNotMatch(statusHtml, /style="/);
	});

	it("status-main dispatches pp-live and lazy-loads the game", () => {
		assert.match(statusMain, /import\("\.\/board\.js/);
		assert.doesNotMatch(statusMain, /^import .*race-game\.js/m);
		assert.match(statusMain, /dispatchEvent\(new CustomEvent\("pp-live"/);
	});

	it("styles status race scene and panels", () => {
		assert.match(statusCss, /\.status-race-scene/);
		assert.match(statusCss, /\.status-panel/);
	});
});
