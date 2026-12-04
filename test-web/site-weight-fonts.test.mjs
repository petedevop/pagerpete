import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pageGzipFromGraph } from "../scripts/site-weight.mjs";

describe("site-weight fonts", () => {
	it("counts every woff2 referenced from tokens.css on home", async () => {
		const gzip = await pageGzipFromGraph("index.html");
		assert.ok(
			gzip > 20_000,
			"home gzip should include HTML, CSS, JS and fonts",
		);
		assert.ok(gzip < 96 * 1024, "home must stay under page budget");
	});
});
