import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { decryptPin } from "@/lib/security/pin";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { Parcel, Profile } from "@/types/database";

export async function GET(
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

  const rl = checkRateLimit(`pin:${user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many PIN requests. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  // Verify strict parcel ownership using the user's RLS-bound client.
  const { data: parcel, error: parcelError } = await supabase
    .from("parcels")
    .select("id, student_id, status")
    .eq("id", parcelId)
    .eq("student_id", user.id)
    .single<Pick<Parcel, "id" | "student_id" | "status">>();

  if (parcelError || !parcel) {
    return NextResponse.json({ error: "Parcel not found" }, { status: 404 });
  }

  if (parcel.status === "delivered" || parcel.status === "cancelled") {
    return NextResponse.json(
      { error: "PIN is no longer active for completed parcels" },
      { status: 410 }
    );
  }

  // Read encrypted PIN using server-only service role client.
  const serviceClient = createServiceRoleClient();
  const { data: secret, error: secretError } = await serviceClient
    .from("parcel_secrets")
    .select("pin_ciphertext, pin_expires_at, locked_until")
    .eq("parcel_id", parcelId)
    .single<{
      pin_ciphertext: string;
      pin_expires_at: string;
      locked_until: string | null;
    }>();

  if (secretError || !secret) {
    return NextResponse.json({ error: "PIN not available" }, { status: 404 });
  }

  if (new Date(secret.pin_expires_at) <= new Date()) {
    return NextResponse.json({ error: "PIN has expired" }, { status: 410 });
  }

  try {
    const pin = decryptPin(secret.pin_ciphertext);
    return NextResponse.json(
      {
        pin,
        expiresAt: secret.pin_expires_at,
        lockedUntil: secret.locked_until,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to decrypt PIN" },
      { status: 500 }
    );
  }
}
