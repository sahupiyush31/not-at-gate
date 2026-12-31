import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { Profile } from "@/types/database";

const TOKEN_TTL_MS = 30 * 60_000;

function getBotUsername(): string | null {
  const raw = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "");
  if (!raw || raw.includes("YOUR_BOT_USERNAME")) return null;
  return raw;
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const serviceClient = createServiceRoleClient();
  const { data: profile } = await serviceClient
    .from("profiles")
    .select("telegram_chat_id")
    .eq("id", user.id)
    .single<{ telegram_chat_id: string | null }>();

  return NextResponse.json(
    {
      connected: Boolean(profile?.telegram_chat_id),
      botConfigured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN &&
          !process.env.TELEGRAM_BOT_TOKEN.includes("YOUR_BOT_TOKEN") &&
          getBotUsername()
      ),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST() {
  const botUsername = getBotUsername();
  if (!botUsername || !process.env.TELEGRAM_BOT_TOKEN) {
    return NextResponse.json(
      {
        error:
          "Telegram bot is not configured on this server yet (set TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME).",
      },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single<Profile>();

  if (
    !profile ||
    profile.role !== "student" ||
    !isAccountApprovedAndCurrent(profile)
  ) {
    return NextResponse.json(
      { error: "Only approved students can link Telegram parcel alerts." },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`tg-connect:${user.id}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many connect attempts. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const token = crypto.randomBytes(18).toString("base64url");
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();

  const serviceClient = createServiceRoleClient();
  const { error } = await serviceClient
    .from("profiles")
    .update({
      telegram_connect_token: token,
      telegram_connect_expires_at: expiresAt,
    })
    .eq("id", user.id);

  if (error) {
    console.error("[telegram/connect] token save error", {
      message: error.message,
    });
    return NextResponse.json(
      { error: "Failed to prepare Telegram link. Please try again." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      deepLink: `https://t.me/${botUsername}?start=${encodeURIComponent(token)}`,
      expiresAt,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const serviceClient = createServiceRoleClient();
  const { error } = await serviceClient
    .from("profiles")
    .update({
      telegram_chat_id: null,
      telegram_connect_token: null,
      telegram_connect_expires_at: null,
    })
    .eq("id", user.id);

  if (error) {
    return NextResponse.json(
      { error: "Failed to disconnect Telegram." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, connected: false });
}
