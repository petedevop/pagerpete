// @ts-check
import { buildMailtoResult, composeHasMessage, contactLooksReachable } from "./compose.js?v=14222197a747";
import { scrollIntoViewRespectingMotion } from "./motion.js?v=439279e0bba4";
import { readStoredUtm } from "./utm-events.js?v=d375544a46ad";

/** @param {string} id */
const val = (id) => /** @type {HTMLInputElement | null} */ (document.getElementById(id))?.value ?? "";

function readCompose() {
	return {
		need: val("compose-need").slice(0, 1000),
		contact: val("compose-contact").slice(0, 200),
		tz: val("compose-tz"),
		website: val("compose-website"),
		// Set on /training-data/ (hidden input) so leads say where they came from.
		service: val("compose-service"),
	};
}

/**
 * @param {KeyboardEvent} ev
 * @returns {boolean}
 */
export function shouldRequestSubmitOnEnter(ev) {
	if (ev.key !== "Enter" || ev.shiftKey || ev.isComposing) return false;
	return true;
}

/**
 * @param {{ need?: string, service?: string, tz?: string, contact?: string }} fields
 * @returns {{ sent: boolean, field?: string, href?: string, liveMessage?: string, truncated?: boolean }}
 */
export function composeSubmitResult(fields) {
	if (!composeHasMessage(fields)) {
		return {
			sent: false,
			field: "compose-need",
			liveMessage: "Type what you need first.",
		};
	}
	if (!contactLooksReachable(fields.contact || "")) {
		return {
			sent: false,
			field: "compose-contact",
			liveMessage: "Add your email or @handle, or tap Email or Telegram below.",
		};
	}
	const { url, truncated } = buildMailtoResult(fields);
	return { sent: true, href: url, truncated };
}

/**
 * POST the lead; resolves true when the pager accepted it.
 * @param {ReturnType<typeof readCompose>} fields
 */
/**
 * @param {ReturnType<typeof readCompose>} fields
 * @returns {Promise<"ok" | "busy" | "fail">}
 */
async function postLead(fields) {
	try {
		const res = await fetch("/api/lead", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ...fields, ref: document.referrer, ...readStoredUtm() }),
		});
		if (res.status === 429) return "busy";
		return res.ok ? "ok" : "fail";
	} catch {
		return "fail";
	}
}

/** True when a same-page link should open the composer (Message / Hire Pete / speak-to-me). */
export function isComposerHash(hash) {
	return hash === "#page" || hash === "#compose-need";
}

/**
 * Scroll the need field into view and focus it (no hash change).
 * @param {{ scroll?: boolean }} [opts]
 */
export function focusComposeNeed(opts = {}) {
	const need = document.getElementById("compose-need");
	if (!(need instanceof HTMLTextAreaElement)) return;
	if (opts.scroll !== false) scrollIntoViewRespectingMotion(need);
	need.focus({ preventScroll: true });
}

export function openComposer() {
	if (location.hash !== "#page") location.hash = "page";
	focusComposeNeed();
}

/** @param {string | null | undefined} href */
export function composerHrefIsLocal(href) {
	if (!href) return false;
	if (isComposerHash(href) || href === "/#page" || href === "/#compose-need") return true;
	try {
		if (typeof location === "undefined" || !location?.href) return false;
		const u = new URL(href, location.href);
		return u.origin === location.origin && (u.pathname === "/" || u.pathname === "") && isComposerHash(u.hash);
	} catch {
		return false;
	}
}

/** @param {HTMLElement | null} live */
function setComposeLiveMessage(live, message, visible) {
	if (!(live instanceof HTMLElement)) return;
	live.textContent = message;
	live.classList.toggle("compose-live-visible", visible);
}

export function bindComposer() {
	const tz = document.getElementById("compose-tz");
	if (tz instanceof HTMLInputElement) {
		tz.value = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
	}

	const composerLinkSel = "a.step-message-link, a[href='#compose-need'], a[href='#page'], a[href='/#page']";
	for (const link of document.querySelectorAll(composerLinkSel)) {
		link.addEventListener("click", (ev) => {
			if (!(ev instanceof MouseEvent)) return;
			if (ev.defaultPrevented) return;
			if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
			const href = link.getAttribute("href");
			if (!composerHrefIsLocal(href)) return;
			ev.preventDefault();
			openComposer();
		});
	}

	const syncComposerHash = () => {
		if (isComposerHash(location.hash)) focusComposeNeed();
	};
	addEventListener("hashchange", syncComposerHash);
	if (isComposerHash(location.hash)) {
		// After layout so scroll-margin / sticky header settle.
		queueMicrotask(syncComposerHash);
	}

	const form = document.getElementById("compose-form");
	const needEl = document.getElementById("compose-need");
	const live = document.getElementById("compose-live");
	const sent = document.getElementById("compose-sent");

	const hideSent = () => {
		sent?.setAttribute("hidden", "");
	};

	if (needEl instanceof HTMLTextAreaElement) {
		needEl.addEventListener("input", () => {
			hideSent();
			setComposeLiveMessage(live, "", false);
		});
	}

	const sendBtn = document.getElementById("compose-send");
	const sendLabel = sendBtn?.textContent?.trim() || "Send";
	let busy = false;

	form?.addEventListener("submit", async (e) => {
		e.preventDefault();
		if (busy) return;
		hideSent();
		const fields = readCompose();
		const result = composeSubmitResult(fields);
		if (!result.sent) {
			document.getElementById(result.field || "compose-need")?.focus({ preventScroll: true });
			setComposeLiveMessage(live, result.liveMessage || "Type what you need first.", true);
			return;
		}
		setComposeLiveMessage(live, "", false);
		busy = true;
		form.setAttribute("aria-busy", "true");
		if (sendBtn) sendBtn.textContent = "Sending…";
		const outcome = await postLead(fields);
		busy = false;
		form.removeAttribute("aria-busy");
		if (sendBtn) sendBtn.textContent = sendLabel;
		if (outcome === "ok") {
			if (needEl instanceof HTMLTextAreaElement) needEl.value = "";
			if (sent) sent.textContent = "Paged. You'll hear back from me, not a bot, the same day.";
			sent?.removeAttribute("hidden");
			return;
		}
		if (outcome === "busy") {
			const msg = "Too many messages from your connection. Email pete@pagerpete.com or message me on Telegram.";
			setComposeLiveMessage(live, msg, true);
			if (sent) sent.textContent = msg;
			sent?.removeAttribute("hidden");
			return;
		}
		// Pager unreachable: fall back to the visitor's mail app.
		setComposeLiveMessage(live, result.truncated ? "Couldn't send — try Email or Telegram below (opening mail, shortened)." : "Couldn't send — try Email or Telegram below.", true);
		if (result.href) window.location.href = result.href;
		if (sent) sent.textContent = "Couldn't send — try Email or Telegram below.";
		sent?.removeAttribute("hidden");
	});

	if (needEl instanceof HTMLTextAreaElement) {
		needEl.addEventListener("keydown", (ev) => {
			if (!shouldRequestSubmitOnEnter(ev)) return;
			ev.preventDefault();
			if (form instanceof HTMLFormElement) form.requestSubmit();
		});
	}
}
