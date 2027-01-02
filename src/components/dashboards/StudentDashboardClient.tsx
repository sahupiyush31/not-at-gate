"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, CheckCircle2, Eye, EyeOff, ImageIcon, Settings, Store, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AppShell } from "@/components/layout/AppShell";
import { StudentReminderBell } from "@/components/notifications/StudentReminderBell";
import { FlexibleSlotPicker } from "@/components/scheduling/FlexibleSlotPicker";
import { StatusBadge, UrgentBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import {
  buildStudentReminders,
  formatWarehouseAge,
} from "@/lib/notifications/student-reminders";
import type {
  DeliverySlot,
  Hostel,
  Parcel,
  ParcelEvent,
  ParcelEventType,
  UserRole,
} from "@/types/database";

interface StudentDashboardClientProps {
  userId: string;
  email: string;
  role: UserRole;
  initialParcels: Parcel[];
  initialSlots: DeliverySlot[];
  initialEvents: ParcelEvent[];
  hostels: Hostel[];
}

const EVENT_LABELS: Record<ParcelEventType, string> = {
  intake: "Logged at intake hub",
  slot_booked: "Delivery window booked",
  urgent_requested: "Deliver Now! requested",
  runner_assigned: "Runner assigned",
  delivery_attempted: "Delivery attempted",
  delivered: "Delivered & PIN verified",
  exception: "Delivery exception",
  cancelled: "Cancelled",
};

export function StudentDashboardClient({
  userId,
  email,
  role,
  initialParcels,
  initialSlots,
  initialEvents,
  hostels,
}: StudentDashboardClientProps) {
  const { toast } = useToast();
  const [parcels, setParcels] = useState<Parcel[]>(initialParcels);
  const [slots, setSlots] = useState<DeliverySlot[]>(initialSlots);
  const [events, setEvents] = useState<ParcelEvent[]>(initialEvents);
  const [realtimeConnected, setRealtimeConnected] = useState(true);
  const [announcement, setAnnouncement] = useState("");

  const [pins, setPins] = useState<Record<string, string>>({});
  const [pinVisible, setPinVisible] = useState<Record<string, boolean>>({});
  const [pinLoading, setPinLoading] = useState<Record<string, boolean>>({});
  const [confirmUrgentId, setConfirmUrgentId] = useState<string | null>(null);
  const [busyParcelId, setBusyParcelId] = useState<string | null>(null);
  const [rescheduleParcelId, setRescheduleParcelId] = useState<string | null>(
    null
  );
  const [readReminderIds, setReadReminderIds] = useState<Set<string>>(
    () => new Set()
  );
  const [browserPermission, setBrowserPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");
  const [telegramConnected, setTelegramConnected] = useState(false);
  const [telegramConfigured, setTelegramConfigured] = useState(false);
  const [telegramBusy, setTelegramBusy] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [defaultHostelId, setDefaultHostelId] = useState("");
  const [defaultRoomLabel, setDefaultRoomLabel] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [photoLoading, setPhotoLoading] = useState<Record<string, boolean>>({});

  const storageKey = `nag_read_reminders_${userId}`;

  const hostelMap = useMemo(
    () => new Map(hostels.map((h) => [h.id, h])),
    [hostels]
  );

  const reminders = useMemo(
    () => buildStudentReminders(parcels, slots, hostels),
    [parcels, slots, hostels]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    setBrowserPermission(
      "Notification" in window ? Notification.permission : "unsupported"
    );
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setReadReminderIds(
            new Set(parsed.filter((v): v is string => typeof v === "string"))
          );
        }
      }
    } catch {
      // Ignore storage errors.
    }
  }, [storageKey]);

  function persistReadIds(next: Set<string>) {
    setReadReminderIds(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch {
      // Ignore storage errors.
    }
  }

  function handleMarkReminderRead(id: string) {
    if (readReminderIds.has(id)) return;
    const next = new Set(readReminderIds);
    next.add(id);
    persistReadIds(next);
  }

  function handleMarkAllRemindersRead() {
    const next = new Set(readReminderIds);
    for (const r of reminders) {
      next.add(r.id);
    }
    persistReadIds(next);
  }

  async function handleEnableBrowserAlerts() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const permission = await Notification.requestPermission();
      setBrowserPermission(permission);
      if (permission === "granted") {
        toast({
          variant: "success",
          title: "Browser reminders enabled",
          description:
            "You'll get a reminder alert when a parcel arrives at your hostel warehouse.",
        });
      }
    } catch {
      // Ignore permission errors.
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/telegram/connect", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (data: { connected?: boolean; botConfigured?: boolean } | null) => {
          if (!active || !data) return;
          setTelegramConnected(Boolean(data.connected));
          setTelegramConfigured(Boolean(data.botConfigured));
        }
      )
      .catch(() => {
        // Ignore status check failures.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/profile/defaults", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            default_hostel_id?: string | null;
            default_room_label?: string | null;
            phone_number?: string | null;
            roll_number?: string | null;
          } | null
        ) => {
          if (!active || !data) return;
          setDefaultHostelId(data.default_hostel_id ?? "");
          setDefaultRoomLabel(data.default_room_label ?? "");
          setPhoneNumber(data.phone_number ?? "");
          setRollNumber(data.roll_number ?? "");
        }
      )
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function handleSaveDefaults(e: React.FormEvent) {
    e.preventDefault();
    setSavingDefaults(true);
    try {
      const res = await fetch("/api/profile/defaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultHostelId: defaultHostelId || null,
          defaultRoomLabel: defaultRoomLabel || null,
          phoneNumber: phoneNumber || null,
          rollNumber: rollNumber || null,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        toast({
          variant: "error",
          title: "Save failed",
          description: data.error ?? "Could not save room defaults.",
        });
        return;
      }
      toast({
        variant: "success",
        title: "Profile defaults saved",
        description:
          "Caretakers will automatically pre-fill your hostel and room at intake.",
      });
      setSettingsOpen(false);
    } finally {
      setSavingDefaults(false);
    }
  }

  async function handleViewPhoto(parcelId: string) {
    if (photoUrls[parcelId]) {
      window.open(photoUrls[parcelId], "_blank", "noopener,noreferrer");
      return;
    }
    setPhotoLoading((prev) => ({ ...prev, [parcelId]: true }));
    try {
      const res = await fetch(`/api/parcels/${parcelId}/photo`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast({
          variant: "error",
          title: "Photo unavailable",
          description: data.error ?? "Unable to load parcel photo.",
        });
        return;
      }
      setPhotoUrls((prev) => ({ ...prev, [parcelId]: data.url! }));
    } finally {
      setPhotoLoading((prev) => ({ ...prev, [parcelId]: false }));
    }
  }

  async function handleConfirmCollected(parcel: Parcel) {
    setBusyParcelId(parcel.id);
    try {
      const res = await fetch(`/api/parcels/${parcel.id}/collected`, {
        method: "POST",
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        toast({
          variant: "error",
          title: "Could not confirm collection",
          description: data.error ?? "Please try again.",
        });
        return;
      }
      setParcels((prev) =>
        prev.map((p) =>
          p.id === parcel.id
            ? { ...p, status: "delivered", delivered_at: new Date().toISOString() }
            : p
        )
      );
      toast({
        variant: "success",
        title: "Marked as collected",
        description: `${parcel.tracking_number} is complete and staff have been notified.`,
      });
    } finally {
      setBusyParcelId(null);
    }
  }

  async function handleRequestSelfPickup(parcel: Parcel) {
    setBusyParcelId(parcel.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("request_self_pickup", {
        p_parcel_id: parcel.id,
      });
      if (error) {
        toast({
          variant: "error",
          title: "Self-pickup unavailable",
          description: error.message,
        });
        return;
      }
      setParcels((prev) =>
        prev.map((p) =>
          p.id === parcel.id
            ? { ...p, self_pickup_requested_at: new Date().toISOString() }
            : p
        )
      );
      toast({
        variant: "success",
        title: "Collect at Hub / Reception",
        description:
          "Show your 4-digit PIN at your hostel desk to collect your parcel during the day.",
      });
    } finally {
      setBusyParcelId(null);
    }
  }

  async function handleConnectTelegram() {
    setTelegramBusy(true);
    try {
      const res = await fetch("/api/telegram/connect", { method: "POST" });
      const data = (await res.json()) as {
        deepLink?: string;
        error?: string;
      };
      if (!res.ok || !data.deepLink) {
        toast({
          variant: "error",
          title: "Telegram unavailable",
          description: data.error ?? "Unable to create Telegram connect link.",
        });
        return;
      }
      window.open(data.deepLink, "_blank", "noopener,noreferrer");
      toast({
        variant: "info",
        title: "Tap Start in Telegram",
        description:
          "Press Start in the Telegram chat that opened to finish linking free parcel alerts.",
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Telegram error",
        description:
          err instanceof Error ? err.message : "Unable to open Telegram.",
      });
    } finally {
      setTelegramBusy(false);
    }
  }

  async function handleDisconnectTelegram() {
    setTelegramBusy(true);
    try {
      const res = await fetch("/api/telegram/connect", { method: "DELETE" });
      if (res.ok) {
        setTelegramConnected(false);
        toast({
          variant: "info",
          title: "Telegram disconnected",
          description: "You will no longer receive Telegram parcel alerts.",
        });
      }
    } finally {
      setTelegramBusy(false);
    }
  }

  function handleSelectReminderParcel(parcelId: string) {
    const el = document.getElementById(`parcel-card-${parcelId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`student-ops-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "parcels",
          filter: `student_id=eq.${userId}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const created = payload.new as Parcel;
            setParcels((prev) => [
              created,
              ...prev.filter((p) => p.id !== created.id),
            ]);
            const hostelName =
              hostels.find((h) => h.id === created.hostel_id)?.name ??
              "your hostel warehouse";
            setAnnouncement(
              `New parcel ${created.tracking_number} logged at ${hostelName}.`
            );
            toast({
              variant: "info",
              title: "Parcel arrived at warehouse",
              description: `${created.tracking_number} is kept at ${hostelName} for Room ${created.room_label}.`,
            });
            if (
              typeof window !== "undefined" &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              try {
                new Notification("Not At Gate — Parcel waiting", {
                  body: `${created.tracking_number} is kept in the warehouse of ${hostelName}. Open your dashboard to schedule delivery.`,
                });
              } catch {
                // Ignore browser notification errors.
              }
            }
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as Parcel;
            setParcels((prev) =>
              prev.map((p) => (p.id === updated.id ? updated : p))
            );
            setAnnouncement(
              `Parcel ${updated.tracking_number} updated to ${updated.status.replaceAll("_", " ")}.`
            );
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "delivery_slots",
          filter: `student_id=eq.${userId}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const created = payload.new as DeliverySlot;
            setSlots((prev) => [
              created,
              ...prev.filter((s) => s.id !== created.id),
            ]);
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as DeliverySlot;
            setSlots((prev) =>
              prev.map((s) => (s.id === updated.id ? updated : s))
            );
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "parcel_events",
          filter: `student_id=eq.${userId}`,
        },
        (payload) => {
          const created = payload.new as ParcelEvent;
          setEvents((prev) => [
            created,
            ...prev.filter((e) => e.id !== created.id),
          ]);
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === "SUBSCRIBED");
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, hostels, toast]);

  async function handleRevealPin(parcelId: string) {
    if (pins[parcelId]) {
      setPinVisible((prev) => ({ ...prev, [parcelId]: !prev[parcelId] }));
      return;
    }

    setPinLoading((prev) => ({ ...prev, [parcelId]: true }));
    try {
      const res = await fetch(`/api/parcels/${parcelId}/pin`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { pin?: string; error?: string };

      if (!res.ok || !data.pin) {
        toast({
          variant: "error",
          title: "PIN unavailable",
          description: data.error ?? "Unable to retrieve handoff PIN",
        });
        return;
      }

      setPins((prev) => ({ ...prev, [parcelId]: data.pin! }));
      setPinVisible((prev) => ({ ...prev, [parcelId]: true }));
    } catch (err) {
      toast({
        variant: "error",
        title: "PIN error",
        description:
          err instanceof Error ? err.message : "Unable to load handoff PIN",
      });
    } finally {
      setPinLoading((prev) => ({ ...prev, [parcelId]: false }));
    }
  }

  async function handleBookFlexibleSlot(
    parcel: Parcel,
    selection: {
      date: string;
      startTimeIst: string;
      endTimeIst: string;
      startsAt: string;
      endsAt: string;
      label: string;
    }
  ) {
    setBusyParcelId(parcel.id);
    try {
      const res = await fetch("/api/scheduling/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parcelId: parcel.id,
          date: selection.date,
          startTimeIst: selection.startTimeIst,
          endTimeIst: selection.endTimeIst,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        slotId?: string;
        startsAt?: string;
        endsAt?: string;
        label?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        toast({
          variant: "error",
          title: "Slot booking failed",
          description: data.error ?? "Unable to book slot",
        });
        return;
      }

      const confirmedStart = data.startsAt ?? selection.startsAt;
      const confirmedEnd = data.endsAt ?? selection.endsAt;
      const confirmedLabel = data.label ?? selection.label;

      setSlots((prev) => [
        {
          id: data.slotId ?? `temp-${Date.now()}`,
          parcel_id: parcel.id,
          student_id: userId,
          hostel_id: parcel.hostel_id,
          starts_at: confirmedStart,
          ends_at: confirmedEnd,
          status: "booked",
          created_at: new Date().toISOString(),
        },
        ...prev.map((s) =>
          s.parcel_id === parcel.id && s.status === "booked"
            ? { ...s, status: "cancelled" as const }
            : s
        ),
      ]);
      setRescheduleParcelId(null);

      toast({
        variant: "success",
        title: "Delivery window confirmed",
        description: `${selection.date} • ${confirmedLabel}`,
      });

      // Consolidate multiple parcels in the same window under a single shared 4-digit PIN.
      void fetch("/api/parcels/consolidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parcelId: parcel.id,
          startsAt: confirmedStart,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((cData: { consolidatedCount?: number } | null) => {
          if (cData?.consolidatedCount && cData.consolidatedCount > 1) {
            toast({
              variant: "info",
              title: "Parcels consolidated",
              description: `${cData.consolidatedCount} parcels in this window now share one 4-digit handoff PIN.`,
            });
          }
        })
        .catch(() => undefined);

      void fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "slot_confirmed",
          parcelId: parcel.id,
          trackingNumber: parcel.tracking_number,
          hostelName: hostelMap.get(parcel.hostel_id)?.name,
          slotWindow: `${selection.date} • ${confirmedLabel}`,
        }),
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Slot booking error",
        description:
          err instanceof Error ? err.message : "Unable to book slot",
      });
    } finally {
      setBusyParcelId(null);
    }
  }

  async function handleDeliverNow(parcel: Parcel) {
    setBusyParcelId(parcel.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("request_deliver_now", {
        p_parcel_id: parcel.id,
      });

      if (error) {
        toast({
          variant: "error",
          title: "Urgent request failed",
          description: error.message,
        });
        return;
      }

      setConfirmUrgentId(null);
      toast({
        variant: "success",
        title: "Deliver Now! sent",
        description:
          "Your parcel is prioritized on the runner's live dispatch queue.",
      });

      void fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "urgent_acknowledged",
          parcelId: parcel.id,
          trackingNumber: parcel.tracking_number,
          hostelName: hostelMap.get(parcel.hostel_id)?.name,
        }),
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Urgent request error",
        description:
          err instanceof Error ? err.message : "Unable to send urgent request",
      });
    } finally {
      setBusyParcelId(null);
    }
  }

  const activeParcels = parcels.filter(
    (p) => p.status !== "delivered" && p.status !== "cancelled"
  );
  const pastParcels = parcels.filter(
    (p) => p.status === "delivered" || p.status === "cancelled"
  );

  const warehouseReminders = reminders.filter(
    (r) => !r.hasBookedSlot && r.status !== "in_transit"
  );

  return (
    <AppShell
      email={email}
      role={role}
      realtimeConnected={realtimeConnected}
      headerSlot={
        <StudentReminderBell
          reminders={reminders}
          readIds={readReminderIds}
          onMarkRead={handleMarkReminderRead}
          onMarkAllRead={handleMarkAllRemindersRead}
          onSelectParcel={handleSelectReminderParcel}
          browserPermission={browserPermission}
          onEnableBrowserAlerts={() => void handleEnableBrowserAlerts()}
          telegramConnected={telegramConnected}
          telegramConfigured={telegramConfigured}
          telegramBusy={telegramBusy}
          onConnectTelegram={() => void handleConnectTelegram()}
          onDisconnectTelegram={() => void handleDisconnectTelegram()}
        />
      }
    >
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      {warehouseReminders.length > 0 ? (
        <div
          role="status"
          className="mb-5 flex flex-col gap-3 rounded-2xl border border-[#7a3e22]/30 bg-[#f7f2ea]/95 px-4 py-3.5 text-[#3b2114] shadow-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Bell
              className="mt-0.5 h-4 w-4 shrink-0 text-[#7a3e22]"
              aria-hidden="true"
            />
            <div>
              <p className="text-xs font-semibold text-[#3b2114]">
                Warehouse Reminder: {warehouseReminders.length} parcel
                {warehouseReminders.length === 1 ? "" : "s"} waiting for you
              </p>
              <p className="mt-0.5 text-xs text-[#5c3a28]">
                {warehouseReminders[0].trackingNumber} is kept at{" "}
                <span className="font-medium">
                  {warehouseReminders[0].hostelName}
                </span>{" "}
                ({formatWarehouseAge(warehouseReminders[0].ageHours)}). Choose
                any available delivery window or request Deliver Now!
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              handleSelectReminderParcel(warehouseReminders[0].parcelId)
            }
            className="shrink-0 rounded-full bg-[#7a3e22] px-3.5 py-1.5 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            View Parcel
          </button>
        </div>
      ) : null}

      <div className="liquid-glass flex flex-col justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
            Resident
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#3b2114] sm:text-3xl">
            My Parcels
          </h1>
          <p className="mt-1 text-sm text-[#6b4430]">
            Choose your preferred delivery date &amp; time window or request an
            urgent drop.
          </p>
        </div>

        <div className="flex items-center gap-4 text-right sm:gap-6">
          <button
            type="button"
            data-stage-thing="room-defaults"
            onClick={() => setSettingsOpen(true)}
            className="liquid-glass-subtle inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#7a3e22] transition hover:bg-white/80"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Room Defaults</span>
          </button>
          <div>
            <span className="block text-xs text-[#834b30]">Active</span>
            <span className="font-mono text-xl font-bold text-[#7a3e22]">
              {activeParcels.length}
            </span>
          </div>
          <div>
            <span className="block text-xs text-[#834b30]">Delivered</span>
            <span className="font-mono text-xl font-bold text-[#3b2114]">
              {pastParcels.filter((p) => p.status === "delivered").length}
            </span>
          </div>
        </div>
      </div>

      <section
        data-stage-thing="parcels-section"
        className="liquid-glass mt-6 divide-y divide-[#ebd9cb]/80 rounded-3xl px-5 sm:px-6"
      >
        {activeParcels.length === 0 ? (
          <div className="py-12 text-center">
            <h2 className="text-base font-semibold text-[#3b2114]">
              No active parcels waiting
            </h2>
            <p className="mt-1 break-all text-sm text-[#6b4430]">
              When a caretaker logs a courier package for{" "}
              <span className="font-medium text-[#3b2114]">{email}</span>, it
              will appear here in real time.
            </p>
          </div>
        ) : (
          activeParcels.map((parcel) => {
            const hostel = hostelMap.get(parcel.hostel_id);
            const activeSlot = slots.find(
              (s) => s.parcel_id === parcel.id && s.status === "booked"
            );
            const parcelEvents = events.filter(
              (e) => e.parcel_id === parcel.id
            );
            const isEligibleForAction =
              parcel.status === "ready_for_dispatch" ||
              parcel.status === "in_transit";
            const pinValue = pins[parcel.id];
            const showPin = Boolean(pinVisible[parcel.id] && pinValue);

            return (
              <div
                key={parcel.id}
                id={`parcel-card-${parcel.id}`}
                data-stage-thing="parcel-card"
                className={`py-6 ${
                  parcel.urgent_requested_at
                    ? "border-l-2 border-l-[#b42318] pl-4"
                    : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-all font-mono text-sm font-semibold text-[#3b2114]">
                        {parcel.tracking_number}
                      </span>
                      {parcel.carrier ? (
                        <span className="text-xs text-[#834b30]">
                          &bull; {parcel.carrier}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-[#5c3a28]">
                      {hostel?.name ?? "Hostel Hub"} &bull; Room{" "}
                      {parcel.room_label}
                    </p>
                    {parcel.photo_storage_path ? (
                      <div className="mt-2">
                        {photoUrls[parcel.id] ? (
                          <button
                            type="button"
                            onClick={() => void handleViewPhoto(parcel.id)}
                            className="overflow-hidden rounded-lg border border-[#d2bcae] bg-[#f7f2ea]"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={photoUrls[parcel.id]}
                              alt={`Parcel ${parcel.tracking_number}`}
                              className="h-16 w-24 object-cover"
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(photoLoading[parcel.id])}
                            onClick={() => void handleViewPhoto(parcel.id)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#d2bcae] bg-[#f7f2ea] px-2.5 py-1 text-[11px] font-medium text-[#7a3e22] transition hover:bg-white"
                          >
                            <ImageIcon className="h-3 w-3" aria-hidden="true" />
                            {photoLoading[parcel.id]
                              ? "Loading photo..."
                              : "View parcel photo"}
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {parcel.urgent_requested_at ? <UrgentBadge /> : null}
                    <StatusBadge status={parcel.status} />
                  </div>
                </div>

                {/* Handoff PIN + Actions */}
                <div className="mt-5 grid gap-6 border-t border-[#ebd9cb] pt-5 lg:grid-cols-12">
                  {/* 4-Digit PIN */}
                  <div className="lg:col-span-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#7a3e22]">
                        Handoff PIN
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRevealPin(parcel.id)}
                        disabled={Boolean(pinLoading[parcel.id])}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#d2bcae] px-2.5 py-1 text-xs font-medium text-[#7a3e22] transition hover:bg-[#f7f2ea] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
                      >
                        {showPin ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Hide</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {pinLoading[parcel.id] ? "Loading..." : "Reveal"}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold tracking-[0.35em] text-[#3b2114]">
                      {showPin ? pinValue : "••••"}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6b4430]">
                      Share only with your runner at the door.
                    </p>
                  </div>

                  {/* Flexible Custom Delivery Scheduling */}
                  <div className="lg:col-span-5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#5c3a28]">
                      Custom Delivery Window
                    </span>

                    {activeSlot && rescheduleParcelId !== parcel.id ? (
                      <div className="mt-2 space-y-2">
                        <p className="border-l-2 border-[#7a3e22] pl-3 text-xs font-medium text-[#7a3e22]">
                          Confirmed:{" "}
                          {new Date(activeSlot.starts_at).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}{" "}
                          –{" "}
                          {new Date(activeSlot.ends_at).toLocaleTimeString(
                            "en-IN",
                            {
                              timeZone: "Asia/Kolkata",
                              timeStyle: "short",
                            }
                          )}{" "}
                          IST
                        </p>
                        {isEligibleForAction ? (
                          <button
                            type="button"
                            onClick={() => setRescheduleParcelId(parcel.id)}
                            className="rounded-full border border-[#d2bcae] bg-[#f7f2ea] px-3 py-1 text-[11px] font-semibold text-[#7a3e22] transition hover:bg-white"
                          >
                            Change Timing
                          </button>
                        ) : null}
                      </div>
                    ) : parcel.status !== "delivered" &&
                      parcel.status !== "cancelled" ? (
                      <FlexibleSlotPicker
                        parcelId={parcel.id}
                        hostelId={parcel.hostel_id}
                        openTime={hostel?.delivery_open_time}
                        closeTime={hostel?.delivery_close_time}
                        busy={busyParcelId === parcel.id}
                        isReschedule={Boolean(activeSlot)}
                        onConfirm={(selection) =>
                          handleBookFlexibleSlot(parcel, selection)
                        }
                        onCancel={
                          activeSlot
                            ? () => setRescheduleParcelId(null)
                            : undefined
                        }
                      />
                    ) : (
                      <p className="mt-2 text-xs text-[#6b4430]">
                        Scheduling is closed for this parcel.
                      </p>
                    )}
                  </div>

                  {/* Deliver Now! */}
                  <div className="flex flex-col justify-between lg:col-span-3">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#b42318]">
                        Urgent Handoff
                      </span>
                      <p className="mt-1 text-xs text-[#6b4430]">
                        Need it right now? Prioritize this drop.
                      </p>
                    </div>

                    {parcel.urgent_requested_at ? (
                      <p className="mt-3 text-xs font-semibold text-[#b42318]">
                        Urgent request active
                      </p>
                    ) : confirmUrgentId === parcel.id ? (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          disabled={busyParcelId === parcel.id}
                          onClick={() => handleDeliverNow(parcel)}
                          className="min-h-[40px] flex-1 rounded-lg bg-[#b42318] px-3 py-2 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#912018] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b42318]"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUrgentId(null)}
                          className="min-h-[40px] rounded-lg border border-[#d2bcae] px-3 py-2 text-xs text-[#6b4430] hover:text-[#3b2114]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="mt-3 space-y-2">
                        <button
                          type="button"
                          disabled={!isEligibleForAction}
                          onClick={() => setConfirmUrgentId(parcel.id)}
                          className="min-h-[40px] w-full rounded-lg border border-[#b42318]/45 px-3 py-2 text-xs font-semibold text-[#b42318] transition hover:bg-[#fef3f2] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b42318]"
                        >
                          Deliver Now!
                        </button>
                        {parcel.self_pickup_requested_at ? (
                          <p className="flex items-center justify-center gap-1 text-[11px] font-semibold text-[#7a3e22]">
                            <Store className="h-3.5 w-3.5" aria-hidden="true" />
                            Self-pickup requested — show PIN at desk
                          </p>
                        ) : (
                          <button
                            type="button"
                            disabled={
                              busyParcelId === parcel.id ||
                              parcel.status === "in_transit"
                            }
                            onClick={() => void handleRequestSelfPickup(parcel)}
                            className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-1.5 text-[11px] font-semibold text-[#7a3e22] transition hover:bg-white disabled:opacity-40"
                          >
                            <Store className="h-3.5 w-3.5" aria-hidden="true" />
                            Collect at Hub / Reception
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyParcelId === parcel.id}
                          onClick={() => void handleConfirmCollected(parcel)}
                          className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#7a3e22]/35 bg-[#fdfbf3] px-3 py-1.5 text-[11px] font-semibold text-[#7a3e22] transition hover:bg-[#f7f2ea] disabled:opacity-40"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          I collected it
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {parcelEvents.length > 0 ? (
                  <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-[#834b30]">
                    {parcelEvents.slice(0, 5).map((ev) => (
                      <span key={ev.id}>
                        {EVENT_LABELS[ev.event_type]} &bull;{" "}
                        {new Date(ev.created_at).toLocaleTimeString("en-IN", {
                          timeZone: "Asia/Kolkata",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </section>

      {pastParcels.length > 0 ? (
        <section className="liquid-glass mt-8 rounded-3xl p-6">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#834b30]">
            Completed &amp; History
          </h2>
          <div className="divide-y divide-[#ebd9cb]/80 border-t border-[#ebd9cb]/80">
            {pastParcels.map((parcel) => (
              <div
                key={parcel.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3.5"
              >
                <div className="min-w-0">
                  <span className="break-all font-mono text-xs font-semibold text-[#3b2114]">
                    {parcel.tracking_number}
                  </span>
                  <p className="mt-0.5 text-xs text-[#6b4430]">
                    {hostelMap.get(parcel.hostel_id)?.name ?? "Hostel Hub"}{" "}
                    &bull; Room {parcel.room_label}
                  </p>
                </div>
                <StatusBadge status={parcel.status} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {settingsOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Default hostel and room settings"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#3b2114]/60 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSaveDefaults}
            className="w-full max-w-md rounded-3xl border border-[#ebd9cb] bg-[#fdfbf3] p-6 text-[#3b2114] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#3b2114]">
                  Default Hostel &amp; Room Settings
                </h2>
                <p className="mt-1 text-xs text-[#6b4430]">
                  Saved defaults auto-fill during caretaker parcel intake.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close room defaults modal"
                className="rounded-full p-1 text-[#6b4430] hover:bg-[#ebd9cb]/50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="defaultHostel"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  Default Hostel Building
                </label>
                <select
                  id="defaultHostel"
                  value={defaultHostelId}
                  onChange={(e) => setDefaultHostelId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2 text-sm text-[#3b2114]"
                >
                  <option value="">Select hostel...</option>
                  {hostels.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.building_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="defaultRoom"
                    className="block text-xs font-semibold text-[#3b2114]"
                  >
                    Room Number
                  </label>
                  <input
                    id="defaultRoom"
                    type="text"
                    value={defaultRoomLabel}
                    onChange={(e) => setDefaultRoomLabel(e.target.value)}
                    placeholder="B1016"
                    className="mt-1 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2 text-sm text-[#3b2114]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="rollNo"
                    className="block text-xs font-semibold text-[#3b2114]"
                  >
                    Roll Number (Optional)
                  </label>
                  <input
                    id="rollNo"
                    type="text"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="24CS102"
                    className="mt-1 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2 text-sm text-[#3b2114]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="phoneNum"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  Phone Number (Optional)
                </label>
                <input
                  id="phoneNum"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2 text-sm text-[#3b2114]"
                />
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="flex-1 rounded-full border border-[#d2bcae] px-4 py-2 text-xs font-semibold text-[#6b4430] hover:bg-[#f7f2ea]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDefaults}
                className="flex-1 rounded-full bg-[#7a3e22] px-4 py-2 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:opacity-50"
              >
                {savingDefaults ? "Saving..." : "Save Defaults"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </AppShell>
  );
}
