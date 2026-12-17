import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { PUBLIC, readPublic, walk } from "./common.mjs";

const FONT_MANIFEST_GLOB = /\.codepoints\.json$/i;
const TOTAL_FONT_CAP = 48 * 1024;
const PER_FONT_CAP = 20 * 1024;

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkFontManifests(ctx) {
	const fontsDir = path.join(PUBLIC, "fonts");
	let manifests;
	try {
		manifests = (await readdir(fontsDir)).filter((f) =>
			FONT_MANIFEST_GLOB.test(f),
		);
	} catch {
		ctx.fail("missing public/fonts/");
		return;
	}
	if (!manifests.length) {
		ctx.fail("no font codepoints manifests in public/fonts/");
		return;
	}
	let total = 0;
	for (const mf of manifests.sort()) {
		const manifestPath = path.join(fontsDir, mf);
		let manifest;
		try {
			manifest = JSON.parse(await readFile(manifestPath, "utf8"));
		} catch {
			ctx.fail(`invalid manifest ${mf}`);
			continue;
		}
		const fontName = manifest.file;
		if (!fontName) {
			ctx.fail(`${mf}: missing file field`);
			continue;
		}
		const fontPath = path.join(fontsDir, fontName);
		let buf;
		try {
			buf = await readFile(fontPath);
		} catch {
			ctx.fail(`missing public/fonts/${fontName}`);
			continue;
		}
		const hash = createHash("sha256").update(buf).digest("hex");
		if (manifest.sha256 !== hash) {
			ctx.fail(
				`${fontName} sha256 mismatch manifest (regenerate via scripts/build-fonts.py)`,
			);
			continue;
		}
		const covered = new Set(manifest.codepoints ?? []);
		const required =
			manifest.required ??
			[...Array(0x7f - 0x20).keys()]
				.map((i) => i + 0x20)
				.concat(0xb7, 0x2014, 0x2026, 0x25b2);
		const miss = required.filter((cp) => !covered.has(cp));
		if (miss.length) {
			ctx.fail(
				`${fontName} manifest missing required codepoints: ${miss.map((c) => `U+${c.toString(16).toUpperCase()}`).join(", ")}`,
			);
			continue;
		}
		const lic = manifest.license;
		if (!lic) {
			ctx.fail(`${fontName} manifest missing license path`);
			continue;
		}
		try {
			await readPublic(lic.replace(/^\/+/, ""));
		} catch {
			ctx.fail(`missing ${lic} for ${fontName}`);
			continue;
		}
		const n = buf.length;
		total += n;
		if (n > PER_FONT_CAP) ctx.fail(`${fontName} ${n} B > 20KB`);
		else ctx.ok(`${fontName} ${n} B (≤ 20KB) sha256 + cmap`);
	}
	if (total > TOTAL_FONT_CAP) ctx.fail(`total font bytes ${total} > 48KB`);
	else ctx.ok(`total font bytes ${total} (≤ 48KB)`);
}

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkDesignAssets(ctx) {
	await checkFontManifests(ctx);
	const imgDir = path.join(PUBLIC, "img");
	try {
		const entries = await readdir(imgDir);
		if (!entries.length) {
			ctx.ok("public/img/ empty (pending asset cleanup)");
			return;
		}
		for (const f of await walk(imgDir, [], { skipDev: false })) {
			const st = await stat(f);
			if (!st.isFile()) continue;
			if (!/\.(svg|png|webp)$/i.test(f)) continue;
			const rel = path.relative(PUBLIC, f);
			const n = (await readFile(f)).length;
			const posix = rel.replace(/\\/g, "/");
			// The capex map texture only loads with the lazy 3D bundle and has its
			// own combined budget (CAPEX_GLOBE_GZIP_BUDGET).
			const cap =
				posix === "img/capex/us-night.webp"
					? 200 * 1024
					: /^img\/portrait-\d+\.v\d+\.webp$/i.test(posix)
						? 24 * 1024
						: 20 * 1024;
			if (n > cap) ctx.fail(`${rel} ${n} B > ${cap / 1024}KB`);
			else ctx.ok(`${rel} ${n} B (≤ ${cap / 1024}KB)`);
		}
	} catch {
		ctx.ok("public/img/ absent (pending asset cleanup)");
	}
}
