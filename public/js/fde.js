// @ts-check
/** FDE homepage: fold the work ledger, load incident write-ups, send old data-page hashes to /data/. */

import { bindIncidents, loadIncident } from "./incidents.js?v=c04647f2cd58";

const DATA_HASHES = new Set(["#pricing", "#feeds", "#why", "#compliance", "#how-it-works"]);

function boot() {
	if (DATA_HASHES.has(location.hash)) {
		location.replace(`/data/${location.hash}`);
		return;
	}

	const btn = document.getElementById("work-fold-btn");
	const fold = document.getElementById("work-fold");
	if (btn && fold) {
		const preload = () => {
			for (const d of fold.querySelectorAll("details.incident")) {
				if (d instanceof HTMLDetailsElement) void loadIncident(d);
			}
		};
		btn.addEventListener("pointerenter", preload, { once: true });
		btn.addEventListener("focus", preload, { once: true });
		btn.addEventListener("click", () => {
			const open = btn.getAttribute("aria-expanded") !== "true";
			fold.hidden = !open;
			btn.setAttribute("aria-expanded", String(open));
			btn.classList.toggle("is-open", open);
		});
	}
	bindIncidents();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
