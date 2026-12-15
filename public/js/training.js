// @ts-check
// / (AI home): composer (service=training), Previously-at, Any-Data and Delivered-Your-Way tips, sample picker.

import { bindComposer } from "./pager-form.js?v=71cdad516f4f";
import { bindPaymentsTip } from "./payments-tip.js?v=3283c156d872";
import { bindIndustrySamples } from "./td-samples.js?v=87ea621b4a42";

function boot() {
	bindComposer();
	for (const id of ["prev-tip-btn", "any-data-tip-btn", "delivery-tip-btn"]) {
		const btn = /** @type {HTMLButtonElement | null} */ (document.getElementById(id));
		const root = /** @type {HTMLElement | undefined} */ (btn?.closest(".face-pay"));
		if (btn && root) bindPaymentsTip(document, { root, btn });
	}
	bindIndustrySamples(document);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
