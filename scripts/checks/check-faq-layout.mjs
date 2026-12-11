import { readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC } from "./common.mjs";

/**
 * Permanent FAQ width lock. Open answers used to inflate fit-content/max-content
 * and stretch panels to the viewport; this policy fails make site if that regresses.
 *
 * @param {string} css
 * @returns {string[]}
 */
export function faqLayoutPolicyViolations(css) {
	const errs = [];

	const maxVar = css.match(/--faq-panel-max:\s*([^;]+);/);
	if (!maxVar) {
		errs.push("home.css must define --faq-panel-max (FAQ width ceiling)");
	} else {
		const val = maxVar[1].trim();
		// rem only: ch scales with the font and silently ballooned the panel (65ch ≈ 738px).
		const remM = val.match(/^([0-9.]+)rem$/);
		if (!remM) {
			errs.push("--faq-panel-max must be a plain <n>rem value (≤ 34rem)");
		} else if (!(Number(remM[1]) > 0 && Number(remM[1]) <= 34)) {
			errs.push(
				`--faq-panel-max must be ≤ 34rem (got ${remM[1]}rem) so FAQ stays a narrow column`,
			);
		}
	}

	if (
		!/\.faq-wrap\s*\{[^}]*max-width:\s*min\(\s*var\(--faq-panel-max\)/s.test(
			css,
		)
	) {
		errs.push(".faq-wrap must max-width: min(var(--faq-panel-max), …)");
	}
	if (
		!/\.faq-list\s*\{[^}]*max-width:\s*min\(\s*var\(--faq-panel-max\)/s.test(
			css,
		)
	) {
		errs.push(".faq-list must max-width: min(var(--faq-panel-max), …)");
	}
	if (
		!/\.faq-item\s*\{[^}]*max-width:\s*min\(\s*var\(--faq-panel-max\)/s.test(
			css,
		)
	) {
		errs.push(".faq-item must max-width: min(var(--faq-panel-max), …)");
	}

	// Open answers must not contribute to intrinsic width of the hug column.
	const faqABlocks = [...css.matchAll(/\.faq-a\s*\{([^}]*)\}/g)].map(
		(m) => m[1],
	);
	const locked = faqABlocks.some(
		(body) => /\bwidth:\s*0\b/.test(body) && /\bmin-width:\s*100%/.test(body),
	);
	if (!locked) {
		errs.push(
			".faq-a must use width:0 + min-width:100% so open answers cannot inflate FAQ to viewport width",
		);
	}

	if (!/#faq\s*\{[^}]*align-items:\s*center/s.test(css)) {
		errs.push(
			"#faq flex chapter must align-items:center so the panel does not stretch full bleed",
		);
	}

	// Explicit full-bleed regressions (width:100% on wrap/list without the panel max nearby is already covered).
	if (
		/\.faq-wrap\s*\{[^}]*width:\s*100%/s.test(css) &&
		!/@media\s*\(\s*max-width:\s*599px\s*\)\s*\{[^}]*\.faq-wrap[^}]*width:\s*100%/s.test(
			css,
		)
	) {
		// Allow phone-only 100%; reject a base-rule full width.
		const baseWrap = css.match(/\.page-home \.faq-wrap\s*\{([^}]*)\}/);
		if (baseWrap && /\bwidth:\s*100%/.test(baseWrap[1])) {
			errs.push(".faq-wrap base rule must not be width:100% (phone media OK)");
		}
	}

	return errs;
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkFaqLayout(ctx) {
	const css = await readFile(path.join(PUBLIC, "css/home.css"), "utf8");
	const errs = faqLayoutPolicyViolations(css);
	for (const err of errs) ctx.fail(`FAQ layout: ${err}`);
	if (!errs.length) ctx.ok("FAQ layout width lock");
}
