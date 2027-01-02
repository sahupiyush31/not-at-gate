"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, KeyRound, RefreshCw, Search, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AppShell } from "@/components/layout/AppShell";
import { BarcodeScannerModal } from "@/components/hub/BarcodeScannerModal";
import { StatusBadge, UrgentBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import type { Hostel, Parcel, Profile, UserRole } from "@/types/database";

interface RecipientSuggestion {
  id: string;
  email: string;
  display_name: string | null;
  phone_number: string | null;
  roll_number: string | null;
  default_hostel_id: string | null;
  default_room_label: string | null;
}

interface HostelRunnerItem {
  hostel_id: string;
  runner: Pick<Profile, "id" | "email" | "display_name">;
}

interface CaretakerDashboardClientProps {
  userId: string;
  email: string;
  role: UserRole;
  assignedHostels: Hostel[];
  initialParcels: Parcel[];
  hostelRunners: HostelRunnerItem[];
}

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

export function CaretakerDashboardClient({
  userId,
  email,
  role,
  assignedHostels,
  initialParcels,
  hostelRunners,
}: CaretakerDashboardClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [parcels, setParcels] = useState<Parcel[]>(initialParcels);
  const [realtimeConnected, setRealtimeConnected] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  const [studentEmail, setStudentEmail] = useState("");
  const [hostelId, setHostelId] = useState(assignedHostels[0]?.id ?? "");
  const [roomLabel, setRoomLabel] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [carrier, setCarrier] = useState("");
  const [parcelPhoto, setParcelPhoto] = useState<File | null>(null);
  const [submittingIntake, setSubmittingIntake] = useState(false);

  const [recipientQuery, setRecipientQuery] = useState("");
  const [suggestions, setSuggestions] = useState<RecipientSuggestion[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [deskPickupParcel, setDeskPickupParcel] = useState<Parcel | null>(null);
  const [deskPin, setDeskPin] = useState("");
  const [verifyingDeskPin, setVerifyingDeskPin] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedRunnerId, setSelectedRunnerId] = useState("");
  const [dispatching, setDispatching] = useState(false);

  const hostelMap = useMemo(
    () => new Map(assignedHostels.map((h) => [h.id, h])),
    [assignedHostels]
  );

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`caretaker-hub-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "parcels" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const created = payload.new as Parcel;
            setParcels((prev) => [
              created,
              ...prev.filter((p) => p.id !== created.id),
            ]);
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as Parcel;
            setParcels((prev) =>
              prev.map((p) => (p.id === updated.id ? updated : p))
            );
          }
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === "SUBSCRIBED");
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  const openParcels = useMemo(
    () =>
      parcels.filter((p) =>
        ["received", "ready_for_dispatch", "in_transit"].includes(p.status)
      ),
    [parcels]
  );

  const filteredOpenParcels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return openParcels;
    return openParcels.filter(
      (p) =>
        p.tracking_number.toLowerCase().includes(q) ||
        p.recipient_email.toLowerCase().includes(q) ||
        p.room_label.toLowerCase().includes(q) ||
        (p.carrier ?? "").toLowerCase().includes(q)
    );
  }, [openParcels, searchQuery]);

  const unattendedParcels = useMemo(() => {
    const cutoff = Date.now() - FORTY_EIGHT_HOURS_MS;
    return openParcels.filter(
      (p) => new Date(p.created_at).getTime() <= cutoff
    );
  }, [openParcels]);

  const availableRunners = useMemo(() => {
    const seen = new Set<string>();
    return hostelRunners
      .filter((hr) => (!hostelId ? true : hr.hostel_id === hostelId))
      .filter((hr) => {
        if (seen.has(hr.runner.id)) return false;
        seen.add(hr.runner.id);
        return true;
      })
      .map((hr) => hr.runner);
  }, [hostelRunners, hostelId]);

  async function handleIntakeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!hostelId) {
      toast({
        variant: "error",
        title: "No hostel assigned",
        description: "Ask a super admin to assign you to a hostel hub first.",
      });
      return;
    }

    setSubmittingIntake(true);
    try {
      const res = await fetch("/api/hub/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentEmail,
          hostelId,
          roomLabel,
          trackingNumber,
          carrier,
        }),
      });

      const data = (await res.json()) as { parcelId?: string; error?: string };
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Intake failed",
          description: data.error ?? "Unable to log parcel",
        });
        return;
      }

      if (parcelPhoto && data.parcelId) {
        const fd = new FormData();
        fd.append("photo", parcelPhoto);
        const photoRes = await fetch(`/api/parcels/${data.parcelId}/photo`, {
          method: "POST",
          body: fd,
        });
        if (!photoRes.ok) {
          toast({
            variant: "info",
            title: "Parcel logged (photo skipped)",
            description: "The parcel was logged, but the photo could not be saved.",
          });
        }
      }

      toast({
        variant: "success",
        title: "Parcel logged & PIN generated",
        description: `Recipient ${studentEmail} notified for tracking ${trackingNumber}.`,
      });
      setStudentEmail("");
      setRoomLabel("");
      setTrackingNumber("");
      setCarrier("");
      setParcelPhoto(null);
    } catch (err) {
      toast({
        variant: "error",
        title: "Intake error",
        description:
          err instanceof Error ? err.message : "Unable to log parcel",
      });
    } finally {
      setSubmittingIntake(false);
    }
  }

  // Voice-assisted intake pre-fill from Gatey (never auto-submits; caretaker reviews & confirms).
  useEffect(() => {
    function onVoicePrefill(e: Event) {
      const detail = (e as CustomEvent<{
        roomLabel?: string;
        hostelName?: string;
        trackingNumber?: string;
        carrier?: string;
        recipientQuery?: string;
      }>).detail;
      if (!detail) return;
      if (detail.roomLabel) setRoomLabel(detail.roomLabel.toUpperCase());
      if (detail.trackingNumber) setTrackingNumber(detail.trackingNumber);
      if (detail.carrier) setCarrier(detail.carrier);
      if (detail.recipientQuery) setRecipientQuery(detail.recipientQuery);
      if (detail.hostelName) {
        const needle = detail.hostelName.toLowerCase();
        const match = assignedHostels.find(
          (h) =>
            h.name.toLowerCase().includes(needle) ||
            h.building_code.toLowerCase().includes(needle)
        );
        if (match) setHostelId(match.id);
      }
      toast({
        variant: "info",
        title: "Gatey pre-filled intake",
        description: "Review the fields below and confirm before logging.",
      });
    }
    window.addEventListener("nag:stage-prefill-intake", onVoicePrefill);
    return () =>
      window.removeEventListener("nag:stage-prefill-intake", onVoicePrefill);
  }, [assignedHostels, toast]);

  // Debounced recipient autocomplete by phone, roll number, room, email, or name.
  useEffect(() => {
    const q = recipientQuery.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetch(`/api/hub/recipients?q=${encodeURIComponent(q)}`, {
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : { recipients: [] }))
        .then((data: { recipients?: RecipientSuggestion[] }) => {
          setSuggestions(Array.isArray(data.recipients) ? data.recipients : []);
        })
        .catch(() => setSuggestions([]));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [recipientQuery]);

  function applyRecipientSuggestion(item: RecipientSuggestion) {
    setStudentEmail(item.email);
    setRecipientQuery("");
    setSuggestions([]);
    if (
      item.default_hostel_id &&
      assignedHostels.some((h) => h.id === item.default_hostel_id)
    ) {
      setHostelId(item.default_hostel_id);
    }
    if (item.default_room_label) {
      setRoomLabel(item.default_room_label);
    }
    toast({
      variant: "info",
      title: "Recipient selected",
      description: `Pre-filled ${item.email}${item.default_room_label ? ` (Room ${item.default_room_label})` : ""}.`,
    });
  }

  async function handleDeskPickupVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!deskPickupParcel || !/^\d{4}$/.test(deskPin)) return;
    setVerifyingDeskPin(true);
    try {
      const res = await fetch("/api/hub/pickup/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parcelId: deskPickupParcel.id,
          pin: deskPin,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        toast({
          variant: "error",
          title: "Desk verification failed",
          description: data.error ?? "Incorrect or locked PIN.",
        });
        setDeskPin("");
        return;
      }
      setParcels((prev) =>
        prev.map((p) =>
          p.id === deskPickupParcel.id ? { ...p, status: "delivered" } : p
        )
      );
      toast({
        variant: "success",
        title: "Self-pickup completed",
        description: `${deskPickupParcel.tracking_number} marked delivered at reception desk.`,
      });
      setDeskPickupParcel(null);
      setDeskPin("");
    } catch (err) {
      toast({
        variant: "error",
        title: "Verification error",
        description:
          err instanceof Error ? err.message : "Could not verify desk PIN.",
      });
    } finally {
      setVerifyingDeskPin(false);
    }
  }

  function toggleParcelSelection(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBatchDispatch() {
    if (selectedIds.size === 0 || !selectedRunnerId) return;

    setDispatching(true);
    try {
      const supabase = createClient();
      let successCount = 0;
      let lastError: string | null = null;

      for (const parcelId of selectedIds) {
        const { error } = await supabase.rpc("assign_parcel_to_runner", {
          p_parcel_id: parcelId,
          p_runner_id: selectedRunnerId,
        });
        if (error) {
          lastError = error.message;
        } else {
          successCount += 1;
        }
      }

      if (successCount > 0) {
        toast({
          variant: "success",
          title: `Dispatched ${successCount} parcel(s)`,
          description: "Assigned runner's queue updated in real time.",
        });
        setSelectedIds(new Set());
      }

      if (lastError) {
        toast({
          variant: "error",
          title: "Some parcels could not be dispatched",
          description: lastError,
        });
      }
    } catch (err) {
      toast({
        variant: "error",
        title: "Dispatch error",
        description:
          err instanceof Error ? err.message : "Unable to dispatch parcels",
      });
    } finally {
      setDispatching(false);
    }
  }

  return (
    <AppShell
      email={email}
      role={role}
      realtimeConnected={realtimeConnected}
    >
      <div className="liquid-glass flex flex-col justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
            Warehouse Caretaker
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#3b2114] sm:text-3xl">
            Hub Intake &amp; Dispatch
          </h1>
          <p className="mt-1 text-sm text-[#6b4430]">
            Log incoming couriers by recipient email, monitor 48h+ unattended
            parcels, and dispatch to runners.
          </p>
        </div>

        <p className="text-xs font-medium text-[#6b4430]">
          Hub:{" "}
          <span className="font-semibold text-[#7a3e22]">
            {assignedHostels.length > 0
              ? assignedHostels.map((h) => h.name).join(", ")
              : "No hubs assigned yet"}
          </span>
        </p>
      </div>

      {unattendedParcels.length > 0 ? (
        <section className="liquid-glass mt-6 rounded-3xl border-l-4 border-l-[#b42318] p-5 sm:p-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#b42318]">
            Unattended-Package Radar (&gt;48 Hours) &bull;{" "}
            {unattendedParcels.length} parcel(s)
          </h2>
          <div className="mt-3 divide-y divide-[#ebd9cb] border-y border-[#ebd9cb]">
            {unattendedParcels.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <span className="font-mono font-semibold text-[#3b2114]">
                  {p.tracking_number}
                </span>
                <span className="break-all text-[#5c3a28]">
                  {p.recipient_email} &bull; Room {p.room_label}
                </span>
                <span className="font-medium text-[#b42318]">
                  Logged{" "}
                  {new Date(p.created_at).toLocaleDateString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-8 grid gap-10 lg:grid-cols-12">
        {/* Intake Form */}
        <section
          data-stage-thing="intake-form"
          className="liquid-glass rounded-3xl p-6 lg:col-span-5"
        >
          <h2 className="text-base font-bold text-[#3b2114]">Log New Intake</h2>
          <p className="mt-1 text-xs text-[#6b4430]">
            Generates a secure 4-digit PIN for the recipient automatically.
          </p>

          <form onSubmit={handleIntakeSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="hostel"
                className="block text-xs font-semibold text-[#3b2114]"
              >
                Hostel Hub
              </label>
              <select
                id="hostel"
                required
                value={hostelId}
                onChange={(e) => setHostelId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2.5 text-sm text-[#3b2114] focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
              >
                {assignedHostels.length === 0 ? (
                  <option value="">No assigned hostel</option>
                ) : (
                  assignedHostels.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.building_code})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="relative">
              <label
                htmlFor="recipientSearch"
                className="block text-xs font-semibold text-[#3b2114]"
              >
                Quick Recipient Lookup (Phone / Roll No / Room / Email)
              </label>
              <div className="relative mt-1.5">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#834b30]"
                  aria-hidden="true"
                />
                <input
                  id="recipientSearch"
                  type="search"
                  value={recipientQuery}
                  onChange={(e) => setRecipientQuery(e.target.value)}
                  placeholder="Type phone, roll no., room (e.g. B1016), or email..."
                  className="w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] py-2 pl-9 pr-3 text-xs text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
                />
              </div>
              {suggestions.length > 0 ? (
                <ul className="mt-1.5 max-h-48 divide-y divide-[#ebd9cb] overflow-y-auto rounded-xl border border-[#d2bcae] bg-[#fdfbf3] shadow-lg">
                  {suggestions.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => applyRecipientSuggestion(item)}
                        className="block w-full px-3 py-2 text-left text-xs transition hover:bg-[#f7f2ea]"
                      >
                        <span className="block font-semibold text-[#3b2114]">
                          {item.display_name || item.email}
                        </span>
                        <span className="block text-[11px] text-[#6b4430]">
                          {item.email}
                          {item.roll_number ? ` · ${item.roll_number}` : ""}
                          {item.phone_number ? ` · ${item.phone_number}` : ""}
                          {item.default_room_label
                            ? ` · Room ${item.default_room_label}`
                            : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="studentEmail"
                className="block text-xs font-semibold text-[#3b2114]"
              >
                Recipient Email
              </label>
              <input
                id="studentEmail"
                type="email"
                required
                value={studentEmail}
                onChange={(e) => setStudentEmail(e.target.value)}
                placeholder="recipient@example.com"
                className="mt-1.5 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2.5 text-sm text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="roomLabel"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  Room Label
                </label>
                <input
                  id="roomLabel"
                  type="text"
                  required
                  value={roomLabel}
                  onChange={(e) => setRoomLabel(e.target.value)}
                  placeholder="314-B"
                  className="mt-1.5 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2.5 text-sm text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
                />
              </div>

              <div>
                <label
                  htmlFor="carrier"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  Carrier (Optional)
                </label>
                <input
                  id="carrier"
                  type="text"
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                  placeholder="Delhivery / Amazon"
                  className="mt-1.5 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2.5 text-sm text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="trackingNumber"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  Tracking / AWB Number
                </label>
                <button
                  type="button"
                  data-stage-thing="scan-awb"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#d2bcae] bg-[#f7f2ea] px-2.5 py-1 text-[11px] font-semibold text-[#7a3e22] transition hover:bg-white"
                >
                  <Camera className="h-3 w-3" aria-hidden="true" />
                  Scan AWB
                </button>
              </div>
              <input
                id="trackingNumber"
                type="text"
                required
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="AWB-904218"
                className="mt-1.5 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2.5 font-mono text-sm text-[#3b2114] placeholder:font-sans placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
              />
            </div>

            <div>
              <label
                htmlFor="parcelPhoto"
                className="block text-xs font-semibold text-[#3b2114]"
              >
                Parcel / AWB Photo (Optional)
              </label>
              <input
                id="parcelPhoto"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={(e) => setParcelPhoto(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2 text-xs text-[#3b2114] file:mr-3 file:rounded-full file:border-0 file:bg-[#7a3e22] file:px-3 file:py-1 file:text-[11px] file:font-semibold file:text-[#fdfbf3]"
              />
              {parcelPhoto ? (
                <p className="mt-1 text-[11px] text-[#6b4430]">
                  Selected: {parcelPhoto.name} (stored privately for recipient)
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={submittingIntake || assignedHostels.length === 0}
              className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#7a3e22] px-4 py-3 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              {submittingIntake ? "Logging parcel..." : "Log Intake & Notify"}
            </button>
          </form>
        </section>

        {/* Batch Dispatch Queue */}
        <section className="liquid-glass rounded-3xl p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ebd9cb] pb-4">
            <h2 className="text-base font-bold text-[#3b2114]">
              Active Hub Queue ({openParcels.length})
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  router.refresh();
                  toast({
                    variant: "info",
                    title: "Queue refreshed",
                    description: "Synced latest runner assignments and parcels.",
                  });
                }}
                title="Refresh runners and queue"
                aria-label="Refresh runners and queue"
                className="liquid-glass-subtle inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>

              <select
                aria-label="Select approved runner for dispatch"
                value={selectedRunnerId}
                onChange={(e) => setSelectedRunnerId(e.target.value)}
                className="min-h-[38px] max-w-[190px] rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-1.5 text-xs text-[#3b2114] focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
              >
                <option value="">Choose runner...</option>
                {availableRunners.map((runner) => (
                  <option key={runner.id} value={runner.id}>
                    {runner.display_name ?? runner.email}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={
                  dispatching || selectedIds.size === 0 || !selectedRunnerId
                }
                onClick={handleBatchDispatch}
                className="min-h-[38px] rounded-full bg-[#7a3e22] px-4 py-1.5 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                {dispatching
                  ? "Dispatching..."
                  : `Dispatch (${selectedIds.size})`}
              </button>
            </div>
          </div>

          <div className="relative mt-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#834b30]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by tracking ID, recipient email, room, or carrier..."
              aria-label="Filter active hub queue"
              className="w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] py-2 pl-9 pr-3 text-xs text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
            />
          </div>

          <div className="mt-4 divide-y divide-[#ebd9cb] border-b border-[#ebd9cb]">
            {filteredOpenParcels.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#6b4430]">
                {openParcels.length === 0
                  ? "No open parcels at your assigned hub."
                  : "No parcels match your search filter."}
              </p>
            ) : (
              filteredOpenParcels.map((parcel) => {
                const checked = selectedIds.has(parcel.id);
                return (
                  <label
                    key={parcel.id}
                    className={`flex cursor-pointer flex-wrap items-start justify-between gap-3 py-4 transition ${
                      checked ? "bg-[#f7f2ea] px-2" : "hover:bg-[#f7f2ea]/60"
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleParcelSelection(parcel.id)}
                        className="mt-1 h-4 w-4 rounded border-[#d2bcae] bg-[#fdfbf3] accent-[#7a3e22] focus:ring-[#7a3e22]"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="break-all font-mono text-xs font-semibold text-[#3b2114]">
                            {parcel.tracking_number}
                          </span>
                          {parcel.carrier ? (
                            <span className="text-xs text-[#834b30]">
                              &bull; {parcel.carrier}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 break-all text-xs text-[#5c3a28]">
                          {parcel.recipient_email} &bull;{" "}
                          {hostelMap.get(parcel.hostel_id)?.name ?? "Hub"}{" "}
                          &bull; Room {parcel.room_label}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={parcel.status} />
                      {parcel.self_pickup_requested_at ? (
                        <span className="rounded-full border border-[#7a3e22]/30 bg-[#f7f2ea] px-2 py-0.5 text-[10px] font-semibold text-[#7a3e22]">
                          Self-Pickup
                        </span>
                      ) : null}
                      {parcel.urgent_requested_at ? <UrgentBadge /> : null}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setDeskPickupParcel(parcel);
                          setDeskPin("");
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-[#d2bcae] bg-[#fdfbf3] px-2.5 py-1 text-[10px] font-semibold text-[#7a3e22] transition hover:bg-[#f7f2ea]"
                      >
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        Desk Pickup
                      </button>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </section>
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(value) => {
          setTrackingNumber(value);
          toast({
            variant: "success",
            title: "AWB scanned",
            description: `Populated tracking number: ${value}`,
          });
        }}
      />

      {deskPickupParcel ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Verify reception desk pickup PIN"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#3b2114]/60 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleDeskPickupVerify}
            className="w-full max-w-sm rounded-3xl border border-[#ebd9cb] bg-[#fdfbf3] p-6 text-[#3b2114] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#3b2114]">
                  Desk Self-Pickup Verification
                </h2>
                <p className="mt-1 text-xs text-[#6b4430]">
                  Enter the student&apos;s 4-digit PIN for{" "}
                  <span className="font-mono font-semibold text-[#3b2114]">
                    {deskPickupParcel.tracking_number}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeskPickupParcel(null)}
                aria-label="Close desk verification modal"
                className="rounded-full p-1 text-[#6b4430] hover:bg-[#ebd9cb]/50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <input
              type="text"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              required
              autoFocus
              value={deskPin}
              onChange={(e) => setDeskPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="0000"
              className="mt-4 w-full rounded-xl border border-[#d2bcae] bg-[#f7f2ea] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.45em] text-[#3b2114] focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
            />

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setDeskPickupParcel(null)}
                className="flex-1 rounded-full border border-[#d2bcae] px-4 py-2 text-xs font-semibold text-[#6b4430] hover:bg-[#f7f2ea]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={verifyingDeskPin || deskPin.length !== 4}
                className="flex-1 rounded-full bg-[#7a3e22] px-4 py-2 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:opacity-50"
              >
                {verifyingDeskPin ? "Verifying..." : "Verify & Deliver"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </AppShell>
  );
}
