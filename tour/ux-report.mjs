#!/usr/bin/env node
import { spawnSync } from "node:child_process";
// @ts-check
/**
 * Score UX measurements from tour/specs/ux.spec.mjs against tour/ux-rules.json.
 * Writes runs/latest/ux/index.html + summary.json. Never exits non-zero unless
 * UX_STRICT=1 (then only hard WCAG-ish bands already covered by layout/axe).
 *
 * Optional: TOUR_UX_LIGHTHOUSE=1 runs lighthouse (npx) on home + status for
 * desktop-chromium and android projects; AI=1 asks Claude for a design note
 * when ANTHROPIC_API_KEY is set (opinion only).
 */
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const UX_DIR = path.join(
	ROOT,
	".browser-verify",
	"tour",
	"runs",
	"latest",
	"ux",
);
const PREV_DIR = path.join(
	ROOT,
	".browser-verify",
	"tour",
	"runs",
	"previous",
	"ux",
);
const RULES = JSON.parse(
	readFileSync(path.join(ROOT, "tour", "ux-rules.json"), "utf8"),
);

/** @param {number} vw */
function deviceClass(vw) {
	if (vw < 600) return "phone";
	if (vw < 1200) return "tablet";
	if (vw < 1800) return "desktop";
	return "big";
}

/**
 * @param {string} metric
 * @param {string} klass
 * @returns {[number, number] | null}
 */
function band(metric, klass) {
	const b = RULES.bands[metric];
	if (!b) return null;
	const range = b[klass] ?? b.all;
	return Array.isArray(range) ? /** @type {[number, number]} */ (range) : null;
}

/**
 * Severity 0–3 from how far outside the band a value sits.
 * @param {number} value
 * @param {[number, number]} range
 */
function severity(value, range) {
	const [lo, hi] = range;
	if (value >= lo && value <= hi) return 0;
	const span = Math.max(hi - lo, 1);
	const dist = value < lo ? (lo - value) / span : (value - hi) / span;
	if (dist < 0.15) return 1;
	if (dist < 0.4) return 2;
	return 3;
}

/** @returns {object[]} */
function loadData(dir) {
	const dataDir = path.join(dir, "data");
	if (!existsSync(dataDir)) return [];
	return readdirSync(dataDir)
		.filter((f) => f.endsWith(".json"))
		.map((f) => JSON.parse(readFileSync(path.join(dataDir, f), "utf8")));
}

/** @type {{ severity: number, page: string, device: string, metric: string, value: string, vs: string, note?: string }[]} */
const warnings = [];

/**
 * @param {object} row
 * @param {string} metric
 * @param {number | null | undefined} value
 * @param {string} [extra]
 */
function checkBand(row, metric, value, extra = "") {
	if (value == null || Number.isNaN(value)) return;
	const klass = deviceClass(row.vw);
	const range = band(metric, klass);
	if (!range) return;
	const sev = severity(value, range);
	if (!sev) return;
	warnings.push({
		severity: sev,
		page: row.route,
		device: row.project,
		metric,
		value: String(value),
		vs: `${range[0]}–${range[1]} (${klass})`,
		note: extra || RULES.bands[metric]?.why || "",
	});
}

const rows = loadData(UX_DIR);
const prevRows = loadData(PREV_DIR);
/** @type {Map<string, object>} */
const prevByKey = new Map(prevRows.map((r) => [`${r.route}::${r.project}`, r]));

