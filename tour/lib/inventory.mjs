// @ts-check
/**
 * Interaction inventory: every interactive thing on a page, keyed by id /
 * stable data attribute / first class (never by data-driven text), so
 * tour/manifest.json can list each one with the spec that covers it.
 * A new button / tooltip / details / form / dialog with no manifest entry
 * fails tour/specs/presence.spec.mjs ("add a tour test for X").
 */

/** @param {import('@playwright/test').Page} page @returns {Promise<string[]>} */
export async function collectInventory(page) {
	return page.evaluate(() => {
		/** @param {Element} el */
		const key = (el) => {
			const tag = el.tagName.toLowerCase();
			// Ids with digits are data-driven (cv-role-3, INC-0040): key by class instead.
			if (el.id && !/\d/.test(el.id)) return `${tag}#${el.id}`;
			for (const a of ["data-copy-email", "data-runner", "name"]) {
				if (el.hasAttribute(a)) return `${tag}[${a}]`;
			}
			const cls = [...el.classList].filter(
				(c) => !/^(is-|has-|btn$|micro$|meta$)/.test(c),
			)[0];
			if (cls) return `${tag}.${cls}`;
			const parent = el.parentElement?.closest("[class]");
			return `${tag} in ${parent ? key(parent) : "body"}`;
		};
		/** @type {Set<string>} */
		const out = new Set();
		const add = (/** @type {string} */ kind, /** @type {Element} */ el) =>
			out.add(`${kind} ${key(el)}`);
		for (const el of document.querySelectorAll("button")) add("button", el);
		for (const el of document.querySelectorAll("details")) add("details", el);
		for (const el of document.querySelectorAll("form")) add("form", el);
		for (const el of document.querySelectorAll(
			"input:not([type=hidden]), textarea, select",
		))
			add("field", el);
		for (const el of document.querySelectorAll(
			"[role=tooltip], [aria-describedby], [title]:not(link)",
		))
			add("tooltip", el);
		for (const el of document.querySelectorAll("[role=dialog], dialog"))
			add("dialog", el);
		for (const el of document.querySelectorAll("[draggable=true]"))
			add("drag", el);
		return [...out].sort();
	});
}

/**
 * Open every fold and scroll the whole page so lazily mounted UI (race, CV roles)
 * is in the DOM.
 * @param {import('@playwright/test').Page} page
 */
export async function openEverything(page) {
	await page.evaluate(async () => {
		for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
			scrollTo({ top: y, behavior: "instant" });
			await new Promise((r) => setTimeout(r, 60));
		}
	});
	if (await page.locator("#race-game").count())
		await page.locator("#race-game .race-track").waitFor({ timeout: 15_000 });
	for (let pass = 0; pass < 2; pass++) {
		await page.evaluate(() => {
			for (const d of document.querySelectorAll("details")) d.open = true;
		});
		await page.waitForTimeout(600);
	}
}
