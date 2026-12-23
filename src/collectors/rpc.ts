import { USER_AGENT } from "../contract.ts";
import type { RpcEndpointConfig } from "../upstreams.ts";
import type { ProbeResult } from "./head.ts";

const TIMEOUT_MS = 4000;

async function jsonRpcCall(
	url: string,
	method: string,
	params: unknown[] = [],
): Promise<{ ok: boolean; result?: unknown; error?: string; ms: number }> {
	const start = Date.now();
	try {
		const res = await fetch(url, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"User-Agent": USER_AGENT,
			},
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		const ms = Date.now() - start;
		if (!res.ok) {
			return { ok: false, error: `HTTP ${res.status}`, ms };
		}
		const body = (await res.json()) as {
			result?: unknown;
			error?: { message?: string };
		};
		if (body.error) {
			return { ok: false, error: body.error.message ?? "rpc error", ms };
		}
		return { ok: true, result: body.result, ms };
	} catch (e) {
		return {
			ok: false,
			error: e instanceof Error ? e.message : "timeout",
			ms: Date.now() - start,
		};
	}
}

function parseBlockHex(hex: string): number {
	return Number.parseInt(hex, 16);
}

async function probeEndpoint(
	endpoint: RpcEndpointConfig,
): Promise<ProbeResult> {
	const chain = await jsonRpcCall(endpoint.url, "eth_chainId");
	const chainOk =
		chain.ok && typeof chain.result === "string" && chain.result === "0x1";
	const blockStart = Date.now();
	const block = await jsonRpcCall(endpoint.url, "eth_blockNumber");
	const latencyMs = block.ok ? block.ms : Date.now() - blockStart;
	const blockNum =
		block.ok &&
		typeof block.result === "string" &&
		/^0x[0-9a-f]+$/i.test(block.result)
			? parseBlockHex(block.result)
			: 0;
	const blockOk = block.ok && blockNum > 0;
	const ok = chain.ok && blockOk && chainOk;
	const err =
		!chainOk && chain.ok
			? "wrong chain"
			: (chain.error ??
				block.error ??
				(block.ok && !blockOk ? "bad block number" : null));

	return {
		endpointId: endpoint.id,
		ok,
		latencyMs: ok ? latencyMs : -1,
		block: blockNum,
		lag: 0,
		chainOk,
		err,
	};
}

function shuffle<T>(items: T[]): T[] {
	const a = [...items];
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		const tmp = a[i];
		a[i] = a[j];
		a[j] = tmp;
	}
	return a;
}

/**
 * Max endpoints probed at once. Workers allow 6 simultaneous open connections per
 * invocation and queue the rest; queue time would be counted as RPC latency, so stay
 * below that. Worst case is ceil(n / 4) waves of 2 calls × TIMEOUT_MS (~16s at n = 8),
 * well inside the 1-minute cron interval so runs never overlap.
 */
export const PROBE_CONCURRENCY = 4;

export async function probeAll(
	endpoints: RpcEndpointConfig[],
	concurrency = PROBE_CONCURRENCY,
): Promise<Map<string, ProbeResult>> {
	const order = shuffle(endpoints);
	const results = new Map<string, ProbeResult>();
	let next = 0;
	const worker = async (): Promise<void> => {
		while (next < order.length) {
			const ep = order[next++];
			results.set(ep.id, await probeEndpoint(ep));
		}
	};
	const n = Math.max(1, Math.min(concurrency, order.length));
	await Promise.all(Array.from({ length: n }, worker));
	return results;
}

export async function fetchColoFromRequest(request: Request): Promise<string> {
	try {
		const url = new URL("/cdn-cgi/trace", request.url);
		const res = await fetch(url.toString(), {
			signal: AbortSignal.timeout(2000),
		});
		if (!res.ok) return "UNK";
		const text = await res.text();
		const m = text.match(/^colo=(\w+)/m);
		return m?.[1] ?? "UNK";
	} catch {
		return "UNK";
	}
}
