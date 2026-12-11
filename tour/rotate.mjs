#!/usr/bin/env node
/**
 * Keep at most two tour runs on disk: runs/latest (this run) and runs/previous.
 * Baselines live once in .browser-verify/tour/baselines (replaced in place by
 * `make tour-shots-update`). Everything here is gitignored via .browser-verify/.
 *
 *   node tour/rotate.mjs          rotate before a run
 *   node tour/rotate.mjs --clean  delete .browser-verify/tour entirely
 */
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clearLeadsToday } from "./lib/d1.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const TOUR_DIR = path.join(ROOT, ".browser-verify", "tour");
const WARN_BYTES = 200 * 1024 * 1024;

/** @param {string} dir */
export function dirBytes(dir) {
	if (!existsSync(dir)) return 0;
	let n = 0;
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, e.name);
		n += e.isDirectory() ? dirBytes(p) : statSync(p).size;
	}
	return n;
}

/** @param {string} tourDir */
export function rotate(tourDir = TOUR_DIR) {
	const runs = path.join(tourDir, "runs");
	const latest = path.join(runs, "latest");
	const previous = path.join(runs, "previous");
	rmSync(previous, { recursive: true, force: true });
	if (existsSync(latest)) renameSync(latest, previous);
	mkdirSync(latest, { recursive: true });
	// Anything else under runs/ is stray (older layouts); drop it so only two runs exist.
	for (const name of readdirSync(runs)) {
		if (name !== "latest" && name !== "previous")
			rmSync(path.join(runs, name), { recursive: true, force: true });
	}
	return dirBytes(tourDir);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	if (process.argv.includes("--clean")) {
		rmSync(TOUR_DIR, { recursive: true, force: true });
		console.log("tour: removed .browser-verify/tour");
	} else {
		// One local wrangler on :8798 — a second tour (or pkill mid-run) causes
		// ERR_CONNECTION_REFUSED cascades. Refuse unless TOUR_FORCE=1.
		try {
			const listened = execFileSync(
				"lsof",
				["-nP", "-iTCP:8798", "-sTCP:LISTEN"],
				{ encoding: "utf8" },
			).trim();
			if (listened) {
				const force = process.env.TOUR_FORCE === "1";
				const msg =
					"tour: port 8798 is already listening — another tour (or wrangler) is running.\n" +
					"tour: run only one make tour / tour-gate / tour-ux / tour-chaos at a time.\n" +
					"tour: set TOUR_FORCE=1 to continue anyway.";
				if (force) console.warn(`${msg}\nTour: TOUR_FORCE=1 — continuing.`);
				else {
					console.error(msg);
					process.exit(1);
				}
			}
		} catch {
			/* lsof exit 1 = nothing listening */
		}
		const bytes = rotate();
		// Shared local D1: wipe today's leads so a prior chaos/cap run can't 429 the form.
		try {
			clearLeadsToday();
		} catch (err) {
			console.warn(
				`tour: could not clear today's leads (${err instanceof Error ? err.message : err})`,
			);
		}
		const mb = (bytes / 1024 / 1024).toFixed(1);
		console.log(
			`tour: rotated runs (latest + previous kept); .browser-verify/tour is ${mb} MB`,
		);
		if (bytes > WARN_BYTES)
			console.warn(
				`tour: WARNING .browser-verify/tour over 200 MB — run make tour-clean`,
			);
	}
}
