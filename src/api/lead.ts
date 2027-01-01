/**
 * POST /api/lead — the home page "Page Pete" form.
 * Stores the message in D1 (per-IP limits in lead-guard) and, when secrets are set,
 * pings Pete on Telegram. Same-origin JSON only; a honeypot field drops bots.
 */
import { recordEvent, sanitizeUtm, sourceBucket } from "../analytics.ts";
import type { Env } from "../contract.ts";
import { jsonResponse } from "../http/responses.ts";
import { notifyTelegram, oneLine } from "../telegram.ts";
import {
	blockReason,
	clientIp,
	ipHash,
	noteBlocked,
	rateKey,
	rateLimited,
	UNREACHABLE_CONTACT_TAG,
} from "./lead-guard.ts";

const LEAD_LIMITS = {
	maxBodyBytes: 8 * 1024,
	needMax: 1000,
	contactMin: 5,
	contactMax: 200,
	tzMax: 64,
} as const;

const NO_STORE = { "Cache-Control": "no-store" };

/** Optional service key: legacy picker values, plus "training" from the Data for Funds page (/data/). Unknown values are ignored. */
const LEAD_SERVICES: Record<string, string> = {
	crypto: "Crypto & node infrastructure",
	app: "App, AI or data work",
	buildout: "Cloud, cost or database",
	audit: "Security, audit or recovery",
	oncall: "On-call or incident rescue",
	training: "AI training data",
	other: "Something else",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TELEGRAM_RE = /^(@|(https?:\/\/)?t\.me\/)[A-Za-z0-9_]{4,32}$/i;
const PHONE_RE = /^\+?[0-9][0-9 ().-]{6,22}$/;

type LeadInput = {
	need: string;
	/** Picker label, or "" when not chosen. */
	service: string;
	contact: string;
	tz: string;
	ref: string;
	utm_source: string;
	utm_campaign: string;
};

const UNREACHABLE_DEDUPE_MS = 10 * 60 * 1000;

type UnreachableLeadPartial = Pick<
	LeadInput,
	"need" | "service" | "contact" | "tz" | "ref" | "utm_source" | "utm_campaign"
>;

export type LeadParse =
	| { ok: true; lead: LeadInput; spam: boolean }
	| {
			ok: false;
			error: string;
			spam?: boolean;
			partial?: UnreachableLeadPartial;
	  };

/** True when the contact looks like an email, Telegram handle/link, or phone. */
export function contactLooksReachable(contact: string): boolean {
	return (
		EMAIL_RE.test(contact) ||
		TELEGRAM_RE.test(contact) ||
		PHONE_RE.test(contact)
	);
}

function contactFormValid(contact: string): boolean {
	return (
		contact.length >= LEAD_LIMITS.contactMin &&
		contact.length <= LEAD_LIMITS.contactMax &&
		contactLooksReachable(contact)
	);
}

export function tagUnreachableSource(source: string): string {
	const base = source.trim();
	return base ? `${base}|${UNREACHABLE_CONTACT_TAG}` : UNREACHABLE_CONTACT_TAG;
}

function str(v: unknown): string {
	return typeof v === "string" ? v : "";
}

function leadService(raw: unknown): string {
	return Object.hasOwn(LEAD_SERVICES, str(raw))
		? (LEAD_SERVICES[str(raw)] ?? "")
		: "";
}

function partialFromBody(
	b: Record<string, unknown>,
	need: string,
	contactRaw: string,
): UnreachableLeadPartial {
	return {
		need,
		service: leadService(b.service),
		contact: contactRaw.slice(0, LEAD_LIMITS.contactMax),
		tz: str(b.tz).trim().slice(0, LEAD_LIMITS.tzMax),
		ref: str(b.ref).slice(0, 2048),
		utm_source: sanitizeUtm(str(b.utm_source)),
		utm_campaign: sanitizeUtm(str(b.utm_campaign)),
	};
}

export function parseLead(body: unknown): LeadParse {
	if (!body || typeof body !== "object") return { ok: false, error: "invalid" };
	const b = body as Record<string, unknown>;
	const spam = str(b.website).trim() !== "";
	const need = str(b.need).trim();
	const contact = str(b.contact).trim();
	if (!need) return { ok: false, error: "need" };
	if (need.length > LEAD_LIMITS.needMax) return { ok: false, error: "need" };
	if (!contactFormValid(contact)) {
		return {
			ok: false,
			error: "contact",
			spam,
			...(contact ? { partial: partialFromBody(b, need, contact) } : {}),
		};
	}
	return {
		ok: true,
		spam,
		lead: {
			need,
			service: leadService(b.service),
			contact,
			tz: str(b.tz).trim().slice(0, LEAD_LIMITS.tzMax),
			ref: str(b.ref).slice(0, 2048),
			utm_source: sanitizeUtm(str(b.utm_source)),
			utm_campaign: sanitizeUtm(str(b.utm_campaign)),
		},
	};
}

/**
 * Same-origin only: the Origin header must match the request's own origin
 * (covers wrangler dev, which rewrites both) or the production site.
 */
export function originAllowed(
	origin: string | null,
	requestUrl: string,
): boolean {
	if (!origin) return false;
	if (origin === "https://pagerpete.com") return true;
	try {
		return origin === new URL(requestUrl).origin;
	} catch {
		return false;
	}
}

function utmTelegramSuffix(
	lead: Pick<LeadInput, "utm_source" | "utm_campaign">,
): string {
	const bits = [lead.utm_source, lead.utm_campaign].filter(Boolean);
	return bits.length ? ` · UTM: ${bits.join("/")}` : "";
}

function telegramText(
	lead: LeadInput,
	source: string,
	country: string,
): string {
	const lines = [
		"New page from pagerpete.com",
		`Reply to: ${oneLine(lead.contact)}`,
		`Service: ${lead.service || "-"}`,
		`Time zone: ${oneLine(lead.tz) || "-"} · Country: ${country || "-"} · Source: ${source}${utmTelegramSuffix(lead)}`,
		"",
		// Last in the note, so its line breaks cannot pose as another field.
		lead.need,
	];
	return lines.join("\n").slice(0, 3500);
}

function telegramUnreachableText(
	lead: UnreachableLeadPartial,
	source: string,
	country: string,
): string {
	const lines = [
		"⚠ Unreachable contact (visitor was asked to fix it)",
		oneLine(lead.contact),
		`Service: ${lead.service || "-"} · Time zone: ${oneLine(lead.tz) || "-"} · Country: ${country || "-"} · Source: ${source}${utmTelegramSuffix(lead)}`,
		"",
		storedNeed(lead),
	];
	return lines.join("\n").slice(0, 3500);
}

/** Stored need text: the picked service as a prefix, so no schema change. */
function storedNeed(lead: LeadInput): string {
	return lead.service ? `[${lead.service}] ${lead.need}` : lead.need;
}

async function insertLead(
	db: D1Database,
	lead: LeadInput,
	source: string,
	country: string,
	now: Date = new Date(),
	hash = "",
): Promise<void> {
	const createdAt = now.toISOString();
	await db
		.prepare(
			`INSERT INTO leads (created_at, contact, need, tz, source, country, ip_hash, utm_source, utm_campaign)
			 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
		)
		.bind(
			createdAt,
			lead.contact,
			storedNeed(lead),
			lead.tz,
			source,
			country,
			hash,
			lead.utm_source,
			lead.utm_campaign,
		)
		.run();
}

function noteLeadOk(
	db: D1Database,
	lead: Pick<LeadInput, "utm_source" | "utm_campaign">,
	ctx: ExecutionContext,
	now: Date = new Date(),
): void {
	ctx.waitUntil(
		recordEvent(db, "lead_ok", lead.utm_source, lead.utm_campaign, now).catch(
			(err) => {
				console.error(
					JSON.stringify({
						event: "lead_ok_event_error",
						name: err instanceof Error ? err.name : "Error",
					}),
				);
			},
		),
	);
}

function logError(event: string, err: unknown): void {
	const name = err instanceof Error ? err.name : "Error";
	console.error(JSON.stringify({ event, name }));
}

/** Never throws; true only when Telegram accepted the note. */
function ping(env: Env, text: string): Promise<boolean> {
	return notifyTelegram(env, text).catch((err) => {
		logError("lead_notify_error", err);
		return false;
	});
}

/** Stream the body and give up past the limit: Content-Length may be absent. */
async function readBodyCapped(
	request: Request,
	maxBytes: number,
): Promise<string | null> {
	if (!request.body) return "";
	const reader = request.body.getReader();
	const decoder = new TextDecoder();
	let bytes = 0;
	let text = "";
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return text + decoder.decode();
		bytes += value.byteLength;
		if (bytes > maxBytes) {
			await reader.cancel();
			return null;
		}
		text += decoder.decode(value, { stream: true });
	}
}

/** Skip a second identical unreachable attempt inside the dedupe window. */
async function unreachableRecentlyLogged(
	db: D1Database,
	contact: string,
	need: string,
	now: Date = new Date(),
): Promise<boolean> {
	const since = new Date(now.getTime() - UNREACHABLE_DEDUPE_MS).toISOString();
	const row = await db
		.prepare(
			`SELECT 1 AS n FROM leads
			 WHERE contact = ?1 AND need = ?2
			   AND instr(source, ?3) > 0
			   AND created_at > ?4
			 LIMIT 1`,
		)
		.bind(contact, need, UNREACHABLE_CONTACT_TAG, since)
		.first<{ n: number }>();
	return row != null;
}

function busyResponse(reason: "rate-10min" | "rate-day"): Response {
	const retry = reason === "rate-day" ? "3600" : "600";
	return jsonResponse({ error: "busy" }, 429, {
		...NO_STORE,
		"Retry-After": retry,
	});
}

export async function handleLeadRequest(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
): Promise<Response> {
	if (!originAllowed(request.headers.get("origin"), request.url)) {
		return jsonResponse({ error: "forbidden" }, 403, NO_STORE);
	}
	if (
		!(request.headers.get("content-type") ?? "").includes("application/json")
	) {
		return jsonResponse({ error: "invalid" }, 415, NO_STORE);
	}
	const declared = Number(request.headers.get("content-length") ?? "0");
	if (declared > LEAD_LIMITS.maxBodyBytes) {
		return jsonResponse({ error: "too large" }, 413, NO_STORE);
	}
	const raw = await readBodyCapped(request, LEAD_LIMITS.maxBodyBytes);
	if (raw === null) {
		return jsonResponse({ error: "too large" }, 413, NO_STORE);
	}
	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		return jsonResponse({ error: "invalid" }, 400, NO_STORE);
	}
	const parsed = parseLead(body);
	const ip = clientIp(request);
	const hash = await ipHash(rateKey(ip));
	const cf = (request as Request & { cf?: { country?: unknown } }).cf;
	const country = typeof cf?.country === "string" ? cf.country.slice(0, 2) : "";

	if (!parsed.ok) {
		if (parsed.partial) {
			if (parsed.spam) return jsonResponse({ ok: true }, 201, NO_STORE);
			const blocked = blockReason(ip, country);
			if (blocked) {
				await noteBlocked(env.DB, env, ctx, {
					hash,
					ip,
					country,
					reason: blocked,
					lead: {
						contact: parsed.partial.contact,
						need: parsed.partial.need,
					},
				});
				return jsonResponse({ ok: true }, 201, NO_STORE);
			}
			// A storage failure here must not hide the "fix your contact" answer.
			try {
				const limited = await rateLimited(env.DB, hash, new Date(), ip, true);
				if (limited) {
					await noteBlocked(env.DB, env, ctx, {
						hash,
						ip,
						country,
						reason: limited,
						lead: {
							contact: parsed.partial.contact,
							need: parsed.partial.need,
						},
					});
					return busyResponse(limited);
				}
				const refSource = sourceBucket(
					parsed.partial.ref || null,
					"pagerpete.com",
				);
				const source = tagUnreachableSource(refSource);
				const needStored = storedNeed(parsed.partial);
				const recent = await unreachableRecentlyLogged(
					env.DB,
					parsed.partial.contact,
					needStored,
				);
				if (!recent) {
					await insertLead(
						env.DB,
						parsed.partial,
						source,
						country,
						new Date(),
						hash,
					);
					ctx.waitUntil(
						ping(env, telegramUnreachableText(parsed.partial, source, country)),
					);
				}
			} catch (err) {
				logError("lead_unreachable_error", err);
			}
		}
		return jsonResponse({ error: parsed.error }, 400, NO_STORE);
	}
	// Honeypot filled: look successful, store nothing.
	if (parsed.spam) return jsonResponse({ ok: true }, 201, NO_STORE);

	const blocked = blockReason(ip, country);
	if (blocked) {
		await noteBlocked(env.DB, env, ctx, {
			hash,
			ip,
			country,
			reason: blocked,
			lead: { contact: parsed.lead.contact, need: parsed.lead.need },
		});
		return jsonResponse({ ok: true }, 201, NO_STORE);
	}
	// Fails open: if the count cannot be read, taking a real message matters
	// more than throttling for the length of a D1 outage.
	const limited = await rateLimited(env.DB, hash, new Date(), ip).catch(
		(err) => {
			logError("lead_rate_error", err);
			return null;
		},
	);
	if (limited) {
		await noteBlocked(env.DB, env, ctx, {
			hash,
			ip,
			country,
			reason: limited,
			lead: { contact: parsed.lead.contact, need: parsed.lead.need },
		});
		return busyResponse(limited);
	}

	const source = sourceBucket(parsed.lead.ref || null, "pagerpete.com");
	const note = telegramText(parsed.lead, source, country);
	try {
		await insertLead(env.DB, parsed.lead, source, country, new Date(), hash);
	} catch (err) {
		logError("lead_store_error", err);
		// Telegram is now the only copy: claim success only if it took it.
		return (await ping(env, note))
			? jsonResponse({ ok: true }, 201, NO_STORE)
			: jsonResponse({ error: "unavailable" }, 503, NO_STORE);
	}
	noteLeadOk(env.DB, parsed.lead, ctx);
	ctx.waitUntil(ping(env, note));
	return jsonResponse({ ok: true }, 201, NO_STORE);
}
