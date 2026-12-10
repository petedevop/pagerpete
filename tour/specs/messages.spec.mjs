// @ts-check
/**
 * Messages: the home "Page Pete" form end to end. Real posts go to the local
 * Worker and are checked in local D1 (then removed); failure modes are
 * simulated with page.route. Never runs against production (@local).
 */

import {
	DEV_VARS_PRESENT,
	ensureLeadHeadroom,
	leadsWith,
	removeLeads,
} from "../lib/d1.mjs";
import { expect, test } from "../lib/fixtures.mjs";
import { jumpTo } from "../lib/site.mjs";

const SENT = "Paged. You'll hear back from me, not a bot, the same day.";
const FAILED = "Couldn't send — try Email or Telegram below.";
const RATE_LIMITED =
	"Too many messages from your connection. Email pete@pagerpete.com or message me on Telegram.";

/** @param {string} tag */
const nonce = (tag) =>
	`tour-${tag}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** @param {import('@playwright/test').Page} page */
async function openForm(page, route = "/") {
	await page.goto(route);
	await jumpTo(page, "#compose-form");
}

/** @param {import('@playwright/test').Page} page @param {string} need @param {string} contact */
async function fill(page, need, contact) {
	await page.locator("#compose-need").fill(need);
	await page.locator("#compose-contact").fill(contact);
}

/** Count POSTs to /api/lead. @param {import('@playwright/test').Page} page */
function countPosts(page) {
	const seen = { n: 0 };
	page.on("request", (r) => {
		if (r.method() === "POST" && new URL(r.url()).pathname === "/api/lead")
			seen.n++;
	});
	return seen;
}

test.describe("@local message form → local D1", () => {
	test.describe.configure({ mode: "serial" });
	test.skip(
		DEV_VARS_PRESENT,
		".dev.vars exists: it may hold real Telegram secrets, so real posts are skipped",
	);
	test.skip(
		({ browserName, isMobile }) =>
			!(
				(browserName === "chromium" && !isMobile) ||
				(browserName === "webkit" && isMobile)
			),
		"D1 writes on two projects only (daily lead cap)",
	);
	// Each test removes only its own rows (projects run in parallel on one local D1).
	/** @type {string[]} */
	const mine = [];
	test.beforeAll(() => {
		// Shared local D1: chaos/attack leftovers can sit at the daily cap.
		ensureLeadHeadroom(10);
	});
	test.afterAll(() => {
		for (const tag of mine) removeLeads(tag);
	});

	for (const [kind, contact] of [
		["email", "tour.visitor@example.com"],
		["telegram-handle", "@tour_visitor"],
		["telegram-link", "https://t.me/tour_visitor"],
		["phone", "+52 55 1234 5678"],
	]) {
		test(`sends with a ${kind} contact and stores it @gate`, async ({
			page,
		}) => {
			const tag = nonce(kind);
			mine.push(tag);
			await openForm(page);
			await fill(page, `Hello from the tour ${tag}`, contact);
			const posted = page.waitForResponse(
				(r) => r.url().endsWith("/api/lead") && r.request().method() === "POST",
			);
			await page.locator("#compose-send").click();
			expect((await posted).status()).toBe(201);
			await expect(page.locator("#compose-sent")).toHaveText(SENT);
			await expect(page.locator("#compose-sent")).toBeVisible();
			await expect(page.locator("#compose-need")).toHaveValue("");
			const rows = leadsWith(tag);
			expect(rows).toHaveLength(1);
			expect(rows[0].contact).toBe(contact);
			expect(String(rows[0].tz).length).toBeGreaterThan(0);
		});
	}

	test("sends from /training-data/ tagged as AI training data @gate", async ({
		page,
	}) => {
		const tag = nonce("training");
		mine.push(tag);
		await openForm(page, "/training-data/");
		await fill(
			page,
			`Need 10B legal tokens ${tag}`,
			"tour.visitor@example.com",
		);
		const posted = page.waitForResponse(
			(r) => r.url().endsWith("/api/lead") && r.request().method() === "POST",
		);
		await page.locator("#compose-send").click();
		expect((await posted).status()).toBe(201);
		await expect(page.locator("#compose-sent")).toHaveText(SENT);
		const rows = leadsWith(tag);
		expect(rows).toHaveLength(1);
		expect(String(rows[0].need)).toMatch(/^\[AI training data\] /);
	});

	test("filled honeypot looks sent but stores nothing", async ({ page }) => {
		const tag = nonce("honeypot");
		mine.push(tag);
		await openForm(page);
		await fill(page, `Bot text ${tag}`, "bot@example.com");
		await page.locator("#compose-website").evaluate((el) => {
			/** @type {HTMLInputElement} */ (el).value = "http://spam.example";
		});
		await page.locator("#compose-send").click();
		await expect(page.locator("#compose-sent")).toHaveText(SENT);
		expect(leadsWith(tag)).toHaveLength(0);
	});
});

test("/training-data/: empty message is refused in place, nothing is posted @gate", async ({
	page,
}) => {
	await openForm(page, "/training-data/");
	const posts = countPosts(page);
	await page.locator("#compose-contact").fill("tour.visitor@example.com");
	await page.locator("#compose-send").click();
	await expect(page.locator("#compose-live")).toHaveText(
		"Type what you need first.",
	);
	await expect(page.locator("#compose-need")).toBeFocused();
	expect(posts.n).toBe(0);
});

test.describe("message form validation and failure modes", () => {
	test.beforeEach(async ({ page }) => openForm(page));

	test("empty message is refused in place, nothing is posted @gate", async ({
		page,
	}) => {
		const posts = countPosts(page);
		await page.locator("#compose-contact").fill("tour.visitor@example.com");
		await page.locator("#compose-send").click();
		await expect(page.locator("#compose-live")).toHaveText(
			"Type what you need first.",
		);
		await expect(page.locator("#compose-need")).toBeFocused();
		expect(posts.n).toBe(0);
	});

	for (const bad of ["bob", "bob@", "@ab", "12345", "t.me/x"]) {
		test(`unreachable contact "${bad}" is refused, nothing is posted`, async ({
			page,
		}) => {
			const posts = countPosts(page);
			await fill(page, "Need help with nodes", bad);
			await page.locator("#compose-send").click();
			await expect(page.locator("#compose-live")).toContainText(
				"Add your email or @handle",
			);
			await expect(page.locator("#compose-contact")).toBeFocused();
			expect(posts.n).toBe(0);
		});
	}

	test("typing again clears the warning", async ({ page }) => {
		await page.locator("#compose-send").click();
		await expect(page.locator("#compose-live")).toBeVisible();
		await page.locator("#compose-need").pressSequentially("x");
		await expect(page.locator("#compose-live")).toHaveText("");
	});

	for (const [label, how] of [
		["daily cap reached (429)", "429"],
		["server error (500)", "500"],
		["network down", "abort"],
	]) {
		test(`${label}: says so, keeps the text, falls back to email`, async ({
			page,
			hygiene,
			browserName,
		}) => {
			hygiene.allow({
				status: /\/api\/lead/,
				failed: /\/api\/lead/,
				console: /mailto|Failed to launch/i,
			});
			await page.route("**/api/lead", (route) =>
				how === "abort"
					? route.abort("failed")
					: route.fulfill({
							status: Number(how),
							contentType: "application/json",
							body: '{"error":"busy"}',
						}),
			);
			/** @type {string[]} */
			const mailtos = [];
			page.on("request", (r) => {
				if (r.url().startsWith("mailto:")) mailtos.push(r.url());
			});
			await fill(page, "Kept text after failure", "tour.visitor@example.com");
			await page.locator("#compose-send").click();
			if (how === "429") {
				expect(mailtos).toHaveLength(0);
				await expect(page.locator("#compose-live")).toContainText(
					"Too many messages",
				);
				await expect(page.locator("#compose-sent")).toHaveText(RATE_LIMITED);
			} else {
				// WebKit doesn't report mailto: navigations as requests; Chromium does.
				if (browserName === "chromium") {
					await expect
						.poll(() => mailtos.length, "falls back to the visitor's mail app")
						.toBe(1);
					expect(mailtos[0]).toMatch(/^mailto:pete@pagerpete\.com\?/);
					expect(decodeURIComponent(mailtos[0])).toContain(
						"Kept text after failure",
					);
				}
				await expect(page.locator("#compose-live")).toContainText(
					"Couldn't send",
				);
				await expect(page.locator("#compose-sent")).toHaveText(FAILED);
			}
			await expect(page.locator("#compose-need")).toHaveValue(
				"Kept text after failure",
			);
			await expect(page.locator("#compose-send")).toHaveText("Send");
		});
	}

	test("double-click while sending posts once and shows Sending…", async ({
		page,
	}) => {
		const posts = countPosts(page);
		/** @type {() => void} */
		let release = () => {};
		const held = new Promise((r) => {
			release = () => r(undefined);
		});
		await page.route("**/api/lead", async (route) => {
			await held;
			await route.fulfill({
				status: 201,
				contentType: "application/json",
				body: '{"ok":true}',
			});
		});
		await fill(page, "Only once please", "tour.visitor@example.com");
		await page.locator("#compose-send").dblclick();
		await expect(page.locator("#compose-send")).toHaveText("Sending…");
		await expect(page.locator("#compose-form")).toHaveAttribute(
			"aria-busy",
			"true",
		);
		await page.locator("#compose-send").click();
		release();
		await expect(page.locator("#compose-sent")).toHaveText(SENT);
		await expect(page.locator("#compose-form")).not.toHaveAttribute(
			"aria-busy",
			"true",
		);
		expect(posts.n).toBe(1);
	});

	test("Enter sends; Shift+Enter adds a line", async ({ page, isMobile }) => {
		test.skip(isMobile, "no hardware keyboard on mobile");
		const posts = countPosts(page);
		await page.route("**/api/lead", (route) =>
			route.fulfill({
				status: 201,
				contentType: "application/json",
				body: '{"ok":true}',
			}),
		);
		await page.locator("#compose-contact").fill("tour.visitor@example.com");
		await page.locator("#compose-need").click();
		await page.keyboard.type("line one");
		await page.keyboard.press("Shift+Enter");
		await page.keyboard.type("line two");
		await expect(page.locator("#compose-need")).toHaveValue(
			"line one\nline two",
		);
		expect(posts.n).toBe(0);
		await page.keyboard.press("Enter");
		await expect(page.locator("#compose-sent")).toHaveText(SENT);
		expect(posts.n).toBe(1);
	});

	test("message is capped at 1000 characters before sending", async ({
		page,
	}) => {
		/** @type {string} */
		let body = "";
		await page.route("**/api/lead", (route) => {
			body = route.request().postData() ?? "";
			return route.fulfill({
				status: 201,
				contentType: "application/json",
				body: '{"ok":true}',
			});
		});
		await fill(page, "x".repeat(1_500), "tour.visitor@example.com");
		await page.locator("#compose-send").click();
		await expect(page.locator("#compose-sent")).toHaveText(SENT);
		const sent = JSON.parse(body);
		expect(sent.need.length).toBe(1_000);
		expect(sent.tz.length).toBeGreaterThan(0);
		expect(sent.website).toBe("");
	});
});
