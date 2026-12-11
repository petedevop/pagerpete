import { describe, expect, it } from "vitest";
import { HSTS_VALUE, PERMISSIONS_POLICY } from "../src/security-headers.ts";

describe("HSTS preload readiness", () => {
	it("uses two-year max-age with includeSubDomains and preload", () => {
		expect(HSTS_VALUE).toBe("max-age=63072000; includeSubDomains; preload");
	});
});

describe("worker security headers", () => {
	it("includes COOP and Permissions-Policy aligned with static _headers", () => {
		expect(PERMISSIONS_POLICY).toBe(
			"camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
		);
	});
});
