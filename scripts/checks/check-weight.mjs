import {
	CAPEX_GLOBE_GZIP_BUDGET,
	capexGlobeGzipTotal,
	JS_GZIP_BUDGET,
	jsGzipTotal,
	listHtmlPages,
	pageGzipBudget,
	pageGzipFromGraph,
} from "../site-weight.mjs";
import { PUBLIC } from "./common.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkWeight(ctx) {
	const pages = await listHtmlPages({ publicDir: PUBLIC, skipDev: true });
	for (const page of pages) {
		const budget = pageGzipBudget(page);
		const total = await pageGzipFromGraph(page, {
			publicDir: PUBLIC,
			onMissing: (msg) => ctx.fail(msg),
		});
		if (total > budget) ctx.fail(`${page} gzip ${total} > ${budget}`);
		else ctx.ok(`${page} gzip ${total} B (≤ ${budget})`);
	}
	const jsTotal = await jsGzipTotal({ publicDir: PUBLIC });
	if (jsTotal > JS_GZIP_BUDGET)
		ctx.fail(`JS gzip total ${jsTotal} > ${JS_GZIP_BUDGET}`);
	else ctx.ok(`JS gzip total ${jsTotal} B (≤ ${JS_GZIP_BUDGET})`);
	const globeTotal = await capexGlobeGzipTotal({ publicDir: PUBLIC });
	if (globeTotal > CAPEX_GLOBE_GZIP_BUDGET)
		ctx.fail(`capex globe gzip ${globeTotal} > ${CAPEX_GLOBE_GZIP_BUDGET}`);
	else
		ctx.ok(`capex globe gzip ${globeTotal} B (≤ ${CAPEX_GLOBE_GZIP_BUDGET})`);
}
