/** Markdown-lite renderer for incident write-ups. Build-time only; not shipped.
 * Supports: ## headings (rendered as h3), paragraphs, "- " lists, "1. " lists,
 * ``` code fences, **bold** and `code`. Everything is HTML-escaped first.
 */

/** @param {string} s */
export const esc = (s) =>
	s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");

/** @param {string} s */
export function inline(s) {
	return esc(s)
		.replace(/`([^`]+)`/g, "<code>$1</code>")
		.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

/** @param {string} md */
export function renderBody(md) {
	const lines = md.replace(/\r\n/g, "\n").split("\n");
	const out = [];
	let i = 0;
	while (i < lines.length) {
		const line = lines[i];
		if (!line.trim()) {
			i++;
			continue;
		}
		if (line.startsWith("```")) {
			const code = [];
			i++;
			while (i < lines.length && !lines[i].startsWith("```"))
				code.push(lines[i++]);
			i++;
			out.push(
				`<pre class="incident-code" tabindex="0" aria-label="Code example"><code>${esc(code.join("\n"))}</code></pre>`,
			);
			continue;
		}
		const h = line.match(/^##\s+(.*)$/);
		if (h) {
			out.push(`<h3 class="incident-h">${inline(h[1])}</h3>`);
			i++;
			continue;
		}
		const ul = /^-\s+/;
		const ol = /^\d+\.\s+/;
		if (ul.test(line) || ol.test(line)) {
			const re = ul.test(line) ? ul : ol;
			const tag = re === ul ? "ul" : "ol";
			const items = [];
			while (i < lines.length && re.test(lines[i]))
				items.push(`<li>${inline(lines[i++].replace(re, ""))}</li>`);
			out.push(`<${tag} class="incident-list">${items.join("")}</${tag}>`);
			continue;
		}
		const para = [];
		while (
			i < lines.length &&
			lines[i].trim() &&
			!lines[i].startsWith("```") &&
			!/^##\s/.test(lines[i]) &&
			!/^-\s+/.test(lines[i]) &&
			!/^\d+\.\s+/.test(lines[i])
		)
			para.push(lines[i++].trim());
		out.push(`<p>${inline(para.join(" "))}</p>`);
	}
	return out.join("\n");
}

/** @param {string} src one incident file: front matter, then markdown body */
export function parseIncident(src, slug) {
	const m = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
	if (!m) throw new Error(`incident ${slug}: missing front matter`);
	/** @type {Record<string,string>} */
	const meta = {};
	for (const l of m[1].split("\n")) {
		const k = l.match(/^(\w+):\s*(.*)$/);
		if (k) meta[k[1]] = k[2].trim();
	}
	for (const f of ["title", "employer", "period", "summary"])
		if (!meta[f])
			throw new Error(`incident ${slug}: front matter needs "${f}"`);
	return {
		slug,
		title: meta.title,
		shortTitle: meta.short_title || meta.title,
		employer: meta.employer,
		period: meta.period,
		tags: (meta.tags || "")
			.split(",")
			.map((t) => t.trim())
			.filter(Boolean),
		summary: meta.summary,
		body: m[2],
	};
}

/** @param {ReturnType<typeof parseIncident>} inc */
/** @param {ReturnType<typeof parseIncident>} inc */
export function incidentHtml(inc) {
	return [
		`<details class="incident" id="incident-${inc.slug}">`,
		`<summary class="incident-summary">`,
		`<span class="incident-meta meta">${esc(inc.employer)}</span>`,
		`<span class="incident-title">${esc(inc.shortTitle)}</span>`,
		`<span class="incident-blurb">${inline(inc.summary)}</span>`,
		`<span class="incident-cue meta" aria-hidden="true"></span>`,
		`</summary>`,
		`<div class="incident-body" data-incident-src="/incidents/${inc.slug}.html">`,
		`<noscript><p><a href="/incidents/${inc.slug}.html">Read the full write-up</a></p></noscript>`,
		`</div>`,
		`</details>`,
	].join("\n");
}

/** Heading and tags shown at the top of the full write-up. @param {ReturnType<typeof parseIncident>} inc */
export function incidentHead(inc) {
	const tags = inc.tags
		.map((t) => `<span class="incident-tag">${esc(t)}</span>`)
		.join("");
	return [
		`<p class="incident-full-title">${esc(inc.title)}</p>`,
		`<p class="incident-meta meta">${esc(inc.employer)} · ${esc(inc.period)}</p>`,
		tags ? `<p class="incident-tags">${tags}</p>` : "",
	]
		.filter(Boolean)
		.join("\n");
}
