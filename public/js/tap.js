// @ts-check
import { bindContactChrome } from "./contact.js?v=e75cf112829d";

document.addEventListener("touchstart", () => {}, { passive: true });
document.addEventListener("DOMContentLoaded", () => bindContactChrome());
