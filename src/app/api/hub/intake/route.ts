import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { encryptPin, generatePin } from "@/lib/security/pin";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  sendTelegramMessage,
  sendTelegramStaffAlert,
} from "@/lib/notifications/telegram";
import type { Profile } from "@/types/database";

const intakeSchema = z.object({
  studentEmail: z
    .string()
    .trim()
    .email("Enter a valid recipient email"),
  hostelId: z.string().uuid("Select a valid hostel hub"),
  roomLabel: z.string().trim().min(1, "Room label is required").max(40),
  trackingNumber: z
    .string()
    .trim()
    .min(2, "Tracking number is required")
    .max(80),
  carrier: z.string().trim().max(60).optional(),
});

export async function POST(request: Request) {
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
    profile.role !== "caretaker" ||
    !isAccountApprovedAndCurrent(profile)
  ) {
    return NextResponse.json(
      { error: "Only approved caretakers with current verification can log parcel intake" },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`intake:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many intake requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = intakeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  const { studentEmail, hostelId, roomLabel, trackingNumber, carrier } =
    parsed.data;

  let pin: string;
  let pinCiphertext: string;
  try {
    pin = generatePin();
    pinCiphertext = encryptPin(pin);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Server PIN encryption is not configured",
      },
      { status: 500 }
    );
  }

  const { data: parcelId, error: rpcError } = await supabase.rpc(
    "intake_parcel",
    {
      p_student_email: studentEmail.toLowerCase(),
      p_hostel_id: hostelId,
      p_room_label: roomLabel,
      p_tracking_number: trackingNumber,
      p_carrier: carrier ?? "",
      p_pin: pin,
      p_pin_ciphertext: pinCiphertext,
    }
  );

  if (rpcError || !parcelId) {
    return NextResponse.json(
      { error: rpcError?.message ?? "Failed to log parcel intake" },
      { status: 400 }
    );
  }

  const { data: hostel } = await supabase
    .from("hostels")
    .select("name")
    .eq("id", hostelId)
    .single<{ name: string }>();

  // Fire-and-forget Telegram alerts (staff hub + linked student, never includes 4-digit PIN).
  const alertTasks: Promise<unknown>[] = [
    sendTelegramStaffAlert({
      message: `📦 New parcel logged at ${hostel?.name ?? "Hostel Hub"} (${trackingNumber}). Ready for dispatch.`,
    }),
  ];

  try {
    const serviceClient = createServiceRoleClient();
    const { data: recipient } = await serviceClient
      .from("profiles")
      .select("telegram_chat_id")
      .eq("email", studentEmail.toLowerCase())
      .single<{ telegram_chat_id: string | null }>();

    if (recipient?.telegram_chat_id) {
      const safeHostel = hostel?.name ?? "your hostel warehouse";
      alertTasks.push(
        sendTelegramMessage({
          chatId: recipient.telegram_chat_id,
          message: `📦 Parcel waiting! ${trackingNumber} is kept in the warehouse of ${safeHostel} (Room ${roomLabel}). Open Not At Gate to book a 5 PM–10 PM IST slot or tap Deliver Now! (Your 4-digit PIN stays only inside the app.)`,
        })
      );
    }
  } catch {
    // Do not fail intake if optional student Telegram lookup fails.
  }

  await Promise.allSettled(alertTasks);

  return NextResponse.json({ parcelId }, { status: 201 });
}
