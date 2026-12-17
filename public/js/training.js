// @ts-check
// / (AI home): composer (service=training), Previously-at, Any-Data and Delivered-Your-Way tips.

import { bindComposer } from "./pager-form.js?v=71cdad516f4f";

function boot() {
	bindComposer();
	// Tip pills (.face-pay) are bound by payments-tip.js on the page.
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
