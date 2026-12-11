import { describe, expect, it } from "vitest";
import {
	jsonResponse,
	methodNotAllowed,
	stripBody,
} from "../src/http/responses.ts";
import {
	redirectResponse,
	workerSecurityHeaders,
} from "../src/security-headers.ts";

const BASE_SECURITY = workerSecurityHeaders();

function expectWorkerSecurityHeaders(res: Response): void {
	for (const [key, value] of Object.entries(BASE_SECURITY)) {
		expect(res.headers.get(key), key).toBe(value);
	}
}

describe("http response helpers", () => {
	it("methodNotAllowed returns 405 with Allow and security headers", () => {
		const res = methodNotAllowed();
		expect(res.status).toBe(405);
		expect(res.headers.get("allow")).toBe("GET, HEAD");
		expectWorkerSecurityHeaders(res);
	});

	it("jsonResponse applies security headers and extra fields", () => {
		const res = jsonResponse({ ok: true }, 201, {
			"Cache-Control": "no-store",
		});
		expect(res.status).toBe(201);
		expect(res.headers.get("content-type")).toContain("application/json");
		expect(res.headers.get("cache-control")).toBe("no-store");
		expectWorkerSecurityHeaders(res);
	});

	it("jsonResponse omits body on HEAD", async () => {
		const res = jsonResponse({ hidden: true }, 200, {}, true);
		expect(await res.text()).toBe("");
	});

	it("redirectResponse includes security headers", () => {
		const res = redirectResponse("https://pagerpete.com/", 301);
		expect(res.status).toBe(301);
		expect(res.headers.get("location")).toBe("https://pagerpete.com/");
		expectWorkerSecurityHeaders(res);
	});

	it("stripBody keeps status and headers", async () => {
		const inner = jsonResponse({ x: 1 }, 418);
		const stripped = stripBody(inner);
		expect(stripped.status).toBe(418);
		expect(await stripped.text()).toBe("");
		expect(stripped.headers.get("content-type")).toContain("application/json");
	});
});
