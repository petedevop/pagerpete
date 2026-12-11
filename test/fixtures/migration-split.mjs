/** @param {string} sql */
export function stripLineComments(sql) {
	return sql
		.split("\n")
		.map((line) => {
			const idx = line.indexOf("--");
			if (idx === -1) return line;
			return line.slice(0, idx);
		})
		.join("\n");
}

/** @param {string} sql */
export function splitMigrationStatements(sql) {
	return stripLineComments(sql)
		.split(";")
		.map((chunk) => chunk.trim())
		.filter(Boolean)
		.map((s) => `${s};`);
}

export const INIT_MIGRATION_FILES = [
	"0001_init.sql",
	"0002_gas_hourly.sql",
	"0003_incidents_ref_unique.sql",
	"0004_leads_page_views.sql",
	"0005_lead_ip_and_blocks.sql",
	"0006_retire_incidents.sql",
	"0007_events_utm.sql",
];

/**
 * @param {Record<string, string>} fileBodies
 */
export function migrationQueriesFromFiles(fileBodies) {
	const sql = INIT_MIGRATION_FILES.map((f) => fileBodies[f] ?? "").join("\n");
	return splitMigrationStatements(sql);
}
