import crypto from "crypto";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { sendTelegramMessage } from "@/lib/notifications/telegram";

function isAuthorizedCron(request: Request): boolean {
  const expected =
    process.env.CRON_SECRET?.trim() ||
    process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const authHeader = request.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : request.headers.get("x-cron-secret")?.trim() ?? "";
  if (!expected || !bearer) return false;
  const a = Buffer.from(bearer);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Triggered every 5-10 minutes by a FREE scheduler (UptimeRobot, cron-job.org, or GitHub Actions).
 * Sends a 1-tap Telegram reminder 30 minutes before each booked delivery window.
 */
async function handleReminders(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const now = Date.now();
  const minWindow = new Date(now + 20 * 60_000).toISOString();
  const maxWindow = new Date(now + 35 * 60_000).toISOString();
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://notatgate.onrender.com"
  ).replace(/\/+$/, "");

  const serviceClient = createServiceRoleClient();
  const { data: slots, error } = await serviceClient
    .from("delivery_slots")
    .select("id, parcel_id, student_id, hostel_id, starts_at, ends_at")
    .eq("status", "booked")
    .is("reminder_sent_at", null)
    .gte("starts_at", minWindow)
    .lte("starts_at", maxWindow);

  if (error) {
    console.error("[telegram/reminders] query error", { message: error.message });
    return NextResponse.json({ error: "Query failed" }, { status: 500 });
  }

  const due = slots ?? [];
  let sentCount = 0;

  for (const slot of due) {
    const [{ data: profile }, { data: parcel }, { data: hostel }] =
      await Promise.all([
        serviceClient
          .from("profiles")
          .select("telegram_chat_id")
          .eq("id", slot.student_id)
          .single<{ telegram_chat_id: string | null }>(),
        serviceClient
          .from("parcels")
          .select("tracking_number, room_label")
          .eq("id", slot.parcel_id)
          .single<{ tracking_number: string; room_label: string }>(),
        serviceClient
          .from("hostels")
          .select("name")
          .eq("id", slot.hostel_id)
          .single<{ name: string }>(),
      ]);

    if (!profile?.telegram_chat_id || !parcel) continue;

    const startTimeIst = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(slot.starts_at));

    const endTimeIst = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(slot.ends_at));

    const res = await sendTelegramMessage({
      chatId: profile.telegram_chat_id,
      message: `⏰ Delivery reminder (~30 min): Parcel ${parcel.tracking_number} from ${hostel?.name ?? "your hostel hub"} is scheduled for ${startTimeIst}–${endTimeIst} IST (Room ${parcel.room_label}). Keep your 4-digit PIN ready inside the app.`,
      replyMarkup: {
        inline_keyboard: [
          [
            {
              text: "Open My Parcels & PIN",
              url: `${siteUrl}/dashboard`,
            },
          ],
        ],
      },
    });

    if (res.sent) {
      await serviceClient
        .from("delivery_slots")
        .update({ reminder_sent_at: new Date().toISOString() })
        .eq("id", slot.id);
      sentCount += 1;
    }
  }

  return NextResponse.json({ ok: true, checked: due.length, sent: sentCount });
}

export async function POST(request: Request) {
  return handleReminders(request);
}

export async function GET(request: Request) {
  return handleReminders(request);
}
