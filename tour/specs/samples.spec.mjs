// @ts-check
/**
 * /training-data/ sample panel: the industry picker swaps the record, the
 * file name and the caption; the real Kubernetes record is the default.
 */
import { expect, test } from "../lib/fixtures.mjs";
import { jumpTo } from "../lib/site.mjs";

test("industry picker swaps the sample record @gate", async ({ page }) => {
	await page.goto("/training-data/");
	const select = page.locator("#td-industry");
	await expect(page.locator(".td-sample-pick")).toBeVisible();
	await jumpTo(page, "#td-industry");
	const code = page.locator("#td-sample-code");
	await expect(code).toContainText(
		'"source_url": "https://kubernetes.io/docs/',
	);

	await select.selectOption("finance");
	await expect(code).toContainText('"form_type": "10-K"');
	await expect(page.locator("#td-sample-file")).toHaveText(
		"example/finance.jsonl",
	);
	await expect(page.locator("#td-sample-caption")).toContainText(
		"illustrative",
	);

	await select.selectOption("support");
	await expect(code).toContainText('"role": "customer"');

	await select.selectOption("software");
	await expect(code).toContainText('"id": "doc_22747335768b"');
	await expect(page.locator("#td-sample-caption")).toContainText(
		"A real record",
	);
});
