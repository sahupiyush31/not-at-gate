import crypto from "crypto";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { sendTelegramMessage } from "@/lib/notifications/telegram";

interface TelegramUpdate {
  message?: {
    text?: string;
    chat?: {
      id?: number | string;
      type?: string;
    };
  };
}

function isValidWebhookSecret(received: string | null): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!expected || !received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secretHeader = request.headers.get("x-telegram-bot-api-secret-token");
  if (!isValidWebhookSecret(secretHeader)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  const text = update.message?.text?.trim() ?? "";
  const chatId = update.message?.chat?.id;
  const chatType = update.message?.chat?.type;

  // Only link private 1:1 student chats.
  if (!chatId || chatType !== "private") {
    return NextResponse.json({ ok: true });
  }

  const chatIdStr = String(chatId);
  const serviceClient = createServiceRoleClient();

  if (text.startsWith("/start")) {
    const parts = text.split(/\s+/);
    const token = parts[1]?.trim();

    if (!token) {
      await sendTelegramMessage({
        chatId: chatIdStr,
        message:
          "Hi! To receive Not At Gate parcel reminders here, open your Not At Gate dashboard, tap the bell icon, and press Connect Telegram.",
      });
      return NextResponse.json({ ok: true });
    }

    const nowIso = new Date().toISOString();
    const { data: profile } = await serviceClient
      .from("profiles")
      .select("id, telegram_connect_expires_at")
      .eq("telegram_connect_token", token)
      .single<{ id: string; telegram_connect_expires_at: string | null }>();

    if (
      !profile ||
      !profile.telegram_connect_expires_at ||
      profile.telegram_connect_expires_at < nowIso
    ) {
      await sendTelegramMessage({
        chatId: chatIdStr,
        message:
          "That link has expired or was already used. Open your Not At Gate dashboard and tap Connect Telegram again.",
      });
      return NextResponse.json({ ok: true });
    }

    const { error } = await serviceClient
      .from("profiles")
      .update({
        telegram_chat_id: chatIdStr,
        telegram_connect_token: null,
        telegram_connect_expires_at: null,
      })
      .eq("id", profile.id);

    if (!error) {
      await sendTelegramMessage({
        chatId: chatIdStr,
        message:
          "✅ Connected! You will now get free Telegram reminders here whenever a parcel arrives at your hostel/PG warehouse. Send /stop anytime to turn them off.",
      });
    }
    return NextResponse.json({ ok: true });
  }

  if (text === "/stop") {
    await serviceClient
      .from("profiles")
      .update({
        telegram_chat_id: null,
        telegram_connect_token: null,
        telegram_connect_expires_at: null,
      })
      .eq("telegram_chat_id", chatIdStr);

    await sendTelegramMessage({
      chatId: chatIdStr,
      message:
        "Telegram parcel alerts turned off. You can reconnect anytime from your Not At Gate dashboard.",
    });
  }

  return NextResponse.json({ ok: true });
}
