#!/usr/bin/env node
/**
 * Bake config/testimonials.json into public/index.html between
 * <!-- testimonials:start --> / <!-- testimonials:end -->.
 * Only items with approved: true render; none = nothing between the markers.
 * No structured-data (JSON-LD) review markup, by design.
 * Usage: node scripts/prerender-testimonials.mjs [--check]
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX = path.join(ROOT, "public/index.html");
const DATA = path.join(ROOT, "config/testimonials.json");
const MARKERS =
	/(<!-- testimonials:start -->)[\s\S]*?(<!-- testimonials:end -->)/;
export const MAX_ITEMS = 4;
export const MAX_QUOTE = 320;
const FIELDS = ["quote", "name", "role", "company"];

/** @param {string} s */
const esc = (s) =>
	s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");

/** Validate every item; return only the approved ones. @param {unknown} raw */
export function parseTestimonials(raw) {
	if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) {
		throw new Error("testimonials: root must be an object with an items array");
	}
	const shown = [];
	for (const [i, t] of raw.items.entries()) {
		if (!t || typeof t !== "object") {
			throw new Error(`testimonials: item ${i} must be an object`);
		}
		for (const f of FIELDS) {
			if (typeof t[f] !== "string" || !t[f].trim()) {
				throw new Error(`testimonials: item ${i} needs ${f}`);
			}
		}
		if (t.quote.trim().length > MAX_QUOTE) {
			throw new Error(
				`testimonials: item ${i} quote is over ${MAX_QUOTE} characters`,
			);
		}
		if (typeof t.approved !== "boolean") {
			throw new Error(
				`testimonials: item ${i} needs "approved": true or false`,
			);
		}
		if (t.approved) shown.push(t);
	}
	if (shown.length > MAX_ITEMS) {
		throw new Error(`testimonials: at most ${MAX_ITEMS} approved items`);
	}
	return shown;
}

/** @param {Array<{quote:string,name:string,role:string,company:string}>} items */
export function testimonialsHtml(items) {
	if (items.length === 0) return "";
	const cards = items
		.map(
			(t) => `            <li class="testimonial-card">
              <figure class="testimonial-figure">
                <blockquote class="testimonial-quote"><p>${esc(t.quote.trim())}</p></blockquote>
                <figcaption class="testimonial-cite meta"><span class="testimonial-name">${esc(t.name.trim())}</span> <span class="testimonial-role">${esc(t.role.trim())}, ${esc(t.company.trim())}</span></figcaption>
              </figure>
            </li>`,
		)
		.join("\n");
	return `        <section class="testimonials" aria-labelledby="testimonials-title">
          <h2 id="testimonials-title" class="services-subtitle">What colleagues say</h2>
          <ul class="testimonial-list">
${cards}
          </ul>
        </section>`;
}

/** @param {string} html @param {ReturnType<typeof parseTestimonials>} items */
export function withTestimonials(html, items) {
	if (!MARKERS.test(html)) {
		throw new Error(
			"index.html missing testimonials:start/testimonials:end markers",
		);
	}
	const body = testimonialsHtml(items);
	return html.replace(MARKERS, (_m, a, b) =>
		body ? `${a}\n${body}\n        ${b}` : `${a}${b}`,
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const html = readFileSync(INDEX, "utf8");
	const next = withTestimonials(
		html,
		parseTestimonials(JSON.parse(readFileSync(DATA, "utf8"))),
	);
	if (process.argv.includes("--check")) {
		if (next !== html) {
			console.error(
				"prerender-testimonials: index.html is stale — run make testimonials",
			);
			process.exit(1);
		}
		console.log("prerender-testimonials: ok");
	} else if (next !== html) {
		writeFileSync(INDEX, next);
		console.log("prerender-testimonials: updated public/index.html");
	} else console.log("prerender-testimonials: unchanged");
}
