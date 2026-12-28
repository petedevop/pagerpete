import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildDist, expandImmutableRules } from "../scripts/build-dist.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const DIST = path.join(ROOT, "dist");

describe("build-dist", () => {
	it("keeps security.txt and JSON-LD byte-identical", async () => {
		await buildDist();
		const securityPub = await readFile(
			path.join(PUBLIC, ".well-known/security.txt"),
		);
		const securityDist = await readFile(
			path.join(DIST, ".well-known/security.txt"),
		);
		assert.ok(securityPub.equals(securityDist));

		const pubHtml = (await readFile(path.join(PUBLIC, "index.html"), "utf8"))
			.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g)
			?.join("\n");
		const distHtml = (await readFile(path.join(DIST, "index.html"), "utf8"))
			.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g)
			?.join("\n");
		assert.equal(pubHtml, distHtml);
	});

	it("caches real files for a year, never a missing one", async () => {
		const built = await readFile(path.join(DIST, "_headers"), "utf8");
		const year = built
			.split(/\n{2,}/)
			.filter((b) => b.includes("immutable"))
			.map((b) => b.trim().split("\n")[0]);
		for (const file of ["/css/site.css", "/js/main.js"])
			assert.ok(year.includes(file), `${file} should be cached for a year`);
		for (const rule of year) {
			assert.ok(!rule.includes("*"), `${rule} would also match missing files`);
			await readFile(path.join(DIST, rule));
		}
	});

	it("leaves other header rules alone and stops at Cloudflare's rule limit", () => {
		const rules =
			"/*\n  X-A: 1\n\n/css/*\n  Cache-Control: public, immutable\n\n/b/*.gz\n  X-B: 2\n";
		assert.equal(
			expandImmutableRules(rules, ["css/z.css", "css/a/b.css", "js/x.js"]),
			"/*\n  X-A: 1\n\n/css/a/b.css\n  Cache-Control: public, immutable\n\n/css/z.css\n  Cache-Control: public, immutable\n\n/b/*.gz\n  X-B: 2\n",
		);
		const many = Array.from({ length: 100 }, (_, i) => `css/${i}.css`);
		assert.throws(() => expandImmutableRules(rules, many), /_headers rules/);
	});

	it("preserves the main.js console banner", async () => {
		const main = await readFile(path.join(DIST, "js/main.js"), "utf8");
		assert.match(main, /PAGERPETE/);
		assert.match(main, /Hiring\?/);
	});

	it("make test builds dist before vitest so ASSETS exist on a clean checkout", () => {
		const dry = spawnSync("make", ["-n", "test"], {
			cwd: ROOT,
			encoding: "utf8",
		});
		assert.equal(dry.status, 0, dry.stderr);
		const distAt = dry.stdout.indexOf("build-dist.mjs");
		const testAt = dry.stdout.search(/npm run test|vitest run/);
		assert.ok(
			distAt !== -1,
			"make -n test must run scripts/build-dist.mjs (wrangler ASSETS is ./dist)",
		);
		assert.ok(testAt !== -1, "make -n test must run vitest");
		assert.ok(
			distAt < testAt,
			"dist must be built before vitest so a clean checkout has ASSETS",
		);
	});
});
