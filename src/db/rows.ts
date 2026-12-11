export interface HourlyRow {
	hour: string;
	endpoint_id: string;
	n: number;
	ok_n: number;
	sum_ms: number;
	max_lag: number;
	b0?: number;
	b1?: number;
	b2?: number;
	b3?: number;
	b4?: number;
	b5?: number;
	b6?: number;
	b7?: number;
	b8?: number;
	b9?: number;
}

export interface DailyRow {
	day: string;
	endpoint_id: string;
	n: number;
	ok_n: number;
	p50_ms: number;
	p95_ms: number;
	max_lag: number;
}

export interface DailyRollupBucketRow extends HourlyRow {
	b0: number;
	b1: number;
	b2: number;
	b3: number;
	b4: number;
	b5: number;
	b6: number;
	b7: number;
	b8: number;
	b9: number;
}
