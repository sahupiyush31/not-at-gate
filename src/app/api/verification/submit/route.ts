import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import {
  MAX_KYC_FILE_BYTES,
  REQUIRED_DOCS_BY_ROLE,
  detectAllowedFileType,
  isAtLeast18,
  isValidRequestedRole,
  DOC_LABELS,
} from "@/lib/security/kyc";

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
  const validatedUploads: Array<{
    docType: (typeof requiredDocs)[number];
    bytes: Buffer;
    mime: "image/jpeg" | "application/pdf";
    ext: "jpg" | "pdf";
    originalName: string;
  }> = [];

  for (const docType of requiredDocs) {
    const entry = formData.get(docType);
    if (!(entry instanceof File) || entry.size === 0) {
      return NextResponse.json(
        { error: `Please upload your ${DOC_LABELS[docType]} (JPEG or PDF).` },
        { status: 400 }
      );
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
  const timestamp = Date.now();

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

  const { error: profileError } = await serviceClient
    .from("profiles")
    .update({
      requested_role: requestedRoleRaw,
      date_of_birth: isStaffRole ? dobRaw : null,
      is_adult_confirmed: isStaffRole ? isAdultConfirmed : false,
      verification_status: "pending",
    })
    .eq("id", user.id);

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
    message:
      "Documents submitted securely. Your account is now waiting for Super Admin approval.",
  });
}
