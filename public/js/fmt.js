// @ts-check

/**
 * @param {number} ms
 * @returns {string}
 */
export function fmtMs(ms) {
	if (ms == null) return "—";
	const n = Number(ms);
	if (!Number.isFinite(n)) return "—";
	if (n < 1000) return `${Math.round(n)} ms`;
	return `${(n / 1000).toFixed(2)} s`;
}

/**
 * @param {unknown} lag
 * @returns {string}
 */
export function fmtLag(lag) {
	if (lag == null) return "—";
	const n = Number(lag);
	return Number.isFinite(n) ? String(n) : "—";
}

/**
 * @param {number} pct
 * @param {number} [digits]
 * @returns {string}
 */
export function fmtPct(pct, digits = 1) {
	if (pct == null || Number.isNaN(pct)) return "—";
	return `${pct.toFixed(digits)}%`;
}

/**
 * @param {number} n
 * @returns {string}
 */
export function fmtBlock(n) {
	if (n == null || Number.isNaN(n)) return "—";
	return n.toLocaleString("en-US");
}

/**
 * @param {string} iso
 * @returns {string}
 */
export function fmtUtcShort(iso) {
	if (!iso) return "—";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

/**
 * @param {string} iso
 * @param {number} nowMs
 * @returns {string}
 */
export function fmtRelative(iso, nowMs = Date.now()) {
	if (!iso) return "—";
	const t = new Date(iso).getTime();
	if (Number.isNaN(t)) return "—";
	const sec = Math.round((nowMs - t) / 1000);
	if (sec < 60) return `${sec}s ago`;
	const min = Math.round(sec / 60);
	if (min < 60) return `${min}m ago`;
	const hr = Math.round(min / 60);
	if (hr < 48) return `${hr}h ago`;
	return fmtUtcShort(iso);
}

/**
 * @param {number} min
 * @returns {string}
 */
export function fmtMinutes(min) {
	if (min == null || Number.isNaN(min)) return "—";
	if (min < 60) return `${Math.round(min)} min`;
	const h = Math.floor(min / 60);
	const m = Math.round(min % 60);
	return m ? `${h}h ${m}m` : `${h}h`;
}
