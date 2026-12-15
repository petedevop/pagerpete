// @ts-check
/**
 * Seeded abuse: monkey taps/clicks, spam, and input fuzzing.
 * Short burst on home + status is `@gate`; long runs are `@chaos` (`make tour-chaos`).
 * Replay with SEED=1234. After every burst, invariants must hold.
 */
import {
	DEV_VARS_PRESENT,
	ensureLeadHeadroom,
	leadsWith,
	removeLeads,
} from "../lib/d1.mjs";
import { expect, test } from "../lib/fixtures.mjs";
import {
	credits,
	RUNNERS,
	sendLive,
	snapshot,
	stage,
	stakeOn,
	T0,
	wallet,
} from "../lib/race.mjs";
import { horizontalOverflow, jumpTo, ROUTES } from "../lib/site.mjs";

const SEED = Number(process.env.SEED || "20261129");
const GATE_MS = 20_000;
const LONG_MS = Number(process.env.CHAOS_MS || "120000");

/** @param {number} seed */
function rng(seed) {
	let s = seed >>> 0 || 1;
	return () => {
		s = (Math.imul(1664525, s) + 1013904223) >>> 0;
		return s / 0x100000000;
	};
}

/**
 * Keep chaos on this site: block leaving via mailto / https / _blank contacts.
 * @param {import('@playwright/test').Page} page
 */
