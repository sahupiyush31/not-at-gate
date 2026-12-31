"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellRing, Check, Package, Send } from "lucide-react";
import {
  formatWarehouseAge,
  type ReminderSeverity,
  type StudentReminder,
} from "@/lib/notifications/student-reminders";

interface StudentReminderBellProps {
  reminders: StudentReminder[];
  readIds: Set<string>;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onSelectParcel?: (parcelId: string) => void;
  browserPermission: NotificationPermission | "unsupported";
  onEnableBrowserAlerts: () => void;
  telegramConnected: boolean;
  telegramConfigured: boolean;
  telegramBusy: boolean;
  onConnectTelegram: () => void;
  onDisconnectTelegram: () => void;
}

const SEVERITY_STYLES: Record<ReminderSeverity, string> = {
  urgent: "border-l-[#b42318] bg-[#fef3f2]/70",
  overdue: "border-l-[#b42318] bg-[#fdfbf3]",
  reminder: "border-l-[#7a3e22] bg-[#f7f2ea]/80",
  new: "border-l-[#7a3e22]/50 bg-[#fdfbf3]",
};

export function StudentReminderBell({
  reminders,
  readIds,
  onMarkRead,
  onMarkAllRead,
  onSelectParcel,
  browserPermission,
  onEnableBrowserAlerts,
  telegramConnected,
  telegramConfigured,
  telegramBusy,
  onConnectTelegram,
  onDisconnectTelegram,
}: StudentReminderBellProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = reminders.filter((r) => !readIds.has(r.id)).length;

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={
          unreadCount > 0
            ? `Warehouse parcel reminders (${unreadCount} unread)`
            : "Warehouse parcel reminders"
        }
        className="liquid-glass-subtle relative inline-flex h-[38px] w-[38px] items-center justify-center rounded-full text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#b42318] px-1 text-[10px] font-bold text-[#fdfbf3]"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Parcel warehouse reminders"
          className="absolute right-0 top-[46px] z-50 w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[#ebd9cb] bg-[#fdfbf3] p-4 text-[#3b2114] shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#ebd9cb] pb-2.5">
            <div>
              <p className="text-sm font-semibold text-[#3b2114]">
                Warehouse Reminders
              </p>
              <p className="text-[11px] text-[#6b4430]">
                {unreadCount > 0
                  ? `${unreadCount} unread reminder${unreadCount === 1 ? "" : "s"}`
                  : "All caught up"}
              </p>
            </div>

            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 rounded-full border border-[#d2bcae] bg-[#f7f2ea] px-2.5 py-1 text-[11px] font-medium text-[#7a3e22] transition hover:bg-white"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                Mark read
              </button>
            ) : null}
          </div>

          {telegramConfigured ? (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#ebd9cb] bg-[#f7f2ea]/80 px-3 py-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#5c3a28]">
                <Send className="h-3.5 w-3.5 text-[#7a3e22]" aria-hidden="true" />
                {telegramConnected
                  ? "Telegram alerts connected"
                  : "Free Telegram phone alerts"}
              </span>
              {telegramConnected ? (
                <button
                  type="button"
                  disabled={telegramBusy}
                  onClick={onDisconnectTelegram}
                  className="shrink-0 rounded-full border border-[#d2bcae] px-2.5 py-1 text-[10px] font-medium text-[#6b4430] transition hover:bg-white disabled:opacity-50"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  disabled={telegramBusy}
                  onClick={onConnectTelegram}
                  className="shrink-0 rounded-full bg-[#7a3e22] px-2.5 py-1 text-[10px] font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:opacity-50"
                >
                  {telegramBusy ? "Opening..." : "Connect"}
                </button>
              )}
            </div>
          ) : null}

          {browserPermission !== "unsupported" ? (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#ebd9cb] bg-[#f7f2ea]/80 px-3 py-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#5c3a28]">
                <BellRing className="h-3.5 w-3.5 text-[#7a3e22]" aria-hidden="true" />
                {browserPermission === "granted"
                  ? "Browser alerts enabled"
                  : browserPermission === "denied"
                    ? "Browser alerts blocked"
                    : "Get browser pop-up reminders"}
              </span>
              {browserPermission === "default" ? (
                <button
                  type="button"
                  onClick={onEnableBrowserAlerts}
                  className="shrink-0 rounded-full bg-[#7a3e22] px-2.5 py-1 text-[10px] font-semibold text-[#fdfbf3] transition hover:bg-[#63311a]"
                >
                  Enable
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="mt-3 max-h-[280px] space-y-2 overflow-y-auto pr-0.5">
            {reminders.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#ebd9cb] py-6 text-center">
                <Package className="h-5 w-5 text-[#834b30]/70" aria-hidden="true" />
                <p className="mt-1.5 text-xs font-medium text-[#5c3a28]">
                  No parcels waiting in your warehouse
                </p>
                <p className="mt-0.5 text-[11px] text-[#834b30]">
                  Reminders appear automatically when a courier arrives.
                </p>
              </div>
            ) : (
              reminders.map((reminder) => {
                const isRead = readIds.has(reminder.id);
                return (
                  <button
                    key={reminder.id}
                    type="button"
                    onClick={() => {
                      onMarkRead(reminder.id);
                      onSelectParcel?.(reminder.parcelId);
                      setOpen(false);
                    }}
                    className={`block w-full rounded-xl border border-[#ebd9cb] border-l-4 px-3 py-2.5 text-left transition hover:bg-[#f7f2ea] ${SEVERITY_STYLES[reminder.severity]} ${
                      isRead ? "opacity-70" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#3b2114]">
                        {reminder.title}
                      </span>
                      {!isRead ? (
                        <span
                          aria-label="Unread"
                          className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#b42318]"
                        />
                      ) : null}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#5c3a28]">
                      {reminder.message}
                    </p>
                    <p className="mt-1 text-[10px] font-medium text-[#834b30]">
                      {reminder.hostelName} &bull; Room {reminder.roomLabel}{" "}
                      &bull; {formatWarehouseAge(reminder.ageHours)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
