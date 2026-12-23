import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { pipelineHtml } from "../scripts/lib/capex-pipeline.mjs";

const load = async () =>
	JSON.parse(
		await readFile(
			new URL("../content/capex/pipeline.json", import.meta.url),
			"utf8",
		),
	);

describe("capex pipeline section", () => {
	it("shows six stages and is what the page ships", async () => {
		const html = pipelineHtml(await load());
		assert.equal(html.match(/<details class="capex-stage"/g)?.length, 6);
		assert.doesNotMatch(html, /undefined|NaN|\[object/);
		const page = await readFile(
			new URL(
				"../public/case-studies/ai-datacentres/index.html",
				import.meta.url,
			),
			"utf8",
		);
		assert.ok(page.includes(html), "run `make capex`");
	});

	it("accounts for every row and every document", async () => {
		const d = await load();
		for (const f of d.feeds) {
			const dropped = Object.values(f.dropped).reduce((a, v) => a + v, 0);
			assert.equal(f.rows_in - dropped, f.rows_out, f.name);
		}
		const docs = Object.values(d.crawl.outcomes).reduce((a, v) => a + v, 0);
		assert.equal(docs, d.crawl.cited);
		assert.equal(d.pages.length, d.crawl.cited);
	});

	it("refuses to publish an unreviewed match", async () => {
		const d = await load();
		const hit = Object.values(d.campuses).find((c) => c.agree);
		hit.agree.verdict = "unreviewed";
		assert.throws(() => pipelineHtml(d), /unreviewed/);
	});
});
