// @ts-check
/** axe-core gate: WCAG 2.1 A/AA, serious + critical only (moved from the old browser sweep). */
import { AxeBuilder } from "@axe-core/playwright";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const BLOCKING = new Set(["serious", "critical"]);

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} label
 * @returns {Promise<string[]>} one line per blocking violation
 */
export async function axeViolations(page, label) {
	// Let entrance and scroll-driven animations settle so contrast is measured at rest.
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.waitForTimeout(300);
	const { violations } = await new AxeBuilder({ page })
		.withTags(TAGS)
		.analyze();
	return violations
		.filter((v) => BLOCKING.has(v.impact ?? ""))
		.map(
			(v) =>
				`${label}: [${v.impact}] ${v.id} (${v.nodes.length}) ${v.help} e.g. ${v.nodes[0]?.target?.join(" ") ?? "?"}`,
		);
}

/**
 * axe best-practice findings (not WCAG): advisory input for the UX audit.
 * @param {import('@playwright/test').Page} page
 */
export async function axeBestPractice(page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["best-practice"])
		.analyze();
	return violations.map((v) => ({
		id: v.id,
		impact: v.impact ?? "minor",
		help: v.help,
		nodes: v.nodes.length,
		target: v.nodes[0]?.target?.join(" ") ?? "",
	}));
}
