// @ts-check
/**
 * /training-data/ sample panel: the industry picker swaps the record, the
 * file name, the caption and the downloads. Every industry is real; the first
 * in industries.json is the default, baked into the page.
 */
import { expect, test } from "../lib/fixtures.mjs";
import { jumpTo } from "../lib/site.mjs";

test("industry picker swaps the sample record @gate", async ({ page }) => {
	await page.goto("/training-data/");
	const select = page.locator("#td-industry");
	await expect(page.locator(".td-sample-pick")).toBeVisible();
	await jumpTo(page, "#td-industry");
	const code = page.locator("#td-sample-code");
	const file = page.locator("#td-sample-file");
	const caption = page.locator("#td-sample-caption");
	const downloads = page.locator("#td-sample-downloads");
	await expect(select).toHaveValue("software");
	await expect(code).toContainText('"id": "doc_015a60122d03"');
	await expect(select.locator("optgroup")).toHaveCount(0);

	await select.selectOption("education");
	await expect(code).toContainText(
		'"id": "f79fbda539cf4e35010c4f45a99fadfa3e663e691924b8c6674e37a9c8fda923"',
	);
	await expect(file).toHaveText("sample/education/education-sample.jsonl");
	await expect(caption).toContainText("A real record");
	await expect(downloads).toBeVisible();
	await expect(
		downloads.locator(
			'a[href="/training-data/sample/education/education-sample.jsonl"]',
		),
	).toBeVisible();

	await select.selectOption("software");
	await expect(code).toContainText('"id": "doc_015a60122d03"');
	await expect(code).toContainText('"stage": "beta"');
	await expect(caption).toContainText("A real record");
});
