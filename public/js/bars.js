// @ts-check
import { escapeHtml } from "./escape.js?v=83de26f862d2";

/**
 * @typedef {{ d: string, ok_pct: number | null, p95_ms?: number | null }} DayBar
 */

/**
 * SVG uptime bars for status page (fixed viewBox, no layout shift).
 * @param {DayBar[]} days
 * @param {{ width?: number, height?: number, title?: string }} [opts]
 * @returns {string}
 */
export function uptimeBarsSvg(days, opts = {}) {
	const w = opts.width ?? 360;
	const h = opts.height ?? 28;
	const n = days?.length ?? 0;
	const title = opts.title ?? "90-day uptime";
	if (!n) {
		return `<svg class="uptime-bars" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-hidden="true"><title>${escapeHtml(title)}: no data</title></svg>`;
	}
	const barW = w / n;
	const parts = [`<svg class="uptime-bars" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img"><title>${escapeHtml(title)}</title>`];
	for (let i = 0; i < n; i++) {
		const d = days[i];
		const x = i * barW + 0.5;
		if (d.ok_pct == null) {
			// No probes recorded that day: draw a thin gap marker, never a full "up" bar.
			parts.push(`<rect class="bar-none" x="${x.toFixed(2)}" y="${(h - 3).toFixed(2)}" width="${Math.max(1, barW - 1).toFixed(2)}" height="2" rx="0"><title>${escapeHtml(d.d)}: no data</title></rect>`);
			continue;
		}
		const pct = Math.max(0, Math.min(100, d.ok_pct));
		const bh = (pct / 100) * (h - 4);
		const y = h - bh - 1;
		const cls = pct >= 99.5 ? "bar-ok" : pct >= 95 ? "bar-warn" : "bar-bad";
		parts.push(`<rect class="${cls}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(1, barW - 1).toFixed(2)}" height="${Math.max(0, bh).toFixed(2)}" rx="0"><title>${escapeHtml(d.d)}: ${pct.toFixed(1)}% up</title></rect>`);
	}
	parts.push("</svg>");
	return parts.join("");
}
