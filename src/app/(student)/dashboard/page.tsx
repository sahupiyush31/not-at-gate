import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "My Parcels — Not At Gate",
  description:
    "Track your hostel parcels, book evening delivery slots, and view your 4-digit handoff PIN.",
};
import { createClient } from "@/lib/supabase/server";
import { StudentDashboardClient } from "@/components/dashboards/StudentDashboardClient";
import type {
  DeliverySlot,
  Hostel,
  Parcel,
  ParcelEvent,
} from "@/types/database";

export default async function StudentDashboardPage() {
  const { userId, email, profile } = await requireRole(["student"]);
  const supabase = await createClient();

  const [
    { data: parcels, error: parcelsError },
    { data: slots, error: slotsError },
    { data: events, error: eventsError },
    { data: hostels, error: hostelsError },
  ] = await Promise.all([
    supabase
      .from("parcels")
      .select("*")
      .eq("student_id", userId)
      .order("created_at", { ascending: false })
      .returns<Parcel[]>(),
    supabase
      .from("delivery_slots")
      .select("*")
      .eq("student_id", userId)
      .order("starts_at", { ascending: false })
      .returns<DeliverySlot[]>(),
    supabase
      .from("parcel_events")
      .select("*")
      .eq("student_id", userId)
      .order("created_at", { ascending: false })
      .limit(50)
      .returns<ParcelEvent[]>(),
    supabase
      .from("hostels")
      .select("*")
      .eq("is_active", true)
      .returns<Hostel[]>(),
  ]);

  if (parcelsError || slotsError || eventsError || hostelsError) {
    console.error("[StudentDashboardPage] query error", {
      parcelsError: parcelsError?.message,
      slotsError: slotsError?.message,
      eventsError: eventsError?.message,
      hostelsError: hostelsError?.message,
    });
  }

  return (
    <StudentDashboardClient
      userId={userId}
      email={email}
      role={profile.role}
      initialParcels={parcels ?? []}
      initialSlots={slots ?? []}
      initialEvents={events ?? []}
      hostels={hostels ?? []}
    />
  );
}
