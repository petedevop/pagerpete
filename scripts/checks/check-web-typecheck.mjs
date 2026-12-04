import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT } from "./common.mjs";

const TYPECHECK_SCRIPT = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
	"typecheck-web.mjs",
);

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkWebTypecheck(ctx) {
	try {
		execFileSync(process.execPath, [TYPECHECK_SCRIPT], {
			cwd: ROOT,
			stdio: "pipe",
			encoding: "utf8",
		});
		ctx.ok("public/js typecheck");
	} catch (e) {
		const err =
			/** @type {Error & { stdout?: string; stderr?: string; status?: number }} */ (
				e
			);
		if (err.stdout) process.stdout.write(err.stdout);
		if (err.stderr) process.stderr.write(err.stderr);
		ctx.fail("typecheck-web failed");
	}
}
