import type { ParcelStatus } from "@/types/database";

const STATUS_CONFIG: Record<
  ParcelStatus,
  {
    label: string;
    classes: string;
  }
> = {
  received: {
    label: "Received",
    classes: "liquid-glass-subtle text-[#5c3a28]",
  },
  ready_for_dispatch: {
    label: "Ready for dispatch",
    classes: "liquid-glass-subtle text-[#7a3e22]",
  },
  in_transit: {
    label: "In transit",
    classes: "border-[#7a3e22]/30 bg-[#ebd9cb]/70 backdrop-blur-md text-[#7a3e22]",
  },
  delivered: {
    label: "Delivered",
    classes: "border-[#7a3e22] bg-[#7a3e22]/90 backdrop-blur-md text-[#fdfbf3]",
  },
  exception: {
    label: "Exception",
    classes: "border-[#b42318]/35 bg-[#fef3f2]/80 backdrop-blur-md text-[#b42318]",
  },
  cancelled: {
    label: "Cancelled",
    classes: "liquid-glass-subtle text-[#834b30]",
  },
};

export function StatusBadge({ status }: { status: ParcelStatus }) {
  const { label, classes } = STATUS_CONFIG[status];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${classes}`}
    >
      {label}
    </span>
  );
}

export function UrgentBadge({ label = "DELIVER NOW" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#b42318]/40 bg-[#fef3f2] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#b42318]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#b42318]" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
