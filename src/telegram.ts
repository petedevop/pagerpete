import type { Env } from "./contract.ts";

/** Optional Telegram ping when TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID are set. */
export async function notifyTelegram(env: Env, text: string): Promise<void> {
	const token = env.TELEGRAM_BOT_TOKEN;
	const chat = env.TELEGRAM_CHAT_ID;
	if (!token || !chat) return;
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
}
