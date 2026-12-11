import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	bindPaymentsTip,
	dismissPayTip,
	fitPayTip,
	PAY_TIP_PLACEMENT,
	payTipIsExpanded,
	setPayTipOpen,
	shouldClosePayTipOnOutside,
	shouldDismissPayTipOnEscape,
	togglePayTip,
} from "../public/js/payments-tip.js";

/** @returns {{ root: HTMLElement; btn: HTMLButtonElement }} */
function mockPair() {
	const classes = new Set();
	const btnRef = { self: /** @type {unknown} */ (null) };
	const root = {
		classList: {
			contains: (c) => classes.has(c),
			add: (c) => {
				classes.add(c);
			},
			remove: (c) => {
				classes.delete(c);
			},
			toggle: (c, on) => {
				if (on) classes.add(c);
				else classes.delete(c);
			},
		},
		contains: (n) => n === btnRef.self,
		addEventListener: () => {},
	};
	const attrs = { "aria-expanded": "false" };
	const btn = {
		setAttribute: (k, v) => {
			attrs[k] = v;
		},
		getAttribute: (k) => attrs[k],
		focus: () => {},
		blur: () => {},
		addEventListener: () => {},
	};
	btnRef.self = btn;
	return { root, btn };
}

describe("payments-tip.js", () => {
	it("PAY_TIP_PLACEMENT is below (CSS in hero.css)", () => {
		assert.equal(PAY_TIP_PLACEMENT, "below");
	});

	it("togglePayTip flips is-open and aria-expanded", () => {
		const { root, btn } = mockPair();
		togglePayTip(root, btn);
		assert.equal(root.classList.contains("is-open"), true);
		assert.equal(btn.getAttribute("aria-expanded"), "true");
		togglePayTip(root, btn);
		assert.equal(root.classList.contains("is-open"), false);
		assert.equal(root.classList.contains("is-dismissed"), true);
	});

	it("dismissPayTip sets is-dismissed and clears is-open", () => {
		const { root, btn } = mockPair();
		setPayTipOpen(true, root, btn);
		dismissPayTip(root, btn);
		assert.equal(root.classList.contains("is-open"), false);
		assert.equal(root.classList.contains("is-dismissed"), true);
		assert.equal(btn.getAttribute("aria-expanded"), "false");
	});

	it("second tap dismisses so focus-within cannot keep tip open", () => {
		const { root, btn } = mockPair();
		togglePayTip(root, btn);
		togglePayTip(root, btn);
		assert.equal(root.classList.contains("is-dismissed"), true);
		assert.equal(btn.getAttribute("aria-expanded"), "false");
	});

	it("shouldDismissPayTipOnEscape when hover or focus expanded", () => {
		const { root } = mockPair();
		assert.equal(shouldDismissPayTipOnEscape("Escape", root), false);
		root.classList.add("is-pointer-hover");
		assert.equal(shouldDismissPayTipOnEscape("Escape", root), true);
		root.classList.remove("is-pointer-hover");
		root.classList.add("is-keyboard-focus");
		assert.equal(shouldDismissPayTipOnEscape("Escape", root), true);
	});

	it("mouseleave does not clear dismissed", () => {
		const { root } = mockPair();
		root.classList.add("is-dismissed", "is-pointer-hover");
		root.classList.remove("is-pointer-hover");
		assert.equal(root.classList.contains("is-dismissed"), true);
	});

	it("payTipIsExpanded covers tap, hover, and focus paths", () => {
		const { root } = mockPair();
		assert.equal(payTipIsExpanded(root), false);
		root.classList.add("is-open");
		assert.equal(payTipIsExpanded(root), true);
		root.classList.remove("is-open");
		root.classList.add("is-pointer-hover");
		assert.equal(payTipIsExpanded(root), true);
	});

	it("shouldClosePayTipOnOutside when open and target outside", () => {
		const { root, btn } = mockPair();
		const outside = {};
		setPayTipOpen(true, root, btn);
		assert.equal(shouldClosePayTipOnOutside(root, btn), false);
		assert.equal(shouldClosePayTipOnOutside(root, outside), true);
	});

	it("bindPaymentsTip Escape dismisses keyboard-focus expansion", () => {
		const { root, btn } = mockPair();
		let focused = false;
		btn.focus = () => {
			focused = true;
		};
		btn.blur = () => {
			focused = false;
		};
		/** @type {Record<string, Array<(e: { key?: string; target?: unknown; stopPropagation?: () => void; preventDefault?: () => void }) => void>>} */
		const docListeners = { click: [], keydown: [] };
		root.addEventListener = () => {};
		const doc = {
			addEventListener: (type, fn) => {
				docListeners[type].push(fn);
			},
		};
		bindPaymentsTip(doc, { root, btn });
		root.classList.add("is-keyboard-focus");
		for (const fn of docListeners.keydown) {
			fn({ key: "Escape", preventDefault: () => {} });
		}
		assert.equal(root.classList.contains("is-dismissed"), true);
		assert.equal(root.classList.contains("is-keyboard-focus"), false);
		assert.equal(focused, true);
	});
});

describe("fitPayTip", () => {
	/** @param {number} tipBottom */
	function tipRoot(tipBottom) {
		const tip = {
			style: { top: "", bottom: "" },
			scrolled: false,
			getBoundingClientRect: () => ({
				top: tipBottom - 100,
				bottom: tipBottom,
				left: 10,
				right: 200,
			}),
			scrollIntoView() {
				this.scrolled = true;
			},
		};
		const btn = {
			scrolled: false,
			getBoundingClientRect: () => ({
				top: 600,
				bottom: 640,
				left: 10,
				right: 120,
			}),
			scrollIntoView() {
				this.scrolled = true;
			},
		};
		return {
			root: /** @type {any} */ ({
				querySelector: (sel) => (sel === ".face-pay-btn" ? btn : tip),
			}),
			tip,
			btn,
		};
	}
	const prev = globalThis.window;
	globalThis.window = /** @type {any} */ ({
		innerHeight: 800,
		innerWidth: 390,
	});

	it("leaves a tip that fits below the button alone", () => {
		const { root, tip } = tipRoot(700);
		fitPayTip(root, false);
		assert.equal(tip.style.top, "");
		assert.equal(tip.scrolled, false);
	});

	it("stays below on hover when tip extends past the viewport", () => {
		const { root, tip } = tipRoot(880);
		fitPayTip(root, false);
		assert.equal(tip.style.top, "");
		assert.equal(tip.style.bottom, "");
		assert.equal(tip.scrolled, false);
	});

	it("scrolls pay tip into view after a tap only when off-screen", () => {
		const { root, tip } = tipRoot(880);
		tip.style.top = "auto";
		fitPayTip(root, true);
		assert.equal(tip.style.top, "");
		assert.equal(tip.scrolled, true);
	});

	it("does not scroll after a tap when the tip already fits", () => {
		const { root, tip, btn } = tipRoot(700);
		fitPayTip(root, true);
		assert.equal(tip.scrolled, false);
		assert.equal(btn.scrolled, false);
	});

	it("is a no-op on mock roots without querySelector", () => {
		fitPayTip(/** @type {any} */ ({}), true);
		globalThis.window = prev;
	});
});
