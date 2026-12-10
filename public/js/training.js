// @ts-check
/** /training-data/: the Page Pete composer (leads tagged service=training). */
import { bindComposer } from "./pager-form.js?v=60d481af4282";

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindComposer);
else bindComposer();
