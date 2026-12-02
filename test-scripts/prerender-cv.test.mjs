import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { withPrerenderedCv } from "../scripts/prerender-cv.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("prerendered CV", () => {
	it("index.html CV matches cv.json (run make cv after editing cv.json)", () => {
		const html = readFileSync(path.join(ROOT, "public/index.html"), "utf8");
		const cv = JSON.parse(
			readFileSync(path.join(ROOT, "public/cv/cv.json"), "utf8"),
		);
		assert.equal(withPrerenderedCv(html, cv), html);
		assert.match(html, /id="cv-root"[^>]*data-prerendered/);
		assert.match(html, /Credit Suisse/);
		assert.doesNotMatch(html, /<span class="cv-skill-chip">OpenClaw<\/span>/);
		assert.match(html, /<span class="cv-skill-chip">Tailscale<\/span>/);
		assert.match(
			html,
			/<span class="cv-skill-chip">Nginx \/ HAProxy \/ Envoy<\/span>/,
		);
		assert.match(
			html,
			/<span class="cv-skill-chip">Platform engineering<\/span>/,
		);
		const paradigm = cv.roles?.find((r) => r.employer === "Paradigm");
		assert.ok(paradigm?.technologies?.includes("Tailscale"));
		assert.ok(paradigm?.technologies?.includes("SLOs & error budgets"));
		assert.ok(paradigm?.technologies?.includes("Incident management"));
		assert.ok(paradigm?.technologies?.includes("Trivy / Snyk"));
		const gnosis = cv.roles?.find(
			(r) => r.employer === "Gnosis Builders - Gnosis Chain",
		);
		assert.ok(gnosis?.technologies?.includes("DDoS mitigation"));
		assert.ok(gnosis?.technologies?.includes("FinOps"));
		assert.ok(gnosis?.technologies?.includes("Sentry"));
		assert.ok(gnosis?.technologies?.includes("Elasticsearch / OpenSearch"));
		const algorand = cv.roles?.find((r) => r.employer === "Algorand");
		assert.ok(algorand?.technologies?.includes("Platform engineering"));
		assert.ok(algorand?.technologies?.includes("Secrets management"));
		assert.ok(algorand?.technologies?.includes("Flux"));
		assert.ok(algorand?.technologies?.includes("Terragrunt"));
		assert.ok(algorand?.technologies?.includes("Pen testing"));
		const creditSuisse = cv.roles?.find((r) => r.employer === "Credit Suisse");
		assert.ok(creditSuisse?.technologies?.includes("Incident management"));
		assert.ok(creditSuisse?.technologies?.includes("Capacity planning"));
		assert.ok(creditSuisse?.technologies?.includes("SOC 2 / ISO 27001"));
		const rbs = cv.roles?.find((r) => r.employer === "Royal Bank of Scotland");
		assert.ok(rbs?.technologies?.includes("SOC 2 / ISO 27001"));
		const barclays = cv.roles?.find((r) => r.employer === "Barclays Capital");
		assert.ok(barclays?.technologies?.includes("SOC 2 / ISO 27001"));
	});
});
