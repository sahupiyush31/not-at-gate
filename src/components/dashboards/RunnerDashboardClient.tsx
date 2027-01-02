"use client";

import { useEffect, useMemo, useState } from "react";
import { Delete, Search, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AppShell } from "@/components/layout/AppShell";
import { StatusBadge, UrgentBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { clusterParcelsForRunner } from "@/lib/parcels/floor-cluster";
import type { DeliverySlot, Hostel, Parcel, UserRole } from "@/types/database";

interface RunnerDashboardClientProps {
  userId: string;
  email: string;
  role: UserRole;
  initialParcels: Parcel[];
  hostels: Hostel[];
  bookedSlots: DeliverySlot[];
}

export function RunnerDashboardClient({
  userId,
  email,
  role,
  initialParcels,
  hostels,
  bookedSlots,
}: RunnerDashboardClientProps) {
  const { toast } = useToast();
  const [parcels, setParcels] = useState<Parcel[]>(initialParcels);
  const [realtimeConnected, setRealtimeConnected] = useState(true);
  const [announcement, setAnnouncement] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [activeParcel, setActiveParcel] = useState<Parcel | null>(null);
  const [pinDigits, setPinDigits] = useState("");
  const [verifying, setVerifying] = useState(false);

  const hostelMap = useMemo(
    () => new Map(hostels.map((h) => [h.id, h])),
    [hostels]
  );

  const slotByParcel = useMemo(
    () => new Map(bookedSlots.map((s) => [s.parcel_id, s])),
    [bookedSlots]
  );

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`runner-dispatch-${userId}`)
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
            setParcels((prev) => {
              const exists = prev.some((p) => p.id === updated.id);
              return exists
                ? prev.map((p) => (p.id === updated.id ? updated : p))
                : [updated, ...prev];
            });
            if (updated.urgent_requested_at) {
              setAnnouncement(
                `Urgent Deliver Now! requested for ${updated.tracking_number}, room ${updated.room_label}.`
              );
            }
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

  const activeQueue = useMemo(() => {
    return parcels
      .filter(
        (p) => p.status === "ready_for_dispatch" || p.status === "in_transit"
      )
      .sort((a, b) => {
        const aUrgent = a.urgent_requested_at ? 1 : 0;
        const bUrgent = b.urgent_requested_at ? 1 : 0;
        if (aUrgent !== bUrgent) return bUrgent - aUrgent;

        const aMine = a.runner_id === userId ? 1 : 0;
        const bMine = b.runner_id === userId ? 1 : 0;
        if (aMine !== bMine) return bMine - aMine;

        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      });
  }, [parcels, userId]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeQueue;
    return activeQueue.filter((p) => {
      const hostelName = hostelMap.get(p.hostel_id)?.name ?? "";
      return (
        p.tracking_number.toLowerCase().includes(q) ||
        p.room_label.toLowerCase().includes(q) ||
        p.recipient_email.toLowerCase().includes(q) ||
        hostelName.toLowerCase().includes(q)
      );
    });
  }, [activeQueue, hostelMap, searchQuery]);

  const hostelClusters = useMemo(
    () => clusterParcelsForRunner(filteredQueue, hostels),
    [filteredQueue, hostels]
  );

  function handleDigitPress(digit: string) {
    if (pinDigits.length >= 4) return;
    setPinDigits((prev) => prev + digit);
  }

  async function handleVerifyPin() {
    if (!activeParcel || pinDigits.length !== 4) return;

    setVerifying(true);
    try {
      const supabase = createClient();
      const { data: ok, error } = await supabase.rpc("verify_delivery_pin", {
        p_parcel_id: activeParcel.id,
        p_pin: pinDigits,
      });

      if (error) {
        toast({
          variant: "error",
          title: "Verification error",
          description: error.message,
        });
        return;
      }

      if (!ok) {
        toast({
          variant: "error",
          title: "Incorrect or locked PIN",
          description:
            "Ask the recipient to check their dashboard PIN. 5 failed attempts trigger a 15-minute lock.",
        });
        setPinDigits("");
        return;
      }

      toast({
        variant: "success",
        title: "Handoff verified!",
        description: `Parcel ${activeParcel.tracking_number} marked as delivered.`,
      });

      void fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "parcel_delivered",
          parcelId: activeParcel.id,
          trackingNumber: activeParcel.tracking_number,
          hostelName: hostelMap.get(activeParcel.hostel_id)?.name,
          recipientEmail: activeParcel.recipient_email,
        }),
      });

      setActiveParcel(null);
      setPinDigits("");
    } catch (err) {
      toast({
        variant: "error",
        title: "Verification failed",
        description:
          err instanceof Error ? err.message : "Unable to verify PIN",
      });
    } finally {
      setVerifying(false);
    }
  }

  return (
    <AppShell
      email={email}
      role={role}
      realtimeConnected={realtimeConnected}
    >
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <div className="liquid-glass flex flex-col justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
            Delivery Runner
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#3b2114] sm:text-3xl">
            Hostel Delivery Queue
          </h1>
          <p className="mt-1 text-sm text-[#6b4430]">
            Urgent requests are pinned to the top. Verify the recipient&apos;s
            4-digit PIN at the door.
          </p>
        </div>

        <div className="flex items-center gap-6 text-right">
          <div>
            <span className="block text-xs text-[#834b30]">In Queue</span>
            <span className="font-mono text-xl font-bold text-[#3b2114]">
              {activeQueue.length}
            </span>
          </div>
          <div>
            <span className="block text-xs text-[#b42318]">Urgent</span>
            <span className="font-mono text-xl font-bold text-[#b42318]">
              {activeQueue.filter((p) => p.urgent_requested_at).length}
            </span>
          </div>
        </div>
      </div>

      <div className="relative mt-6">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#834b30]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by tracking ID, hostel, room, or recipient email..."
          aria-label="Filter delivery queue"
          className="liquid-glass-input w-full rounded-2xl py-2.5 pl-10 pr-4 text-sm text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
        />
      </div>

      <div
        data-stage-thing="runner-queue"
        className="liquid-glass mt-6 divide-y divide-[#ebd9cb]/80 rounded-3xl px-5 sm:px-6"
      >
        {filteredQueue.length === 0 ? (
          <div className="py-12 text-center">
            <h2 className="text-base font-semibold text-[#3b2114]">
              {activeQueue.length === 0
                ? "No active drops in your assigned hostels"
                : "No drops match your search"}
            </h2>
            <p className="mt-1 text-sm text-[#6b4430]">
              {activeQueue.length === 0
                ? "New dispatches and urgent requests will appear here automatically."
                : "Try clearing the search box to see all active drops."}
            </p>
          </div>
        ) : (
          hostelClusters.map((cluster) => (
            <section key={cluster.hostelId} className="py-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[#3b2114]">
                  {cluster.hostelName}{" "}
                  <span className="font-mono text-xs font-normal text-[#834b30]">
                    ({cluster.totalCount})
                  </span>
                </h2>
                {cluster.urgentCount > 0 ? (
                  <span className="rounded-full bg-[#b42318]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#b42318]">
                    {cluster.urgentCount} Urgent
                  </span>
                ) : null}
              </div>

              <div className="space-y-4">
                {cluster.floors.map((floorGroup) => (
                  <div
                    key={`${cluster.hostelId}-${floorGroup.floor}`}
                    className="rounded-2xl border border-[#ebd9cb] bg-[#f7f2ea]/50 p-3 sm:p-4"
                  >
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#7a3e22]">
                      {floorGroup.floorLabel} &bull; {floorGroup.parcels.length}{" "}
                      stop{floorGroup.parcels.length === 1 ? "" : "s"}
                    </p>
                    <div className="divide-y divide-[#ebd9cb]/80">
                      {floorGroup.parcels.map((parcel) => {
                        const hostel = hostelMap.get(parcel.hostel_id);
                        const slot = slotByParcel.get(parcel.id);
                        const isMine = parcel.runner_id === userId;

                        return (
                          <div
                            key={parcel.id}
                            className={`py-4 first:pt-1 last:pb-1 ${
                              parcel.urgent_requested_at
                                ? "border-l-2 border-l-[#b42318] pl-3"
                                : ""
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="break-all font-mono text-sm font-bold text-[#3b2114]">
                                    {parcel.tracking_number}
                                  </span>
                                  {parcel.carrier ? (
                                    <span className="text-xs text-[#834b30]">
                                      &bull; {parcel.carrier}
                                    </span>
                                  ) : null}
                                  {parcel.consolidation_group_id ? (
                                    <span className="rounded-full border border-[#7a3e22]/25 bg-[#fdfbf3] px-2 py-0.5 text-[10px] font-semibold text-[#7a3e22]">
                                      Batch PIN
                                    </span>
                                  ) : null}
                                </div>
                                <p className="mt-1 text-base font-semibold text-[#7a3e22]">
                                  Room {parcel.room_label} &bull;{" "}
                                  {hostel?.name ?? "Hostel"}
                                </p>
                                <p className="mt-1 break-all text-xs text-[#6b4430]">
                                  Recipient: {parcel.recipient_email}
                                </p>
                                {slot ? (
                                  <p className="mt-1 text-xs font-medium text-[#7a3e22]">
                                    Booked window:{" "}
                                    {new Date(slot.starts_at).toLocaleTimeString(
                                      "en-IN",
                                      {
                                        timeZone: "Asia/Kolkata",
                                        timeStyle: "short",
                                      }
                                    )}{" "}
                                    –{" "}
                                    {new Date(slot.ends_at).toLocaleTimeString(
                                      "en-IN",
                                      {
                                        timeZone: "Asia/Kolkata",
                                        timeStyle: "short",
                                      }
                                    )}{" "}
                                    IST
                                  </p>
                                ) : null}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {parcel.urgent_requested_at ? (
                                  <UrgentBadge />
                                ) : null}
                                <StatusBadge status={parcel.status} />
                              </div>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                              <span className="text-xs text-[#6b4430]">
                                {isMine
                                  ? "Assigned to you"
                                  : "Unassigned in hub dispatch queue"}
                              </span>

                              {isMine ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveParcel(parcel);
                                    setPinDigits("");
                                  }}
                                  className="inline-flex min-h-[44px] items-center rounded-full bg-[#7a3e22] px-5 py-2.5 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
                                >
                                  Enter 4-Digit PIN
                                </button>
                              ) : (
                                <span className="text-xs text-[#834b30]">
                                  Awaiting caretaker dispatch assignment
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      {activeParcel ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pin-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#3b2114]/45 p-4 backdrop-blur-[2px] sm:items-center"
        >
          <div className="liquid-glass w-full max-w-sm rounded-3xl p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="pin-modal-title"
                  className="text-base font-bold text-[#3b2114]"
                >
                  Verify Delivery PIN
                </h2>
                <p className="mt-0.5 break-all text-xs text-[#6b4430]">
                  {activeParcel.tracking_number} &bull; Room{" "}
                  {activeParcel.room_label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveParcel(null)}
                aria-label="Close PIN keypad"
                className="rounded-md p-1.5 text-[#834b30] hover:bg-[#f7f2ea] hover:text-[#3b2114] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-4 gap-2.5">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="flex h-14 items-center justify-center rounded-lg border border-[#d2bcae] bg-[#f7f2ea] font-mono text-2xl font-bold text-[#7a3e22]"
                >
                  {pinDigits[idx] ?? ""}
                </div>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2.5">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleDigitPress(digit)}
                  className="flex h-14 items-center justify-center rounded-lg border border-[#d2bcae] bg-[#f7f2ea] font-mono text-xl font-semibold text-[#3b2114] transition active:scale-95 hover:border-[#7a3e22] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPinDigits("")}
                className="flex h-14 items-center justify-center rounded-lg border border-[#d2bcae] bg-[#f7f2ea] text-xs font-semibold uppercase tracking-wider text-[#7a3e22] transition hover:border-[#7a3e22] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => handleDigitPress("0")}
                className="flex h-14 items-center justify-center rounded-lg border border-[#d2bcae] bg-[#f7f2ea] font-mono text-xl font-semibold text-[#3b2114] transition active:scale-95 hover:border-[#7a3e22] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => setPinDigits((p) => p.slice(0, -1))}
                aria-label="Backspace"
                className="flex h-14 items-center justify-center rounded-lg border border-[#d2bcae] bg-[#f7f2ea] text-[#7a3e22] transition hover:border-[#7a3e22] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>

            <button
              type="button"
              disabled={pinDigits.length !== 4 || verifying}
              onClick={handleVerifyPin}
              className="mt-5 flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#7a3e22] px-4 py-3 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              {verifying ? "Verifying..." : "Complete Handoff"}
            </button>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
