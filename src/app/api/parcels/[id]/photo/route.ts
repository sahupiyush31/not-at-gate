import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { Parcel, Profile } from "@/types/database";

const BUCKET = "parcel-photos";
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

function detectImageType(
  bytes: Uint8Array
): { mime: "image/jpeg" | "image/png" | "image/webp"; ext: "jpg" | "png" | "webp" } | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // PNG: 89 50 4E 47
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { mime: "image/png", ext: "png" };
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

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

  if (!profile || !isAccountApprovedAndCurrent(profile)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Strictly RLS-scoped parcel read ensures only owning student or assigned staff can view.
  const { data: parcel } = await supabase
    .from("parcels")
    .select("id, photo_storage_path")
    .eq("id", parcelId)
    .single<Pick<Parcel, "id" | "photo_storage_path">>();

  if (!parcel || !parcel.photo_storage_path) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }

  const serviceClient = createServiceRoleClient();
  const { data, error } = await serviceClient.storage
    .from(BUCKET)
    .createSignedUrl(parcel.photo_storage_path, 60);

  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: "Unable to load photo URL" },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { url: data.signedUrl },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(
  request: Request,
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
    profile.role !== "caretaker" ||
    !isAccountApprovedAndCurrent(profile)
  ) {
    return NextResponse.json(
      { error: "Only approved caretakers can upload parcel photos." },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`parcel-photo:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many uploads. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  // Confirm caretaker has RLS visibility of this parcel.
  const { data: parcel } = await supabase
    .from("parcels")
    .select("id, hostel_id")
    .eq("id", parcelId)
    .single<Pick<Parcel, "id" | "hostel_id">>();

  if (!parcel) {
    return NextResponse.json({ error: "Parcel not found" }, { status: 404 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form" }, { status: 400 });
  }

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Photo file is required" }, { status: 400 });
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return NextResponse.json(
      { error: "Photo must be 5 MB or smaller." },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageType(bytes);
  if (!detected) {
    return NextResponse.json(
      { error: "Only JPEG, PNG, or WebP photos are allowed." },
      { status: 400 }
    );
  }

  const storagePath = `${parcel.hostel_id}/${parcel.id}-${Date.now()}.${detected.ext}`;
  const serviceClient = createServiceRoleClient();

  const { error: uploadError } = await serviceClient.storage
    .from(BUCKET)
    .upload(storagePath, bytes, {
      contentType: detected.mime,
      upsert: false,
    });

  if (uploadError) {
    console.error("[parcel-photo] upload error", { message: uploadError.message });
    return NextResponse.json(
      { error: "Failed to store parcel photo." },
      { status: 500 }
    );
  }

  const { error: dbError } = await serviceClient
    .from("parcels")
    .update({ photo_storage_path: storagePath })
    .eq("id", parcel.id);

  if (dbError) {
    await serviceClient.storage.from(BUCKET).remove([storagePath]);
    return NextResponse.json(
      { error: "Failed to link parcel photo." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, path: storagePath }, { status: 201 });
}
