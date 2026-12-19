import type { Metadata } from "next";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { isValidRequestedRole } from "@/lib/security/kyc";
import { PendingVerificationClient } from "@/components/dashboards/PendingVerificationClient";
import type { RequestedRole, VerificationDocument } from "@/types/database";

export const metadata: Metadata = {
  title: "Verification & Approval — Not At Gate",
  description:
    "Upload required verification documents and wait for Super Admin approval.",
};

export default async function PendingStaffPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string }>;
}) {
  const { userId, email, profile } = await requireRole(["pending_staff"]);
  const params = await searchParams;
  const cookieStore = await cookies();
  const cookieRole = cookieStore.get("nag_requested_role")?.value ?? "";

  let initialRole: RequestedRole = "student";
  if (params.role && isValidRequestedRole(params.role)) {
    initialRole = params.role;
  } else if (profile.requested_role && isValidRequestedRole(profile.requested_role)) {
    initialRole = profile.requested_role;
  } else if (isValidRequestedRole(cookieRole)) {
    initialRole = cookieRole;
  }

  const supabase = await createClient();
  const { data: docs, error } = await supabase
    .from("verification_documents")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .returns<VerificationDocument[]>();

  if (error) {
    console.error("[PendingStaffPage] verification_documents query error", {
      message: error.message,
    });
  }

  return (
    <PendingVerificationClient
      email={email}
      profile={profile}
      initialRole={initialRole}
      initialDocs={docs ?? []}
    />
  );
}
