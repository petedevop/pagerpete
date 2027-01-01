// @ts-check
/**
 * `make tour` — Playwright Test click-through of the whole site.
 * Guide: tour/README.md. Artifacts: CONTENT_SCREENSHOTS_ROOT/pagerpete/tour (Ext;
 * tour/rotate.mjs keeps only runs/latest and runs/previous).
 *
 * Local runs use https (wrangler --local-protocol https): the CSP's
 * upgrade-insecure-requests makes WebKit rewrite http://127.0.0.1 assets to https.
 *
 * Env:
 *   TOUR_BASE   target origin (default local wrangler on :8798, started here)
 *   TOUR_LIVE=1 read-only run against production (no webServer, skips @local)
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCREENSHOTS_ROOT =
	process.env.CONTENT_SCREENSHOTS_ROOT || "/Volumes/Ext/repos/content/screenshots";
const OUT = path.join(SCREENSHOTS_ROOT, "pagerpete", "tour");
const PORT = 8798;
const LIVE = process.env.TOUR_LIVE === "1";
const BASE =
	process.env.TOUR_BASE ||
	(LIVE ? "https://pagerpete.com" : `https://127.0.0.1:${PORT}`);
const CI = process.env.CI === "true";
const FIREFOX =
	process.platform !== "darwin" || process.env.TOUR_FIREFOX === "1";

const desktop = { viewport: { width: 1440, height: 900 } };
/** Specs that only load, measure and screenshot: run on the whole device matrix. */
const MEASURE_SPECS =
	/(layout|motion|contracts|visual|ux|copy-fit)\.spec\.mjs$/;

/** No headed WebKit on macOS (Playwright.app beeps); Chromium gets --mute-audio. */
function quietProject(
	/** @type {{ name: string; use?: Record<string, unknown> }} */ p,
) {
	const use = { ...p.use, headless: true };
	if (use.browserName === "chromium") {
		use.launchOptions = {
			.../** @type {Record<string, unknown>} */ (use.launchOptions ?? {}),
			args: [
				.../** @type {string[]} */ (
					/** @type {Record<string, unknown>} */ (use.launchOptions)?.args ?? []
				),
				"--mute-audio",
			],
		};
	}
	return { ...p, use };
}

export default defineConfig({
	testDir: "./specs",
	outputDir: path.join(OUT, "runs", "latest", "results"),
	snapshotPathTemplate: path.join(
		OUT,
		"baselines",
		"{projectName}",
		"{testFileName}",
		"{arg}{ext}",
	),
	fullyParallel: true,
	// One local wrangler serves every worker; more than ~4 starts dropping TLS connections.
	workers: CI ? 2 : 4,
	// One retry everywhere: the single local wrangler occasionally drops a TLS fetch under
	// load. Retried passes are reported as "flaky", not hidden.
	retries: 1,
	timeout: 60_000,
	expect: {
		timeout: 7_000,
		toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled" },
	},
	forbidOnly: CI,
	grepInvert: LIVE ? /@local/ : undefined,
	reporter: [
		["list"],
		[
			"html",
			{
				open: "never",
				outputFolder: path.join(OUT, "runs", "latest", "report"),
			},
		],
	],
	use: {
		baseURL: BASE,
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
		// src/analytics.ts skips page views carrying this header.
		extraHTTPHeaders: { "x-pp-tour": "1" },
		serviceWorkers: "block",
		ignoreHTTPSErrors: !LIVE,
	},
	projects: [
		// Behaviour: every spec (clicks, forms, race, gestures) runs here.
		{
			name: "desktop-chromium",
			use: { ...devices["Desktop Chrome"], ...desktop },
		},
		{
			name: "desktop-webkit",
			use: { ...devices["Desktop Safari"], ...desktop },
		},
		{ name: "android", use: { ...devices["Pixel 7"] } },
		{ name: "iphone", use: { ...devices["iPhone 15"] } },
		{
			name: "tiny",
			use: { ...devices["Pixel 7"], viewport: { width: 320, height: 568 } },
		},
		// Measure only: layout, motion, contracts, visual and UX specs (cheap: load,
		// measure, screenshot) across the rest of the device matrix.
		...[
			{
				name: "android-small",
				use: { ...devices["Pixel 7"], viewport: { width: 360, height: 740 } },
			},
			{
				name: "iphone-se",
				use: { ...devices["iPhone 15"], viewport: { width: 375, height: 667 } },
			},
			{ name: "iphone-max", use: { ...devices["iPhone 15 Pro Max"] } },
			{ name: "ipad", use: { ...devices["iPad Pro 11"] } },
			{ name: "ipad-landscape", use: { ...devices["iPad Pro 11 landscape"] } },
			{
				name: "laptop",
				use: {
					...devices["Desktop Chrome"],
					viewport: { width: 1280, height: 800 },
				},
			},
			// Playwright's Firefox build can't start on macOS 27 ("Could not find profile
			// folder"); it runs on Linux (CI container) or when forced with TOUR_FIREFOX=1.
			...(FIREFOX
				? [
						{
							name: "desktop-firefox",
							use: { ...devices["Desktop Firefox"], ...desktop },
						},
					]
				: []),
			{
				name: "big",
				use: {
					...devices["Desktop Chrome"],
					viewport: { width: 1920, height: 1080 },
				},
			},
			{
				name: "huge",
				use: {
					...devices["Desktop Chrome"],
					viewport: { width: 2560, height: 1440 },
				},
			},
		].map((p) => ({ ...p, testMatch: MEASURE_SPECS })),
	].map(quietProject),
	webServer:
		LIVE || process.env.TOUR_BASE
			? undefined
			: {
					// Self-signed TLS handshake noise goes to the run log, not the reporter.
					command: `npx wrangler dev --port ${PORT} --ip 127.0.0.1 --local-protocol https --var TELEGRAM_BOT_TOKEN: --var TELEGRAM_CHAT_ID: --local-upstream 127.0.0.1:${PORT} > "${path.join(OUT, "runs", "latest", "wrangler.log")}" 2>&1`,
					cwd: ROOT,
					url: `${BASE}/dev/fixtures/live-ok.json`,
					ignoreHTTPSErrors: true,
					reuseExistingServer: false,
					timeout: 120_000,
					env: { WRANGLER_SEND_METRICS: "false" },
					stdout: "ignore",
					stderr: "ignore",
				},
});

export { BASE, LIVE, ROOT };
