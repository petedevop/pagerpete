#!/usr/bin/env node
/**
 * Upstream RPC + relay verifier for pagerpete.com.
 * Usage: node scripts/verify-upstreams.mjs [--schema-only] [--env "description"]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { hostname, platform } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = join(ROOT, "config/upstreams.json");
const UA = "pagerpete.com-scoreboard/1 (+https://pagerpete.com)";
const MIN_SPACING_MS = 1000;
const FETCH_TIMEOUT_MS = 10_000;
const PUBKEY_RE = /^0x[0-9a-f]{96}$/i;

const schemaOnly = process.argv.includes("--schema-only");

function probeEnvironmentLabel() {
	const envIdx = process.argv.indexOf("--env");
	if (envIdx !== -1 && process.argv[envIdx + 1]) {
		return process.argv[envIdx + 1];
	}
	return `${hostname()} (${platform()}); one-off dev check — not Pete's Mac`;
}

function loadConfig() {
	const raw = readFileSync(CONFIG_PATH, "utf8");
	return JSON.parse(raw);
}

function isEnabled(entry) {
	return entry.enabled !== false;
}

function isHttpsUrl(s) {
	try {
		const u = new URL(s);
		return u.protocol === "https:";
	} catch {
		return false;
	}
}

function validateSchema(cfg) {
	const errors = [];
	if (!cfg || typeof cfg !== "object") {
		errors.push("config must be a JSON object");
		return errors;
	}
	for (const key of ["rpc", "relays", "builder_labels"]) {
		if (!Array.isArray(cfg[key])) {
			errors.push(`missing or non-array field: ${key}`);
		}
	}
	if (typeof cfg.builder_labels_source !== "string") {
		errors.push("builder_labels_source must be a string");
	}
	if (typeof cfg.builder_labels_as_of !== "string") {
		errors.push("builder_labels_as_of must be a string");
	}
	if (errors.length) return errors;

	if (cfg.rpc.length > 12) {
		errors.push(`rpc: at most 12 entries total (got ${cfg.rpc.length})`);
	}
	const enabledRpc = cfg.rpc.filter(isEnabled);
	if (enabledRpc.length > 12) {
		errors.push(`enabled rpc: at most 12 entries (got ${enabledRpc.length})`);
	}
	if (cfg.relays.length > 8)
		errors.push(`relays: at most 8 entries (got ${cfg.relays.length})`);

	const rpcIds = new Set();
	for (const [i, r] of cfg.rpc.entries()) {
		const p = `rpc[${i}]`;
		for (const f of ["id", "name", "url", "provider", "tos_url", "notes"]) {
			if (typeof r[f] !== "string") errors.push(`${p}.${f} must be a string`);
		}
		if (typeof r.polling_verdict !== "string") {
			errors.push(`${p}.polling_verdict must be a string`);
		}
		if (r.enabled !== undefined && typeof r.enabled !== "boolean") {
			errors.push(`${p}.enabled must be boolean when set`);
		}
		if (r.keyless !== null && typeof r.keyless !== "boolean") {
			errors.push(`${p}.keyless must be boolean or null`);
		}
		if (r.verified_at !== null && typeof r.verified_at !== "string") {
			errors.push(`${p}.verified_at must be ISO string or null`);
		}
		if (!isHttpsUrl(r.url)) errors.push(`${p}.url must be https URL`);
		if (rpcIds.has(r.id)) errors.push(`duplicate rpc id: ${r.id}`);
		rpcIds.add(r.id);
	}

	const relayIds = new Set();
	for (const [i, r] of cfg.relays.entries()) {
		const p = `relays[${i}]`;
		for (const f of ["id", "name", "base_url", "tos_url", "notes"]) {
			if (typeof r[f] !== "string") errors.push(`${p}.${f} must be a string`);
		}
		if (typeof r.polling_verdict !== "string") {
			errors.push(`${p}.polling_verdict must be a string`);
		}
		if (r.enabled !== undefined && typeof r.enabled !== "boolean") {
			errors.push(`${p}.enabled must be boolean when set`);
		}
		if (r.verified_at !== null && typeof r.verified_at !== "string") {
			errors.push(`${p}.verified_at must be ISO string or null`);
		}
		if (r.limit_max !== null && typeof r.limit_max !== "number") {
			errors.push(`${p}.limit_max must be number or null`);
		}
		if (!isHttpsUrl(r.base_url)) errors.push(`${p}.base_url must be https URL`);
		if (relayIds.has(r.id)) errors.push(`duplicate relay id: ${r.id}`);
		relayIds.add(r.id);
	}

	const pubkeys = new Map();
	for (const [i, b] of cfg.builder_labels.entries()) {
		const p = `builder_labels[${i}]`;
		for (const f of ["pubkey", "label", "source"]) {
			if (typeof b[f] !== "string") errors.push(`${p}.${f} must be a string`);
		}
		if (b.pubkey && !PUBKEY_RE.test(b.pubkey)) {
			errors.push(`${p}.pubkey must match ${PUBKEY_RE}`);
		}
		if (b.pubkey) {
			const k = b.pubkey.toLowerCase();
			if (pubkeys.has(k)) {
				errors.push(`duplicate builder pubkey (case-insensitive): ${b.pubkey}`);
			}
			pubkeys.set(k, true);
		}
	}

	return errors;
}

let lastCallAt = 0;
async function spacedFetch(url, init = {}) {
	const now = Date.now();
	const wait = Math.max(0, MIN_SPACING_MS - (now - lastCallAt));
	if (wait > 0) await new Promise((r) => setTimeout(r, wait));
	lastCallAt = Date.now();
	const headers = { "User-Agent": UA, ...(init.headers || {}) };
	if (init.body !== undefined && init.body !== null) {
		headers["Content-Type"] ??= "application/json";
	}
	return fetch(url, {
		...init,
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		headers,
	});
}

function looksKeyRequired(...responses) {
	for (const r of responses) {
		if (!r) continue;
		if (r.status === 401 || r.status === 403) return true;
		const hay = `${r.error ?? ""}`.toLowerCase();
		if (/api key|unauthorized|key required/.test(hay)) return true;
	}
	return false;
}

async function jsonRpc(url, method, params = []) {
	const t0 = performance.now();
	let res;
	try {
		res = await spacedFetch(url, {
			method: "POST",
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
		});
	} catch (e) {
		return {
			ok: false,
			latencyMs: Math.round(performance.now() - t0),
			status: 0,
			error: e instanceof Error ? e.message : String(e),
			rateLimitHeaders: null,
		};
	}
	const latencyMs = Math.round(performance.now() - t0);
	const text = await res.text();
	let body;
	try {
		body = JSON.parse(text);
	} catch {
		return {
			ok: false,
			latencyMs,
			status: res.status,
			error: "invalid JSON",
			rateLimitHeaders: pickRateLimit(res),
		};
	}
	const err = body.error ? JSON.stringify(body.error) : null;
	return {
		ok: res.ok && !body.error,
		latencyMs,
		status: res.status,
		result: body.result,
		error: err,
		rateLimitHeaders: pickRateLimit(res),
	};
}

function pickRateLimit(res) {
	const keys = [
		"retry-after",
		"x-ratelimit-limit",
		"x-ratelimit-remaining",
		"x-ratelimit-reset",
	];
	const out = {};
	for (const k of keys) {
		const v = res.headers.get(k);
		if (v) out[k] = v;
	}
	return Object.keys(out).length ? out : null;
}

async function testBatch(url) {
	let res;
	try {
		res = await spacedFetch(url, {
			method: "POST",
			body: JSON.stringify([
				{ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] },
				{ jsonrpc: "2.0", id: 2, method: "eth_blockNumber", params: [] },
			]),
		});
	} catch {
		return false;
	}
	if (!res.ok) return false;
	try {
		const body = await res.json();
		return (
			Array.isArray(body) && body.length === 2 && body.every((x) => x.result)
		);
	} catch {
		return false;
	}
}

async function verifyRpc(endpoint) {
	const chain = await jsonRpc(endpoint.url, "eth_chainId");
	const block = await jsonRpc(endpoint.url, "eth_blockNumber");
	const batchOk = await testBatch(endpoint.url);
	const chainOk = chain.ok && chain.result === "0x1";
	const keyRequired = looksKeyRequired(chain, block);
	const keylessGuess = chainOk && block.ok && !keyRequired;
	let status = "fail";
	if (chainOk && block.ok) status = "ok";
	else if (keyRequired) status = "key_required";

	return {
		id: endpoint.id,
		name: endpoint.name,
		url: endpoint.url,
		chainId: chain.result ?? null,
		chainOk,
		blockNumber: block.result ?? null,
		chainLatencyMs: chain.latencyMs,
		blockLatencyMs: block.latencyMs,
		httpStatus: { chain: chain.status, block: block.status },
		rpcError: chain.error || block.error,
		rateLimitHeaders: chain.rateLimitHeaders || block.rateLimitHeaders,
		batchOk,
		keylessGuess,
		status,
	};
}

const RELAY_PATH = "/relay/v1/data/bidtraces/proposer_payload_delivered";
const REQUIRED_FIELDS = ["slot", "block_number", "builder_pubkey", "value"];

async function fetchRelayDelivered(baseUrl, limit) {
	const url = `${baseUrl.replace(/\/$/, "")}${RELAY_PATH}?limit=${limit}`;
	const t0 = performance.now();
	let res;
	try {
		res = await spacedFetch(url, { method: "GET" });
	} catch (e) {
		return {
			ok: false,
			latencyMs: Math.round(performance.now() - t0),
			status: 0,
			count: 0,
			fieldsOk: false,
			error: e instanceof Error ? e.message : String(e),
		};
	}
	const latencyMs = Math.round(performance.now() - t0);
	const text = await res.text();
	let data;
	try {
		data = JSON.parse(text);
	} catch {
		return {
			ok: false,
			latencyMs,
			status: res.status,
			count: 0,
			fieldsOk: false,
			error: "invalid JSON",
		};
	}
	if (!Array.isArray(data)) {
		return {
			ok: false,
			latencyMs,
			status: res.status,
			count: 0,
			fieldsOk: false,
			error: "expected array",
		};
	}
	const sample = data[0];
	const fieldsOk =
		Boolean(sample) && REQUIRED_FIELDS.every((f) => Object.hasOwn(sample, f));
	return {
		ok: res.ok && fieldsOk,
		latencyMs,
		status: res.status,
		count: data.length,
		fieldsOk,
		sampleSlot: sample?.slot ?? null,
		error: res.ok
			? fieldsOk
				? null
				: "missing required fields"
			: text.slice(0, 200),
	};
}

async function probeRelayLimitMax(baseUrl) {
	for (const limit of [200, 100, 60]) {
		const r = await fetchRelayDelivered(baseUrl, limit);
		if (r.ok && r.count === limit) {
			return { limitMax: limit, probe: r };
		}
	}
	return { limitMax: null, probe: null };
}

async function verifyRelay(relay) {
	const limit5 = await fetchRelayDelivered(relay.base_url, 5);
	const { limitMax, probe } = await probeRelayLimitMax(relay.base_url);
	return {
		id: relay.id,
		name: relay.name,
		base_url: relay.base_url,
		limit5,
		limitMax,
		limitMaxProbe: probe,
		status: limit5.ok ? "ok" : "fail",
	};
}

function todayUtc() {
	return new Date().toISOString().slice(0, 10);
}

function mdReport(cfg, rpcResults, relayResults, meta) {
	const rpcById = new Map(rpcResults.map((r) => [r.id, r]));
	const lines = [
		`# Upstream verification — ${meta.date}`,
		"",
		`**Environment:** ${meta.environment}`,
		"",
		`**User-Agent:** \`${UA}\``,
		"",
		"**Spacing:** ≥1 s between outbound requests; fetch timeout 10 s.",
		"",
		`**Config timestamps:** \`verified_at\` / \`limit_max\` in \`config/upstreams.json\` were written by the verifier after this run (\`${meta.verifiedAt}\`).`,
		"",
		"## Schema extensions",
		"",
		"Entries extend the base JSON shape with:",
		"",
		"- **`enabled`** (optional boolean, default `true`): when `false`, the live verifier skips the row and the probe must not probe it.",
		"- **`polling_verdict`** (required string on each RPC and relay): human `OK` / `NO` / `UNCLEAR` verdict for automated polling at cron rates; must start with `UNCLEAR` when `tos_url` is not a standalone terms/usage page.",
		"",
		"## Summary",
		"",
		`| Kind | OK | Failed / flagged |`,
		`|------|-----|------------------|`,
		`| RPC (enabled, probed) | ${rpcResults.filter((r) => r.status === "ok").length} | ${rpcResults.filter((r) => r.status !== "ok").length} |`,
		`| Relays | ${relayResults.filter((r) => r.status === "ok").length} | ${relayResults.filter((r) => r.status !== "ok").length} |`,
		"",
		"## RPC endpoints",
		"",
		"| id | enabled | status | keyless (live) | chainId | batch | latency (chain/block ms) | rate-limit headers | ToS URL | polling @ 1 req/min | notes |",
		"|---|---|---|---|---|---|---|---|---|---|---|",
	];

	for (const ep of cfg.rpc) {
		const r = rpcById.get(ep.id);
		if (!isEnabled(ep)) {
			lines.push(
				`| ${ep.id} | false | skipped | — | — | — | — | — | ${ep.tos_url} | ${ep.polling_verdict ?? "—"} | ${ep.notes} |`,
			);
			continue;
		}
		if (!r) continue;
		const tos = ep.polling_verdict ?? "—";
		lines.push(
			`| ${r.id} | true | ${r.status} | ${r.keylessGuess} | ${r.chainId ?? "—"} | ${r.batchOk} | ${r.chainLatencyMs}/${r.blockLatencyMs} | ${r.rateLimitHeaders ? JSON.stringify(r.rateLimitHeaders) : "—"} | ${ep.tos_url} | ${tos} | ${ep.notes ?? ""} |`,
		);
	}

	lines.push("", "## Relays", "");
	lines.push(
		"| id | enabled | status | limit=5 OK | fields OK | max limit | latency ms | ToS URL | polling @ ~144/day | notes |",
		"|---|---|---|---|---|---|---|---|---|---|",
	);
	for (const rl of cfg.relays) {
		const r = relayResults.find((x) => x.id === rl.id);
		if (!isEnabled(rl)) {
			lines.push(
				`| ${rl.id} | false | skipped | — | — | ${rl.limit_max ?? "—"} | — | ${rl.tos_url} | ${rl.polling_verdict ?? "—"} | ${rl.notes ?? ""} |`,
			);
			continue;
		}
		if (!r) continue;
		lines.push(
			`| ${r.id} | true | ${r.status} | ${r.limit5.ok} | ${r.limit5.fieldsOk ?? "—"} | ${r.limitMax ?? "—"} | ${r.limit5.latencyMs} | ${rl?.tos_url ?? "—"} | ${rl?.polling_verdict ?? "—"} | ${rl?.notes ?? ""} |`,
		);
	}

	lines.push("", "## Builder label seed", "");
	lines.push(`- **Source:** ${cfg.builder_labels_source}`);
	lines.push(`- **As of:** ${cfg.builder_labels_as_of}`);
	lines.push(`- **Count:** ${cfg.builder_labels.length} pubkey→label entries`);
	lines.push("");
	return lines.join("\n");
}

function applyLiveToConfig(cfg, rpcResults, relayResults, verifiedAt) {
	for (const ep of cfg.rpc) {
		if (!isEnabled(ep)) {
			ep.verified_at = null;
			ep.keyless = null;
			continue;
		}
		const r = rpcResults.find((x) => x.id === ep.id);
		if (!r) continue;
		ep.keyless = r.keylessGuess;
		ep.verified_at = r.status === "ok" && r.keylessGuess ? verifiedAt : null;
	}
	for (const rl of cfg.relays) {
		if (!isEnabled(rl)) {
			rl.verified_at = null;
			continue;
		}
		const r = relayResults.find((x) => x.id === rl.id);
		if (!r) continue;
		rl.limit_max = r.limitMax;
		rl.verified_at = r.status === "ok" ? verifiedAt : null;
	}
	writeFileSync(CONFIG_PATH, `${JSON.stringify(cfg, null, 2)}\n`, "utf8");
}

async function runLive(cfg) {
	console.log("Live verification (this may take several minutes)…");
	const verifiedAt = new Date().toISOString();
	const rpcResults = [];
	for (const ep of cfg.rpc) {
		if (!isEnabled(ep)) {
			console.log(`  RPC ${ep.id} (disabled, skip)…`);
			continue;
		}
		console.log(`  RPC ${ep.id}…`);
		rpcResults.push(await verifyRpc(ep));
	}
	const relayResults = [];
	for (const rl of cfg.relays) {
		if (!isEnabled(rl)) {
			console.log(`  Relay ${rl.id} (disabled, skip)…`);
			continue;
		}
		console.log(`  Relay ${rl.id}…`);
		relayResults.push(await verifyRelay(rl));
	}
	applyLiveToConfig(cfg, rpcResults, relayResults, verifiedAt);
	const date = todayUtc();
	const dir = join(ROOT, "docs/verification");
	mkdirSync(dir, { recursive: true });
	const reportPath = join(dir, `upstreams-${date}.md`);
	const md = mdReport(cfg, rpcResults, relayResults, {
		date,
		verifiedAt,
		environment: probeEnvironmentLabel(),
	});
	writeFileSync(reportPath, md, "utf8");
	console.log(`Wrote ${reportPath}`);
	console.log(`Updated ${CONFIG_PATH} (verified_at, keyless, limit_max)`);
	return { rpcResults, relayResults, reportPath };
}

function mainSchema() {
	const cfg = loadConfig();
	const errors = validateSchema(cfg);
	if (errors.length) {
		console.error("Schema validation failed:");
		for (const e of errors) console.error(`  - ${e}`);
		process.exit(1);
	}
	const enabledRpc = cfg.rpc.filter(isEnabled).length;
	console.log(
		`Schema OK: ${enabledRpc} enabled RPC (${cfg.rpc.length} total), ${cfg.relays.length} relays, ${cfg.builder_labels.length} builder labels`,
	);
}

async function main() {
	if (schemaOnly) {
		mainSchema();
		return;
	}
	mainSchema();
	const cfg = loadConfig();
	await runLive(cfg);
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
