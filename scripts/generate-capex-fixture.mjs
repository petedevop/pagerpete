#!/usr/bin/env node
/**
 * Generate contract v1 fixture (p-capex-00-overview.md). Dev-only; output is committed.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const STATUSES = [
	"announced",
	"permitted",
	"construction",
	"operating",
	"paused",
	"cancelled",
];

const STATES = [
	"TX",
	"VA",
	"OH",
	"AZ",
	"NV",
	"OR",
	"GA",
	"PA",
	"WA",
	"IL",
	"NM",
	"NC",
];

/** @param {number} i */
function site(i) {
	const st = STATES[i % STATES.length];
	const status = STATUSES[i % STATUSES.length];
	const lat = Math.round((30.5 + (i % 10) * 1.85) * 100) / 100;
	const lon = Math.round((-115 - (i % 10) * 3.8) * 100) / 100;
	const mw = 200 + i * 45;
	const capex = Math.round((0.5 + i * 0.35) * 10) / 10;
	const troubled =
		i === 0 || i === 1 || status === "paused" || status === "cancelled";
	/** @type {import("../public/js/capex-render.js").CapexSiteFlag[]} */
	const flags =
		troubled && i === 0
			? [
					{
						date: "2026-09-24",
						kind: "force_majeure",
						text: "Fixture pause notice for sample campus.",
						url: "https://example.com/fixture/stargate",
						confidence: "press",
					},
				]
			: troubled
				? [
						{
							date: "2026-08-01",
							kind: "delay",
							text: "Sample schedule slip in fixture data.",
							confidence: "press",
						},
					]
				: [];
	return {
		id:
			i === 0
				? "us-tx-abilene-stargate"
				: `us-${st.toLowerCase()}-sample-${String(i).padStart(2, "0")}`,
		name:
			i === 0
				? "Sample Stargate Campus"
				: `Sample Campus ${String.fromCharCode(65 + (i % 26))}`,
		state: st,
		lat: Math.round(lat * 100) / 100,
		lon: Math.round(lon * 100) / 100,
		operator: `Sample Operator ${(i % 5) + 1}`,
		tenants: i === 0 ? ["OpenAI", "Oracle"] : [`Tenant ${i}`],
		tickers:
			i === 0
				? ["ORCL", "MSFT"]
				: [["MSFT", "GOOGL", "AMZN", "META", "ORCL"][i % 5]],
		status,
		mw_planned: mw,
		mw_operating:
			status === "operating"
				? Math.round(mw * 0.4)
				: status === "construction"
					? Math.round(mw * 0.1)
					: null,
		mw_basis: "facility",
		capex_usd_bn: capex,
		first_power: `202${6 + (i % 3)}-${String((i % 12) + 1).padStart(2, "0")}`,
		announced: `202${3 + (i % 3)}-${String((i % 12) + 1).padStart(2, "0")}`,
		power:
			i % 3 === 0
				? ["grid", "gas_onsite"]
				: i % 3 === 1
					? ["grid"]
					: ["grid", "nuclear_ppa"],
		water_stress: ["low", "low_medium", "medium_high", "high"][i % 4],
		financing: [
			["project_debt", "lease"],
			["balance_sheet"],
			["private_credit", "lease"],
			["unknown"],
		][i % 4],
		flags,
		sources: ["epoch", "https://example.com/fixture/site"],
		first_seen: "2026-12-16",
	};
}

const sites = Array.from({ length: 25 }, (_, i) => site(i));

