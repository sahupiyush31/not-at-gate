import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Admin Staff & Hostels — Not At Gate",
  description:
    "Approve caretakers and delivery runners, manage hostel hubs, and monitor system health.",
};
import { createClient } from "@/lib/supabase/server";
import { AdminDashboardClient } from "@/components/dashboards/AdminDashboardClient";
import type {
  AdminSystemHealth,
  Hostel,
  HostelStaffAssignment,
  Profile,
} from "@/types/database";

export default async function SuperAdminStaffPage() {
  const { email, profile } = await requireRole(["super_admin"]);
  const supabase = await createClient();

  // Super admin queries ONLY staff profiles, hostels, assignments, and
  // aggregate system health. Never queries parcels, secrets, or student timelines.
  const [
    { data: staffProfiles, error: staffError },
    { data: hostels, error: hostelsError },
    { data: assignments, error: assignmentsError },
    { data: healthRows, error: healthError },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .in("role", ["pending_staff", "delivery_runner", "caretaker"])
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
  ]);

  if (staffError || hostelsError || assignmentsError || healthError) {
    console.error("[SuperAdminStaffPage] query error", {
      staffError: staffError?.message,
      hostelsError: hostelsError?.message,
      assignmentsError: assignmentsError?.message,
      healthError: healthError?.message,
    });
  }

  const healthList = Array.isArray(healthRows)
    ? (healthRows as AdminSystemHealth[])
    : [];

  return (
    <AdminDashboardClient
      email={email}
      role={profile.role}
      initialStaff={staffProfiles ?? []}
      initialHostels={hostels ?? []}
      initialAssignments={assignments ?? []}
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
