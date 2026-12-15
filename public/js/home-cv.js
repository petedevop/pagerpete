// @ts-check
import { bindCvHashNavigation, bindCvSkillTiles } from "./cv-nav.js?v=ffb30088f0fa";

// The CV itself is baked into sre/index.html by scripts/prerender-cv.mjs.
bindCvHashNavigation();
bindCvSkillTiles();
