import { createClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { getActiveHostelsCached } from "@/lib/data/hostels";
import type {
  AdminSystemHealth,
  DeliverySlot,
  Hostel,
  HostelStaffAssignment,
  Parcel,
  Profile,
} from "@/types/database";

export type GateyRole =
  | "guest"
  | "pending_staff"
  | "student"
  | "delivery_runner"
  | "caretaker"
  | "super_admin";

export interface GateyParcelItem {
  handle: string;
  id: string;
  tracking_number: string;
  carrier: string | null;
  status: Parcel["status"];
  hostel_name: string;
  room_label: string;
  urgent: boolean;
  age_hours: number;
  slot_window: string | null;
  created_at: string;
}

export interface GateySnapshot {
  generated_at: string;
  user_id: string | null;
  role: GateyRole;
  approved: boolean;
  preferred_language: "en-IN" | "kn-IN";
  hostels: string[];
  summary: string;
  counts: Record<string, number>;
  parcels: GateyParcelItem[];
  health?: AdminSystemHealth;
}

function formatIstSlot(startsAt: string, endsAt: string): string {
  const fmt = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  const endFmt = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${fmt.format(new Date(startsAt))} – ${endFmt.format(new Date(endsAt))} IST`;
}

function hoursOld(createdAt: string): number {
  const diffMs = Date.now() - new Date(createdAt).getTime();
  return Math.max(0, Math.round(diffMs / 3_600_000));
}

function buildHostelMap(hostels: Hostel[]): Map<string, string> {
  return new Map(hostels.map((h) => [h.id, h.name]));
}

function toCompactParcel(
  parcel: Parcel,
  index: number,
  hostelMap: Map<string, string>,
  slotMap: Map<string, string>
): GateyParcelItem {
  return {
    handle: `p${index + 1}`,
    id: parcel.id,
    tracking_number: parcel.tracking_number,
    carrier: parcel.carrier,
    status: parcel.status,
    hostel_name: hostelMap.get(parcel.hostel_id) ?? "Assigned hostel",
    room_label: parcel.room_label,
    urgent: parcel.urgent_requested_at !== null,
    age_hours: hoursOld(parcel.created_at),
    slot_window: slotMap.get(parcel.id) ?? null,
    created_at: parcel.created_at,
  };
}

/**
 * Build a compact, strictly RLS-scoped live snapshot for Gatey.
 * NEVER includes PINs, passwords, OTPs, storage paths, or other users' private records.
 */
export async function buildGateySnapshot(): Promise<GateySnapshot> {
  const generatedAt = new Date().toISOString();
  let hostels: Hostel[] = [];
  try {
    hostels = (await getActiveHostelsCached()) ?? [];
  } catch {
    hostels = [];
  }
  const hostelNames = hostels.map((h) => h.name);
  const hostelMap = buildHostelMap(hostels);

  const guestSnapshot: GateySnapshot = {
    generated_at: generatedAt,
    user_id: null,
    role: "guest",
    approved: false,
    preferred_language: "en-IN",
    hostels: hostelNames,
    summary:
      "Guest visitor (not signed in). No private parcel records are accessible until sign-in.",
    counts: { active_hostels: hostelNames.length },
    parcels: [],
  };

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return guestSnapshot;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, role, verification_status, documents_submitted_at, preferred_language")
      .eq("id", user.id)
      .single<
        Pick<
          Profile,
          | "id"
          | "role"
          | "verification_status"
          | "documents_submitted_at"
          | "preferred_language"
        >
      >();

    const preferredLanguage: "en-IN" | "kn-IN" =
      profile?.preferred_language === "kn-IN" ? "kn-IN" : "en-IN";
    const approved = profile ? isAccountApprovedAndCurrent(profile as Profile) : false;
    const role: GateyRole =
      profile && approved ? profile.role : "pending_staff";

    if (role === "pending_staff") {
      return {
        generated_at: generatedAt,
        user_id: user.id,
        role,
        approved: false,
        preferred_language: preferredLanguage,
        hostels: hostelNames,
        summary:
          "Signed in, awaiting Super Admin approval or 7-day KYC document renewal. Direct the user to /pending to upload or check their verification status.",
        counts: { active_hostels: hostelNames.length },
        parcels: [],
      };
    }

    if (role === "student") {
      const [{ data: parcels }, { data: slots }] = await Promise.all([
        supabase
          .from("parcels")
          .select("*")
          .eq("student_id", user.id)
          .order("created_at", { ascending: false })
          .limit(25)
          .returns<Parcel[]>(),
        supabase
          .from("delivery_slots")
          .select("*")
          .eq("student_id", user.id)
          .eq("status", "booked")
          .returns<DeliverySlot[]>(),
      ]);

      const rows = parcels ?? [];
      const slotMap = new Map<string, string>();
      for (const s of slots ?? []) {
        slotMap.set(s.parcel_id, formatIstSlot(s.starts_at, s.ends_at));
      }

      const openRows = rows.filter(
        (p) => p.status !== "delivered" && p.status !== "cancelled"
      );
      const urgentCount = openRows.filter(
        (p) => p.urgent_requested_at !== null
      ).length;
      const deliveredCount = rows.filter((p) => p.status === "delivered").length;
      const bookedCount = slotMap.size;

      return {
        generated_at: generatedAt,
        user_id: user.id,
        role,
        approved: true,
        preferred_language: preferredLanguage,
        hostels: hostelNames,
        summary:
          rows.length === 0
            ? "You currently have no parcels logged in Not At Gate."
            : `${openRows.length} open parcel(s), ${urgentCount} marked urgent, ${bookedCount} with a booked slot, ${deliveredCount} delivered.`,
        counts: {
          total: rows.length,
          open: openRows.length,
          urgent: urgentCount,
          booked_slots: bookedCount,
          delivered: deliveredCount,
        },
        parcels: rows
          .slice(0, 15)
          .map((p, idx) => toCompactParcel(p, idx, hostelMap, slotMap)),
      };
    }

    if (role === "delivery_runner") {
      const [{ data: parcels }, { data: slots }] = await Promise.all([
        supabase
          .from("parcels")
          .select("*")
          .in("status", ["ready_for_dispatch", "in_transit", "delivered"])
          .order("created_at", { ascending: false })
          .limit(30)
          .returns<Parcel[]>(),
        supabase
          .from("delivery_slots")
          .select("*")
          .eq("status", "booked")
          .returns<DeliverySlot[]>(),
      ]);

      const rows = parcels ?? [];
      const slotMap = new Map<string, string>();
      for (const s of slots ?? []) {
        slotMap.set(s.parcel_id, formatIstSlot(s.starts_at, s.ends_at));
      }

      const readyCount = rows.filter(
        (p) => p.status === "ready_for_dispatch"
      ).length;
      const inTransitCount = rows.filter((p) => p.status === "in_transit").length;
      const deliveredCount = rows.filter((p) => p.status === "delivered").length;
      const urgentCount = rows.filter(
        (p) =>
          p.urgent_requested_at !== null &&
          p.status !== "delivered" &&
          p.status !== "cancelled"
      ).length;

      return {
        generated_at: generatedAt,
        user_id: user.id,
        role,
        approved: true,
        preferred_language: preferredLanguage,
        hostels: hostelNames,
        summary: `Runner queue: ${readyCount} ready for dispatch, ${inTransitCount} in transit, ${urgentCount} urgent active stop(s), ${deliveredCount} delivered.`,
        counts: {
          ready_for_dispatch: readyCount,
          in_transit: inTransitCount,
          urgent: urgentCount,
          delivered: deliveredCount,
        },
        parcels: rows
          .filter((p) => p.status !== "delivered")
          .slice(0, 15)
          .map((p, idx) => toCompactParcel(p, idx, hostelMap, slotMap)),
      };
    }

    if (role === "caretaker") {
      const [{ data: assignments }, { data: parcels }] = await Promise.all([
        supabase
          .from("hostel_staff_assignments")
          .select("hostel_id")
          .eq("user_id", user.id)
          .eq("assignment_role", "caretaker")
          .returns<Array<Pick<HostelStaffAssignment, "hostel_id">>>(),
        supabase
          .from("parcels")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(50)
          .returns<Parcel[]>(),
      ]);

      const assignedNames = (assignments ?? [])
        .map((a) => hostelMap.get(a.hostel_id))
        .filter((n): n is string => Boolean(n));
      const rows = parcels ?? [];
      const openRows = rows.filter(
        (p) => p.status !== "delivered" && p.status !== "cancelled"
      );
      const receivedCount = openRows.filter(
        (p) => p.status === "received"
      ).length;
      const readyCount = openRows.filter(
        (p) => p.status === "ready_for_dispatch"
      ).length;
      const inTransitCount = openRows.filter(
        (p) => p.status === "in_transit"
      ).length;
      const urgentCount = openRows.filter(
        (p) => p.urgent_requested_at !== null
      ).length;
      const unattended48h = openRows.filter(
        (p) => hoursOld(p.created_at) >= 48
      ).length;

      return {
        generated_at: generatedAt,
        user_id: user.id,
        role,
        approved: true,
        preferred_language: preferredLanguage,
        hostels: assignedNames.length > 0 ? assignedNames : hostelNames,
        summary: `Hub inventory: ${openRows.length} open (${receivedCount} received, ${readyCount} ready, ${inTransitCount} in transit), ${urgentCount} urgent, ${unattended48h} unattended for 48+ hours.`,
        counts: {
          open: openRows.length,
          received: receivedCount,
          ready_for_dispatch: readyCount,
          in_transit: inTransitCount,
          urgent: urgentCount,
          unattended_48h: unattended48h,
        },
        parcels: openRows
          .slice(0, 15)
          .map((p, idx) => toCompactParcel(p, idx, hostelMap, new Map())),
      };
    }

    // super_admin: strictly aggregate health only — never private student parcels or PINs.
    const { data: healthRows } = await supabase.rpc("admin_system_health");
    const healthList = Array.isArray(healthRows)
      ? (healthRows as AdminSystemHealth[])
      : [];
    const health: AdminSystemHealth = healthList[0] ?? {
      active_hostels: hostelNames.length,
      approved_staff: 0,
      open_parcels: 0,
      urgent_open_parcels: 0,
    };

    return {
      generated_at: generatedAt,
      user_id: user.id,
      role: "super_admin",
      approved: true,
      preferred_language: preferredLanguage,
      hostels: hostelNames,
      summary: `System health: ${health.active_hostels} active hostel(s), ${health.approved_staff} approved staff, ${health.open_parcels} open parcel(s), ${health.urgent_open_parcels} urgent open parcel(s).`,
      counts: {
        active_hostels: health.active_hostels,
        approved_staff: health.approved_staff,
        open_parcels: health.open_parcels,
        urgent_open_parcels: health.urgent_open_parcels,
      },
      parcels: [],
      health,
    };
  } catch {
    return guestSnapshot;
  }
}
