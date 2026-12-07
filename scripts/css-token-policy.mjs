/** CSS hex allowlist outside tokens.css first :root (kept empty: use tokens). */
const HEX_COLOR = /#([0-9a-fA-F]{3,8})\b/g;

/** Selectors allowed to use raw hex outside :root (none). */
export const HEX_ALLOWLIST = [];

/**
 * @param {string} css
 * @param {string} fileRel e.g. css/site.css
 */
export function cssHexTokenViolations(css, fileRel) {
	if (fileRel === "css/tokens.css") return null;
	const rootEnd = css.indexOf(":root");
	let rootOutside = css;
	if (rootEnd !== -1) {
		const rootOpen = css.indexOf("{", rootEnd);
		if (rootOpen === -1) return `${fileRel}: malformed :root`;
		let depth = 1;
		let i = rootOpen + 1;
		for (; i < css.length && depth > 0; i++) {
			if (css[i] === "{") depth++;
			else if (css[i] === "}") depth--;
		}
		rootOutside = css.slice(i);
	}
	const violations = [];
	let block = "";
	let blockSel = "";
	for (const line of rootOutside.split("\n")) {
		const trimmed = line.trim();
		if (trimmed.endsWith("{") && !trimmed.startsWith("@")) {
			blockSel = trimmed.slice(0, -1).trim();
			block = line;
			continue;
		}
		block += `\n${line}`;
		if (trimmed === "}") {
			HEX_COLOR.lastIndex = 0;
			let m;
			while ((m = HEX_COLOR.exec(block))) {
				const allowed = HEX_ALLOWLIST.some(
					(a) => a.file === fileRel && blockSel.includes(a.selector),
				);
				if (!allowed) {
					violations.push(`${fileRel} ${blockSel || "?"} uses raw ${m[0]}`);
				}
			}
			block = "";
			blockSel = "";
		}
	}
	return violations.length ? violations.join("; ") : null;
}

export const REQUIRED_TOKENS = [
	"--n-0",
	"--n-1000",
	"--accent-dark",
	"--accent-light",
	"--bg",
	"--surface",
	"--text",
	"--text-muted",
	"--hairline",
	"--accent",
	"--status-ok",
	"--status-warn",
	"--status-crit",
	"--focus-ring",
	"--font-display",
	"--font-body",
	"--font-meta",
	"--text-xxl",
	"--text-body",
	"--text-meta",
	"--leading-body",
	"--tracking-display",
	"--tracking-meta",
	"--weight",
	"--space-0_5",
	"--space-1",
	"--space-9",
	"--tap-min",
	"--safe-top",
	"--danger",
	"--grid-columns",
	"--grid-gutter",
	"--grid-margin",
	"--grid-max",
	"--header-height",
	"--radius-s",
	"--radius-m",
	"--blur-header",
	"--blur-hero",
	"--ease-emphasis",
	"--dur-fast",
	"--dur-base",
	"--dur-slow",
	"--hero-drift",
];

export function lightThemeRawHexViolation(tokensCss) {
	const lightBlock = tokensCss.match(
		/@media\s*\(\s*prefers-color-scheme:\s*light\s*\)\s*\{[\s\S]*\}/,
	);
	if (lightBlock && /#([0-9a-fA-F]{3,8})\b/.test(lightBlock[0])) {
		return "tokens.css light theme must remap with var(), not raw hex";
	}
	return null;
}

/** @param {string} tokensCss */
export function tokensCssPolicyViolations(tokensCss) {
	const missing = REQUIRED_TOKENS.filter((t) => !tokensCss.includes(`${t}:`));
	if (missing.length) {
		return `tokens.css missing required custom properties: ${missing.join(", ")}`;
	}
	return lightThemeRawHexViolation(tokensCss);
}
