import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  DEFAULT_CLOSE_TIME,
  DEFAULT_OPEN_TIME,
  DEFAULT_SLOT_CAPACITY,
  findAvailableWindowsInRange,
} from "@/lib/scheduling/slots";
import type { Profile } from "@/types/database";

const bookSchema = z.object({
  parcelId: z.string().uuid("Invalid parcel ID"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  startTimeIst: z.string().regex(/^\d{2}:\d{2}$/, "Start time must be HH:mm"),
  endTimeIst: z.string().regex(/^\d{2}:\d{2}$/, "End time must be HH:mm").optional(),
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
    profile.role !== "student" ||
    !isAccountApprovedAndCurrent(profile)
  ) {
    return NextResponse.json(
      { error: "Only approved students can schedule delivery slots." },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`sched-book:${user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many booking requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = bookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid booking details" },
      { status: 400 }
    );
  }

  const { parcelId, date, startTimeIst, endTimeIst } = parsed.data;

  // Verify strict parcel ownership using RLS-bound client.
  const { data: parcel } = await supabase
    .from("parcels")
    .select("id, hostel_id, tracking_number, status")
    .eq("id", parcelId)
    .eq("student_id", user.id)
    .single<{
      id: string;
      hostel_id: string;
      tracking_number: string;
      status: string;
    }>();

  if (!parcel) {
    return NextResponse.json({ error: "Parcel not found." }, { status: 404 });
  }

  const serviceClient = createServiceRoleClient();
  const dayStartIso = new Date(`${date}T00:00:00+05:30`).toISOString();
  const dayEndIso = new Date(`${date}T23:59:59+05:30`).toISOString();

  const [{ data: hostel }, { data: existingSlots }, { count: activeRunners }] =
    await Promise.all([
      serviceClient
        .from("hostels")
        .select("delivery_open_time, delivery_close_time, max_slot_capacity")
        .eq("id", parcel.hostel_id)
        .single<{
          delivery_open_time?: string;
          delivery_close_time?: string;
          max_slot_capacity?: number;
        }>(),
      serviceClient
        .from("delivery_slots")
        .select("parcel_id, starts_at, ends_at")
        .eq("hostel_id", parcel.hostel_id)
        .eq("status", "booked")
        .lt("starts_at", dayEndIso)
        .gt("ends_at", dayStartIso),
      serviceClient
        .from("hostel_staff_assignments")
        .select("user_id", { count: "exact", head: true })
        .eq("hostel_id", parcel.hostel_id)
        .eq("assignment_role", "delivery_runner"),
    ]);

  const openTime = (hostel?.delivery_open_time ?? DEFAULT_OPEN_TIME).slice(0, 5);
  const closeTime = (hostel?.delivery_close_time ?? DEFAULT_CLOSE_TIME).slice(0, 5);
  const maxCapacity = hostel?.max_slot_capacity ?? DEFAULT_SLOT_CAPACITY;
  const capacity =
    (activeRunners ?? 0) > 0
      ? Math.min(maxCapacity, (activeRunners ?? 0) * 6)
      : maxCapacity;

  const evalResult = findAvailableWindowsInRange({
    dateStr: date,
    rangeStartIst: startTimeIst,
    rangeEndIst: endTimeIst ?? startTimeIst,
    openTime,
    closeTime,
    capacity,
    existingSlots: existingSlots ?? [],
    excludeParcelId: parcelId,
  });

  if (!evalResult.recommended) {
    return NextResponse.json(
      {
        error:
          evalResult.requested[0]?.reason ??
          "No available 1-hour delivery window found in that range.",
        alternatives: evalResult.alternatives,
      },
      { status: 409 }
    );
  }

  const chosen = evalResult.recommended;

  // Authoritative booking inside PostgreSQL RPC (enforces RLS, hours, capacity, and rescheduling).
  const { data: slotId, error: rpcError } = await supabase.rpc(
    "book_delivery_slot",
    {
      p_parcel_id: parcelId,
      p_starts_at: chosen.startsAt,
      p_ends_at: chosen.endsAt,
    }
  );

  if (rpcError) {
    return NextResponse.json(
      {
        error: rpcError.message,
        alternatives: evalResult.alternatives,
      },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    slotId,
    parcelId,
    trackingNumber: parcel.tracking_number,
    startsAt: chosen.startsAt,
    endsAt: chosen.endsAt,
    label: chosen.label,
    date,
  });
}
