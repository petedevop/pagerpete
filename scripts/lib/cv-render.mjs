// @ts-check
/**
 * Build-time CV renderer: cv.json -> HTML. Used by scripts/prerender-cv.mjs to
 * bake the CV into public/sre/index.html, so it does not ship to browsers.
 */
import { escapeHtml } from "../../public/js/escape.js";

/**
 * Escaped copy where markdown links [text](https://...) become subtle inline
 * anchors. The Twilight Sword wiki link also carries its title/aria label.
 * @param {string} text
 */
export function inlineLinksHtml(text) {
	const escaped = escapeHtml(text);
	return escaped.replace(
		/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g,
		(_m, label, href) => {
			const wiki = href === "https://dnd.pagerpete.com/wiki/";
			const attrs = wiki
				? ' aria-label="a large D&amp;D game (Twilight Sword wiki)"'
				: "";
			return `<a class="cv-inline-link" href="${href}"${attrs}>${label}</a>`;
		},
	);
}

/**
 * @typedef {{
 *   employer: string;
 *   title: string;
 *   display_heading?: string;
 *   shelf_label?: string;
 *   start: string;
 *   end: string;
 *   location?: string;
 *   technologies?: string[];
 *   highlights: string[];
 *   links?: { label: string; url: string }[];
 * }} Role
 * @typedef {{
 *   institution: string;
 *   degree: string;
 *   grade: string;
 *   start: string;
 *   end: string;
 * }} Education
 * @typedef {{
 *   email: string;
 *   telegram: string;
 *   linkedin: string;
 *   github: string;
 *   website?: string;
 * }} CvContacts
 * @typedef {{
 *   name: string;
 *   job_title?: string;
 *   headline: string;
 *   summary?: string;
 *   location: string;
 *   contacts: CvContacts;
 *   roles: Role[];
 *   skills: { technology_groups: { label: string; items: string[] }[]; builds: string };
 *   education: Education[];
 *   pdf: string;
 * }} CvData
 */

/**
 * @param {string} start
 */
function startYear(start) {
	const m = start.match(/\d{4}/);
	return m ? m[0] : start;
}

/**
 * @param {string} end
 */
function endYear(end) {
	const m = end.match(/\d{4}/);
	return m ? m[0] : end;
}

/**
 * @param {Role[]} roles
 */
export function cvIndexHtml(roles) {
	return `<ul class="row-list cv-index" aria-label="Jump to role">${roles
		.map((role, i) => {
			const label = escapeHtml(role.shelf_label || role.employer);
			const yr = escapeHtml(startYear(role.start));
			return `<li class="cv-index-item"><a class="cv-index-link" href="#cv-role-${i}"><span class="cv-index-label">${label}</span><span class="cv-index-year meta">${yr}</span></a></li>`;
		})
		.join("")}</ul>`;
}

/**
 * Company site links (https only), opened in a new tab.
 * @param {Role} role
 */
export function roleLinksHtml(role) {
	const links = (role.links ?? []).filter((l) => /^https:\/\//.test(l.url));
	if (!links.length) return "";
	return `<p class="cv-role-meta meta cv-role-links">${links
		.map(
			(l) =>
				`<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)}<span class="visually-hidden"> (opens in a new tab)</span></a>`,
		)
		.join(" · ")}</p>`;
}

/**
 * @param {Role} role
 * @param {boolean} openNow
 * @param {number} [index]
 */
