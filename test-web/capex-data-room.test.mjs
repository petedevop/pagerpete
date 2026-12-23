import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { asKnownOn, parseCsv, rowsHtml } from "../public/js/data-room.js";
import { QUERIES } from "../scripts/lib/capex-data-room.mjs";
import { bakeRoom } from "../scripts/prerender-capex.mjs";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const TABLES = at("content/capex/tables/");
const pkg = JSON.parse(readFileSync(`${TABLES}datapackage.json`, "utf8"));
const rowsOf = (name) => parseCsv(readFileSync(`${TABLES}${name}.csv`, "utf8"));

describe("data room", () => {
	it("is baked from the current tables", () => {
		const html = readFileSync(
			at("public/case-studies/ai-datacentres/data-room/index.html"),
			"utf8",
		);
		assert.equal(bakeRoom(html), html, "run `make capex`");
		assert.doesNotMatch(html, /undefined|NaN|\[object/);
		assert.match(
			html,
			/Neither this site nor the information on it is endorsed/,
		);
	});

	it("every table matches its schema and its row count", () => {
		for (const r of pkg.resources) {
			const [head, ...rows] = rowsOf(r.name);
			assert.deepEqual(
				head,
				r.schema.fields.map((f) => f.name),
				r.name,
			);
			assert.equal(rows.length, r.rows, r.name);
			assert.ok(rows.length > 0, `${r.name} is empty`);
			assert.ok(rows.every((row) => row.length === head.length));
			assert.ok(existsSync(`${TABLES}${r.parquet}`));
			assert.ok(QUERIES[r.name], `${r.name} needs an example query`);
		}
	});

	it("campus ids join the tables", () => {
		const [head, ...rows] = rowsOf("campuses");
		const ids = new Set(rows.map((r) => r[head.indexOf("id")]));
		for (const [table, field] of [
			["texas_filings", "site"],
			["generators", "nearest_site"],
		]) {
			const [h, ...body] = rowsOf(table);
			for (const r of body) {
				const id = r[h.indexOf(field)];
				assert.ok(!id || ids.has(id), `${table}: ${id}`);
			}
		}
	});

	it("reads quoted cells and escapes what it prints", () => {
		assert.deepEqual(parseCsv('a,b\n"x, ""y""",<i>\n'), [
			["a", "b"],
			['x, "y"', "<i>"],
		]);
		const text = [{ name: "a", type: "string", description: "" }];
		assert.match(rowsHtml(text, [["<i>"]]), /&lt;i&gt;/);
	});

	it("shows only what was public on the day", () => {
		const names = "ticker tag period_start period_end usd known_on revision";
		const fields = names
			.split(" ")
			.map((name) => ({ name, type: "string", description: "" }));
		const row = (usd, known, rev) => ["A", "t", "s", "e", usd, known, rev];
		const t = {
			fields,
			rows: [row("10", "2025-02-01", "0"), row("12", "2026-02-01", "1")],
		};
		assert.deepEqual(asKnownOn(t, "2025-01-31"), []);
		assert.equal(asKnownOn(t, "2025-06-01")[0][4], "10");
		assert.equal(asKnownOn(t, "2026-02-01")[0][4], "12");
	});

	const python = at("capex/.venv/bin/python");
	it("every example query runs", { skip: !existsSync(python) }, () => {
		const code =
			"import duckdb,json,sys\nfor q in json.load(sys.stdin): assert duckdb.sql(q).fetchall(), q";
		execFileSync(python, ["-c", code], {
			cwd: TABLES,
			input: JSON.stringify(Object.values(QUERIES)),
		});
	});
});
