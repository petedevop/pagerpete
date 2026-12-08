// @ts-check
import { bindContactChrome } from "./contact.js?v=3871595ad7aa";
import { initUtmEvents } from "./utm-events.js?v=d375544a46ad";

document.addEventListener("touchstart", () => {}, { passive: true });
document.addEventListener("DOMContentLoaded", () => {
	initUtmEvents();
	bindContactChrome();
});
