interface TelegramAlertParams {
  message: string;
}

/**
 * Sends a minimal operational alert to the configured staff Telegram chat.
 * Never include student PINs, full parcel histories, or unnecessary PII.
 */
export async function sendTelegramStaffAlert({
  message,
}: TelegramAlertParams): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (
    !token ||
    !chatId ||
    token.includes("YOUR_BOT_TOKEN") ||
    chatId === "-1000000000000"
  ) {
    return { sent: false, skipped: true };
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          disable_web_page_preview: true,
        }),
      }
    );

    if (!res.ok) {
      const text = await res.text();
      return { sent: false, error: `Telegram API ${res.status}: ${text}` };
    }

    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Telegram alert failed",
    };
  }
}
