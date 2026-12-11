import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
	_resetApiStateForTests,
	fetchLive,
	fixtureNameFromQuery,
	fixturesActive,
} from "../public/js/api.js";

const originalFetch = globalThis.fetch;

/**
 * @param {string} hostname
 * @param {string} search
 */
function setLocation(hostname, search) {
	globalThis.location = { hostname, search };
}

afterEach(() => {
	delete globalThis.location;
	globalThis.fetch = originalFetch;
	_resetApiStateForTests();
});

describe("fixtures only on local hosts", () => {
	it("pagerpete.com ignores ?fixtures=1 and uses the real API", async () => {
		setLocation("pagerpete.com", "?fixtures=1");
		assert.equal(fixtureNameFromQuery(), null);
		assert.equal(fixturesActive(), false);

		/** @type {string[]} */
		const urls = [];
		globalThis.fetch = async (input) => {
			urls.push(String(input));
			return /** @type {Response} */ ({
				status: 503,
				ok: false,
				headers: { get: () => null },
				json: async () => ({ stale: true }),
			});
		};
		await fetchLive();
		assert.deepEqual(urls, ["/api/live"]);
	});

	it("localhost and 127.0.0.1 still load fixtures", async () => {
		setLocation("localhost", "?fixtures=1");
		assert.equal(fixtureNameFromQuery(), "ok");
		assert.equal(fixturesActive(), true);

		/** @type {string[]} */
		const urls = [];
		globalThis.fetch = async (input) => {
			urls.push(String(input));
			return /** @type {Response} */ ({
				status: 200,
				ok: true,
				headers: { get: () => null },
				json: async () => ({ v: 2, summary: { up: 1, total: 1 } }),
			});
		};
		await fetchLive();
		assert.deepEqual(urls, ["/dev/fixtures/live-ok.json"]);

		setLocation("127.0.0.1", "?fixtures=degraded");
		assert.equal(fixtureNameFromQuery(), "degraded");
		assert.equal(fixturesActive(), true);
	});
});
