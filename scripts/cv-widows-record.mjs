#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
// @ts-check
/** One-off: write all current CV widows into the baseline (for initial capture). */
import { chromium } from "playwright";
import {
	CV_WIDOW_VIEWPORTS,
	cvWidowTextKey,
	measureCvWidowsAt,
	prepareCvForWidowMeasure,
	writeCvWidowBaseline,
} from "./lib/cv-widows.mjs";

const PORT = 8798;
const BASE = `https://127.0.0.1:${PORT}`;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
	const browser = await chromium.launch({
		headless: true,
		args: ["--mute-audio"],
	});
	const page = await browser.newPage({ ignoreHTTPSErrors: true });
	await page.setExtraHTTPHeaders({ "x-pp-tour": "1" });

	const { spawn } = await import("node:child_process");
	let child = null;
	try {
		await page.goto(`${BASE}/?fixtures=ok`, { timeout: 5_000 });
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
		for (let i = 0; i < 90; i++) {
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

	/** @type {import('./lib/cv-widows.mjs').CvWidowBaselineEntry[]} */
	const entries = [];
	/** @type {Record<string, number>} */
	const counts = {};

	for (const vp of CV_WIDOW_VIEWPORTS) {
		const measures = await measureCvWidowsAt(page, {
			width: vp.width,
			height: vp.height,
		});
		let n = 0;
		for (const m of measures) {
			if (!m.offender) continue;
			n++;
			entries.push({
				viewport: vp.label,
				key: cvWidowTextKey(m.text),
				id: m.id,
				lastLine: m.lastLine,
				fill: Math.round(m.fill * 1000) / 1000,
			});
		}
		counts[vp.label] = n;
	}

	writeCvWidowBaseline({ entries });

	console.log("cv-widows-record counts by viewport:");
	for (const [k, v] of Object.entries(counts)) console.log(`  ${k}: ${v}`);
	console.log(`  total: ${entries.length}`);

	await browser.close();
	child?.kill();
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
