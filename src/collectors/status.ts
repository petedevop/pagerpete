import type { ServiceStatus } from "../contract.ts";
import type { ProbeResult } from "./head.ts";

/** Provider refused the probe for rate reasons: we learned nothing about its health. */
function isRateLimitedError(err: string | null): boolean {
	return (
		err !== null &&
		(err === "HTTP 429" || /rate.?limit|too many requests/i.test(err))
	);
}

export function classifyProbe(result: ProbeResult, lag: number): ServiceStatus {
	if (isRateLimitedError(result.err)) {
		return "limited";
	}
	if (
		!result.ok ||
		!result.chainOk ||
		result.err !== null ||
		result.latencyMs >= 4000
	) {
		return "down";
	}
	if (lag >= 3 || result.latencyMs > 1500) {
		return "degraded";
	}
	return "up";
}

/** RPC returned a valid measurement (up or degraded), not down/limited. */
export function probeAnswered(status: ServiceStatus): boolean {
	return status === "up" || status === "degraded";
}
