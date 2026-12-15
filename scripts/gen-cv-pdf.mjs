#!/usr/bin/env node
/**
 * Generate public/cv/Peter-Gilham-CV.pdf from cv.json via headless Chromium.
 */
import { spawnSync } from "node:child_process";
import {
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PHONE_RE } from "./checks/common.mjs";
import { loadBannedHashes } from "./lib/banned-hashes.mjs";
import { textMatchesBannedWordHashes } from "./lib/banned-word-scan.mjs";
import { inlineLinksHtml } from "./lib/cv-render.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CV_JSON = path.join(ROOT, "public/cv/cv.json");
const PDF_OUT = path.join(ROOT, "public/cv/Peter-Gilham-CV.pdf");
const PRINT_CSS = path.join(ROOT, "scripts/cv-print.css");
const DISPLAY_FONT = path.join(ROOT, "public/fonts/site-display-400.v1.woff2");

/**
 * Display form of a URL: no scheme, no "www.", no trailing slash.
 * @param {string} url
 */
export function displayUrl(url) {
	return String(url)
		.replace(/^https?:\/\//, "")
		.replace(/^www\./, "")
		.replace(/\/$/, "");
}

export const REQUIRED_SNIPPETS = [
	"DevOps Engineer",
	"I fix outages so they stay fixed",
	"SRE & DevOps · Paradigm · Blink",
	"Jun 2023 – Oct 2026",
	"EXPERIENCE",
	"SELECTED INCIDENTS",
	"pagerpete.com",
	"MEV protection",
	"pete@pagerpete.com",
	"linkedin.com/in/peter-gilham",
	"t.me/pagerpete",
	"github.com/petedevop",
	"US Central hours",
];

/**
 * @param {string} text
 */
export function normalizePdfText(text) {
	return text
		.replace(/\u2013|\u2014|\u2212/g, "-")
		.replace(/\u00a0/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * @param {string} s
 */
function escapeHtml(s) {
	return String(s)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

/**
 * @typedef {{
 *   name: string;
 *   job_title?: string;
 *   headline: string;
 *   summary?: string;
 *   location: string;
 *   contacts: { email: string; linkedin: string; telegram: string; github: string; website?: string };
 *   roles: Array<{
 *     employer: string;
 *     title: string;
 *     display_heading?: string;
 *     links?: { label: string; url: string }[];
 *     start: string;
 *     end: string;
 *     location?: string;
 *     technologies?: string[];
 *     highlights: string[];
 *     pdf_summary?: string;
 *     pdf_hide_highlights?: number[];
 *     pdf_compact?: boolean;
 *   }>;
 *   pdf_incidents?: Array<{ title: string; employer: string; url: string; summary: string }>;
 *   pdf_references?: string;
 *   pdf_summary_extra?: string;
 *   pdf_summary_lead?: string;
 *   pdf_stats?: Array<{ value: string; label: string }>;
 *   pdf_emphasis?: string[];
 *   skills: {
 *     technology_groups?: { label: string; items: string[]; pdf_extra?: string[] }[];
 *     technologies?: string[];
 *     builds: string;
 *     pdf_hide_groups?: string[];
 *     pdf_hide_builds?: boolean;
 *     pdf_builds?: string;
 *   };
 *   education: Array<{
 *     institution: string;
 *     degree: string;
 *     grade: string;
 *     start: string;
 *     end: string;
 *   }>;
 * }} CvJson
 */

/**
 * @param {CvJson} data
 */
export function buildPrintHtml(data) {
	const printCss = readFileSync(PRINT_CSS, "utf8");
	const emphasis = (data.pdf_emphasis ?? []).map(escapeHtml);
	/** Escape, then bold the key figures listed in pdf_emphasis. @param {string} text */
	const richText = (text) =>
		emphasis.reduce(
			(html, term) => html.split(term).join(`<strong>${term}</strong>`),
			escapeHtml(text),
		);
	const stats = (data.pdf_stats ?? []).length
		? `<ul class="cv-stats">${(data.pdf_stats ?? [])
				.map(
					(st) =>
						`<li><span class="cv-stat-value">${escapeHtml(st.value)}</span><span class="cv-stat-label">${escapeHtml(st.label)}</span></li>`,
				)
				.join("")}</ul>`
		: "";
	/** @param {string} url */
	const contactLink = (url) =>
		`<a href="${escapeHtml(url)}">${escapeHtml(displayUrl(url))}</a>`;
	const sep = `<span class="cv-sep">·</span>`;
	const contactLines = [
		[
			`<a href="mailto:${escapeHtml(data.contacts.email)}">${escapeHtml(data.contacts.email)}</a>`,
			contactLink(data.contacts.linkedin),
		],
		[
			contactLink(data.contacts.telegram),
			contactLink(data.contacts.github),
			...(data.contacts.website ? [contactLink(data.contacts.website)] : []),
		],
	];
	const contacts = `<p class="cv-contacts">${contactLines
		.map((line) => line.join(` ${sep} `))
		.join("<br>")}</p>`;

	// PDF-only: short incident write-ups, each linking to the full story on the site.
	const incidentItems = (data.pdf_incidents ?? [])
		.filter((i) => /^https:\/\//.test(i.url))
		.map(
			(i) => `<article class="cv-incident">
  <div class="cv-role-head">
    <p class="cv-role-title"><a href="${escapeHtml(i.url)}">${escapeHtml(i.title)}</a></p>
    <p class="cv-role-dates">${escapeHtml(i.employer)}</p>
  </div>
  <p class="cv-role-summary">${richText(i.summary)}</p>
</article>`,
		)
		.join("");
	const incidents = incidentItems
		? `<section class="cv-section">
    <h2>SELECTED INCIDENTS</h2>
    ${incidentItems}
    <p class="cv-footnote">Full write-ups at <a href="https://pagerpete.com/sre/">pagerpete.com/sre</a></p>
  </section>`
		: "";

	const roles = data.roles
		.map((role) => {
			// PDF reads one separator style: " - " in the site's labels becomes " · ".
			const heading = (
				role.display_heading || `${role.title} · ${role.employer}`
			).replaceAll(" - ", " · ");
			// PDF-only paragraph condensing every highlight; the site keeps the bullets.
			const pdfHidden = new Set(role.pdf_hide_highlights ?? []);
			const body = role.pdf_summary?.trim()
				? `<p class="cv-role-summary">${richText(role.pdf_summary.trim())}</p>`
				: `<ul class="cv-highlights">${role.highlights
						.filter((_, i) => !pdfHidden.has(i))
						.map((h) => `<li>${escapeHtml(h)}</li>`)
						.join("")}</ul>`;
			const loc = role.location
				? escapeHtml(role.location.replaceAll(" - ", " · "))
				: "";
			const tech =
				role.technologies?.length && !role.pdf_compact
					? `<p class="cv-role-tech">${escapeHtml(role.technologies.join(" · "))}</p>`
					: "";
			const links = (role.links ?? [])
				.filter((l) => /^https:\/\//.test(l.url))
				.map((l) => `<a href="${escapeHtml(l.url)}">${escapeHtml(l.label)}</a>`)
				.join(" · ");
			const meta = [links && !role.pdf_compact ? links : "", loc]
				.filter(Boolean)
				.join(` ${sep} `);
			const metaLine = meta ? `<p class="cv-role-meta">${meta}</p>` : "";
			return `<article class="cv-role">
  <div class="cv-role-head">
    <p class="cv-role-title">${escapeHtml(heading)}</p>
    <p class="cv-role-dates">${escapeHtml(role.start)} – ${escapeHtml(role.end)}</p>
  </div>
  ${metaLine}${tech}
  ${body}
</article>`;
		})
		.join("");

	const edu = data.education
		.map((e) => {
			const degreeLine = escapeHtml(`${e.degree} · ${e.grade}`);
			return `<div class="cv-edu-row">
  <div class="cv-role-head">
    <p class="cv-edu-degree">${degreeLine}</p>
    <p class="cv-role-dates">${escapeHtml(e.start)} – ${escapeHtml(e.end)}</p>
  </div>
  <p class="cv-role-meta">${escapeHtml(e.institution)}</p>
</div>`;
		})
		.join("");

	const buildsLine =
		typeof data.skills.builds === "string" &&
		data.skills.builds.trim() &&
		!data.skills.pdf_hide_builds
			? `<p class="cv-skill-line"><strong>Builds:</strong> ${inlineLinksHtml(data.skills.builds)}</p>`
			: "";
	const groupLines = Array.isArray(data.skills.technology_groups)
		? data.skills.technology_groups
				.filter((g) => !(data.skills.pdf_hide_groups ?? []).includes(g.label))
				.map(
					(g) =>
						`<p class="cv-skill-label">${escapeHtml(g.label)}</p><p class="cv-skill-items">${escapeHtml([...g.items, ...(g.pdf_extra ?? [])].join(", "))}</p>`,
				)
		: data.skills.technologies?.length
			? [
					`<p class="cv-skill-line"><strong>Technologies:</strong> ${escapeHtml(data.skills.technologies.join(", "))}</p>`,
				]
			: [];
	const pdfBuilds = data.skills.pdf_builds?.trim()
		? `<p class="cv-skill-label">Code</p><p class="cv-skill-items">${escapeHtml(data.skills.pdf_builds.trim())}</p>`
		: "";
	const skills = `<div class="cv-skills">${groupLines.join("\n")}${pdfBuilds}</div>\n${buildsLine}`;

	return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(data.name)} — CV</title>
  <style>@font-face { font-family: "CV Display"; src: url("data:font/woff2;base64,${readFileSync(DISPLAY_FONT).toString("base64")}") format("woff2"); font-weight: 400; }
${printCss}</style>
</head>
<body>
  <header class="cv-head">
    <div>
      <h1>${escapeHtml(data.name)}</h1>
      ${data.job_title?.trim() ? `<p class="cv-job-title">${escapeHtml(data.job_title.trim())}</p>` : ""}
      <p class="cv-location">${escapeHtml(data.location)}</p>
    </div>
    ${contacts}
  </header>
  ${(data.pdf_summary_lead ?? data.summary)?.trim() ? `<p class="cv-summary">${escapeHtml((data.pdf_summary_lead ?? data.summary ?? "").trim())}</p>` : ""}
  ${data.pdf_summary_extra?.trim() ? `<p class="cv-summary cv-summary-extra">${escapeHtml(data.pdf_summary_extra.trim())}</p>` : ""}
  ${stats}
  <section class="cv-section">
    <h2>EXPERIENCE</h2>
    ${roles}
  </section>
  ${incidents}
  <section class="cv-section">
    <h2>SKILLS</h2>
    ${skills}
  </section>
  <section class="cv-section">
    <h2>EDUCATION</h2>
    ${edu}
    ${
			data.pdf_references?.trim()
				? `<p class="cv-footnote">${data.pdf_references
						.trim()
						.split("\n")
						.map((line) => escapeHtml(line.trim()))
						.join("<br>")}</p>`
				: ""
		}
  </section>
</body>
</html>`;
}

/**
 * @param {string} text
 */
export function validatePdfText(text) {
	const norm = normalizePdfText(text);
	if (!norm) {
		throw new Error("pdftotext output is empty");
	}
	for (const snippet of REQUIRED_SNIPPETS) {
		if (!norm.includes(normalizePdfText(snippet))) {
			throw new Error(`PDF text missing required snippet: ${snippet}`);
		}
	}
	if (/citizen/i.test(norm)) {
		throw new Error("PDF text matches citizen pattern");
	}
	const wordBan = loadBannedHashes("word");
	if (!wordBan.skipped && textMatchesBannedWordHashes(norm, wordBan.hashes)) {
		throw new Error("PDF text matches banned word hash");
	}
	if (/hobb/i.test(norm)) {
		throw new Error("PDF text contains hobbies");
	}
	if (/living in mexico/i.test(norm)) {
		throw new Error("PDF text contains living in Mexico");
	}
	for (const p of norm.match(PHONE_RE) || []) {
		throw new Error(`phone-like text in PDF: ${p.slice(0, 16)}…`);
	}
}

/**
 * @param {string} html
 * @param {string} outPath
 */
async function renderPdf(html, outPath) {
	const tmp = mkdtempSync(path.join(os.tmpdir(), "pp-cv-pdf-"));
	const htmlPath = path.join(tmp, "cv.html");
	writeFileSync(htmlPath, html);
	const runner = path.join(tmp, "run.mjs");
	writeFileSync(
		runner,
		`import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
const htmlPath = process.argv[2];
const out = process.argv[3];
const html = readFileSync(htmlPath, "utf8");
let hasBrowser = false;
try {
  chromium.executablePath();
  hasBrowser = true;
} catch {}
if (!hasBrowser && process.env.PP_CV_PDF_INSTALL_CHROMIUM === "1") {
  const ins = spawnSync("npx", ["playwright", "install", "chromium"], { stdio: "inherit" });
  if (ins.status !== 0) process.exit(ins.status ?? 1);
} else if (!hasBrowser) {
  console.error("FAIL: Chromium not found for Playwright — set PP_CV_PDF_INSTALL_CHROMIUM=1 to install");
  process.exit(1);
}
const browser = await chromium.launch({ args: ["--mute-audio"], ...(process.env.PP_CV_PDF_CHROMIUM ? { executablePath: process.env.PP_CV_PDF_CHROMIUM } : {}) });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.pdf({ path: out, format: "A4", printBackground: true, margin: { top: "11mm", right: "14mm", bottom: "11mm", left: "16mm" } });
await browser.close();
`,
	);
	const install = spawnSync("npm", ["init", "-y"], {
		cwd: tmp,
		stdio: "ignore",
	});
	if (install.status !== 0) {
		rmSync(tmp, { recursive: true, force: true });
		throw new Error("npm init in temp dir failed");
	}
	const pkg = spawnSync("npm", ["install", "playwright@1.64.1"], {
		cwd: tmp,
		stdio: "ignore",
	});
	if (pkg.status !== 0) {
		rmSync(tmp, { recursive: true, force: true });
		throw new Error("npm install playwright@1.64.1 failed");
	}
	const run = spawnSync("node", [runner, htmlPath, outPath], {
		cwd: tmp,
		stdio: "inherit",
	});
	const ec = run.status ?? 1;
	rmSync(tmp, { recursive: true, force: true });
	if (ec !== 0) process.exit(ec);
}

/**
 * @param {string} pdfPath
 */
function pdftotext(pdfPath) {
	const which = spawnSync("which", ["pdftotext"], { encoding: "utf8" });
	if (which.status !== 0 || !which.stdout.trim()) {
		throw new Error("pdftotext not found — install poppler-utils");
	}
	const out = spawnSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
	if (out.status !== 0) {
		throw new Error("pdftotext failed");
	}
	return out.stdout;
}

export async function main() {
	const data = /** @type {CvJson} */ (
		JSON.parse(readFileSync(CV_JSON, "utf8"))
	);
	const html = buildPrintHtml(data);
	const tmpPdf = path.join(ROOT, "public/cv/.Peter-Gilham-CV.pdf.tmp");
	await renderPdf(html, tmpPdf);
	const text = pdftotext(tmpPdf);
	validatePdfText(text);
	renameSync(tmpPdf, PDF_OUT);
	console.log("ok: cv-pdf written to public/cv/Peter-Gilham-CV.pdf");
	console.log("--- pdftotext excerpt ---");
	console.log(text.slice(0, 1200));
}

const isMain =
	process.argv[1] &&
	pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
	main().catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
