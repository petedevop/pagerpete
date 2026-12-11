// @ts-check
// /training-data/: composer (service=training), Previously-at and Data-delivery tips, sample picker.

import { bindComposer } from "./pager-form.js?v=60d481af4282";
import { bindPaymentsTip } from "./payments-tip.js?v=3283c156d872";
import { bindIndustrySamples } from "./td-samples.js?v=2ffe34cf02c1";

function boot() {
	bindComposer();
	for (const id of ["prev-tip-btn", "delivery-tip-btn"]) {
		const btn = /** @type {HTMLButtonElement | null} */ (document.getElementById(id));
		const root = /** @type {HTMLElement | undefined} */ (btn?.closest(".face-pay"));
		if (btn && root) bindPaymentsTip(document, { root, btn });
	}
	bindIndustrySamples(document);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
