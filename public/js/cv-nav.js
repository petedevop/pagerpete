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

/** While printing, keep every skill tile open (no exclusive promote). */
let cvSkillsPrinting = false;

/**
 * Skills tiles: one open at a time, promoted to the top full-width row.
 * Closed siblings keep their grid cell height (align-items: start in CSS).
 */
export function bindCvSkillTiles() {
	const root = document.querySelector(".cv-skills-tiles");
	if (!(root instanceof HTMLElement)) return;
	const tiles = [...root.querySelectorAll("details.cv-skill-tile")].filter(
		/** @returns {el is HTMLDetailsElement} */
		(el) => el instanceof HTMLDetailsElement,
	);
	for (const [i, tile] of tiles.entries()) {
		tile.dataset.skillOrder = String(i);
		tile.style.order = String(i);
	}

	// toggle does not bubble; capture so the stack root still sees it.
	root.addEventListener(
		"toggle",
		(ev) => {
			const tile = ev.target;
			if (!(tile instanceof HTMLDetailsElement) || !tile.classList.contains("cv-skill-tile")) return;
			if (cvSkillsPrinting) return;
			if (tile.open) {
				tile.style.order = "-1";
				for (const other of tiles) {
					if (other !== tile && other.open) other.open = false;
				}
				scrollIntoViewRespectingMotion(tile);
			} else {
				tile.style.order = tile.dataset.skillOrder ?? "0";
			}
		},
		true,
	);
}

export function bindCvHashNavigation() {
	addEventListener("beforeprint", () => {
		cvSkillsPrinting = true;
		for (const d of document.querySelectorAll(".cv-role-details")) {
			d.setAttribute("open", "");
		}
		for (const d of document.querySelectorAll(".cv-skill-tile")) {
			d.setAttribute("open", "");
		}
	});
	addEventListener("afterprint", () => {
		cvSkillsPrinting = false;
		for (const d of document.querySelectorAll(".cv-skill-tile")) {
			if (d instanceof HTMLDetailsElement) {
				d.open = false;
				d.style.order = d.dataset.skillOrder ?? "0";
			}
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