const data = {
	fixture: true,
	schema: 1,
	generated_at: "2026-12-16T18:00:00Z",
	as_of: "2026-12-16",
	sources: [
		{
			id: "epoch",
			name: "Epoch AI Frontier Data Centers",
			url: "https://epoch.ai/data/data-centers",
			licence: "CC-BY 4.0",
			retrieved: "2026-12-16",
		},
	],
	sites,
	events: [
		{
			date: "2026-11-25",
			kind: "financing",
			state: null,
			tickers: [],
			text: "Fixture lender headline with no single site.",
			url: "https://example.com/fixture/financing",
			confidence: "press",
		},
		{
			date: "2026-10-10",
			kind: "moratorium",
			state: "GA",
			tickers: [],
			text: "Sample state approval pause in fixture.",
			confidence: "primary",
		},
		{
			date: "2026-09-01",
			kind: "other",
			state: "VA",
			tickers: ["ORCL"],
			text: "Fixture regional note for desks.",
			confidence: "social",
		},
	],
	changes: [
		{
			site: "us-tx-abilene-stargate",
			field: "status",
			from: "announced",
			to: "construction",
		},
		{
			site: "us-va-sample-01",
			field: "mw_planned",
			from: "400",
			to: "450",
		},
		{
			site: "us-oh-sample-02",
			field: "capex_usd_bn",
			from: "1.2",
			to: "1.4",
		},
		{
			site: "us-tx-abilene-stargate",
			field: "flags",
			from: null,
			to: "added",
		},
	],
	generators: Array.from({ length: 10 }, (_, i) => ({
		id: `eia-fixture-${i}`,
		name: `Fixture Gas Plant ${i}`,
		state: STATES[i % STATES.length],
		lat: 30 + i,
		lon: -100 - i,
		tech: i % 2 === 0 ? "gas_ct" : "gas_cc",
		mw: 80 + i * 40,
		status: i % 2 === 0 ? "construction" : "planned",
		online: `2027-${String((i % 12) + 1).padStart(2, "0")}`,
		near_site: sites[i % sites.length].id,
		owner: "Fixture Power Co",
		tickers: i % 3 === 0 ? ["VST"] : [],
	})),
	nuclear_deals: [
		{
			id: "crane-msft",
			name: "Fixture TMI restart sample",
			state: "PA",
			lat: 40.15,
			lon: -76.72,
			buyer: "Microsoft",
			tickers: ["MSFT", "CEG"],
			mw: 835,
			kind: "restart",
			target: "2027",
			url: "https://example.com/fixture/nuclear",
		},
		{
			id: "smr-amzn",
			name: "Fixture SMR PPA sample",
			state: "WA",
			lat: 47.6,
			lon: -122.3,
			buyer: "Amazon",
			tickers: ["AMZN"],
			mw: 320,
			kind: "smr",
			target: "2030",
			url: "https://example.com/fixture/smr",
		},
		{
			id: "ppa-meta",
			name: "Fixture nuclear PPA sample",
			state: "IL",
			lat: 41.88,
			lon: -87.63,
			buyer: "Meta",
			tickers: ["META"],
			mw: 200,
			kind: "ppa",
			target: "2028",
			url: "https://example.com/fixture/ppa",
		},
		{
			id: "restart-orcl",
			name: "Fixture campus-linked restart",
			state: "TX",
			lat: 32.45,
			lon: -99.73,
			buyer: "Oracle",
			tickers: ["ORCL"],
			mw: 400,
			kind: "restart",
			target: "2029",
			url: "https://example.com/fixture/orcl",
		},
	],
	ticker_power: [
		{
			ticker: "IREN",
			role: "miner_host",
			secured_mw: 5000,
			contracted_mw: 300,
			live_mw: 93,
			as_of: "2026-11-15",
			url: "https://example.com/fixture/iren",
			confidence: "primary",
		},
		{
			ticker: "APLD",
			role: "miner_host",
			secured_mw: 1200,
			contracted_mw: 400,
			live_mw: 150,
			as_of: "2026-11-01",
			url: "https://example.com/fixture/apld",
			confidence: "primary",
		},
		{
			ticker: "ORCL",
			role: "hyperscaler",
			secured_mw: 800,
			contracted_mw: 600,
			live_mw: 120,
			as_of: "2026-10-30",
			url: "https://example.com/fixture/orcl",
			confidence: "press",
		},
		{
			ticker: "CRWV",
			role: "neocloud",
			secured_mw: 900,
			contracted_mw: 200,
			live_mw: 45,
			as_of: "2026-11-20",
			url: "https://example.com/fixture/crwv",
			confidence: "press",
		},
		{
			ticker: "MSFT",
			role: "hyperscaler",
			secured_mw: 2500,
			contracted_mw: 1800,
			live_mw: 600,
			as_of: "2026-09-30",
			url: "https://example.com/fixture/msft",
			confidence: "primary",
		},
	],
	context: [
		{
			id: "hyperscaler-commitments",
			group: "money",
			label:
				"Future spending commitments disclosed by GOOGL, META, MSFT, AMZN, ORCL (fixture)",
			value: 3.3,
			unit: "$tn",
			date: "2026-11-03",
			url: "https://example.com/fixture/commitments",
			confidence: "press",
		},
		{
			id: "dc-construction-record",
			group: "money",
			label: "Private data-centre construction spend SAAR (fixture)",
			value: 48.2,
			unit: "$bn",
			date: "2025-11-01",
			url: "https://example.com/fixture/census",
			confidence: "primary",
		},
		{
			id: "equity-raises",
			group: "market",
			label: "Neocloud equity raises YTD (fixture)",
			value: 12,
			unit: "$bn",
			date: "2026-11-15",
			url: "https://example.com/fixture/equity",
			confidence: "press",
		},
		{
			id: "debt-spreads",
			group: "market",
			label: "Project debt spread vs IG (fixture bps)",
			value: 285,
			unit: "bps",
			date: "2026-11-01",
			url: "https://example.com/fixture/debt",
			confidence: "press",
		},
		{
			id: "ercot-queue",
			group: "grid",
			label: "ERCOT interconnection queue GW (fixture)",
			value: 180,
			unit: "GW",
			date: "2026-10-01",
			url: "https://example.com/fixture/ercot",
			confidence: "primary",
		},
		{
			id: "duplicate-filings",
			group: "grid",
			label: "Duplicate queue filings estimate (fixture)",
			value: 22,
			unit: "%",
			date: "2026-09-15",
			url: "https://example.com/fixture/dupes",
			confidence: "press",
		},
		{
			id: "turbine-backlog",
			group: "grid",
			label: "Gas turbine backlog years (fixture)",
			value: 3.5,
			unit: "yr",
			date: "2026-08-01",
			url: "https://example.com/fixture/turbines",
			confidence: "press",
		},
		{
			id: "aix-energy",
			group: "grid",
			label: "Mapped US AI campus GW on public filings (fixture)",
			value: 42,
			unit: "GW",
			date: "2026-11-01",
			url: "https://example.com/fixture/aix",
			confidence: "press",
		},
	],
	construction_spend: Array.from({ length: 24 }, (_, i) => {
		const m = i + 1;
		const month = `2025-${String(m).padStart(2, "0")}`;
		return {
			month,
			usd_bn: Math.round((38 + m * 0.45 + (i % 3) * 0.2) * 10) / 10,
		};
	}),
	capex: [
		{
			ticker: "MSFT",
			period_end: "2026-09-30",
			filed: "2026-10-29",
			usd_bn: 19.4,
		},
		{
			ticker: "ORCL",
			period_end: "2026-08-31",
			filed: "2026-09-12",
			usd_bn: 4.2,
		},
	],
};

const json = `${JSON.stringify(data, null, 2)}\n`;
for (const rel of [
	"test-web/fixtures/capex-map.fixture.json",
	"content/capex/capex-map.json",
]) {
	writeFileSync(path.join(ROOT, rel), json);
}
console.log("wrote contract fixture to test-web/fixtures and content/capex");