for (const row of rows) {
	checkBand(row, "bodyFontPx", row.bodyFontPx);
	checkBand(row, "lineLengthChars", row.lineLengthChars);
	checkBand(row, "h1ToBodyRatio", row.h1ToBodyRatio);
	checkBand(row, "contentWidthPct", row.contentWidthPct);
	if (row.primaryCtaAboveFold != null)
		checkBand(row, "primaryCtaAboveFold", row.primaryCtaAboveFold);
	if (row.vitals?.lcp) checkBand(row, "lcpMs", row.vitals.lcp);
	if (row.vitals?.cls != null) checkBand(row, "cls", row.vitals.cls);

	const klass = deviceClass(row.vw);
	const tapBand = band("tapTargetPx", klass);
	if (tapBand && Array.isArray(row.tap)) {
		for (const t of row.tap) {
			if (t.min < tapBand[0]) {
				warnings.push({
					severity: severity(t.min, tapBand),
					page: row.route,
					device: row.project,
					metric: "tapTargetPx",
					value: `${t.sel} ${t.min}px`,
					vs: `≥ ${tapBand[0]} (${klass})`,
					note: RULES.bands.tapTargetPx?.why,
				});
			}
		}
	}
	const upBand = band("imageUpscale", klass);
	const overBand = band("imageOversize", klass);
	if (Array.isArray(row.imgs)) {
		for (const img of row.imgs) {
			if (upBand) {
				const sev = severity(img.upscale, upBand);
				if (sev)
					warnings.push({
						severity: sev,
						page: row.route,
						device: row.project,
						metric: "imageUpscale",
						value: `${img.src} ×${img.upscale}`,
						vs: `≤ ${upBand[1]}`,
						note: RULES.bands.imageUpscale?.why,
					});
			}
			if (overBand) {
				const sev = severity(img.oversize, overBand);
				if (sev)
					warnings.push({
						severity: sev,
						page: row.route,
						device: row.project,
						metric: "imageOversize",
						value: `${img.src} ×${img.oversize}`,
						vs: `≤ ${overBand[1]}`,
						note: RULES.bands.imageOversize?.why,
					});
			}
		}
	}
	for (const a of row.axeBestPractice ?? []) {
		warnings.push({
			severity: a.impact === "serious" || a.impact === "critical" ? 2 : 1,
			page: row.route,
			device: row.project,
			metric: `axe:${a.id}`,
			value: a.help,
			vs: "best-practice",
			note: a.target,
		});
	}
}

// Cross-device outliers for key element share of screen.
const byRouteSel = new Map();
for (const row of rows) {
	for (const [sel, k] of Object.entries(row.keys ?? {})) {
		if (!k) continue;
		const key = `${row.route}::${sel}`;
		if (!byRouteSel.has(key)) byRouteSel.set(key, []);
		byRouteSel
			.get(key)
			.push({ project: row.project, share: k.shareW, font: k.font });
	}
}
const lo = RULES.outliers?.low ?? 0.5;
const hi = RULES.outliers?.high ?? 2;
for (const [key, samples] of byRouteSel) {
	if (samples.length < 3) continue;
	const shares = samples.map((s) => s.share).sort((a, b) => a - b);
	const median = shares[Math.floor(shares.length / 2)];
	if (!median) continue;
	const [route, sel] = key.split("::");
	for (const s of samples) {
		const ratio = s.share / median;
		if (ratio < lo || ratio > hi) {
			warnings.push({
				severity: ratio > hi * 1.5 || ratio < lo * 0.5 ? 3 : 2,
				page: route,
				device: s.project,
				metric: "outlierShareW",
				value: `${sel} ${(ratio).toFixed(2)}× median`,
				vs: `${lo}–${hi}× median (${median.toFixed(3)})`,
				note: "Same element’s share of viewport width vs the matrix median.",
			});
		}
	}
}

// Over-time size changes vs previous run.
const pctLimit = RULES.overTime?.pct ?? 15;
for (const row of rows) {
	const prev = prevByKey.get(`${row.route}::${row.project}`);
	if (!prev?.keys || !row.keys) continue;
	for (const [sel, k] of Object.entries(row.keys)) {
		const p = prev.keys[sel];
		if (!k || !p?.w) continue;
		const change = ((k.w - p.w) / p.w) * 100;
		if (Math.abs(change) >= pctLimit) {
			warnings.push({
				severity: Math.abs(change) >= pctLimit * 2 ? 3 : 2,
				page: row.route,
				device: row.project,
				metric: "overTimeWidth",
				value: `${sel} ${change > 0 ? "+" : ""}${change.toFixed(0)}%`,
				vs: `±${pctLimit}% since previous run`,
				note: "Key element width changed since runs/previous.",
			});
		}
	}
}

