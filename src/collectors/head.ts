export interface ProbeResult {
	endpointId: string;
	ok: boolean;
	latencyMs: number;
	block: number;
	lag: number;
	chainOk: boolean;
	err: string | null;
}

export interface HeadResult {
	headBlock: number;
	agree: number;
	byEndpoint: Map<string, { lag: number; block: number; suspicious: boolean }>;
}

export function computeHead(results: Map<string, ProbeResult>): HeadResult {
	const blocks: number[] = [];
	for (const r of results.values()) {
		if (r.ok && r.block > 0) blocks.push(r.block);
	}
	blocks.sort((a, b) => b - a);
	let headBlock = 0;
	let agree = 0;
	for (const b of blocks) {
		const count = blocks.filter((x) => x === b).length;
		if (count >= 2) {
			headBlock = b;
			agree = count;
			break;
		}
	}
	if (headBlock === 0 && blocks.length > 0) {
		headBlock = blocks[0];
		agree = blocks.filter((x) => x === headBlock).length;
	}

	const byEndpoint = new Map<
		string,
		{ lag: number; block: number; suspicious: boolean }
	>();
	for (const [id, r] of results) {
		if (!r.ok || r.block <= 0) {
			byEndpoint.set(id, { lag: 0, block: 0, suspicious: false });
			continue;
		}
		const lag = Math.max(0, headBlock - r.block);
		const suspicious = r.block > headBlock + 2;
		byEndpoint.set(id, { lag, block: r.block, suspicious });
	}
	return { headBlock, agree, byEndpoint };
}
