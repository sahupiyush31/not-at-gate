interface TelegramMessageParams {
  chatId: string;
  message: string;
  replyMarkup?: {
    inline_keyboard: Array<
      Array<{
        text: string;
        url?: string;
        callback_data?: string;
      }>
    >;
  };
}

interface TelegramAlertParams {
  message: string;
}

function isValidToken(token: string | undefined): token is string {
  return Boolean(token && !token.includes("YOUR_BOT_TOKEN"));
}

/**
 * Sends a message to a specific Telegram chat ID.
 * Never include student 4-digit PINs, passwords, OTPs, or private documents.
 */
export async function sendTelegramMessage({
  chatId,
  message,
  replyMarkup,
}: TelegramMessageParams): Promise<{
  sent: boolean;
  skipped?: boolean;
  error?: string;
}> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const cleanChatId = chatId.trim();

  if (!isValidToken(token) || !cleanChatId || cleanChatId === "-1000000000000") {
    return { sent: false, skipped: true };
  }

  try {
    const payload: Record<string, unknown> = {
      chat_id: cleanChatId,
      text: message,
      disable_web_page_preview: true,
    };
    if (replyMarkup) {
      payload.reply_markup = replyMarkup;
    }

    const res = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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
      error: err instanceof Error ? err.message : "Telegram send failed",
    };
  }
}

/**
 * Sends a minimal operational alert to the configured staff Telegram chat.
 * Never include student PINs, full parcel histories, or unnecessary PII.
 */
export async function sendTelegramStaffAlert({
  message,
}: TelegramAlertParams): Promise<{
  sent: boolean;
  skipped?: boolean;
  error?: string;
}> {
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!chatId || chatId === "-1000000000000") {
    return { sent: false, skipped: true };
  }
  return sendTelegramMessage({ chatId, message });
}
