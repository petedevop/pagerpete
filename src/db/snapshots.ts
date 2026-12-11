import type { LiveSnapshot } from "../contract.ts";

export async function getSnapshot<T>(
	db: D1Database,
	key: string,
): Promise<{ json: T; generated_at: string } | null> {
	const row = await db
		.prepare("SELECT json, generated_at FROM snapshots WHERE key = ?")
		.bind(key)
		.first<{ json: string; generated_at: string }>();
	if (!row) return null;
	return { json: JSON.parse(row.json) as T, generated_at: row.generated_at };
}

export function snapshotUpsert(
	db: D1Database,
	key: string,
	json: LiveSnapshot,
	generatedAt: string,
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO snapshots (key, json, generated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET json = excluded.json, generated_at = excluded.generated_at`,
		)
		.bind(key, JSON.stringify(json), generatedAt);
}
