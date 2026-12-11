import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	_resetApiStateForTests,
	_setApiStateForTests,
	FETCH_TIMEOUT_MS,
	fetchLive,
	getCachedLive,
	isQuotaStatus,
	lastStatus,
	nextPollAt,
	shouldShowQuota,
	shouldShowStale,
} from "../public/js/api.js";

const originalFetch = globalThis.fetch;

describe("api.js", () => {
	const savedLocation = globalThis.location;

	beforeEach(() => {
		_resetApiStateForTests();
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		globalThis.location = savedLocation;
	});

	it("304 does not re-notify listeners", async () => {
		let calls = 0;
		_setApiStateForTests({
			cache: {
				v: 2,
				generated_at: "2020-01-01T00:00:00.000Z",
				colo: "DFW",
				head: { block: 1, agree: 1 },
				summary: { status: "operational", up: 1, total: 1 },
				services: [],
				pipeline: {},
			},
			etag: '"x"',
			listener: () => {
				calls += 1;
			},
		});
		globalThis.fetch = async () =>
			/** @type {Response} */ ({
				status: 304,
				ok: false,
				headers: { get: () => null },
				json: async () => ({}),
			});
		await fetchLive();
		assert.equal(calls, 0);
		assert.equal(shouldShowStale(getCachedLive()), true);
	});

	it("503 stale:true is stale not quota", async () => {
		globalThis.fetch = async () =>
			/** @type {Response} */ ({
				status: 503,
				ok: false,
				headers: { get: () => null },
				json: async () => ({ stale: true }),
			});
		await fetchLive();
		assert.equal(lastStatus(), 503);
		assert.equal(shouldShowQuota(), false);
		assert.equal(shouldShowStale(null), true);
		assert.equal(isQuotaStatus(503), false);
	});

	it("429 sets quota banner", async () => {
		globalThis.fetch = async () =>
			/** @type {Response} */ ({
				status: 429,
				ok: false,
				headers: { get: () => null },
				json: async () => ({}),
			});
		await fetchLive();
		assert.equal(shouldShowQuota(), true);
	});

	it("fetch throw shows stale not quota", async () => {
		globalThis.fetch = async () => {
			throw new Error("network");
		};
		await fetchLive();
		assert.equal(shouldShowQuota(), false);
		assert.equal(shouldShowStale(null), true);
	});

	it("passes AbortSignal.timeout so hung /api/live cannot brick the UI", async () => {
		assert.equal(FETCH_TIMEOUT_MS, 8_000);
		/** @type {AbortSignal | undefined} */
		let seen;
		globalThis.fetch = async (_url, init) => {
			seen = /** @type {RequestInit} */ (init)?.signal;
			throw new DOMException("The operation was aborted.", "AbortError");
		};
		await fetchLive();
		assert.ok(seen);
		assert.equal(shouldShowQuota(), false);
		assert.equal(shouldShowStale(null), true);
		assert.equal(getCachedLive(), null);
	});

	it("refreshes generated_at for ok fixtures but not stale", async () => {
		const oldIso = "2020-01-01T00:00:00.000Z";
		const payload = {
			v: 2,
			generated_at: oldIso,
			colo: "DFW",
			head: { block: 1, agree: 1 },
			summary: { status: "operational", up: 8, total: 8 },
			services: [],
			pipeline: {},
		};
		globalThis.location = /** @type {Location} */ ({
			hostname: "localhost",
			search: "?fixtures=ok",
		});
		globalThis.fetch = async (url) => {
			assert.match(String(url), /live-ok\.json$/);
			return /** @type {Response} */ ({
				status: 200,
				ok: true,
				headers: { get: () => null },
				json: async () => ({ ...payload }),
			});
		};
		const before = Date.now();
		await fetchLive();
		const live = getCachedLive();
		assert.ok(live);
		assert.notEqual(live.generated_at, oldIso);
		assert.equal(shouldShowStale(live), false);
		globalThis.location.search = "?fixtures=stale";
		globalThis.fetch = async (url) => {
			assert.match(String(url), /live-stale\.json$/);
			return /** @type {Response} */ ({
				status: 200,
				ok: true,
				headers: { get: () => null },
				json: async () => ({ ...payload, generated_at: oldIso }),
			});
		};
		await fetchLive();
		assert.equal(getCachedLive()?.generated_at, oldIso);
		assert.equal(shouldShowStale(getCachedLive()), true);
		const POLL_MS = 60_000;
		const bucket = Math.floor(before / POLL_MS) * POLL_MS;
		assert.equal(Date.parse(live.generated_at), bucket);
	});

	it("nextPollAt is null before polling starts", () => {
		assert.equal(nextPollAt(), null);
	});
});
