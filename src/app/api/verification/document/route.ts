import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { Profile, VerificationDocument } from "@/types/database";

const BUCKET_NAME = "verification-documents";
const SAFE_PATH_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(aadhaar|fee_receipt|id_card|pan)-\d+\.(jpg|pdf)$/i;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const path = (searchParams.get("path") ?? "").trim();

  if (
    !path ||
    path.includes("..") ||
    path.includes("\\") ||
    path.startsWith("/") ||
    !SAFE_PATH_REGEX.test(path)
  ) {
    return NextResponse.json({ error: "Invalid document path" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`doc:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many document requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single<Profile>();

  if (!profile) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ownerFolder = path.split("/")[0];
  const isOwner = ownerFolder === user.id;
  const isSuperAdmin =
    profile.role === "super_admin" && isAccountApprovedAndCurrent(profile);

  if (!isOwner && !isSuperAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Confirm exact document record exists in DB under the caller's RLS scope.
  const { data: docRecord, error: docError } = await supabase
    .from("verification_documents")
    .select("storage_path")
    .eq("storage_path", path)
    .single<Pick<VerificationDocument, "storage_path">>();

  if (docError || !docRecord) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const serviceClient = createServiceRoleClient();
  const { data, error } = await serviceClient.storage
    .from(BUCKET_NAME)
    .createSignedUrl(docRecord.storage_path, 60);

  if (error || !data?.signedUrl) {
    console.error("[verification/document] signed url error", {
      message: error?.message,
    });
    return NextResponse.json(
      { error: "Unable to generate secure document link" },
      { status: 404 }
    );
  }

  return NextResponse.redirect(data.signedUrl, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
