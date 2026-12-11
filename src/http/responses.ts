import {
	ALLOWED_HTTP_METHODS,
	workerSecurityHeaders,
} from "../security-headers.ts";

export function methodNotAllowed(): Response {
	return new Response(null, {
		status: 405,
		headers: workerSecurityHeaders({ Allow: ALLOWED_HTTP_METHODS }),
	});
}

export function stripBody(response: Response): Response {
	return new Response(null, {
		status: response.status,
		headers: response.headers,
	});
}

export function jsonResponse(
	body: unknown,
	status: number,
	extraHeaders: Record<string, string> = {},
	head = false,
): Response {
	return new Response(head ? null : JSON.stringify(body), {
		status,
		headers: workerSecurityHeaders({
			"Content-Type": "application/json",
			...extraHeaders,
		}),
	});
}