warnings.sort(
	(a, b) => b.severity - a.severity || a.page.localeCompare(b.page),
);

const top10 = warnings.slice(0, 10);
const summary = {
	generatedAt: new Date().toISOString(),
	rows: rows.length,
	warnings: warnings.length,
	top10,
	ai: null,
};

// Optional Lighthouse (local, Chromium projects only) — soft warnings.
if (process.env.TOUR_UX_LIGHTHOUSE === "1") {
	const lhDir = path.join(UX_DIR, "lighthouse");
	mkdirSync(lhDir, { recursive: true });
	const base = process.env.TOUR_BASE || "https://127.0.0.1:8798";
	for (const form of ["mobile", "desktop"]) {
		const out = path.join(lhDir, `${form}.json`);
		const r = spawnSync(
			"npx",
			[
				"--yes",
				"lighthouse@13.6.0",
				`${base}/`,
				"--only-categories=performance,accessibility,best-practices,seo",
				`--form-factor=${form}`,
				form === "mobile"
					? "--screenEmulation.mobile"
					: "--screenEmulation.mobile=false",
				"--output=json",
				`--output-path=${out}`,
				"--chrome-flags=--ignore-certificate-errors",
				"--quiet",
			],
			{ encoding: "utf8", timeout: 180_000 },
		);
		if (r.status === 0 && existsSync(out)) {
			const rep = JSON.parse(readFileSync(out, "utf8"));
			const perf = Math.round((rep.categories?.performance?.score ?? 0) * 100);
			if (perf < 90) {
				warnings.push({
					severity: 2,
					page: "/",
					device: form,
					metric: "lighthousePerf",
					value: String(perf),
					vs: "≥ 90",
					note: "Local Lighthouse performance (soft).",
				});
			}
			summary.lighthouse = summary.lighthouse ?? {};
			summary.lighthouse[form] = {
				performance: perf,
				accessibility: Math.round(
					(rep.categories?.accessibility?.score ?? 0) * 100,
				),
			};
		} else {
			summary.lighthouseError = (
				r.stderr ||
				r.stdout ||
				"lighthouse failed"
			).slice(0, 400);
		}
	}
}

// Optional AI design note (opinion).
if (process.env.AI === "1" && process.env.ANTHROPIC_API_KEY) {
	try {
		const shots = readdirSync(path.join(UX_DIR, "shots")).filter((f) =>
			f.endsWith(".jpg"),
		);
		const sample = shots.slice(0, 8);
		const prompt = `You are reviewing screenshots of pagerpete.com (a personal DevOps / infra site). Soft UX rubric: hierarchy, tap targets, first-screen clarity, content width on large screens, no clutter. List up to 8 short observations. Mark each as opinion. Pages/devices sampled: ${sample.join(", ")}. Metrics top warnings: ${JSON.stringify(top10.slice(0, 5))}`;
		const res = await fetch("https://api.anthropic.com/v1/messages", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-api-key": process.env.ANTHROPIC_API_KEY,
				"anthropic-version": "2023-06-01",
			},
			body: JSON.stringify({
				model: "claude-sonnet-4-20250514",
				max_tokens: 800,
				messages: [{ role: "user", content: prompt }],
			}),
		});
		if (res.ok) {
			const body = await res.json();
			summary.ai = {
				opinion: true,
				text: body.content?.[0]?.text ?? "",
			};
		} else {
			summary.ai = { opinion: true, error: `HTTP ${res.status}` };
		}
	} catch (e) {
		summary.ai = { opinion: true, error: String(e) };
	}
}

