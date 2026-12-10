// @ts-check
import { EMAIL } from "./contact.js?v=3871595ad7aa";

/** @typedef {{ need?: string, service?: string, tz?: string, contact?: string }} ComposeFields */

/** Mirrors LEAD_SERVICES in src/api/lead.ts. */
export const SERVICES = /** @type {Record<string, string>} */ ({
	crypto: "Crypto & node infrastructure",
	app: "App, AI or data work",
	buildout: "Cloud, cost or database",
	audit: "Security, audit or recovery",
	oncall: "On-call or incident rescue",
	training: "AI training data",
	other: "Something else",
});

const MAX_URL_LEN = 1800;

/**
 * @param {ComposeFields} fields
 * @returns {{ subject: string, body: string }}
 */
export function buildPageMessage(fields) {
	const subject = "[PAGE]";
	const lines = ["Pager from pagerpete.com", "", `Reply to: ${fields.contact || "—"}`, `Your time zone: ${fields.tz || "—"}`, `Service: ${(fields.service && SERVICES[fields.service]) || "—"}`, "", "What do you need?", (fields.need || "").trim() || "—"];
	return { subject, body: lines.join("\n") };
}

/**
 * @param {string} base
 * @param {string} subject
 * @param {string} body
 * @returns {{ url: string, truncated: boolean }}
 */
function buildMailtoWithBody(base, subject, body) {
	const prefix = `${base}?subject=`;
	const suffix = `&body=`;
	const fixed = encodeURIComponent(subject);
	const original = body;
	let cps = Array.from(original);
	while (cps.length > 0) {
		const text = cps.join("");
		const url = `${prefix}${fixed}${suffix}${encodeURIComponent(text)}`;
		if (url.length <= MAX_URL_LEN) {
			return { url, truncated: text.length < original.length };
		}
		cps = cps.slice(0, Math.max(1, Math.floor(cps.length * 0.85)));
	}
	return { url: `${prefix}${fixed}${suffix}`, truncated: original.length > 0 };
}

/**
 * @param {ComposeFields} fields
 * @returns {{ url: string, truncated: boolean }}
 */
export function buildMailtoResult(fields) {
	const { subject, body } = buildPageMessage(fields);
	return buildMailtoWithBody(`mailto:${EMAIL}`, subject, body);
}

/**
 * @param {ComposeFields} fields
 * @returns {string}
 */
export function buildMailtoUrl(fields) {
	return buildMailtoResult(fields).url;
}

/**
 * @param {{ need?: string }} fields
 * @returns {boolean}
 */
export function composeHasMessage(fields) {
	return Boolean((fields.need || "").trim());
}

/**
 * @param {string} url
 * @returns {boolean}
 */
export function urlWithinCap(url) {
	return url.length <= MAX_URL_LEN;
}

/** Mirrors src/api/lead.ts: email, Telegram @handle / t.me link, or phone. */
const CONTACT_RES = [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, /^(@|(https?:\/\/)?t\.me\/)[A-Za-z0-9_]{4,32}$/i, /^\+?[0-9][0-9 ().-]{6,22}$/];

/**
 * @param {string} contact
 * @returns {boolean}
 */
export function contactLooksReachable(contact) {
	const c = contact.trim();
	return c.length >= 5 && c.length <= 200 && CONTACT_RES.some((re) => re.test(c));
}
