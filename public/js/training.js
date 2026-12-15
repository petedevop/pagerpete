// @ts-check
// / (AI home): composer (service=training), Previously-at, Any-Data and Delivered-Your-Way tips, sample picker.

import { bindComposer } from "./pager-form.js?v=71cdad516f4f";
import { bindIndustrySamples } from "./td-samples.js?v=87ea621b4a42";

function boot() {
	bindComposer();
	// Tip pills (.face-pay) are bound by payments-tip.js on the page.
	bindIndustrySamples(document);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
