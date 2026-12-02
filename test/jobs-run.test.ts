import { describe, expect, it, vi } from "vitest";
import { runJob } from "../src/jobs/run.ts";

describe("runJob logging", () => {
	it("logs job_failed with event field on failure", async () => {
		const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		const db = {
			prepare() {
				return {
					bind() {
						return this;
					},
					run: async () => undefined,
				};
			},
		};
		await runJob("probe", db as unknown as D1Database, async () => {
			throw new Error("boom");
		});
		expect(errSpy).toHaveBeenCalledOnce();
		const line = errSpy.mock.calls[0]?.[0];
		expect(typeof line).toBe("string");
		const parsed = JSON.parse(String(line)) as {
			event?: string;
			job: string;
			ok: boolean;
			error: string;
		};
		expect(parsed.event).toBe("job_failed");
		expect(parsed.job).toBe("probe");
		expect(parsed.ok).toBe(false);
		expect(parsed.error).toBe("boom");
		errSpy.mockRestore();
	});
});
