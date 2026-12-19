import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { AdminDashboardClient } from "@/components/dashboards/AdminDashboardClient";
import type {
  AdminSystemHealth,
  Hostel,
  HostelStaffAssignment,
  Profile,
  VerificationDocument,
} from "@/types/database";

export const metadata: Metadata = {
  title: "Admin Verification & Hostels — Not At Gate",
  description:
    "Review uploaded KYC documents, approve students, runners, and caretakers, and manage hostel hubs.",
};

export default async function SuperAdminStaffPage() {
  const { email, profile } = await requireRole(["super_admin"]);
  const supabase = await createClient();
  const serviceClient = createServiceRoleClient();

  const [
    { data: accountProfiles, error: staffError },
    { data: hostels, error: hostelsError },
    { data: assignments, error: assignmentsError },
    { data: healthRows, error: healthError },
    { data: verificationDocs, error: docsError },
  ] = await Promise.all([
    serviceClient
      .from("profiles")
      .select("*")
      .in("role", ["pending_staff", "student", "delivery_runner", "caretaker"])
      .neq("verification_status", "rejected")
      .order("created_at", { ascending: false })
      .returns<Profile[]>(),
    supabase
      .from("hostels")
      .select("*")
      .order("name", { ascending: true })
      .returns<Hostel[]>(),
    supabase
      .from("hostel_staff_assignments")
      .select("*")
      .returns<HostelStaffAssignment[]>(),
    supabase.rpc("admin_system_health"),
    serviceClient
      .from("verification_documents")
      .select("*")
      .order("created_at", { ascending: false })
      .returns<VerificationDocument[]>(),
  ]);

  if (staffError || hostelsError || assignmentsError || healthError || docsError) {
    console.error("[SuperAdminStaffPage] query error", {
      staffError: staffError?.message,
      hostelsError: hostelsError?.message,
      assignmentsError: assignmentsError?.message,
      healthError: healthError?.message,
      docsError: docsError?.message,
    });
  }

  const healthList = Array.isArray(healthRows)
    ? (healthRows as AdminSystemHealth[])
    : [];

  return (
    <AdminDashboardClient
      email={email}
      role={profile.role}
      initialStaff={accountProfiles ?? []}
      initialHostels={hostels ?? []}
      initialAssignments={assignments ?? []}
      initialDocuments={verificationDocs ?? []}
      initialHealth={
        healthList[0] ?? {
          active_hostels: 0,
          approved_staff: 0,
          open_parcels: 0,
          urgent_open_parcels: 0,
        }
      }
    />
  );
}
