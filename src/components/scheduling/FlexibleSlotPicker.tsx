"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, CheckCircle2, Clock } from "lucide-react";
import {
  DEFAULT_CLOSE_TIME,
  DEFAULT_OPEN_TIME,
  type EvaluatedWindow,
  formatTime12h,
  generateTimeOptionsIst,
  getTodayDateIst,
  minutesToTimeString,
  timeStringToMinutes,
} from "@/lib/scheduling/slots";

interface FlexibleSlotPickerProps {
  parcelId: string;
  hostelId: string;
  openTime?: string;
  closeTime?: string;
  busy: boolean;
  isReschedule?: boolean;
  onConfirm: (selection: {
    date: string;
    startTimeIst: string;
    endTimeIst: string;
    startsAt: string;
    endsAt: string;
    label: string;
  }) => Promise<void>;
  onCancel?: () => void;
}

export function FlexibleSlotPicker({
  parcelId,
  hostelId,
  openTime = DEFAULT_OPEN_TIME,
  closeTime = DEFAULT_CLOSE_TIME,
  busy,
  isReschedule = false,
  onConfirm,
  onCancel,
}: FlexibleSlotPickerProps) {
  const todayIst = useMemo(() => getTodayDateIst(), []);
  const normOpen = openTime.slice(0, 5);
  const normClose = closeTime.slice(0, 5);

  const timeOptions = useMemo(
    () => generateTimeOptionsIst(normOpen, normClose, 15),
    [normOpen, normClose]
  );

  const [date, setDate] = useState(todayIst);
  const [startTime, setStartTime] = useState(() => {
    const nowMin = timeStringToMinutes(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date())
    );
    const rounded = Math.ceil((nowMin + 30) / 15) * 15;
    const openMin = timeStringToMinutes(normOpen);
    const closeMin = timeStringToMinutes(normClose) - 60;
    if (rounded >= openMin && rounded <= closeMin) {
      return minutesToTimeString(rounded);
    }
    return normOpen;
  });
  const [endTime, setEndTime] = useState(() =>
    minutesToTimeString(
      Math.min(
        timeStringToMinutes(normClose),
        timeStringToMinutes(startTime) + 60
      )
    )
  );

  const [loadingAvail, setLoadingAvail] = useState(false);
  const [recommended, setRecommended] = useState<EvaluatedWindow | null>(null);
  const [alternatives, setAlternatives] = useState<EvaluatedWindow[]>([]);
  const [errorReason, setErrorReason] = useState<string | null>(null);

  const endTimeOptions = useMemo(() => {
    const minEnd = timeStringToMinutes(startTime) + 60;
    return timeOptions.filter((t) => timeStringToMinutes(t) >= minEnd);
  }, [startTime, timeOptions]);

  // Keep endTime at least 1 hour after startTime when user changes startTime.
  useEffect(() => {
    const startMin = timeStringToMinutes(startTime);
    const endMin = timeStringToMinutes(endTime);
    const closeMin = timeStringToMinutes(normClose);
    if (endMin < startMin + 60) {
      setEndTime(minutesToTimeString(Math.min(closeMin, startMin + 60)));
    }
  }, [startTime, endTime, normClose]);

  // Fetch live DB availability whenever date/start/end changes.
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingAvail(true);
      setErrorReason(null);
      const qs = new URLSearchParams({
        hostelId,
        date,
        startTime,
        endTime,
        excludeParcelId: parcelId,
      });
      fetch(`/api/scheduling/availability?${qs.toString()}`, {
        cache: "no-store",
      })
        .then(async (res) => {
          const data = (await res.json()) as {
            recommended?: EvaluatedWindow | null;
            alternatives?: EvaluatedWindow[];
            requested?: EvaluatedWindow[];
            error?: string;
          };
          if (!active) return;
          if (!res.ok) {
            setRecommended(null);
            setAlternatives([]);
            setErrorReason(data.error ?? "Could not check availability.");
            return;
          }
          setRecommended(data.recommended ?? null);
          setAlternatives(Array.isArray(data.alternatives) ? data.alternatives : []);
          if (!data.recommended) {
            setErrorReason(
              data.requested?.[0]?.reason ??
                "No available 1-hour slot in that range."
            );
          }
        })
        .catch(() => {
          if (!active) return;
          setRecommended(null);
          setErrorReason("Unable to reach availability checker right now.");
        })
        .finally(() => {
          if (active) setLoadingAvail(false);
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [hostelId, date, startTime, endTime, parcelId]);

  async function handleConfirm() {
    if (!recommended) return;
    await onConfirm({
      date,
      startTimeIst: recommended.startTimeIst,
      endTimeIst: recommended.endTimeIst,
      startsAt: recommended.startsAt,
      endsAt: recommended.endsAt,
      label: recommended.label,
    });
  }

  return (
    <div
      data-stage-thing="schedule-picker"
      className="mt-2 rounded-xl border border-[#ebd9cb] bg-[#f7f2ea]/75 p-3"
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div>
          <label className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#6b4430]">
            <Calendar className="h-3 w-3 text-[#7a3e22]" aria-hidden="true" />
            Date (IST)
          </label>
          <input
            type="date"
            min={todayIst}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="min-h-[36px] w-full rounded-lg border border-[#d2bcae] bg-[#fdfbf3] px-2.5 py-1.5 text-xs text-[#3b2114] focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
          />
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#6b4430]">
            <Clock className="h-3 w-3 text-[#7a3e22]" aria-hidden="true" />
            Available From
          </label>
          <select
            aria-label="Preferred starting time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            className="min-h-[36px] w-full rounded-lg border border-[#d2bcae] bg-[#fdfbf3] px-2 py-1.5 text-xs text-[#3b2114] focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
          >
            {timeOptions
              .filter(
                (t) =>
                  timeStringToMinutes(t) + 60 <= timeStringToMinutes(normClose)
              )
              .map((t) => (
                <option key={t} value={t}>
                  {formatTime12h(t)}
                </option>
              ))}
          </select>
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#6b4430]">
            <Clock className="h-3 w-3 text-[#7a3e22]" aria-hidden="true" />
            Until
          </label>
          <select
            aria-label="Preferred ending time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            className="min-h-[36px] w-full rounded-lg border border-[#d2bcae] bg-[#fdfbf3] px-2 py-1.5 text-xs text-[#3b2114] focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
          >
            {endTimeOptions.map((t) => (
              <option key={t} value={t}>
                {formatTime12h(t)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="mt-1.5 text-[10px] text-[#834b30]">
        Operating hours: {formatTime12h(normOpen)}–{formatTime12h(normClose)} IST
        &bull; 15-min increments &bull; 1-hour handoff window
      </p>

      {loadingAvail ? (
        <p className="mt-2 text-[11px] text-[#6b4430]">
          Checking runner availability...
        </p>
      ) : recommended ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#7a3e22]/25 bg-[#fdfbf3] px-2.5 py-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#3b2114]">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#7a3e22]" aria-hidden="true" />
            {date} &bull; {recommended.label}
            <span className="font-normal text-[#834b30]">
              ({recommended.capacity - recommended.bookedCount} spot
              {recommended.capacity - recommended.bookedCount === 1 ? "" : "s"}{" "}
              left)
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            {onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-[#d2bcae] px-2.5 py-1 text-[11px] text-[#6b4430] hover:bg-[#f7f2ea]"
              >
                Cancel
              </button>
            ) : null}
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirm()}
              className="rounded-lg bg-[#7a3e22] px-3 py-1.5 text-[11px] font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:opacity-50"
            >
              {busy
                ? "Booking..."
                : isReschedule
                  ? "Confirm Change"
                  : "Confirm Booking"}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 rounded-lg border border-[#b42318]/25 bg-[#fef3f2] px-2.5 py-2">
          <p className="text-[11px] font-medium text-[#b42318]">
            {errorReason ?? "Selected time is unavailable."}
          </p>
          {alternatives.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <span className="text-[10px] text-[#6b4430]">Try:</span>
              {alternatives.map((alt) => (
                <button
                  key={alt.startsAt}
                  type="button"
                  onClick={() => {
                    setStartTime(alt.startTimeIst);
                    setEndTime(alt.endTimeIst);
                  }}
                  className="rounded-full border border-[#d2bcae] bg-[#fdfbf3] px-2 py-0.5 text-[10px] font-semibold text-[#7a3e22] hover:bg-white"
                >
                  {formatTime12h(alt.startTimeIst)}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
