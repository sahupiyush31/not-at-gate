import type { DeliverySlot, Hostel, Parcel } from "@/types/database";

export type ReminderSeverity = "new" | "reminder" | "overdue" | "urgent";

export interface StudentReminder {
  id: string;
  parcelId: string;
  trackingNumber: string;
  hostelName: string;
  roomLabel: string;
  status: Parcel["status"];
  severity: ReminderSeverity;
  ageHours: number;
  hasBookedSlot: boolean;
  title: string;
  message: string;
  createdAt: string;
}

const ACTIVE_STATUSES = new Set<Parcel["status"]>([
  "received",
  "ready_for_dispatch",
  "in_transit",
  "exception",
]);

export function getParcelAgeHours(
  createdAt: string,
  nowMs: number = Date.now()
): number {
  const createdMs = new Date(createdAt).getTime();
  if (!Number.isFinite(createdMs)) return 0;
  return Math.max(0, Math.floor((nowMs - createdMs) / 3_600_000));
}

export function formatWarehouseAge(ageHours: number): string {
  if (ageHours < 1) return "just arrived";
  if (ageHours < 24) return `${ageHours}h ago`;
  const days = Math.floor(ageHours / 24);
  const remainingHours = ageHours % 24;
  return remainingHours > 0 ? `${days}d ${remainingHours}h ago` : `${days}d ago`;
}

/**
 * Builds deterministic, privacy-safe warehouse reminder notifications for a student's
 * active parcels. Never includes 4-digit handoff PINs or sensitive secrets.
 */
export function buildStudentReminders(
  parcels: Parcel[],
  slots: DeliverySlot[],
  hostels: Hostel[],
  nowMs: number = Date.now()
): StudentReminder[] {
  const hostelMap = new Map(hostels.map((h) => [h.id, h.name]));
  const bookedParcelIds = new Set(
    slots.filter((s) => s.status === "booked").map((s) => s.parcel_id)
  );

  const severityRank: Record<ReminderSeverity, number> = {
    urgent: 0,
    overdue: 1,
    reminder: 2,
    new: 3,
  };

  const reminders: StudentReminder[] = [];

  for (const parcel of parcels) {
    if (!ACTIVE_STATUSES.has(parcel.status)) continue;

    const ageHours = getParcelAgeHours(parcel.created_at, nowMs);
    const hostelName = hostelMap.get(parcel.hostel_id) ?? "your hostel warehouse";
    const hasBookedSlot = bookedParcelIds.has(parcel.id);
    const isUrgent = Boolean(parcel.urgent_requested_at);

    let severity: ReminderSeverity = "new";
    if (isUrgent) {
      severity = "urgent";
    } else if (ageHours >= 48) {
      severity = "overdue";
    } else if (ageHours >= 24) {
      severity = "reminder";
    }

    let title: string;
    let message: string;

    if (parcel.status === "in_transit") {
      title = `Out for delivery: ${parcel.tracking_number}`;
      message = `Your parcel from ${hostelName} is on the way to Room ${parcel.room_label}. Keep your 4-digit PIN ready on this dashboard.`;
    } else if (parcel.status === "exception") {
      title = `Action needed: ${parcel.tracking_number}`;
      message = `There is a delivery exception for your parcel at ${hostelName}. Please check with the caretaker or reschedule.`;
    } else if (isUrgent) {
      title = `Urgent handoff active: ${parcel.tracking_number}`;
      message = `Your parcel at ${hostelName} is marked Deliver Now! and queued for priority drop to Room ${parcel.room_label}.`;
    } else if (ageHours >= 48) {
      title = `Reminder (48h+): ${parcel.tracking_number}`;
      message = hasBookedSlot
        ? `Your parcel has been kept at ${hostelName} for ${formatWarehouseAge(ageHours)}. Your delivery slot is confirmed.`
        : `Your parcel has been kept at ${hostelName} for ${formatWarehouseAge(ageHours)}. Book an evening slot or tap Deliver Now!`;
    } else if (ageHours >= 24) {
      title = `Waiting at ${hostelName}`;
      message = hasBookedSlot
        ? `Parcel ${parcel.tracking_number} is still at ${hostelName} (${formatWarehouseAge(ageHours)}). Your slot is booked.`
        : `Parcel ${parcel.tracking_number} is waiting in ${hostelName} (${formatWarehouseAge(ageHours)}). Pick a 5 PM–10 PM IST slot to get it delivered.`;
    } else {
      title = `Parcel kept at ${hostelName}`;
      message = hasBookedSlot
        ? `Parcel ${parcel.tracking_number} is at ${hostelName} for Room ${parcel.room_label}. Your evening window is confirmed.`
        : `Parcel ${parcel.tracking_number} is kept in the warehouse of ${hostelName} for Room ${parcel.room_label}. Book a slot or tap Deliver Now!`;
    }

    // Use severity in ID so an escalated parcel (e.g. 24h -> 48h) resurfaces as unread.
    reminders.push({
      id: `${parcel.id}:${parcel.status}:${severity}`,
      parcelId: parcel.id,
      trackingNumber: parcel.tracking_number,
      hostelName,
      roomLabel: parcel.room_label,
      status: parcel.status,
      severity,
      ageHours,
      hasBookedSlot,
      title,
      message,
      createdAt: parcel.created_at,
    });
  }

  return reminders.sort((a, b) => {
    const rankDiff = severityRank[a.severity] - severityRank[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return b.ageHours - a.ageHours;
  });
}
