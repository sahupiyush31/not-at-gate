import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  getCurrentUserWithProfile,
  getRoleHomePath,
  isAccountApprovedAndCurrent,
} from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { isDocumentExpired, isValidRequestedRole } from "@/lib/security/kyc";
import { PendingVerificationClient } from "@/components/dashboards/PendingVerificationClient";
import type { RequestedRole, VerificationDocument } from "@/types/database";

export const metadata: Metadata = {
  title: "Approval Pending — Not At Gate",
  description:
    "Upload required verification documents every 7 days and wait for Super Admin approval.",
};

export default async function PendingStaffPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string }>;
}) {
  const session = await getCurrentUserWithProfile();
  if (!session) {
    redirect("/login");
  }

  if (isAccountApprovedAndCurrent(session.profile)) {
    redirect(getRoleHomePath(session.profile.role));
  }

  const { userId, email, profile } = session;
  const params = await searchParams;
  const cookieStore = await cookies();
  const cookieRole = cookieStore.get("nag_requested_role")?.value ?? "";

  let initialRole: RequestedRole = "student";
  if (params.role && isValidRequestedRole(params.role)) {
    initialRole = params.role;
  } else if (
    profile.requested_role &&
    isValidRequestedRole(profile.requested_role)
  ) {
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

  const isExpired = isDocumentExpired(profile.documents_submitted_at);

  return (
    <PendingVerificationClient
      email={email}
      profile={profile}
      initialRole={initialRole}
      initialDocs={docs ?? []}
      isExpired={isExpired}
    />
  );
}
