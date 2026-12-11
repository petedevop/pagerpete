import { describe, expect, it } from "vitest";
import {
	MTA_STS_HOST,
	MTA_STS_MAX_AGE_SEC,
	MTA_STS_POLICY,
	MTA_STS_WELL_KNOWN,
} from "../src/mta-sts.ts";

describe("MTA-STS policy text", () => {
	it("uses enforce mode with Proton MX hosts and conservative max_age", () => {
		expect(MTA_STS_POLICY).toContain("version: STSv1");
		expect(MTA_STS_POLICY).toContain("mode: enforce");
		expect(MTA_STS_POLICY).toContain("mx: mail.protonmail.ch");
		expect(MTA_STS_POLICY).toContain("mx: mailsec.protonmail.ch");
		expect(MTA_STS_POLICY).toContain(`max_age: ${MTA_STS_MAX_AGE_SEC}`);
		expect(MTA_STS_MAX_AGE_SEC).toBe(604800);
	});

	it("exports the dedicated hostname and well-known path", () => {
		expect(MTA_STS_HOST).toBe("mta-sts.pagerpete.com");
		expect(MTA_STS_WELL_KNOWN).toBe("/.well-known/mta-sts.txt");
	});
});
