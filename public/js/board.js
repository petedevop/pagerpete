// @ts-check
import { mountRaceGame } from "./race-game.js?v=1f4b64c3b922";

function boot() {
	const root = document.getElementById("race-game");
	if (root instanceof HTMLElement) mountRaceGame(root);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
