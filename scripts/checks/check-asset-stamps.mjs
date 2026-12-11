import { verifyStamps } from "../stamp-assets.mjs";

/** @param {ReturnType<import("./common.mjs").createCheckContext>} ctx */
export async function checkAssetStamps(ctx) {
	const errors = await verifyStamps();
	if (errors.length) {
		for (const e of errors) ctx.fail(e);
		return;
	}
	ctx.ok("content-hash asset stamps fresh");
}
