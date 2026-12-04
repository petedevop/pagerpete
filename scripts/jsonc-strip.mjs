/**
 * String-aware JSONC comment stripper (does not treat "/*" inside strings as comments).
 */

/** @param {string} text */
export function stripJsoncComments(text) {
	let out = "";
	let i = 0;
	const len = text.length;
	while (i < len) {
		const ch = text[i];
		const next = text[i + 1];

		if (ch === '"') {
			out += ch;
			i += 1;
			while (i < len) {
				const c = text[i];
				out += c;
				if (c === "\\" && i + 1 < len) {
					out += text[i + 1];
					i += 2;
					continue;
				}
				if (c === '"') {
					i += 1;
					break;
				}
				i += 1;
			}
			continue;
		}

		if (ch === "'") {
			out += ch;
			i += 1;
			while (i < len) {
				const c = text[i];
				out += c;
				if (c === "\\" && i + 1 < len) {
					out += text[i + 1];
					i += 2;
					continue;
				}
				if (c === "'") {
					i += 1;
					break;
				}
				i += 1;
			}
			continue;
		}

		if (ch === "/" && next === "/") {
			i += 2;
			while (i < len && text[i] !== "\n") i += 1;
			continue;
		}

		if (ch === "/" && next === "*") {
			i += 2;
			while (i + 1 < len && !(text[i] === "*" && text[i + 1] === "/")) {
				i += 1;
			}
			i += 2;
			continue;
		}

		out += ch;
		i += 1;
	}
	return out;
}

/** @param {string} text */
export function parseJsonc(text) {
	return JSON.parse(stripJsoncComments(text));
}
