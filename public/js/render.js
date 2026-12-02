// @ts-check
import { uptimeBarsSvg } from "./bars.js?v=74fa85d2c00a";
import { escapeHtml } from "./escape.js?v=83de26f862d2";
import { fmtLag, fmtMs, fmtPct } from "./fmt.js?v=53def34d08c0";

/**
 * @typedef {import("./api.js").LivePayload} LivePayload
 */

/**
 * @param {LivePayload | null} live
 * @returns {{ text: string, cls: string }}
 */
export function summaryBanner(live) {
	if (!live?.summary) {
		return { text: "Board data unavailable", cls: "banner-unknown" };
	}
	const { status, up, total } = live.summary;
	if (status === "operational") {
		return { text: "All operational", cls: "banner-ok" };
	}
	if (status === "major") {
		return { text: `Major outage · ${up}/${total} up`, cls: "banner-major" };
	}
	return { text: `Degraded · ${up}/${total} up`, cls: "banner-warn" };
}

/**
 * @param {LivePayload | null} live
 * @returns {{ headline: string, shape: string, tone: string }}
 */
export function boardVerdict(live) {
	if (!live?.summary) {
		return { headline: "UNKNOWN", shape: "unknown", tone: "unknown" };
	}
	const totalN = Number(live.summary.total);
	if (!Number.isFinite(totalN) || totalN <= 0) {
		return { headline: "UNKNOWN", shape: "unknown", tone: "unknown" };
	}
	if (isStale(live.generated_at)) {
		return { headline: "STALE", shape: "stale", tone: "stale" };
	}
	const services = live.services || [];
	const downCount = services.filter((s) => s.status === "down").length;
	const degradedCount = services.filter((s) => s.status === "degraded").length;
	// Rate-limited RPCs refused our probe: unmeasured, not failing. Mention them, never as down.
	const limitedCount = services.filter((s) => s.status === "limited").length;
	const limitedNote = limitedCount > 0 ? ` · ${limitedCount} RATE-LIMITED` : "";
	const { status } = live.summary;

	if (status === "major" || downCount > 0) {
		return {
			headline: downCount > 0 ? `${downCount} DOWN` : "OUTAGE",
			shape: "down",
			tone: "down",
		};
	}
	if (degradedCount > 0) {
		return {
			headline: `${degradedCount} DEGRADED${limitedNote}`,
			shape: "degraded",
			tone: "degraded",
		};
	}
	return { headline: `ALL UP${limitedNote}`, shape: "up", tone: "up" };
}

/**
 * @param {string} shape
 * @returns {string}
 */
function verdictShapeHtml(shape) {
	const st = shape === "degraded" ? "degraded" : shape === "down" ? "down" : shape === "up" ? "up" : "unknown";
	const pill = statusIndicatorHtml(st);
	return pill.replace(/width="14" height="14"/, 'width="48" height="48"').replace('class="status-mark', 'class="status-mark verdict-shape');
}

/**
 * @param {LivePayload | null} live
 * @returns {string}
 */
export function boardVerdictHtml(live) {
	const v = boardVerdict(live);
	const art = verdictShapeHtml(v.shape);
	return `<div class="status-verdict-inner">
  <span class="status-verdict-art">${art}</span>
  <span class="status-verdict-headline status-verdict-tone-${escapeHtml(v.tone)}">${escapeHtml(v.headline)}</span>
</div>`;
}

/**
 * @param {string} status
 */
function statusClass(status) {
	if (status === "up" || status === "degraded" || status === "down" || status === "limited") return status;
	return "unknown";
}

/**
 * @param {LivePayload["services"][0]} svc
 * @returns {string}
 */
