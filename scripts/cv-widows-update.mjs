#!/usr/bin/env node

import path from "node:path";
import { fileURLToPath } from "node:url";
// @ts-check
/**
 * Shrink test-web/cv-widow-baseline.json: drop entries that are no longer offenders.
 * Never adds new entries (use cv-widows-record.mjs for a one-off full capture).
 */
import { chromium } from "playwright";
import {
	BASELINE_PATH,
	CV_WIDOW_VIEWPORTS,
	cvWidowTextKey,
	loadCvWidowBaseline,
	measureCvWidowsAt,
	prepareCvForWidowMeasure,
	writeCvWidowBaseline,
} from "./lib/cv-widows.mjs";

const PORT = 8798;
const BASE = `https://127.0.0.1:${PORT}`;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
	const before = loadCvWidowBaseline();
	/** @type {typeof before.entries} */
	const kept = [];

	const browser = await chromium.launch({
		headless: true,
		args: ["--mute-audio"],
	});
	const page = await browser.newPage({
		ignoreHTTPSErrors: true,
	});
	await page.setExtraHTTPHeaders({ "x-pp-tour": "1" });

	const { spawn } = await import("node:child_process");
	let child = null;
	try {
		await page.goto(`${BASE}/?fixtures=ok`, { timeout: 3_000 });
	} catch {
		child = spawn(
			"npx",
			[
				"wrangler",
				"dev",
				"--port",
				String(PORT),
				"--ip",
				"127.0.0.1",
				"--local-protocol",
				"https",
				"--var",
				"TELEGRAM_BOT_TOKEN:",
				"--var",
				"TELEGRAM_CHAT_ID:",
			],
			{
				cwd: ROOT,
				stdio: "ignore",
				env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
			},
		);
		for (let i = 0; i < 60; i++) {
			try {
				await page.goto(`${BASE}/dev/fixtures/live-ok.json`, {
					timeout: 2_000,
				});
				break;
			} catch {
				await new Promise((r) => setTimeout(r, 2_000));
			}
		}
	}

	await prepareCvForWidowMeasure(page, BASE);

	/** @type {Set<string>} */
	const stillOffending = new Set();

	for (const vp of CV_WIDOW_VIEWPORTS) {
		const measures = await measureCvWidowsAt(page, {
			width: vp.width,
			height: vp.height,
		});
		for (const m of measures) {
			if (!m.offender) continue;
			stillOffending.add(`${vp.label}\0${cvWidowTextKey(m.text)}`);
		}
	}

	for (const e of before.entries) {
		const k = `${e.viewport}\0${e.key}`;
		if (stillOffending.has(k)) kept.push(e);
	}

	writeCvWidowBaseline({ entries: kept });

	const removed = before.entries.length - kept.length;
	console.log(
		`cv-widows-update: ${BASELINE_PATH} ${before.entries.length} → ${kept.length} (removed ${removed})`,
	);

	await browser.close();
	child?.kill();
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
