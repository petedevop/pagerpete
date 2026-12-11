/// <reference types="@cloudflare/workers-types" />
/// <reference types="@cloudflare/vitest-plugin/types" />

declare module "cloudflare:workers" {
	export const env: Env;
	export const exports: {
		default: Fetcher;
	};
}

declare module "cloudflare:test" {
	interface ProvidedEnv {
		DB: D1Database;
		ASSETS: Fetcher;
	}
}

declare module "*?raw" {
	const content: string;
	export default content;
}
