#!/usr/bin/env node
/**
 * Typecheck public/js with @ts-check (imports normalized without ?v=).
 */
import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripVersionQueries } from "./stamp-assets.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_JS = path.join(ROOT, "public/js");
const OUT_DIR = path.join(ROOT, ".typecheck-web");
const TSC = path.join(ROOT, "node_modules/typescript/lib/tsc.js");

async function mirrorJs() {
	await rm(OUT_DIR, { recursive: true, force: true });
	await mkdir(OUT_DIR, { recursive: true });
	for (const name of await readdir(PUBLIC_JS)) {
		if (!name.endsWith(".js")) continue;
		const raw = await readFile(path.join(PUBLIC_JS, name), "utf8");
		const stripped = stripVersionQueries(raw);
		await writeFile(path.join(OUT_DIR, name), stripped, "utf8");
	}
}

async function writeConfig() {
	const cfg = {
		compilerOptions: {
			target: "ES2022",
			module: "ESNext",
			moduleResolution: "Bundler",
			lib: ["ES2022", "DOM", "DOM.Iterable"],
			strict: false,
			noImplicitAny: false,
			noEmit: true,
			allowJs: true,
			checkJs: true,
			skipLibCheck: true,
			isolatedModules: true,
		},
		include: ["./*.js"],
	};
	await writeFile(
		path.join(OUT_DIR, "tsconfig.json"),
		`${JSON.stringify(cfg, null, 2)}\n`,
		"utf8",
	);
}

export async function runTypecheckWeb() {
	await mirrorJs();
	await writeConfig();
	execFileSync(
		process.execPath,
		[TSC, "--project", OUT_DIR, "--pretty", "false"],
		{
			cwd: ROOT,
			stdio: "pipe",
			encoding: "utf8",
		},
	);
}

async function main() {
	try {
		await runTypecheckWeb();
		console.log("typecheck-web: ok");
	} catch (e) {
		const err = /** @type {Error & { stdout?: string; stderr?: string }} */ (e);
		if (err.stdout) process.stdout.write(err.stdout);
		if (err.stderr) process.stderr.write(err.stderr);
		process.exit(typeof err.status === "number" ? err.status : 1);
	}
}

if (
	process.argv[1] &&
	fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
	main();
}
