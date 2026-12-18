import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Hub Intake & Dispatch — Not At Gate",
  description:
    "Log incoming student parcels, monitor unattended packages, and dispatch to hostel runners.",
};
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { CaretakerDashboardClient } from "@/components/dashboards/CaretakerDashboardClient";
import type {
  Hostel,
  HostelStaffAssignment,
  Parcel,
  Profile,
} from "@/types/database";

export default async function CaretakerHubPage() {
  const { userId, email, profile } = await requireRole(["caretaker"]);
  const supabase = await createClient();

  const [
    { data: myAssignments, error: assignmentsError },
    { data: parcels, error: parcelsError },
    { data: hostels, error: hostelsError },
  ] = await Promise.all([
    supabase
      .from("hostel_staff_assignments")
      .select("*")
      .eq("user_id", userId)
      .eq("assignment_role", "caretaker")
      .returns<HostelStaffAssignment[]>(),
    supabase
      .from("parcels")
      .select("*")
      .order("created_at", { ascending: false })
      .returns<Parcel[]>(),
    supabase
      .from("hostels")
      .select("*")
      .eq("is_active", true)
      .returns<Hostel[]>(),
  ]);

  if (assignmentsError || parcelsError || hostelsError) {
    console.error("[CaretakerHubPage] query error", {
      assignmentsError: assignmentsError?.message,
      parcelsError: parcelsError?.message,
      hostelsError: hostelsError?.message,
    });
  }

  const assignedHostelIds = (myAssignments ?? []).map((a) => a.hostel_id);
  const assignedHostels = (hostels ?? []).filter((h) =>
    assignedHostelIds.includes(h.id)
  );

  // Fetch runners assigned to the caretaker's hostels using server-side service client
  // so caretakers can dispatch parcels without exposing a broad user directory.
  let hostelRunners: Array<{
    hostel_id: string;
    runner: Pick<Profile, "id" | "email" | "display_name">;
  }> = [];

  if (assignedHostelIds.length > 0) {
    const serviceClient = createServiceRoleClient();
    const { data: runnerAssignments, error: runnerAssignmentsError } =
      await serviceClient
        .from("hostel_staff_assignments")
        .select("hostel_id, user_id")
        .in("hostel_id", assignedHostelIds)
        .eq("assignment_role", "delivery_runner")
        .returns<Array<{ hostel_id: string; user_id: string }>>();

    if (runnerAssignmentsError) {
      console.error("[CaretakerHubPage] runnerAssignments error", {
        message: runnerAssignmentsError.message,
      });
    }

    const runnerIds = Array.from(
      new Set((runnerAssignments ?? []).map((r) => r.user_id))
    );

    if (runnerIds.length > 0) {
      const { data: runnerProfiles, error: runnerProfilesError } =
        await serviceClient
          .from("profiles")
          .select("id, email, display_name")
          .in("id", runnerIds)
          .eq("role", "delivery_runner")
          .returns<Array<Pick<Profile, "id" | "email" | "display_name">>>();

      if (runnerProfilesError) {
        console.error("[CaretakerHubPage] runnerProfiles error", {
          message: runnerProfilesError.message,
        });
      }

      const runnerMap = new Map(
        (runnerProfiles ?? []).map((rp) => [rp.id, rp])
      );

      hostelRunners = (runnerAssignments ?? [])
        .map((ra) => {
          const runner = runnerMap.get(ra.user_id);
          return runner ? { hostel_id: ra.hostel_id, runner } : null;
        })
        .filter(
          (
            item
          ): item is {
            hostel_id: string;
            runner: Pick<Profile, "id" | "email" | "display_name">;
          } => item !== null
        );
    }
  }

  return (
    <CaretakerDashboardClient
      userId={userId}
      email={email}
      role={profile.role}
      assignedHostels={assignedHostels}
      initialParcels={parcels ?? []}
      hostelRunners={hostelRunners}
    />
  );
}
