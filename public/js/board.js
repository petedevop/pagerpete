// @ts-check
import { mountRaceGame } from "./race-game.js?v=9ffe6f3d3591";

function boot() {
	const root = document.getElementById("race-game");
	if (root instanceof HTMLElement) mountRaceGame(root);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
