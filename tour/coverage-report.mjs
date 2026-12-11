#!/usr/bin/env node
/**
 * Merge the per-test Chromium JS coverage written by `make tour-coverage`
 * (TOUR_COVERAGE=1) and list public/js functions the whole tour never ran.
 * Informational: it points at what to test next; it never fails.
 * Output: .browser-verify/tour/runs/latest/js-coverage.md
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const RUN = path.join(ROOT, ".browser-verify", "tour", "runs", "latest");
const DIR = path.join(RUN, "coverage");

if (!existsSync(DIR)) {
	console.error("tour coverage: no data — run make tour-coverage");
	process.exit(0);
}

/** @type {Map<string, { source: string, fns: Map<string, { name: string, start: number, ran: boolean }> }>} */
const files = new Map();
for (const f of readdirSync(DIR)) {
	/** @type {{ url: string, source: string, functions: { name: string, start: number, count: number }[] }[]} */
	const entries = JSON.parse(readFileSync(path.join(DIR, f), "utf8"));
	for (const e of entries) {
		const file = e.url.replace(/^\/js\//, "");
		if (!files.has(file)) files.set(file, { source: e.source, fns: new Map() });
		const rec = /** @type {NonNullable<ReturnType<typeof files.get>>} */ (
			files.get(file)
		);
		for (const fn of e.functions) {
			if (fn.start === 0 && !fn.name) continue; // module top level
			const key = `${fn.start}:${fn.name}`;
			const prev = rec.fns.get(key);
			rec.fns.set(key, {
				name: fn.name,
				start: fn.start,
				ran: Boolean(prev?.ran || fn.count > 0),
			});
		}
	}
}

const lineOf = (/** @type {string} */ src, /** @type {number} */ off) =>
	src.slice(0, off).split("\n").length;
const lines = [
	"# Tour JS coverage",
	"",
	"Functions in `public/js` (as served, from `dist/`) that no tour test ran.",
	"",
	"| File | Functions run | Never run |",
	"|------|---------------|-----------|",
];
/** @type {string[]} */
const detail = [];
let total = 0;
let ran = 0;
for (const [file, rec] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
	const fns = [...rec.fns.values()];
	const missed = fns.filter((f) => !f.ran).sort((a, b) => a.start - b.start);
	total += fns.length;
	ran += fns.length - missed.length;
	lines.push(
		`| \`${file}\` | ${fns.length - missed.length}/${fns.length} | ${missed.length} |`,
	);
	if (missed.length) {
		detail.push("", `## ${file}`, "");
		for (const m of missed)
			detail.push(
				`- \`${m.name || "(anonymous)"}\` — served line ${lineOf(rec.source, m.start)}`,
			);
	}
}
lines.push(
	"",
	`**Total:** ${ran}/${total} functions ran (${total ? Math.round((100 * ran) / total) : 0}%).`,
	...detail,
	"",
);
const out = path.join(RUN, "js-coverage.md");
writeFileSync(out, lines.join("\n"));
console.log(
	`tour coverage: ${ran}/${total} public/js functions ran — details in ${path.relative(ROOT, out)}`,
);
