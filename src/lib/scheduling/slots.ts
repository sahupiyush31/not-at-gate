export const DEFAULT_OPEN_TIME = "09:00";
export const DEFAULT_CLOSE_TIME = "22:00";
export const DEFAULT_SLOT_CAPACITY = 10;
export const SLOT_INCREMENT_MINUTES = 15;
export const DELIVERY_DURATION_MINUTES = 60;
const IST_OFFSET = "+05:30";

export interface ExistingSlotWindow {
  parcel_id: string;
  starts_at: string;
  ends_at: string;
}

export interface EvaluatedWindow {
  startsAt: string;
  endsAt: string;
  startTimeIst: string;
  endTimeIst: string;
  label: string;
  bookedCount: number;
  capacity: number;
  available: boolean;
  reason?: string;
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (IST).
 */
export function getTodayDateIst(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Converts "HH:mm" or "HH:mm:ss" into minutes since midnight.
 */
export function timeStringToMinutes(value: string): number {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Converts minutes since midnight (0..1439) to "HH:mm".
 */
export function minutesToTimeString(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(minutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Formats "HH:mm" into a crisp 12-hour label such as "2:30 PM".
 */
export function formatTime12h(timeHHmm: string): string {
  const total = timeStringToMinutes(timeHHmm);
  const h24 = Math.floor(total / 60);
  const mm = String(total % 60).padStart(2, "0");
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${suffix}`;
}

/**
 * Converts an IST calendar date ("YYYY-MM-DD") and time ("HH:mm") to UTC ISO string.
 */
export function istDateTimeToIso(dateStr: string, timeHHmm: string): string {
  const normalizedTime = minutesToTimeString(timeStringToMinutes(timeHHmm));
  const dt = new Date(`${dateStr}T${normalizedTime}:00${IST_OFFSET}`);
  if (Number.isNaN(dt.getTime())) {
    throw new Error("Invalid IST date or time.");
  }
  return dt.toISOString();
}

/**
 * Generates 15-minute start time options ("HH:mm") between open and close times.
 */
export function generateTimeOptionsIst(
  openTime: string = DEFAULT_OPEN_TIME,
  closeTime: string = DEFAULT_CLOSE_TIME,
  incrementMinutes: number = SLOT_INCREMENT_MINUTES
): string[] {
  const openMin = timeStringToMinutes(openTime);
  const closeMin = timeStringToMinutes(closeTime);
  const options: string[] = [];

  for (let m = openMin; m <= closeMin; m += incrementMinutes) {
    options.push(minutesToTimeString(m));
  }
  return options;
}

/**
 * Evaluates a candidate 1-hour IST window against operating hours, past time,
 * and overlapping booked slots.
 */
export function evaluateWindow(params: {
  dateStr: string;
  startTimeIst: string;
  openTime: string;
  closeTime: string;
  capacity: number;
  existingSlots: ExistingSlotWindow[];
  excludeParcelId?: string;
  now?: Date;
}): EvaluatedWindow {
  const {
    dateStr,
    startTimeIst,
    openTime,
    closeTime,
    capacity,
    existingSlots,
    excludeParcelId,
    now = new Date(),
  } = params;

  const openMin = timeStringToMinutes(openTime);
  const closeMin = timeStringToMinutes(closeTime);
  const startMin = timeStringToMinutes(startTimeIst);
  const endMin = startMin + DELIVERY_DURATION_MINUTES;
  const endTimeIst = minutesToTimeString(endMin);

  const startsAt = istDateTimeToIso(dateStr, minutesToTimeString(startMin));
  const endsAt = istDateTimeToIso(dateStr, endTimeIst);
  const startMs = new Date(startsAt).getTime();
  const endMs = new Date(endsAt).getTime();

  const label = `${formatTime12h(minutesToTimeString(startMin))}–${formatTime12h(endTimeIst)} IST`;

  const bookedCount = existingSlots.filter((slot) => {
    if (excludeParcelId && slot.parcel_id === excludeParcelId) return false;
    const s = new Date(slot.starts_at).getTime();
    const e = new Date(slot.ends_at).getTime();
    return s < endMs && e > startMs;
  }).length;

  if (startMin % SLOT_INCREMENT_MINUTES !== 0) {
    return {
      startsAt,
      endsAt,
      startTimeIst,
      endTimeIst,
      label,
      bookedCount,
      capacity,
      available: false,
      reason: "Start time must be in 15-minute increments.",
    };
  }

  if (startMs <= now.getTime()) {
    return {
      startsAt,
      endsAt,
      startTimeIst,
      endTimeIst,
      label,
      bookedCount,
      capacity,
      available: false,
      reason: "This time has already passed.",
    };
  }

  if (startMin < openMin || endMin > closeMin) {
    return {
      startsAt,
      endsAt,
      startTimeIst,
      endTimeIst,
      label,
      bookedCount,
      capacity,
      available: false,
      reason: `Outside operating hours (${formatTime12h(openTime)}–${formatTime12h(closeTime)} IST).`,
    };
  }

  if (bookedCount >= capacity) {
    return {
      startsAt,
      endsAt,
      startTimeIst,
      endTimeIst,
      label,
      bookedCount,
      capacity,
      available: false,
      reason: `Window is full (${bookedCount}/${capacity} booked).`,
    };
  }

  return {
    startsAt,
    endsAt,
    startTimeIst,
    endTimeIst,
    label,
    bookedCount,
    capacity,
    available: true,
  };
}

/**
 * Finds valid 1-hour delivery windows within a student's preferred availability range
 * [rangeStartIst, rangeEndIst] plus nearby alternative suggestions if full/unavailable.
 */
export function findAvailableWindowsInRange(params: {
  dateStr: string;
  rangeStartIst: string;
  rangeEndIst: string;
  openTime?: string;
  closeTime?: string;
  capacity?: number;
  existingSlots?: ExistingSlotWindow[];
  excludeParcelId?: string;
  now?: Date;
}): {
  requested: EvaluatedWindow[];
  recommended: EvaluatedWindow | null;
  alternatives: EvaluatedWindow[];
} {
  const openTime = params.openTime ?? DEFAULT_OPEN_TIME;
  const closeTime = params.closeTime ?? DEFAULT_CLOSE_TIME;
  const capacity = params.capacity ?? DEFAULT_SLOT_CAPACITY;
  const existingSlots = params.existingSlots ?? [];
  const now = params.now ?? new Date();

  const startMin = timeStringToMinutes(params.rangeStartIst);
  const rawEndMin = timeStringToMinutes(params.rangeEndIst);
  const effectiveEndMin = Math.max(startMin + DELIVERY_DURATION_MINUTES, rawEndMin);

  const requested: EvaluatedWindow[] = [];
  for (
    let m = startMin;
    m + DELIVERY_DURATION_MINUTES <= effectiveEndMin;
    m += SLOT_INCREMENT_MINUTES
  ) {
    requested.push(
      evaluateWindow({
        dateStr: params.dateStr,
        startTimeIst: minutesToTimeString(m),
        openTime,
        closeTime,
        capacity,
        existingSlots,
        excludeParcelId: params.excludeParcelId,
        now,
      })
    );
  }

  const recommended = requested.find((w) => w.available) ?? null;

  // Build up to 4 helpful alternative 1-hour windows across the same day.
  const openMin = timeStringToMinutes(openTime);
  const closeMin = timeStringToMinutes(closeTime);
  const alternatives: EvaluatedWindow[] = [];
  const seen = new Set<string>();

  if (!recommended) {
    for (
      let m = openMin;
      m + DELIVERY_DURATION_MINUTES <= closeMin;
      m += 30
    ) {
      const candidate = evaluateWindow({
        dateStr: params.dateStr,
        startTimeIst: minutesToTimeString(m),
        openTime,
        closeTime,
        capacity,
        existingSlots,
        excludeParcelId: params.excludeParcelId,
        now,
      });
      if (candidate.available && !seen.has(candidate.startsAt)) {
        seen.add(candidate.startsAt);
        alternatives.push(candidate);
      }
      if (alternatives.length >= 4) break;
    }
  }

  return { requested, recommended, alternatives };
}
