// @ts-check
/**
 * Shared `test` for every tour spec. The auto `hygiene` fixture fails a test on:
 * console errors, page errors, CSP violations, failed requests, HTTP >= 400,
 * any request to another origin, and any cookie. Tests opt out narrowly with
 * `hygiene.allow({ console, status, failed })` (regexes).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test as base, expect } from "@playwright/test";

/**
 * @typedef {{ console?: RegExp, status?: RegExp, failed?: RegExp }} Allow
 * @typedef {{ allow: (a: Allow) => void, problems: string[] }} Hygiene
 */

const ABORTED = /ERR_ABORTED|cancel|NS_BINDING_ABORTED|Load request cancelled/i;

export const test = base.extend(
	/** @type {{ hygiene: [any, { auto: true }] }} */ ({
		hygiene: [
			/** @param {{ page: import('@playwright/test').Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined }} f */
			async ({ page, context, baseURL }, use, testInfo) => {
				const origin = new URL(baseURL ?? "http://127.0.0.1").origin;
				/** @type {Allow[]} */
				const allows = [];
				const allowed = (
					/** @type {keyof Allow} */ k,
					/** @type {string} */ s,
				) => allows.some((a) => a[k]?.test(s));
				/** @type {string[]} */
				const problems = [];

				await context.addInitScript(() => {
					document.addEventListener("securitypolicyviolation", (e) => {
						console.error(
							`CSP violation: ${e.violatedDirective} blocked ${e.blockedURI}`,
						);
					});
				});

				/** @param {import('@playwright/test').Page} p */
				const watch = (p) => {
					p.on("console", (m) => {
						if (m.type() !== "error") return;
						const t = m.text();
						// Response-status console noise is reported (once, with the URL) by the response hook.
						if (/Failed to load resource/i.test(t)) return;
						if (!allowed("console", t)) problems.push(`console.error: ${t}`);
					});
					p.on("pageerror", (e) => {
						if (!allowed("console", String(e)))
							problems.push(`pageerror: ${e.message}`);
					});
				};
				watch(page);
				context.on("page", watch);

				context.on("request", (r) => {
					const u = r.url();
					if (!/^https?:/.test(u)) return; // mailto:, data:, blob: are not network requests
					if (new URL(u).origin !== origin)
						problems.push(`third-party request: ${u}`);
				});
				context.on("requestfailed", (r) => {
					const err = r.failure()?.errorText ?? "";
					if (ABORTED.test(err)) return;
					if (!allowed("failed", r.url()))
						problems.push(`request failed: ${r.url()} (${err})`);
				});
				context.on("response", (r) => {
					if (r.status() >= 400 && !allowed("status", r.url()))
						problems.push(`HTTP ${r.status()}: ${r.url()}`);
				});

				// make tour-coverage: record which public/js functions ran (Chromium only).
				const cover =
					process.env.TOUR_COVERAGE === "1" &&
					testInfo.project.name.includes("chromium");
				if (cover)
					await page.coverage.startJSCoverage({ resetOnNavigation: false });

				await use({
					allow: (/** @type {Allow} */ a) => allows.push(a),
					problems,
				});

				if (cover) {
					const entries = await page.coverage.stopJSCoverage().catch(() => []);
					const mine = entries
						.filter((e) => /\/js\/[^/]+\.js/.test(new URL(e.url).pathname))
						.map((e) => ({
							url: new URL(e.url).pathname,
							source: e.source ?? "",
							functions: e.functions.map((f) => ({
								name: f.functionName,
								start: f.ranges[0]?.startOffset ?? 0,
								count: f.ranges[0]?.count ?? 0,
							})),
						}));
					const dir = path.join(testInfo.project.outputDir, "..", "coverage");
					mkdirSync(dir, { recursive: true });
					writeFileSync(
						path.join(dir, `${testInfo.testId}-${testInfo.project.name}.json`),
						JSON.stringify(mine),
					);
				}

				const cookies = await context.cookies().catch(() => []);
				if (cookies.length)
					problems.push(
						`cookies set: ${cookies.map((c) => c.name).join(", ")}`,
					);
				if (problems.length && testInfo.status === testInfo.expectedStatus) {
					const uniq = [...new Set(problems)];
					await testInfo.attach("hygiene", {
						body: uniq.join("\n"),
						contentType: "text/plain",
					});
					throw new Error(`hygiene:\n  ${uniq.slice(0, 12).join("\n  ")}`);
				}
			},
			{ auto: true },
		],
	}),
);

export { expect };

/**
 * Mark a test as guarding a known site bug (docs/verification/tour-findings.md).
 * Normally it's skipped as fixme; `make tour-findings` (TOUR_FINDINGS=1) runs it
 * for real so you can see which findings a site fix has closed.
 * @param {boolean} condition @param {string} reason
 */
export function finding(condition, reason) {
	if (process.env.TOUR_FINDINGS === "1") return;
	test.fixme(condition, reason);
}
