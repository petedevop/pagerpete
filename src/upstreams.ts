import upstreams from "../config/upstreams.json" with { type: "json" };

export interface RpcEndpointConfig {
	id: string;
	name: string;
	url: string;
	provider?: string;
	keyless?: boolean;
	enabled?: boolean;
}

export function loadProbeEndpoints(): RpcEndpointConfig[] {
	const list = (upstreams.rpc as RpcEndpointConfig[]).filter(
		(e) => e.keyless === true && e.enabled !== false,
	);
	if (list.length > 12) {
		throw new Error(`too many RPC endpoints: ${list.length}`);
	}
	return list;
}

export function hostFromUrl(url: string): string {
	return new URL(url).host;
}
