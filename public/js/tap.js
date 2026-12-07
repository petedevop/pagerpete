// @ts-check
import { bindContactChrome } from "./contact.js?v=e75cf112829d";
import { initUtmEvents } from "./utm-events.js?v=10dce912ed3c";

document.addEventListener("touchstart", () => {}, { passive: true });
document.addEventListener("DOMContentLoaded", () => {
	initUtmEvents();
	bindContactChrome();
});
