import init0001 from "../../migrations/0001_init.sql?raw";
import init0002 from "../../migrations/0002_gas_hourly.sql?raw";
import init0003 from "../../migrations/0003_incidents_ref_unique.sql?raw";
import init0004 from "../../migrations/0004_leads_page_views.sql?raw";
import init0005 from "../../migrations/0005_lead_ip_and_blocks.sql?raw";
import init0006 from "../../migrations/0006_retire_incidents.sql?raw";
import init0007 from "../../migrations/0007_events_utm.sql?raw";
import type { INIT_MIGRATION_FILES } from "./migration-split.mjs";
import { migrationQueriesFromFiles } from "./migration-split.mjs";

const MIGRATION_RAW: Record<(typeof INIT_MIGRATION_FILES)[number], string> = {
	"0001_init.sql": init0001,
	"0002_gas_hourly.sql": init0002,
	"0003_incidents_ref_unique.sql": init0003,
	"0004_leads_page_views.sql": init0004,
	"0005_lead_ip_and_blocks.sql": init0005,
	"0006_retire_incidents.sql": init0006,
	"0007_events_utm.sql": init0007,
};

export const INIT_MIGRATION_QUERIES = migrationQueriesFromFiles(MIGRATION_RAW);
