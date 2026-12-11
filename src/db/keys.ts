export function hourKey(d: Date): string {
	return d.toISOString().slice(0, 13);
}

export function dayKey(d: Date): string {
	return d.toISOString().slice(0, 10);
}