async function stayOnSite(page) {
	await page.addInitScript(() => {
		document.addEventListener(
			"click",
			(e) => {
				const a =
					e.target instanceof Element ? e.target.closest("a[href]") : null;
				if (!a) return;
				const href = a.getAttribute("href") || "";
				if (
					/^(https?:|mailto:|tg:)/i.test(href) ||
					a.getAttribute("target") === "_blank"
				) {
					e.preventDefault();
					e.stopPropagation();
				}
			},
			true,
		);
	});
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {() => number} rand
 * @param {number} ms
 * @param {string} home
 */
async function monkey(page, rand, ms, home) {
	const origin = new URL(page.url()).origin;
	const end = Date.now() + ms;
	while (Date.now() < end) {
		try {
			if (!page.url().startsWith(origin)) {
				await page.goto(home);
				await page.waitForLoadState("domcontentloaded");
			}
			const box = await page.evaluate(() => ({
				w: innerWidth,
				h: innerHeight,
			}));
			const x = Math.floor(rand() * box.w);
			const y = Math.floor(rand() * box.h);
			const roll = rand();
			if (roll < 0.55) await page.mouse.click(x, y, { delay: 5 });
			else if (roll < 0.7) await page.mouse.dblclick(x, y);
			else if (roll < 0.82) {
				await page.mouse.move(x, y);
				await page.mouse.down();
				await page.mouse.move(x + (rand() - 0.5) * 80, y + (rand() - 0.5) * 80);
				await page.mouse.up();
			} else if (roll < 0.92) {
				await page.mouse.wheel(0, (rand() - 0.4) * 600);
			} else {
				const keys = ["Escape", "Tab", "?", "Enter", "ArrowDown", "a"];
				await page.keyboard.press(keys[Math.floor(rand() * keys.length)]);
			}
		} catch {
			/* navigation / destroy mid-gesture — snap back */
			await page.goto(home).catch(() => {});
		}
	}
	if (!page.url().startsWith(origin)) await page.goto(home);
}

/** @param {import('@playwright/test').Page} page */
async function invariants(page) {
	await expect(page.locator(".site-header")).toBeVisible();
	expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
	// Escape closes shortcut dialog / tips that chaos may have left open.
	await page.keyboard.press("Escape").catch(() => {});

	if (await page.locator("#race-game").count()) {
		const w = await wallet(page);
		if (w) {
			expect(Number.isFinite(w.balance)).toBe(true);
			expect(w.balance).toBeGreaterThanOrEqual(0);
			const open = (w.openBets ?? []).reduce(
				(/** @type {number} */ n, /** @type {{ stake?: number }} */ b) =>
					n + (Number(b.stake) || 0),
				0,
			);
			const pending = Object.values(w.pendingStakes ?? {}).reduce(
				(/** @type {number} */ n, /** @type {unknown} */ v) =>
					n + (Number(v) || 0),
				0,
			);
			// Conserved: bank + open + pending is finite and non-negative (settlements explained separately).
			expect(w.balance + open + pending).toBeGreaterThanOrEqual(0);
			expect(Number.isNaN(w.balance + open + pending)).toBe(false);
		}
		const c = await credits(page).catch(() => 0);
		expect(c).toBeGreaterThanOrEqual(0);
	}
}

/** After chaos: the message form must still post. @param {import('@playwright/test').Page} page */
async function formStillSends(page, hygiene) {
	if (DEV_VARS_PRESENT) return;
	hygiene.allow({ status: /\/api\/lead/ });
	ensureLeadHeadroom(2);
	const tag = `tour-chaos-form-${Date.now().toString(36)}`;
	await page.goto("/sre/?fixtures=ok");
	await jumpTo(page, "#compose-form");
	await page.locator("#compose-need").fill(`Still works ${tag}`);
	await page.locator("#compose-contact").fill("chaos.form@example.com");
	const posted = page.waitForResponse(
		(r) => r.url().endsWith("/api/lead") && r.request().method() === "POST",
	);
	await page.locator("#compose-send").click();
	const status = (await posted).status();
	expect(status).toBe(201);
	await expect(page.locator("#compose-sent")).toBeVisible();
	removeLeads(tag);
}

/** Wallet maths survive a reload. @param {import('@playwright/test').Page} page */
async function walletSurvivesReload(page) {
	if (!(await page.locator("#race-game").count())) {
		await page.goto("/sre/?fixtures=ok");
		await page
			.locator("#race-game .race-lane")
			.first()
			.waitFor({ timeout: 15_000 });
	}
	await stakeOn(page, RUNNERS[0], 3);
	const before = await wallet(page);
	expect(before.pendingStakes?.[RUNNERS[0]] ?? 0).toBeGreaterThanOrEqual(3);
	const sumBefore =
		before.balance +
		Object.values(before.pendingStakes ?? {}).reduce(
			(n, v) => n + Number(v),
			0,
		);
	await page.reload();
	await page
		.locator("#race-game .race-lane")
		.first()
		.waitFor({ timeout: 15_000 });
	const after = await wallet(page);
	const sumAfter =
		after.balance +
		Object.values(after.pendingStakes ?? {}).reduce((n, v) => n + Number(v), 0);
	expect(sumAfter).toBe(sumBefore);
}

for (const route of ["/sre/"]) {
	test(`@gate chaos ${GATE_MS / 1000}s on ${route}`, async ({
		page,
		hygiene,
	}, info) => {
		test.skip(
			info.project.name !== "desktop-chromium",
			"gate chaos once on Chromium",
		);
		test.setTimeout(90_000);
		const rand = rng(SEED + route.length);
		const home = `${route}?fixtures=ok`;
		await stayOnSite(page);
		await page.goto(home);
		await page.waitForLoadState("networkidle");
		await monkey(page, rand, GATE_MS, home);
		await invariants(page);
		// High: after chaos the form still sends and wallet maths survive a reload.
		if (route === "/sre/") await formStillSends(page, hygiene);
		await walletSurvivesReload(page);
	});
}

test("@chaos long monkey on every page", async ({ page }, info) => {
	test.skip(
		!/desktop-chromium|android/.test(info.project.name),
		"long chaos on two projects",
	);
	test.setTimeout(LONG_MS * ROUTES.length + 120_000);
	await stayOnSite(page);
	let seed = SEED;
	for (const route of ROUTES) {
		const rand = rng(seed++);
		const home = `${route}?fixtures=ok`;
		await page.goto(home);
		await page.waitForLoadState("networkidle");
		await monkey(page, rand, Math.min(LONG_MS, 60_000), home);
		await invariants(page);
	}
});

test("@chaos spam PICK and Start Race @local", async ({ page }) => {
	await page.goto("/sre/?fixtures=ok");
	await page.waitForLoadState("networkidle");
	await page
		.locator("#race-game .race-lane")
		.first()
		.waitFor({ timeout: 15_000 });
	const bet = page
		.locator("#race-game .race-bet-pill, #race-game [data-bet]")
		.first();
	const clear = page.locator("#race-game .race-cancel-bet").first();
	for (let i = 0; i < 100; i++) {
		if (await bet.count()) await bet.click({ force: true }).catch(() => {});
		if (await clear.isVisible())
			await clear.click({ force: true }).catch(() => {});
	}
	await invariants(page);
	await page.reload();
	await page.waitForLoadState("networkidle");
	await invariants(page);
});

test("@chaos Send spam and Escape/? held", async ({ page, hygiene }) => {
	hygiene.allow({ status: /\/api\/lead/ });
	const tag = `tour-sendspam-${Date.now().toString(36)}`;
	try {
		await page.goto("/sre/?fixtures=ok");
		await page.locator("#compose-need").fill(`chaos send spam ${tag}`);
		await page.locator("#compose-contact").fill("chaos@example.com");
		const send = page.locator("#compose-send");
		for (let i = 0; i < 20; i++)
			await send.click({ force: true }).catch(() => {});
		await page.keyboard.down("Escape");
		await page.waitForTimeout(300);
		await page.keyboard.up("Escape");
		await page.keyboard.down("?");
		await page.waitForTimeout(200);
		await page.keyboard.up("?");
		await invariants(page);
	} finally {
		if (!DEV_VARS_PRESENT) removeLeads(tag);
	}
});

test("@chaos input fuzz on the message form @local", async ({
	page,
	hygiene,
}, info) => {
	test.setTimeout(120_000);
	test.skip(info.project.name !== "desktop-chromium", "fuzz once on Chromium");
	test.skip(DEV_VARS_PRESENT, ".dev.vars may hold Telegram secrets");
	hygiene.allow({ status: /\/api\/lead/ });
	await page.goto("/sre/?fixtures=ok");
	const tag = `tour-fuzz-${Date.now().toString(36)}`;
	const payloads = [
		{ need: "a".repeat(10_000), expectStore: false }, // over needMax → refused
		{ need: `<script>window.__pwned=1</script> ${tag}`, expectStore: true },
		{ need: `${"😀".repeat(80)} ${tag}`, expectStore: true },
		{ need: `\u202E\u200B\u0000evil ${tag}`, expectStore: true },
		{ need: `'; DROP TABLE leads; -- ${tag}`, expectStore: true },
		{ need: `  trim me ${tag}  `, expectStore: true },
		{ need: `<img onerror=window.__pwned=1 src=x> ${tag}`, expectStore: true },
	];
	try {
		for (const { need, expectStore } of payloads) {
			await page.evaluate(
				({ need: n, contact, honey }) => {
					const needEl = document.querySelector("#compose-need");
					const contactEl = document.querySelector("#compose-contact");
					const honeyEl = document.querySelector("#compose-website");
					if (
						needEl instanceof HTMLTextAreaElement ||
						needEl instanceof HTMLInputElement
					)
						needEl.value = n;
					if (contactEl instanceof HTMLInputElement) contactEl.value = contact;
					if (honeyEl instanceof HTMLInputElement) honeyEl.value = honey;
					needEl?.dispatchEvent(new Event("input", { bubbles: true }));
					contactEl?.dispatchEvent(new Event("input", { bubbles: true }));
				},
				{
					need: need.slice(0, 12_000),
					contact: "fuzz@example.com",
					honey: "",
				},
			);
			const posted = page
				.waitForResponse(
					(r) =>
						r.url().endsWith("/api/lead") && r.request().method() === "POST",
					{ timeout: 8_000 },
				)
				.catch(() => null);
			await page
				.locator("#compose-send")
				.click({ force: true, timeout: 5_000 })
				.catch(() => {});
			const res = await posted;
			const pwned = await page.evaluate(
				() => /** @type {any} */ (window).__pwned,
			);
			expect(pwned, `payload executed: ${need.slice(0, 40)}`).toBeFalsy();
			const html = await page
				.locator("#compose-sent, #compose-live, main")
				.first()
				.innerHTML();
			expect(html).not.toMatch(/<script>|onerror=/i);
			if (expectStore && res && res.status() === 201) {
				await expect
					.poll(() => leadsWith(tag).length, "fuzz payload landed in D1")
					.toBeGreaterThanOrEqual(1);
				const rows = leadsWith(tag);
				// Stored as typed text (incl. <script>), never executed — page HTML checked above.
				expect(String(rows[0].need)).toContain(tag);
			}
		}
		// Honeypot filled via DOM: looks sent, stores nothing.
		await page.evaluate(() => {
			const n = document.querySelector("#compose-need");
			const c = document.querySelector("#compose-contact");
			const h = document.querySelector("#compose-website");
			if (n instanceof HTMLTextAreaElement) n.value = "honeypot fuzz";
			if (c instanceof HTMLInputElement) c.value = "honey@example.com";
			if (h instanceof HTMLInputElement) h.value = "http://spam.example";
		});
		await page
			.locator("#compose-send")
			.click({ force: true })
			.catch(() => {});
		await page.waitForTimeout(300);
	} finally {
		removeLeads(tag);
	}
	await invariants(page);
});

test("@chaos offline flap, full and broken localStorage", async ({ page }) => {
	await page.goto("/sre/?fixtures=ok");
	await page.context().setOffline(true);
	await page.waitForTimeout(400);
	await page.context().setOffline(false);
	// Full localStorage: fill until setItem throws, then navigate.
	await page.evaluate(() => {
		try {
			const big = "x".repeat(64 * 1024);
			for (let i = 0; i < 200; i++) localStorage.setItem(`pp-fill-${i}`, big);
		} catch {
			/* quota */
		}
	});
	await page.goto("/sre/?fixtures=ok");
	await page.waitForLoadState("domcontentloaded");
	await expect(page.locator(".site-header")).toBeVisible();
	await page.evaluate(() => {
		localStorage.clear();
		const broken = {
			getItem() {
				throw new Error("quota");
			},
			setItem() {
				throw new Error("quota");
			},
			removeItem() {},
			clear() {},
			key() {
				return null;
			},
			length: 0,
		};
		Object.defineProperty(window, "localStorage", {
			configurable: true,
			value: broken,
		});
	});
	await page.goto("/sre/?fixtures=ok");
	await page.waitForLoadState("domcontentloaded");
	await expect(page.locator(".site-header")).toBeVisible();
});

test("@chaos resize and orientation flips", async ({ page }, info) => {
	test.skip(info.project.name !== "desktop-chromium", "viewport once");
	// Resize then navigate — setViewportSize mid-session can hang under load.
	for (const vp of [
		{ width: 360, height: 740 },
		{ width: 1180, height: 820 },
		{ width: 1440, height: 900 },
		{ width: 320, height: 568 },
	]) {
		await page.setViewportSize(vp);
		await page.goto("/sre/?fixtures=ok");
		await page.waitForLoadState("domcontentloaded");
		await expect(page.locator(".site-header")).toBeVisible();
		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
	}
});

test("@chaos back/forward history spam", async ({ page }, info) => {
	test.skip(info.project.name !== "desktop-chromium", "history once");
	await page.goto("/sre/?fixtures=ok");
	await page.goto("/sre/?fixtures=ok");
	await page.goto("/security/");
	for (let i = 0; i < 30; i++) {
		await page.goBack().catch(() => {});
		await page.goForward().catch(() => {});
	}
	await page.goto("/sre/?fixtures=ok");
	await invariants(page);
});

test("@chaos two tabs share the wallet @local", async ({
	page,
	context,
}, info) => {
	test.skip(info.project.name !== "desktop-chromium", "two-tab once");
	await page.goto("/sre/?fixtures=ok");
	await page
		.locator("#race-game .race-lane")
		.first()
		.waitFor({ timeout: 15_000 });
	await stakeOn(page, RUNNERS[0], 5);
	const tab = await context.newPage();
	await tab.goto("/sre/?fixtures=ok");
	await tab
		.locator("#race-game .race-lane")
		.first()
		.waitFor({ timeout: 15_000 });
	await expect.poll(() => credits(tab)).toBe(await credits(page));
	await stakeOn(tab, RUNNERS[1], 2);
	await page.reload();
	await page
		.locator("#race-game .race-lane")
		.first()
		.waitFor({ timeout: 15_000 });
	const w = await wallet(page);
	const pending = Object.values(w.pendingStakes ?? {}).reduce(
		(n, v) => n + Number(v),
		0,
	);
	expect(pending).toBeGreaterThanOrEqual(2);
	await tab.close();
	await invariants(page);
});

test("@chaos tab hidden mid-race settles @local", async ({ page }, info) => {
	test.skip(info.project.name !== "desktop-chromium", "visibility once");
	await page.clock.install({ time: new Date(T0) });
	await page.goto("/sre/?fixtures=ok");
	await page.waitForSelector("#race-game[data-stage='OPEN']", {
		timeout: 20_000,
	});
	await stakeOn(page, RUNNERS[0], 2);
	await sendLive(page, snapshot(0, RUNNERS[0], 60_000));
	await expect.poll(() => stage(page)).toBe("RUNNING");
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", {
			configurable: true,
			get: () => true,
		});
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect.poll(() => stage(page)).toBe("RESULT");
	await invariants(page);
});

