import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import {
  DOC_LABELS,
  MAX_KYC_FILE_BYTES,
  OPTIONAL_DOCS_BY_ROLE,
  REQUIRED_DOCS_BY_ROLE,
  detectAllowedFileType,
  isAtLeast18,
  isValidRequestedRole,
} from "@/lib/security/kyc";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { Profile, VerificationDocType } from "@/types/database";

const BUCKET_NAME = "verification-documents";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`kyc-submit:${user.id}`, 10, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many document submissions. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid multipart form upload" },
      { status: 400 }
    );
  }

  const requestedRoleRaw = String(formData.get("requestedRole") ?? "").trim();
  if (!isValidRequestedRole(requestedRoleRaw)) {
    return NextResponse.json(
      { error: "Select a valid role (Student, Delivery Runner, or Caretaker)." },
      { status: 400 }
    );
  }

  const isStaffRole =
    requestedRoleRaw === "delivery_runner" || requestedRoleRaw === "caretaker";

  const dobRaw = String(formData.get("dateOfBirth") ?? "").trim();
  const isAdultConfirmed = formData.get("isAdultConfirmed") === "true";

  if (isStaffRole) {
    if (!isAdultConfirmed) {
      return NextResponse.json(
        { error: "You must confirm that you are 18 years or older." },
        { status: 400 }
      );
    }
    if (!isAtLeast18(dobRaw)) {
      return NextResponse.json(
        {
          error:
            "Delivery runners and warehouse caretakers must be at least 18 years old.",
        },
        { status: 400 }
      );
    }
  }

  const requiredDocs = REQUIRED_DOCS_BY_ROLE[requestedRoleRaw];
  const optionalDocs = OPTIONAL_DOCS_BY_ROLE[requestedRoleRaw];
  const allPossibleDocs: VerificationDocType[] = [
    ...requiredDocs,
    ...optionalDocs,
  ];

  const validatedUploads: Array<{
    docType: VerificationDocType;
    bytes: Buffer;
    mime: "image/jpeg" | "application/pdf";
    ext: "jpg" | "pdf";
    originalName: string;
  }> = [];

  for (const docType of allPossibleDocs) {
    const isRequired = requiredDocs.includes(docType);
    const entry = formData.get(docType);

    if (!(entry instanceof File) || entry.size === 0) {
      if (isRequired) {
        return NextResponse.json(
          { error: `Please upload your ${DOC_LABELS[docType]} (JPEG or PDF).` },
          { status: 400 }
        );
      }
      continue;
    }

    if (entry.size > MAX_KYC_FILE_BYTES) {
      return NextResponse.json(
        { error: `${DOC_LABELS[docType]} must be 5 MB or smaller.` },
        { status: 400 }
      );
    }

    const arrayBuffer = await entry.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const detected = detectAllowedFileType(bytes);
    if (!detected) {
      return NextResponse.json(
        {
          error: `${DOC_LABELS[docType]} must be a valid JPEG image or PDF document.`,
        },
        { status: 400 }
      );
    }

    const safeName = entry.name
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 80);

    validatedUploads.push({
      docType,
      bytes: Buffer.from(bytes),
      mime: detected.mime,
      ext: detected.ext,
      originalName: safeName || `${docType}.${detected.ext}`,
    });
  }

  const serviceClient = createServiceRoleClient();

  // Capture previous document paths before uploading new ones so we never lose
  // existing documents if a new upload fails mid-flight (atomic replacement).
  const { data: oldDocs } = await serviceClient
    .from("verification_documents")
    .select("storage_path")
    .eq("user_id", user.id)
    .returns<Array<{ storage_path: string }>>();

  const oldPaths = (oldDocs ?? []).map((d) => d.storage_path);
  const timestamp = Date.now();
  const uploadedPaths: string[] = [];

  for (const item of validatedUploads) {
    const storagePath = `${user.id}/${item.docType}-${timestamp}.${item.ext}`;

    const { error: uploadError } = await serviceClient.storage
      .from(BUCKET_NAME)
      .upload(storagePath, item.bytes, {
        contentType: item.mime,
        upsert: true,
        cacheControl: "private, max-age=0, no-store",
      });

    if (uploadError) {
      if (uploadedPaths.length > 0) {
        await serviceClient.storage.from(BUCKET_NAME).remove(uploadedPaths);
      }
      console.error("[verification/submit] storage upload error", {
        docType: item.docType,
        message: uploadError.message,
      });
      return NextResponse.json(
        {
          error: `Failed to securely store ${DOC_LABELS[item.docType]}. Please try again.`,
        },
        { status: 500 }
      );
    }

    uploadedPaths.push(storagePath);

    const { error: metaError } = await serviceClient
      .from("verification_documents")
      .upsert(
        {
          user_id: user.id,
          doc_type: item.docType,
          storage_path: storagePath,
          file_name: item.originalName,
          mime_type: item.mime,
          size_bytes: item.bytes.length,
        },
        { onConflict: "user_id,doc_type" }
      );

    if (metaError) {
      await serviceClient.storage.from(BUCKET_NAME).remove(uploadedPaths);
      console.error("[verification/submit] metadata upsert error", {
        docType: item.docType,
        message: metaError.message,
      });
      return NextResponse.json(
        { error: "Failed to save document metadata." },
        { status: 500 }
      );
    }
  }

  // Delete obsolete metadata rows for doc types not included in the new submission
  // (e.g., optional documents omitted on re-upload).
  const newDocTypes = validatedUploads.map((item) => item.docType);
  if (newDocTypes.length > 0) {
    await serviceClient
      .from("verification_documents")
      .delete()
      .eq("user_id", user.id)
      .not("doc_type", "in", `(${newDocTypes.join(",")})`);
  }

  // Now that all new uploads and metadata writes succeeded, remove old files.
  const pathsToRemove = oldPaths.filter((p) => !uploadedPaths.includes(p));
  if (pathsToRemove.length > 0) {
    await serviceClient.storage.from(BUCKET_NAME).remove(pathsToRemove);
  }

  const { data: currentProfile } = await serviceClient
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single<Pick<Profile, "role">>();

  const nextRole =
    currentProfile?.role === "super_admin" ? "super_admin" : "pending_staff";

  const updatePayload: Record<string, unknown> = {
    role: nextRole,
    requested_role: requestedRoleRaw,
    date_of_birth: isStaffRole ? dobRaw : null,
    is_adult_confirmed: isStaffRole ? isAdultConfirmed : false,
    verification_status: nextRole === "super_admin" ? "approved" : "pending",
    documents_submitted_at: new Date().toISOString(),
  };

  let { error: profileError } = await serviceClient
    .from("profiles")
    .update(updatePayload)
    .eq("id", user.id);

  // Fallback if migration 0006 has not been run yet (documents_submitted_at missing).
  if (profileError && profileError.message.includes("documents_submitted_at")) {
    delete updatePayload.documents_submitted_at;
    const retry = await serviceClient
      .from("profiles")
      .update(updatePayload)
      .eq("id", user.id);
    profileError = retry.error;
  }

  if (profileError) {
    console.error("[verification/submit] profile update error", {
      message: profileError.message,
    });
    return NextResponse.json(
      { error: "Documents uploaded, but failed to update application status." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: "Approval Pending — your documents have been submitted.",
  });
}
