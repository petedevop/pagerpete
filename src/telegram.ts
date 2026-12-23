import type { Env } from "./contract.ts";

/**
 * One visitor-supplied value, on one line: newlines, control characters and
 * bidi overrides could otherwise forge lines in the note Pete reads.
 */
export function oneLine(value: string): string {
	return value
		.replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]+/gu, " ")
		.trim();
}

/**
 * Optional Telegram ping when TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID are set.
 * True only when Telegram accepted it.
 */
export async function notifyTelegram(env: Env, text: string): Promise<boolean> {
	const token = env.TELEGRAM_BOT_TOKEN;
	const chat = env.TELEGRAM_CHAT_ID;
	if (!token || !chat) return false;
	const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		signal: AbortSignal.timeout(10_000),
		body: JSON.stringify({
			chat_id: chat,
			text,
			disable_web_page_preview: true,
		}),
	});
	if (!res.ok) {
		console.error(
			JSON.stringify({ event: "lead_notify_error", status: res.status }),
		);
	}
	return res.ok;
}
