#!/usr/bin/env node
/**
 * Print a --grep regex matching every tour test that calls finding(...), so
 * `make tour-findings` runs just those. Reads test titles from the specs.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SPECS = path.join(path.dirname(fileURLToPath(import.meta.url)), "specs");
/** @type {string[]} */
const titles = [];
for (const f of readdirSync(SPECS).filter((n) => n.endsWith(".spec.mjs"))) {
	const src = readFileSync(path.join(SPECS, f), "utf8");
	// A test(...) title followed (before the next test) by a finding(...) call.
	const re = /\btest\(\s*(["'`])([\s\S]*?)\1/g;
	/** @type {{ title: string, at: number }[]} */
	const tests = [];
	for (let m = re.exec(src); m; m = re.exec(src))
		tests.push({ title: m[2], at: m.index });
	tests.forEach((t, i) => {
		const end = tests[i + 1]?.at ?? src.length;
		if (src.slice(t.at, end).includes("finding("))
			titles.push(t.title.split("${")[0].trim());
	});
}
const esc = (/** @type {string} */ s) =>
	s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
process.stdout.write([...new Set(titles)].filter(Boolean).map(esc).join("|"));
