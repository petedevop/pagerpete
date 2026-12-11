#!/usr/bin/env node
/**
 * Site copy, weight, accessibility and secret-adjacent token checks.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkA11y } from "./checks/check-a11y.mjs";
import { checkAssetStamps } from "./checks/check-asset-stamps.mjs";
import { checkAssetVersions } from "./checks/check-asset-versions.mjs";
import {
	checkNoMessagingLinks,
	checkPhoneNumbers,
} from "./checks/check-banned.mjs";
import { checkCssPolicy } from "./checks/check-css.mjs";
import { checkDesignAssets } from "./checks/check-design.mjs";
import { checkDevTemplate } from "./checks/check-dev-template.mjs";
import { checkFaqLayout } from "./checks/check-faq-layout.mjs";
import { checkFixturesAgainstConfig } from "./checks/check-fixtures.mjs";
import {
	checkCoreAssetPaths,
	checkHtmlAssetRefs,
} from "./checks/check-html-assets.mjs";
import {
	checkKeyframePolicy,
	extractKeyframeBlocks,
	keyframeBodyViolations,
} from "./checks/check-keyframe-policy.mjs";
import { checkLinks } from "./checks/check-links.mjs";
import { checkScripts } from "./checks/check-scripts.mjs";
import {
	checkPageSeo,
	checkSeoAssets,
	checkSitemapResolvable,
} from "./checks/check-seo.mjs";
import { checkServiceCards } from "./checks/check-service-cards.mjs";
import {
	checkGitHubPolicy,
	checkLinkedInPolicy,
	checkTelegramPolicy,
} from "./checks/check-social.mjs";
import { checkStrict } from "./checks/check-strict.mjs";
import { checkWebTypecheck } from "./checks/check-web-typecheck.mjs";
import { checkWeight } from "./checks/check-weight.mjs";
import { createCheckContext } from "./checks/common.mjs";

export { extractKeyframeBlocks, keyframeBodyViolations };

/** @param {ReturnType<typeof createCheckContext>} ctx */
async function runAllChecks(ctx) {
	await checkWeight(ctx);
	await checkAssetVersions(ctx);
	await checkAssetStamps(ctx);
	await checkLinks(ctx);
	await checkHtmlAssetRefs(ctx);
	await checkCoreAssetPaths(ctx);
	await checkScripts(ctx);
	await checkA11y(ctx);
	await checkPhoneNumbers(ctx);
	await checkNoMessagingLinks(ctx);
	await checkTelegramPolicy(ctx);
	await checkLinkedInPolicy(ctx);
	await checkGitHubPolicy(ctx);
	await checkFixturesAgainstConfig(ctx);
	await checkDesignAssets(ctx);
	await checkCssPolicy(ctx);
	await checkFaqLayout(ctx);
	await checkServiceCards(ctx);
	await checkKeyframePolicy(ctx);
	await checkDevTemplate(ctx);
	await checkSeoAssets(ctx);
	await checkSitemapResolvable(ctx);
	await checkPageSeo(ctx);
	await checkWebTypecheck(ctx);
	await checkStrict(ctx);
}

async function main() {
	const ctx = createCheckContext({ strict: process.argv.includes("--strict") });
	await runAllChecks(ctx);
	if (ctx.failed) process.exit(1);
	console.log("check-site: all passed");
}

if (
	process.argv[1] &&
	fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
	main();
}
