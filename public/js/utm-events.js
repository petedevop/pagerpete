// @ts-check
import { CV_PATH } from "./contact.js?v=e75cf112829d";

const SS_SOURCE = "pp_utm_source";
const SS_CAMPAIGN = "pp_utm_campaign";

/** @returns {{ utm_source: string, utm_campaign: string }} */
export function readStoredUtm() {
	return {
		utm_source: sessionStorage.getItem(SS_SOURCE) ?? "",
		utm_campaign: sessionStorage.getItem(SS_CAMPAIGN) ?? "",
	};
}

function captureLandingUtm() {
	try {
		if (sessionStorage.getItem(SS_SOURCE) != null) return;
		const params = new URLSearchParams(location.search);
		const utm_source = (params.get("utm_source") ?? "").trim().slice(0, 80);
		const utm_campaign = (params.get("utm_campaign") ?? "").trim().slice(0, 80);
		sessionStorage.setItem(SS_SOURCE, utm_source);
		sessionStorage.setItem(SS_CAMPAIGN, utm_campaign);
	} catch {
		/* private mode / disabled */
	}
}

function beaconEvent(name) {
	try {
		const payload = JSON.stringify({ name, ...readStoredUtm() });
		const body = new Blob([payload], { type: "application/json" });
		if (navigator.sendBeacon?.("/api/event", body)) return;
		fetch("/api/event", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: payload,
			keepalive: true,
		}).catch(() => {});
	} catch {
		/* ignore */
	}
}

/** @param {Event} ev */
function onConversionClick(ev) {
	const el = ev.target instanceof Element ? ev.target.closest("a") : null;
	if (!el || el.tagName !== "A") return;
	if (el.hasAttribute("data-book")) {
		beaconEvent("book_click");
		return;
	}
	if (el.hasAttribute("data-cv")) {
		beaconEvent("cv_download");
		return;
	}
	const href = el.getAttribute("href") ?? "";
	try {
		const path = new URL(href, location.origin).pathname;
		if (path === CV_PATH || path.endsWith("/Peter-Gilham-CV.pdf")) beaconEvent("cv_download");
	} catch {
		/* ignore */
	}
}

/** Wire UTM capture and conversion beacons (no navigation changes). */
export function initUtmEvents() {
	captureLandingUtm();
	document.addEventListener("click", onConversionClick, true);
}