test("@chaos clock jump ±1 hour with open pot @local", async ({
	page,
}, info) => {
	test.skip(info.project.name !== "desktop-chromium", "clock once");
	await page.clock.install({ time: new Date(T0) });
	await page.goto("/sre/?fixtures=ok");
	await page.waitForSelector("#race-game[data-stage='OPEN']", {
		timeout: 20_000,
	});
	await stakeOn(page, RUNNERS[0], 1);
	await page.clock.setSystemTime(new Date(T0 + 3_600_000));
	await page.waitForTimeout(300);
	await invariants(page);
	await page.clock.setSystemTime(new Date(T0 - 3_600_000));
	await page.waitForTimeout(300);
	await invariants(page);
});

test("@chaos slow 3G still usable", async ({ page, context }, info) => {
	test.skip(info.project.name !== "desktop-chromium", "CDP throttle once");
	const cdp = await context.newCDPSession(page);
	await cdp.send("Network.emulateNetworkConditions", {
		offline: false,
		latency: 400,
		downloadThroughput: (500 * 1024) / 8,
		uploadThroughput: (500 * 1024) / 8,
	});
	await page.goto("/sre/?fixtures=ok");
	await page.waitForLoadState("domcontentloaded");
	await expect(page.locator(".site-header")).toBeVisible({ timeout: 30_000 });
	await cdp.send("Network.emulateNetworkConditions", {
		offline: false,
		latency: 0,
		downloadThroughput: -1,
		uploadThroughput: -1,
	});
	await invariants(page);
});
