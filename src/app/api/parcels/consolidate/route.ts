import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { decryptPin, encryptPin } from "@/lib/security/pin";
import { buildConsolidationGroupId } from "@/lib/parcels/consolidation";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { DeliverySlot, Parcel, Profile } from "@/types/database";

const consolidateSchema = z.object({
  parcelId: z.string().uuid(),
  startsAt: z.string().min(10),
});

/**
 * Consolidates multiple pending parcels belonging to the same student and
 * same delivery window under a single consolidation_group_id and shared 4-digit PIN.
 */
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
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rl = checkRateLimit(`consolidate:${user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many consolidation requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = consolidateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const serviceClient = createServiceRoleClient();
  const { data: leadParcel } = await serviceClient
    .from("parcels")
    .select("id, student_id, hostel_id, status")
    .eq("id", parsed.data.parcelId)
    .eq("student_id", user.id)
    .single<Pick<Parcel, "id" | "student_id" | "hostel_id" | "status">>();

  if (!leadParcel) {
    return NextResponse.json({ error: "Parcel not found" }, { status: 404 });
  }

  const { data: matchingSlots } = await serviceClient
    .from("delivery_slots")
    .select("parcel_id, starts_at")
    .eq("student_id", user.id)
    .eq("hostel_id", leadParcel.hostel_id)
    .eq("status", "booked")
    .eq("starts_at", parsed.data.startsAt)
    .returns<Array<Pick<DeliverySlot, "parcel_id" | "starts_at">>>();

  const parcelIds = Array.from(
    new Set((matchingSlots ?? []).map((s) => s.parcel_id))
  );

  if (parcelIds.length < 2) {
    return NextResponse.json({ ok: true, consolidatedCount: parcelIds.length });
  }

  const groupId = buildConsolidationGroupId(
    user.id,
    leadParcel.hostel_id,
    parsed.data.startsAt
  );

  // Use the first parcel's secret as the authoritative shared PIN for the batch.
  const anchorId = parcelIds[0];
  const { data: anchorSecret } = await serviceClient
    .from("parcel_secrets")
    .select("pin_hash, pin_ciphertext, pin_expires_at")
    .eq("parcel_id", anchorId)
    .single<{
      pin_hash: string;
      pin_ciphertext: string;
      pin_expires_at: string;
    }>();

  if (!anchorSecret) {
    return NextResponse.json({ ok: true, consolidatedCount: 0 });
  }

  // Re-encrypt under the active versioned key format (v1:...) so rotated keys stay clean.
  let sharedCiphertext = anchorSecret.pin_ciphertext;
  try {
    const plainPin = decryptPin(anchorSecret.pin_ciphertext);
    sharedCiphertext = encryptPin(plainPin);
  } catch {
    // Keep existing ciphertext if decryption is unavailable in this environment.
  }

  await serviceClient
    .from("parcels")
    .update({ consolidation_group_id: groupId })
    .in("id", parcelIds)
    .eq("student_id", user.id);

  await serviceClient
    .from("parcel_secrets")
    .update({
      pin_hash: anchorSecret.pin_hash,
      pin_ciphertext: sharedCiphertext,
      pin_expires_at: anchorSecret.pin_expires_at,
    })
    .in("parcel_id", parcelIds);

  return NextResponse.json({
    ok: true,
    groupId,
    consolidatedCount: parcelIds.length,
    parcelIds,
  });
}
