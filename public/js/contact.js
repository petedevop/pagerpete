// @ts-check
export const EMAIL = "pete@pagerpete.com";
export const MAILTO_SUBJECT = "Hello Pete";
export const MAILTO = `mailto:${EMAIL}?subject=${encodeURIComponent(MAILTO_SUBJECT)}`;
export const TELEGRAM_URL = "https://t.me/pagerpete";
export const CV_PATH = "/cv/Peter-Gilham-CV.pdf";
export const LINKEDIN = "https://www.linkedin.com/in/peter-gilham/";
export const GITHUB = "https://github.com/petedevop";

/** @param {string} url */
export function isValidTelegramUrl(url) {
	return url === TELEGRAM_URL;
}

/** @param {string} msg */
export function showToast(msg) {
	const el = document.createElement("div");
	el.className = "toast";
	el.setAttribute("role", "status");
	el.textContent = msg;
	document.body.appendChild(el);
	setTimeout(() => el.remove(), 1800);
}

/**
 * @param {HTMLButtonElement} btn
 * @param {boolean} [toast]
 */
async function copyEmail(btn, toast) {
	const live = btn.closest("[data-email-copy-group]")?.querySelector("[data-copy-live]");
	try {
		if (!navigator.clipboard?.writeText) return;
		await navigator.clipboard.writeText(EMAIL);
	} catch {
		return;
	}
	const prev = btn.textContent || "Copy";
	btn.textContent = "Copied";
	btn.disabled = true;
	if (live instanceof HTMLElement) live.textContent = `${EMAIL} copied`;
	if (toast) showToast("Copied");
	setTimeout(() => {
		btn.textContent = prev;
		btn.disabled = false;
		if (live instanceof HTMLElement) live.textContent = "";
	}, 2000);
}

/** @param {ParentNode} [root] */
export function bindContactChrome(root = document) {
	for (const a of root.querySelectorAll("[data-mailto]")) a.setAttribute("href", MAILTO);
	for (const a of root.querySelectorAll("[data-telegram], a[href='https://t.me/pagerpete']")) {
		a.setAttribute("href", TELEGRAM_URL);
		a.setAttribute("target", "_blank");
		a.setAttribute("rel", "noopener");
	}
	for (const btn of root.querySelectorAll("[data-copy-email]")) {
		if (!(btn instanceof HTMLButtonElement) || btn.dataset.copyBound) continue;
		btn.dataset.copyBound = "1";
		/** @type {ReturnType<typeof setTimeout> | 0} */
		let t = 0;
		let held = false;
		const clear = () => {
			clearTimeout(t);
			t = 0;
		};
		btn.addEventListener("pointerdown", (e) => {
			if (e.pointerType === "mouse" && e.button !== 0) return;
			held = false;
			clear();
			t = setTimeout(() => {
				t = 0;
				held = true;
				void copyEmail(btn, true);
			}, 480);
		});
		btn.addEventListener("pointerup", clear);
		btn.addEventListener("pointercancel", clear);
		btn.addEventListener("pointerleave", clear);
		btn.addEventListener("click", (e) => {
			if (held) {
				e.preventDefault();
				held = false;
			} else void copyEmail(btn, false);
		});
	}
}