export function roleItemHtml(role, openNow = false, index = 0) {
	const bullets = role.highlights
		.map((h) => `<li>${escapeHtml(h)}</li>`)
		.join("");
	const rawEmployerLabel = role.shelf_label || role.employer;
	// Keep mixed-case BSkyB (brief); other shelf labels stay ALL CAPS.
	const employerLabel = escapeHtml(
		rawEmployerLabel === "BSkyB"
			? rawEmployerLabel
			: rawEmployerLabel.toUpperCase(),
	);
	const title = escapeHtml(role.title);
	const dates = `${escapeHtml(role.start)} – ${escapeHtml(role.end)}`;
	const loc = role.location
		? `<p class="cv-role-meta meta">${escapeHtml(role.location)}</p>`
		: "";
	const tech = role.technologies?.length
		? `<ul class="cv-skill-chips cv-role-tech" aria-label="Technologies">${role.technologies.map((t) => skillChipHtml(t)).join("")}</ul>`
		: "";
	const links = roleLinksHtml(role);
	const openAttr = openNow ? " open" : "";
	return `<li class="cv-role-row" id="cv-role-${index}">
    <details class="cv-role-details"${openAttr}>
      <summary><span class="cv-employer-heading">${employerLabel}</span><span class="cv-role-year meta">${escapeHtml(startYear(role.start))}</span></summary>
      <p class="cv-role-title">${title}</p>
      <p class="cv-role-dates meta">${dates}</p>
      ${links}${loc}${tech}
      <ul class="cv-highlights">${bullets}</ul>
    </details>
  </li>`;
}

/**
 * @param {Education} edu
 * @param {number} [index]
 */
export function educationItemHtml(edu, index = 0) {
	const degreeLine = escapeHtml(`${edu.degree} · ${edu.grade}`);
	const institution = escapeHtml(edu.institution);
	const year = escapeHtml(endYear(edu.end));
	return `<li class="cv-edu-row" id="cv-edu-${index}">
    <p class="cv-edu-item">
      <span class="cv-edu-degree">${degreeLine}</span>
      <span class="cv-edu-meta meta">${institution} · ${year}</span>
    </p>
  </li>`;
}

/**
 * @param {string} label
 */
function skillChipHtml(label) {
	return `<li><span class="cv-skill-chip">${escapeHtml(label)}</span></li>`;
}

/**
 * @param {{ label: string; items: string[] }} group
 * @param {number} index
 */
function skillGroupTileHtml(group, index) {
	const count = group.items.length;
	const chips = group.items.map((s) => skillChipHtml(s)).join("");
	const countLabel = count === 1 ? "1 skill" : `${count} skills`;
	return `<details class="cv-skill-tile" id="cv-skill-${index}">
      <summary class="cv-skill-tile-summary">
        <span class="cv-skill-tile-label">${escapeHtml(group.label)}</span>
        <span class="cv-skill-tile-count meta" aria-label="${escapeHtml(countLabel)}">${count}</span>
      </summary>
      <ul class="cv-skill-chips cv-skill-tile-chips" aria-label="${escapeHtml(group.label)}">${chips}</ul>
    </details>`;
}

/** @param {CvData["skills"]} skills */
function technologyGroupsHtml(skills) {
	const groups = skills.technology_groups ?? [];
	return `<div class="cv-skills-tiles">${groups.map((g, i) => skillGroupTileHtml(g, i)).join("")}</div>`;
}

/**
 * @param {CvData} data
 */
export function cvPageHtml(data) {
	const edu = data.education.map((e, i) => educationItemHtml(e, i)).join("");
	const buildsCopy =
		typeof data.skills.builds === "string" ? data.skills.builds.trim() : "";
	const buildsBlock = buildsCopy
		? `  <p class="meta cv-builds-copy">${inlineLinksHtml(buildsCopy)}</p>`
		: "";
	const techGroups = technologyGroupsHtml(data.skills);
	const summary = data.summary?.trim()
		? `<p class="cv-summary">${escapeHtml(data.summary.trim())}</p>`
		: "";
	return `<div class="cv-block cv-block-roles">
  ${summary}
  <ol class="cv-timeline row-list" aria-label="Career timeline">${data.roles.map((r, i) => roleItemHtml(r, false, i)).join("")}</ol>
</div>
<div class="cv-block cv-block-skills" aria-labelledby="skills-title">
  <h3 id="skills-title" class="cv-block-title">Skills</h3>
  <div class="cv-skills-stack">${techGroups}${buildsBlock}</div>
</div>
<div class="cv-block cv-block-education" aria-labelledby="edu-title">
  <h3 id="edu-title" class="cv-block-title">Education</h3>
  <ol class="cv-edu-list row-list">${edu}</ol>
</div>`;
}
