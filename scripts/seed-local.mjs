#!/usr/bin/env node
/**
 * Seed local D1 after `make migrate-local`.
 * Usage: node scripts/seed-local.mjs [--scenario=ok|degraded|burn|stale]
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const SCENARIOS = new Set(["ok", "degraded", "burn", "stale"]);

/** Mirrors PROBE_STALE_MS in src/contract.ts (5 min at a 1-minute cadence). */
const PROBE_STALE_MS = 5 * 60_000;
const DAILY_STALE_MS = 3 * 24 * 3600_000;

function parseScenario(argv = process.argv) {
	const arg = argv.find((a) => a.startsWith("--scenario="));
	const raw = arg?.split("=")[1] ?? process.env.SEED_SCENARIO ?? "ok";
	if (!SCENARIOS.has(raw)) {
		throw new Error(
			`Invalid scenario "${raw}"; use one of: ${[...SCENARIOS].join(", ")}`,
		);
	}
	return raw;
}

function loadJson(path) {
	return JSON.parse(readFileSync(path, "utf8"));
}

function sqlString(s) {
	return `'${String(s).replace(/'/g, "''")}'`;
}

function hourKey(d) {
	return d.toISOString().slice(0, 13);
}

function loadProbeEndpointIds(root = ROOT) {
	const cfg = loadJson(join(root, "config/upstreams.json"));
	return cfg.rpc.filter((r) => r.enabled !== false).map((r) => r.id);
}

function buildHourlySeed(now, endpointIds) {
	const stmts = [];
	const start = new Date(now);
	start.setUTCHours(start.getUTCHours() - 24);
	for (let t = start.getTime(); t <= now.getTime(); t += 3600_000) {
		const hour = hourKey(new Date(t));
		for (const endpointId of endpointIds) {
			stmts.push(
				`INSERT OR REPLACE INTO rpc_hourly (hour, endpoint_id, n, ok_n, sum_ms, max_lag, b0,b1,b2,b3,b4,b5,b6,b7,b8,b9) VALUES (${sqlString(hour)}, ${sqlString(endpointId)}, 4, 4, 480, 0, 0,4,0,0,0,0,0,0,0,0);`,
			);
		}
	}
	return stmts;
}

/**
 * @param {string} scenario
 * @param {Date} [now]
 * @param {string} [root]
 */
export function buildSeedStatements(scenario, now = new Date(), root = ROOT) {
	const fixturePath = join(
		root,
		"public/dev/fixtures",
		`live-${scenario}.json`,
	);
	const live = loadJson(fixturePath);
	const nowIso = now.toISOString();
	const staleBoard = scenario === "stale";

	let snapshotGeneratedAt = nowIso;
	let probeLastOk = nowIso;
	let dailyLastOk = nowIso;

	if (staleBoard) {
		snapshotGeneratedAt = live.generated_at;
		const staleProbe = new Date(now.getTime() - PROBE_STALE_MS - 60_000);
		const staleDaily = new Date(now.getTime() - DAILY_STALE_MS - 60_000);
		probeLastOk = staleProbe.toISOString();
		dailyLastOk = staleDaily.toISOString();
	} else {
		live.generated_at = nowIso;
		if (live.pipeline?.last_ok_at) {
			live.pipeline.last_ok_at = nowIso;
		}
		if (live.gas?.at) {
			live.gas.at = nowIso;
		}
	}

	const endpointIds = loadProbeEndpointIds(root);

	return {
		scenario,
		staleBoard,
		stmts: [
			`INSERT OR REPLACE INTO snapshots (key, json, generated_at) VALUES ('live', ${sqlString(JSON.stringify(live))}, ${sqlString(snapshotGeneratedAt)});`,
			`INSERT OR REPLACE INTO meta (job, last_ok_at, last_err, last_err_at, duration_ms) VALUES ('probe', ${sqlString(probeLastOk)}, NULL, NULL, 42);`,
			`INSERT OR REPLACE INTO meta (job, last_ok_at, last_err, last_err_at, duration_ms) VALUES ('daily', ${sqlString(dailyLastOk)}, NULL, NULL, 120);`,
			...buildHourlySeed(now, endpointIds),
		],
	};
}

function main() {
	let scenario;
	try {
		scenario = parseScenario();
	} catch (e) {
		console.error(e instanceof Error ? e.message : String(e));
		process.exit(2);
	}
	const { stmts } = buildSeedStatements(scenario);

	const sqlPath = join(ROOT, ".wrangler/seed.sql");
	mkdirSync(join(ROOT, ".wrangler"), { recursive: true });
	writeFileSync(sqlPath, `${stmts.join("\n")}\n`);

	const r = spawnSync(
		"npx",
		["wrangler", "d1", "execute", "pagerpete", "--local", "--file", sqlPath],
		{ stdio: "inherit" },
	);
	process.exit(r.status ?? 1);
}

const invoked =
	process.argv[1] &&
	pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (invoked) {
	main();
}
