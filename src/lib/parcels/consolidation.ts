import type { DeliverySlot, Parcel } from "@/types/database";

export interface ConsolidatedBatch {
  groupId: string;
  studentId: string;
  hostelId: string;
  roomLabel: string;
  recipientEmail: string;
  windowStart: string | null;
  windowEnd: string | null;
  parcels: Parcel[];
  isUrgent: boolean;
}

/**
 * Generates a deterministic consolidation group key for parcels belonging to the
 * same student queued for the same delivery window.
 */
export function buildConsolidationGroupId(
  studentId: string,
  hostelId: string,
  windowStartIso: string
): string {
  const safeWindow = new Date(windowStartIso).toISOString().slice(0, 16);
  return `batch:${studentId}:${hostelId}:${safeWindow}`;
}

/**
 * Groups pending/active parcels belonging to the same student + same delivery window
 * into consolidated delivery runs so a single shared 4-digit PIN completes the batch.
 */
export function consolidateParcelsByWindow(
  parcels: Parcel[],
  bookedSlots: DeliverySlot[]
): ConsolidatedBatch[] {
  const slotByParcel = new Map<string, DeliverySlot>();
  for (const slot of bookedSlots) {
    if (slot.status === "booked") {
      slotByParcel.set(slot.parcel_id, slot);
    }
  }

  const groups = new Map<string, ConsolidatedBatch>();

  for (const parcel of parcels) {
    if (parcel.status === "delivered" || parcel.status === "cancelled") {
      continue;
    }

    const slot = slotByParcel.get(parcel.id);
    const key = slot
      ? buildConsolidationGroupId(
          parcel.student_id,
          parcel.hostel_id,
          slot.starts_at
        )
      : parcel.consolidation_group_id || `single:${parcel.id}`;

    const existing = groups.get(key);
    if (existing) {
      existing.parcels.push(parcel);
      existing.isUrgent = existing.isUrgent || Boolean(parcel.urgent_requested_at);
    } else {
      groups.set(key, {
        groupId: key,
        studentId: parcel.student_id,
        hostelId: parcel.hostel_id,
        roomLabel: parcel.room_label,
        recipientEmail: parcel.recipient_email,
        windowStart: slot?.starts_at ?? null,
        windowEnd: slot?.ends_at ?? null,
        parcels: [parcel],
        isUrgent: Boolean(parcel.urgent_requested_at),
      });
    }
  }

  return Array.from(groups.values());
}
