import { createExecutionContext, env } from "cloudflare:test";
import type { ScheduledController } from "@cloudflare/workers-types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PROBE_CRON } from "../src/cron.ts";
import worker from "../src/index.ts";
import * as probeJob from "../src/jobs/probe.ts";

describe("scheduled handler", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("rethrows probe failures after logging scheduled_failed", async () => {
		const err = new Error("probe boom");
		const spy = vi
			.spyOn(probeJob, "runProbeJobSafe")
			.mockRejectedValueOnce(err);
		const logs: string[] = [];
		const orig = console.error;
		console.error = (...args: unknown[]) => {
			logs.push(String(args[0]));
		};
		try {
			const ctx = createExecutionContext();
			await expect(
				worker.scheduled(
					{
						cron: PROBE_CRON,
						scheduledTime: Date.now(),
					} as ScheduledController,
					env,
					ctx,
				),
			).rejects.toThrow("probe boom");
		} finally {
			console.error = orig;
		}
		expect(spy).toHaveBeenCalled();
		expect(logs.some((l) => l.includes('"event":"scheduled_failed"'))).toBe(
			true,
		);
	});
});