export function serviceRowHtml(svc) {
	const st = statusClass(svc.status);
	const name = escapeHtml(String(svc.name ?? ""));
	const recent = (svc.recent || [])
		.slice(-30)
		.map(([ok, ms]) => {
			const title = `${ok ? "up" : "down"} ${fmtMs(ms)}`;
			return `<span class="probe-dot ${ok ? "ok" : "bad"}" title="${escapeHtml(title)}"></span>`;
		})
		.join("");
	const svcId = escapeHtml(String(svc.id ?? ""));
	const summaryId = `svc-detail-summary-${svcId}`;
	// Only an answering RPC has a latency; down or rate-limited rows show a dash, never "0 ms".
	const latency = st === "up" || st === "degraded" ? fmtMs(svc.latency_ms) : "—";
	const uptime = Number.isFinite(Number(svc.uptime_pct)) ? fmtPct(Number(svc.uptime_pct)) : "—";
	const main = `<tr class="svc svc-${st}" data-svc-id="${svcId}">
  <td><span class="status-text status-${st}">${statusArt(st)}</span></td>
  <td class="svc-name">${name}</td>
  <td class="num">${escapeHtml(latency)}</td>
  <td class="num uptime-pct-cell">${escapeHtml(uptime)}</td>
  <td class="uptime-cell">${uptimeBarsSvg(svc.days || [], { title: `${svc.name} uptime` })}</td>
</tr>`;
	const detail = `<tr class="svc-detail svc-${st}" data-svc-id="${svcId}">
  <td colspan="5">
    <details class="svc-row-details">
      <summary id="${summaryId}"><span class="visually-hidden">Lag and recent probes for ${name}</span><span class="svc-more-mark" aria-hidden="true">···</span></summary>
      <div class="svc-extra">
        <span class="svc-extra-item"><span class="visually-hidden">Lag </span><span aria-hidden="true">Lag</span> ${fmtLag(svc.lag)}</span>
        <span class="svc-extra-item svc-extra-probes"><span class="visually-hidden">Probes </span><span class="probes" aria-hidden="true">${recent}</span></span>
      </div>
    </details>
  </td>
</tr>`;
	return main + detail;
}

/**
 * @param {unknown} v
 */
function safeCount(v) {
	if (v == null) return "—";
	const n = Number(v);
	return Number.isFinite(n) ? String(n) : "—";
}

/**
 * @param {LivePayload["pipeline"]} p
 */
function pipelinePctText(p) {
	if (!p) return "—";
	const exp = p.runs_expected_24h;
	const ok = p.runs_ok_24h;
	if (exp == null || ok == null) return "—";
	const expN = Number(exp);
	const okN = Number(ok);
	if (!Number.isFinite(expN) || !Number.isFinite(okN) || expN === 0) return "—";
	return fmtPct((okN / expN) * 100);
}

/**
 * @param {LivePayload["pipeline"] | undefined} p
 * @returns {string}
 */
export function pipelineSloHtml(p) {
	if (!p) return "";
	const target = Number(p.target_pct);
	const targetStr = Number.isFinite(target) ? `${target}%` : "—";
	const lastOk = p.last_ok_at == null ? "—" : escapeHtml(String(p.last_ok_at));
	return `<strong>Pipeline SLO</strong> target ${escapeHtml(targetStr)} · ${escapeHtml(safeCount(p.runs_ok_24h))}/${escapeHtml(safeCount(p.runs_expected_24h))} runs (${escapeHtml(pipelinePctText(p))}) · last ok ${lastOk}`;
}

/**
 * @param {string} s
 * @returns {string}
 */
export function statusIndicatorHtml(s) {
	if (s === "up") {
		return `<svg class="status-mark status-mark--up" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><polyline points="2,8 5,11 12,3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg><span class="visually-hidden">Up</span>`;
	}
	if (s === "degraded") {
		return `<svg class="status-mark status-mark--degraded" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><polygon points="7,2 12,12 2,12" fill="currentColor"/></svg><span class="visually-hidden">Degraded</span>`;
	}
	if (s === "down") {
		return `<svg class="status-mark status-mark--down" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3 L11 11 M11 3 L3 11" fill="none" stroke="currentColor" stroke-width="1.5"/></svg><span class="visually-hidden">Down</span>`;
	}
	if (s === "limited") {
		return `<svg class="status-mark status-mark--limited" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="3.5" y="3" width="2.25" height="8" fill="currentColor"/><rect x="8.25" y="3" width="2.25" height="8" fill="currentColor"/></svg><span class="visually-hidden">Rate-limited</span>`;
	}
	return `<svg class="status-mark status-mark--unknown" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="4" r="1.5" fill="currentColor"/><rect x="6" y="6" width="2" height="6" rx="1" fill="currentColor"/></svg><span class="visually-hidden">Unknown</span>`;
}

function statusArt(s) {
	return statusIndicatorHtml(s);
}

/**
 * @param {string} iso
 * @param {number} [nowMs]
 * @returns {boolean}
 */
export function isStale(iso, nowMs = Date.now()) {
	if (!iso) return true;
	const t = new Date(iso).getTime();
	if (Number.isNaN(t)) return true;
	return nowMs - t > 6 * 60 * 1000;
}

export { escapeHtml };