mkdirSync(UX_DIR, { recursive: true });
writeFileSync(
	path.join(UX_DIR, "summary.json"),
	JSON.stringify(summary, null, 2),
);

const esc = (/** @type {string} */ s) =>
	String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const shotCells = rows
	.map((r) => {
		const slug = r.route.replace(/^\/|\/$/g, "") || "home";
		const src = r.shot || `shots/${slug}--${r.project}.jpg`;
		const nWarn = warnings.filter(
			(w) => w.page === r.route && w.device === r.project,
		).length;
		return `<figure><img src="${esc(src)}" alt="${esc(r.route)} on ${esc(r.project)}" loading="lazy"/><figcaption>${esc(r.project)} · ${esc(r.route)} · ${nWarn} warn</figcaption></figure>`;
	})
	.join("\n");

const tableRows = warnings
	.map(
		(w) =>
			`<tr data-sev="${w.severity}"><td>${w.severity}</td><td>${esc(w.page)}</td><td>${esc(w.device)}</td><td>${esc(w.metric)}</td><td>${esc(w.value)}</td><td>${esc(w.vs)}</td><td>${esc(w.note || "")}</td></tr>`,
	)
	.join("\n");

const topList = top10
	.map(
		(w, i) =>
			`<li><strong>${i + 1}.</strong> [${w.severity}] ${esc(w.page)} / ${esc(w.device)} — ${esc(w.metric)}: ${esc(w.value)} <span class="muted">(${esc(w.vs)})</span></li>`,
	)
	.join("\n");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Tour UX audit</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:1.5rem;color:#1a1a1a;background:#f7f7f5}
h1,h2{font-weight:650}
.muted{color:#666}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:.75rem}
figure{margin:0;background:#fff;border:1px solid #ddd;border-radius:6px;overflow:hidden}
figure img{display:block;width:100%;height:120px;object-fit:cover;object-position:top}
figcaption{padding:.4rem .5rem;font-size:12px}
table{border-collapse:collapse;width:100%;background:#fff;font-size:13px}
th,td{border:1px solid #ddd;padding:.35rem .5rem;text-align:left;vertical-align:top}
th{background:#eee;position:sticky;top:0}
tr[data-sev="3"]{background:#ffe8e8}
tr[data-sev="2"]{background:#fff6e0}
tr[data-sev="1"]{background:#f5f5f5}
.ai{white-space:pre-wrap;background:#fff;border:1px dashed #999;padding:1rem;border-radius:6px}
</style>
</head>
<body>
<h1>Tour UX audit</h1>
<p class="muted">${esc(summary.generatedAt)} · ${rows.length} measurements · ${warnings.length} warnings (soft — does not fail the build)</p>
<h2>Worth a look (top 10)</h2>
<ol>${topList || "<li class='muted'>No warnings</li>"}</ol>
${summary.ai?.text ? `<h2>AI design notes <span class="muted">(opinion)</span></h2><div class="ai">${esc(summary.ai.text)}</div>` : ""}
<h2>Device grid</h2>
<div class="grid">${shotCells}</div>
<h2>All warnings</h2>
<table>
<thead><tr><th>Sev</th><th>Page</th><th>Device</th><th>Metric</th><th>Value</th><th>Band</th><th>Note</th></tr></thead>
<tbody>${tableRows || `<tr><td colspan="7" class="muted">None</td></tr>`}</tbody>
</table>
</body>
</html>
`;

writeFileSync(path.join(UX_DIR, "index.html"), html);
console.log(
	`ux-report: ${rows.length} rows, ${warnings.length} warnings → ${path.relative(ROOT, path.join(UX_DIR, "index.html"))}`,
);

if (process.env.UX_STRICT === "1" && warnings.some((w) => w.severity >= 3)) {
	console.error("ux-report: UX_STRICT=1 and severity≥3 warnings present");
	process.exit(1);
}
