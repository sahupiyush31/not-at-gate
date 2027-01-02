import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  DEFAULT_CLOSE_TIME,
  DEFAULT_OPEN_TIME,
  DEFAULT_SLOT_CAPACITY,
  findAvailableWindowsInRange,
  getTodayDateIst,
} from "@/lib/scheduling/slots";
import type { Profile } from "@/types/database";

export async function GET(request: Request) {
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

  const rl = checkRateLimit(`sched-avail:${user.id}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many availability checks. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const hostelId = searchParams.get("hostelId") ?? "";
  const dateStr = searchParams.get("date") ?? getTodayDateIst();
  const startTime = searchParams.get("startTime") ?? "11:00";
  const endTime = searchParams.get("endTime") ?? "12:00";
  const excludeParcelId = searchParams.get("excludeParcelId") ?? undefined;

  if (!/^[0-9a-f-]{36}$/i.test(hostelId)) {
    return NextResponse.json({ error: "Valid hostelId is required." }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return NextResponse.json({ error: "Date must be YYYY-MM-DD." }, { status: 400 });
  }

  const serviceClient = createServiceRoleClient();
  const dayStartIso = new Date(`${dateStr}T00:00:00+05:30`).toISOString();
  const dayEndIso = new Date(`${dateStr}T23:59:59+05:30`).toISOString();

  const [{ data: hostel }, { data: existingSlots }, { count: activeRunners }] =
    await Promise.all([
      serviceClient
        .from("hostels")
        .select("id, name, delivery_open_time, delivery_close_time, max_slot_capacity")
        .eq("id", hostelId)
        .single<{
          id: string;
          name: string;
          delivery_open_time?: string;
          delivery_close_time?: string;
          max_slot_capacity?: number;
        }>(),
      serviceClient
        .from("delivery_slots")
        .select("parcel_id, starts_at, ends_at")
        .eq("hostel_id", hostelId)
        .eq("status", "booked")
        .lt("starts_at", dayEndIso)
        .gt("ends_at", dayStartIso),
      serviceClient
        .from("hostel_staff_assignments")
        .select("user_id", { count: "exact", head: true })
        .eq("hostel_id", hostelId)
        .eq("assignment_role", "delivery_runner"),
    ]);

  const openTime = (hostel?.delivery_open_time ?? DEFAULT_OPEN_TIME).slice(0, 5);
  const closeTime = (hostel?.delivery_close_time ?? DEFAULT_CLOSE_TIME).slice(0, 5);
  const maxCapacity = hostel?.max_slot_capacity ?? DEFAULT_SLOT_CAPACITY;
  const runnerCount = activeRunners ?? 0;
  const capacity =
    runnerCount > 0 ? Math.min(maxCapacity, runnerCount * 6) : maxCapacity;

  const result = findAvailableWindowsInRange({
    dateStr,
    rangeStartIst: startTime,
    rangeEndIst: endTime,
    openTime,
    closeTime,
    capacity,
    existingSlots: existingSlots ?? [],
    excludeParcelId,
  });

  return NextResponse.json(
    {
      hostelId,
      date: dateStr,
      operatingHours: { openTime, closeTime },
      capacity,
      activeRunners: runnerCount,
      ...result,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
