// @ts-check
import { mountRaceGame } from "./race-game.js?v=8adaae0f16a5";

function boot() {
	const root = document.getElementById("race-game");
	if (root instanceof HTMLElement) mountRaceGame(root);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
