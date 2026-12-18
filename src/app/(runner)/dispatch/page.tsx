import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Hostel Delivery Queue — Not At Gate",
  description:
    "View assigned hostel drops, urgent Deliver Now requests, and verify 4-digit student handoff PINs.",
};
import { createClient } from "@/lib/supabase/server";
import { getActiveHostelsCached } from "@/lib/data/hostels";
import { RunnerDashboardClient } from "@/components/dashboards/RunnerDashboardClient";
import type { DeliverySlot, Parcel } from "@/types/database";

export default async function RunnerDispatchPage() {
  const { userId, email, profile } = await requireRole(["delivery_runner"]);
  const supabase = await createClient();

  const [
    { data: parcels, error: parcelsError },
    hostels,
    { data: slots, error: slotsError },
  ] = await Promise.all([
    supabase
      .from("parcels")
      .select("*")
      .in("status", ["ready_for_dispatch", "in_transit", "delivered"])
      .order("created_at", { ascending: false })
      .returns<Parcel[]>(),
    getActiveHostelsCached(),
    supabase
      .from("delivery_slots")
      .select("*")
      .eq("status", "booked")
      .returns<DeliverySlot[]>(),
  ]);

  if (parcelsError || slotsError) {
    console.error("[RunnerDispatchPage] query error", {
      parcelsError: parcelsError?.message,
      slotsError: slotsError?.message,
    });
  }

  return (
    <RunnerDashboardClient
      userId={userId}
      email={email}
      role={profile.role}
      initialParcels={parcels ?? []}
      hostels={hostels ?? []}
      bookedSlots={slots ?? []}
    />
  );
}
