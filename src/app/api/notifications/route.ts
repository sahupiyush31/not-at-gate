import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sendNotificationEmail } from "@/lib/notifications/resend";
import { sendTelegramStaffAlert } from "@/lib/notifications/telegram";
import type { Parcel, Profile } from "@/types/database";

const notifySchema = z.object({
  event: z.enum([
    "slot_confirmed",
    "urgent_acknowledged",
    "parcel_delivered",
    "staff_status_updated",
  ]),
  parcelId: z.string().uuid().optional(),
  trackingNumber: z.string().max(80).optional(),
  hostelName: z.string().max(120).optional(),
  slotWindow: z.string().max(80).optional(),
  recipientEmail: z.string().email().optional(),
  staffRoleLabel: z.string().max(40).optional(),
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

  if (!profile || !isAccountApprovedAndCurrent(profile)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rl = checkRateLimit(`notify:${user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many notification requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = notifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const data = parsed.data;
  const tasks: Promise<unknown>[] = [];

  if (
    data.event === "slot_confirmed" ||
    data.event === "urgent_acknowledged"
  ) {
    if (profile.role !== "student") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!data.parcelId) {
      return NextResponse.json(
        { error: "parcelId is required" },
        { status: 400 }
      );
    }

    // Verify strict ownership and fetch authoritative parcel metadata from DB.
    const { data: parcel } = await supabase
      .from("parcels")
      .select("id, student_id, hostel_id, tracking_number, status")
      .eq("id", data.parcelId)
      .eq("student_id", user.id)
      .single<
        Pick<
          Parcel,
          "id" | "student_id" | "hostel_id" | "tracking_number" | "status"
        >
      >();

    if (!parcel) {
      return NextResponse.json({ error: "Parcel not found" }, { status: 404 });
    }

    const { data: hostel } = await supabase
      .from("hostels")
      .select("name")
      .eq("id", parcel.hostel_id)
      .single<{ name: string }>();

    tasks.push(
      sendNotificationEmail({
        to: profile.email,
        event: data.event,
        trackingNumber: parcel.tracking_number,
        hostelName: hostel?.name,
        slotWindow:
          data.event === "slot_confirmed" ? data.slotWindow : undefined,
        idempotencyKey: `${data.event}-${parcel.id}`,
      })
    );

    if (data.event === "urgent_acknowledged") {
      const safeTracking = parcel.tracking_number.slice(0, 60);
      const safeHostel = (hostel?.name ?? "Hostel Hub").slice(0, 80);
      tasks.push(
        sendTelegramStaffAlert({
          message: `🚨 DELIVER NOW requested for parcel ${safeTracking} at ${safeHostel}.`,
        })
      );
    }
  } else if (data.event === "parcel_delivered") {
    if (profile.role !== "delivery_runner") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!data.parcelId) {
      return NextResponse.json(
        { error: "parcelId is required" },
        { status: 400 }
      );
    }

    // Verify runner assignment and delivered status; derive recipientEmail from DB.
    const { data: parcel } = await supabase
      .from("parcels")
      .select("id, runner_id, hostel_id, tracking_number, recipient_email, status")
      .eq("id", data.parcelId)
      .eq("runner_id", user.id)
      .eq("status", "delivered")
      .single<
        Pick<
          Parcel,
          | "id"
          | "runner_id"
          | "hostel_id"
          | "tracking_number"
          | "recipient_email"
          | "status"
        >
      >();

    if (!parcel) {
      return NextResponse.json(
        { error: "Delivered parcel not found for this runner" },
        { status: 404 }
      );
    }

    const { data: hostel } = await supabase
      .from("hostels")
      .select("name")
      .eq("id", parcel.hostel_id)
      .single<{ name: string }>();

    tasks.push(
      sendNotificationEmail({
        to: parcel.recipient_email,
        event: "parcel_delivered",
        trackingNumber: parcel.tracking_number,
        hostelName: hostel?.name,
        idempotencyKey: `parcel_delivered-${parcel.id}`,
      })
    );
  } else if (data.event === "staff_status_updated") {
    if (profile.role !== "super_admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!data.recipientEmail) {
      return NextResponse.json(
        { error: "recipientEmail is required" },
        { status: 400 }
      );
    }

    // Verify target user exists in profiles and derive role label from DB.
    const serviceClient = createServiceRoleClient();
    const { data: targetProfile } = await serviceClient
      .from("profiles")
      .select("email, role")
      .eq("email", data.recipientEmail.toLowerCase().trim())
      .single<Pick<Profile, "email" | "role">>();

    if (!targetProfile) {
      return NextResponse.json({ error: "Recipient not found" }, { status: 404 });
    }

    tasks.push(
      sendNotificationEmail({
        to: targetProfile.email,
        event: "staff_status_updated",
        staffRoleLabel: targetProfile.role.replaceAll("_", " "),
      })
    );
  }

  await Promise.allSettled(tasks);

  return NextResponse.json({ ok: true });
}
