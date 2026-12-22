import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [
		cloudflareTest({
			wrangler: { configPath: "./wrangler.jsonc" },
		}),
	],
	test: {
		include: ["test/**/*.test.ts"],
		setupFiles: ["test/setup-network.ts"],
		coverage: {
			provider: "istanbul",
			reporter: ["text", "json-summary"],
			include: ["src/**/*.ts"],
			exclude: ["src/**/*.d.ts"],
			thresholds: {
				lines: 95,
				statements: 93,
				branches: 83,
				functions: 95,
			},
		},
	},
});
