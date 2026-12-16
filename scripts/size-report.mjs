#!/usr/bin/env node
/**
 * Human-readable weight report (same numbers as check-site ok: lines).
 * Budgets are gzip of served (minified) bytes; brotli and source shown for context.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
	brSize,
	CAPEX_GLOBE_GZIP_BUDGET,
	capexGlobeGzipTotal,
	gzSize,
	JS_GZIP_BUDGET,
	jsGzipTotal,
	listHtmlPages,
	pageGzipBudget,
	pageGzipFromGraph,
	readServed,
} from "./site-weight.mjs";

const pages = await listHtmlPages();
const rows = [];
for (const page of pages.sort()) {
	const bytes = await pageGzipFromGraph(page, {
		onMissing: (msg) => {
			console.error(`FAIL: ${msg}`);
			process.exit(1);
		},
	});
	rows.push({ page, bytes });
}
const jsTotal = await jsGzipTotal();
const PUBLIC = path.join(
	path.dirname(new URL(import.meta.url).pathname),
	"..",
	"public",
);
let jsBr = 0;
let jsSrcGz = 0;
for (const f of await readdir(path.join(PUBLIC, "js"))) {
	if (!f.endsWith(".js")) continue;
	jsBr += brSize(await readServed(PUBLIC, `js/${f}`));
	jsSrcGz += gzSize(await readFile(path.join(PUBLIC, "js", f)));
}

console.log("page gzip weights (import graph + CSS + font):");
console.log(
	`${"page".padEnd(28) + "bytes".padStart(8) + "  cap".padStart(8)}  headroom`,
);
for (const { page, bytes } of rows) {
	const cap = pageGzipBudget(page);
	const head = cap - bytes;
	console.log(
		page.padEnd(28) +
			String(bytes).padStart(8) +
			String(cap).padStart(8) +
			String(head).padStart(10),
	);
}
const jsHead = JS_GZIP_BUDGET - jsTotal;
console.log("");
console.log(
	`JS gzip total (public/js/*.js): ${jsTotal} B / cap ${JS_GZIP_BUDGET} B (headroom ${jsHead} B)`,
);
console.log(
	`JS served brotli ${jsBr} B · source gzip ${jsSrcGz} B (comments are free: budgets use served bytes)`,
);
const globeGz = await capexGlobeGzipTotal();
console.log(
	`capex globe lazy gzip (bundle + earth/poster): ${globeGz} B / cap ${CAPEX_GLOBE_GZIP_BUDGET} B (headroom ${CAPEX_GLOBE_GZIP_BUDGET - globeGz} B)`,
);
const home = rows.find((r) => r.page === "index.html");
if (home) {
	console.log(`home (index.html): ${home.bytes} B`);
}

let failed = false;
for (const { page, bytes } of rows) {
	const cap = pageGzipBudget(page);
	if (bytes > cap) {
		console.error(`FAIL: ${page} gzip ${bytes} > ${cap}`);
		failed = true;
	}
}
if (jsTotal > JS_GZIP_BUDGET) {
	console.error(`FAIL: JS gzip total ${jsTotal} > ${JS_GZIP_BUDGET}`);
	failed = true;
}
if (globeGz > CAPEX_GLOBE_GZIP_BUDGET) {
	console.error(
		`FAIL: capex globe gzip ${globeGz} > ${CAPEX_GLOBE_GZIP_BUDGET}`,
	);
	failed = true;
}
if (failed) process.exit(1);
