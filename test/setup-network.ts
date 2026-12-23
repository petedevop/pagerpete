import { afterAll, afterEach, beforeAll } from "vitest";
import { network } from "./network.ts";

const API_CACHE_URLS = [
	"https://example.com/api/live",
	"https://example.com/api/health",
];

// Unmocked requests fail instead of reaching the real service (the default
// only warns). Tests must never call Telegram or an RPC provider.
beforeAll(() => {
	network.configure({ onUnhandledFrame: "error" });
	network.enable();
});
afterEach(async () => {
	network.resetHandlers();
	const cache = caches.default;
	for (const url of API_CACHE_URLS) {
		await cache.delete(new Request(url, { method: "GET" }));
	}
});
afterAll(() => network.disable());
