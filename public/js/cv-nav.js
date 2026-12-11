// @ts-check
/** Home CV: open and scroll to a role from #cv-role-N links (CV HTML is prerendered). */
import { scrollIntoViewRespectingMotion } from "./motion.js?v=439279e0bba4";

function openCvHashRole(focusSummary = false) {
	const h = location.hash;
	if (h === "#cv") {
		scrollIntoViewRespectingMotion(document.getElementById("cv"));
		return;
	}
	const m = h.match(/^#cv-role-(\d+)$/);
	if (!m) return;
	const row = document.getElementById(`cv-role-${m[1]}`);
	const det = row?.querySelector(".cv-role-details");
	if (!row || !(det instanceof HTMLDetailsElement)) return;
	det.open = true;
	scrollIntoViewRespectingMotion(row);
	if (focusSummary) det.querySelector("summary")?.focus({ preventScroll: true });
}

export function bindCvHashNavigation() {
	addEventListener("beforeprint", () => {
		for (const d of document.querySelectorAll(".cv-role-details")) {
			d.setAttribute("open", "");
		}
	});
	openCvHashRole(false);
	addEventListener("hashchange", () => openCvHashRole(true));
	document.getElementById("cv-root")?.addEventListener("click", (ev) => {
		if (ev.target instanceof Element && ev.target.closest('a[href^="#cv-role-"]')) {
			setTimeout(() => openCvHashRole(true), 0);
		}
	});
}
