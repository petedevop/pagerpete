// @ts-check
/**
 * CV bullet/paragraph last-line widow ratchet (@gate, desktop Chromium).
 * See GATE.md and test-web/cv-widow-baseline.json.
 */
import { readFileSync } from "node:fs";
import {
	BASELINE_PATH,
	CV_WIDOW_VIEWPORTS,
	measureCvWidowsAt,
	prepareCvForWidowMeasure,
	ratchetCvWidows,
} from "../../scripts/lib/cv-widows.mjs";
import { expect, test } from "../lib/fixtures.mjs";

const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));

test.describe("CV widow ratchet /", () => {
	test.beforeEach(async ({ page }, info) => {
		test.skip(
			info.project.name !== "desktop-chromium",
			"baseline is measured on desktop Chromium only (GATE.md)",
		);
		// Baseline recorded on macOS; CI checks it in the macOS `line-breaks` job.
		test.skip(process.platform !== "darwin", "widow baseline is macOS-only");
		await prepareCvForWidowMeasure(page);
	});

	for (const vp of CV_WIDOW_VIEWPORTS) {
		test(`no new stub last lines on CV copy ${vp.label} @gate`, async ({
			page,
		}) => {
			const measures = await measureCvWidowsAt(page, {
				width: vp.width,
				height: vp.height,
			});
			const { errors } = ratchetCvWidows(vp.label, measures, baseline);
			for (const err of errors) {
				expect.soft(false, err).toBe(true);
			}
		});
	}
});
