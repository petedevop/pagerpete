import type { Env } from "../contract.ts";
import { jsonResponse } from "../http/responses.ts";
import { handleHealthRequest } from "./health.ts";
import { handleLiveRequest } from "./live.ts";

export { cronToJob } from "../cron.ts";
export { buildHealth } from "./health.ts";

export async function handleApiRequest(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
): Promise<Response> {
	const isHead = request.method.toUpperCase() === "HEAD";
	switch (new URL(request.url).pathname) {
		case "/api/live":
			return handleLiveRequest(request, env.DB, ctx, isHead);
		case "/api/health":
			return handleHealthRequest(env.DB, isHead);
		default:
			return jsonResponse({ error: "not found" }, 404, {}, isHead);
	}
}
