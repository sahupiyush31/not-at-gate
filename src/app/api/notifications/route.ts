import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { sendNotificationEmail } from "@/lib/notifications/resend";
import { sendTelegramStaffAlert } from "@/lib/notifications/telegram";
import type { Profile } from "@/types/database";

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
    .select("role, email")
    .eq("id", user.id)
    .single<Pick<Profile, "role" | "email">>();

  if (!profile) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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

  // Enforce role-based notification permissions so endpoint cannot be abused.
  if (
    (data.event === "slot_confirmed" || data.event === "urgent_acknowledged") &&
    profile.role !== "student"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (
    data.event === "parcel_delivered" &&
    profile.role !== "delivery_runner"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (
    data.event === "staff_status_updated" &&
    profile.role !== "super_admin"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const targetEmail =
    data.event === "slot_confirmed" || data.event === "urgent_acknowledged"
      ? profile.email
      : data.recipientEmail;

  const tasks: Promise<unknown>[] = [];

  if (targetEmail) {
    tasks.push(
      sendNotificationEmail({
        to: targetEmail,
        event: data.event,
        trackingNumber: data.trackingNumber,
        hostelName: data.hostelName,
        slotWindow: data.slotWindow,
        staffRoleLabel: data.staffRoleLabel,
        idempotencyKey: data.parcelId
          ? `${data.event}-${data.parcelId}`
          : undefined,
      })
    );
  }

  if (data.event === "urgent_acknowledged") {
    tasks.push(
      sendTelegramStaffAlert({
        message: `🚨 DELIVER NOW requested for parcel ${data.trackingNumber ?? ""} at ${data.hostelName ?? "Hostel Hub"}.`,
      })
    );
  }

  await Promise.allSettled(tasks);

  return NextResponse.json({ ok: true });
}
