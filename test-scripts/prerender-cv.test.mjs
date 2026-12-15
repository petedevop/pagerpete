import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { withPrerenderedCv } from "../scripts/prerender-cv.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("prerendered CV", () => {
	it("index.html CV matches cv.json (run make cv after editing cv.json)", () => {
		const html = readFileSync(path.join(ROOT, "public/sre/index.html"), "utf8");
		const cv = JSON.parse(
			readFileSync(path.join(ROOT, "public/cv/cv.json"), "utf8"),
		);
		assert.equal(withPrerenderedCv(html, cv), html);
		assert.match(html, /id="cv-root"[^>]*data-prerendered/);
		assert.match(html, /Credit Suisse/);
		assert.doesNotMatch(html, /<span class="cv-skill-chip">OpenClaw<\/span>/);
		assert.doesNotMatch(html, /<span class="cv-skill-chip">Tailscale<\/span>/);
		assert.match(html, /<span class="cv-skill-chip">Kandji MDM<\/span>/);
		assert.match(html, /<span class="cv-skill-chip">Flux GitOps<\/span>/);
		const paradigm = cv.roles?.find((r) => r.employer === "Paradigm · Blink");
		assert.ok(!paradigm?.technologies?.includes("Tailscale"));
		assert.ok(paradigm?.technologies?.includes("Jenkins"));
		const algorand = cv.roles?.find((r) => r.employer === "Algorand");
		assert.ok(algorand?.technologies?.includes("Flux"));
		assert.ok(algorand?.technologies?.includes("Pen testing"));
		const creditSuisse = cv.roles?.find((r) => r.employer === "Credit Suisse");
		assert.ok(creditSuisse?.technologies?.includes("Incident management"));
	});
});
