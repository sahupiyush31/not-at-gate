import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sendTelegramStaffAlert } from "@/lib/notifications/telegram";
import type { Parcel, Profile } from "@/types/database";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: parcelId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(parcelId)) {
    return NextResponse.json({ error: "Invalid parcel ID" }, { status: 400 });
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
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rl = checkRateLimit(`collect:${user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { data: parcel } = await supabase
    .from("parcels")
    .select("id, tracking_number, hostel_id, room_label")
    .eq("id", parcelId)
    .eq("student_id", user.id)
    .single<Pick<Parcel, "id" | "tracking_number" | "hostel_id" | "room_label">>();

  if (!parcel) {
    return NextResponse.json({ error: "Parcel not found" }, { status: 404 });
  }

  const { error: rpcError } = await supabase.rpc("confirm_parcel_collected", {
    p_parcel_id: parcelId,
  });

  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 400 });
  }

  const { data: hostel } = await supabase
    .from("hostels")
    .select("name")
    .eq("id", parcel.hostel_id)
    .single<{ name: string }>();

  // Optional ₹0 Telegram notification for caretaker/runner staff group.
  await Promise.allSettled([
    sendTelegramStaffAlert({
      message: `✅ Student confirmed collection: ${parcel.tracking_number} (${hostel?.name ?? "Hostel Hub"}, Room ${parcel.room_label}).`,
    }),
  ]);

  return NextResponse.json({ ok: true, status: "delivered" });
}
