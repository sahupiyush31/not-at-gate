"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

export interface StageSpotlightState {
  target: string;
  label: string;
}

/**
 * Lightweight, zero-dependency visual spotlight overlay compatible with
 * Voqalize Stage's `data-stage-thing="..."` markup convention.
 * Rings the active UI target with a smooth animated highlight and tooltip.
 */
export function StageSpotlight({
  spotlight,
  onClear,
}: {
  spotlight: StageSpotlightState | null;
  onClear: () => void;
}) {
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!spotlight) {
      setRect(null);
      return;
    }

    let attempts = 0;
    let timer = 0;
    let autoClear = 0;

    const locate = () => {
      const el = document.querySelector<HTMLElement>(
        `[data-stage-thing="${CSS.escape(spotlight.target)}"]`
      );
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        const updateRect = () => setRect(el.getBoundingClientRect());
        updateRect();
        window.setTimeout(updateRect, 350);
        window.addEventListener("scroll", updateRect, true);
        window.addEventListener("resize", updateRect);
        autoClear = window.setTimeout(onClear, 9000);
        return () => {
          window.removeEventListener("scroll", updateRect, true);
          window.removeEventListener("resize", updateRect);
          window.clearTimeout(autoClear);
        };
      }
      if (attempts < 12) {
        attempts += 1;
        timer = window.setTimeout(locate, 250);
      } else {
        onClear();
      }
      return undefined;
    };

    const cleanupListeners = locate();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClear();
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(autoClear);
      window.removeEventListener("keydown", onKeyDown);
      cleanupListeners?.();
    };
  }, [spotlight, onClear]);

  if (!spotlight || !rect) return null;

  const pad = 8;
  const top = Math.max(8, rect.top - pad);
  const left = Math.max(8, rect.left - pad);
  const width = Math.min(window.innerWidth - 16, rect.width + pad * 2);
  const height = rect.height + pad * 2;
  const tooltipTop = top + height + 12 < window.innerHeight - 60 ? top + height + 12 : Math.max(12, top - 48);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-40 transition-opacity duration-300"
    >
      {/* Animated spotlight ring */}
      <div
        style={{ top, left, width, height }}
        className="fixed rounded-2xl border-[3px] border-[#7a3e22] shadow-[0_0_0_9999px_rgba(59,33,20,0.34),0_0_24px_rgba(122,62,34,0.5)] transition-all duration-300 ease-out"
      />
      {/* Contextual tooltip */}
      <div
        style={{
          top: tooltipTop,
          left: Math.min(Math.max(12, left), window.innerWidth - 260),
        }}
        className="pointer-events-auto fixed flex max-w-[250px] items-center gap-2 rounded-full border border-[#ebd9cb] bg-[#fdfbf3] px-3.5 py-2 text-xs font-semibold text-[#3b2114] shadow-xl"
      >
        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#7a3e22]" />
        <span className="truncate">{spotlight.label}</span>
        <button
          type="button"
          onClick={onClear}
          aria-label="Dismiss visual highlight"
          className="ml-1 rounded-full p-0.5 text-[#6b4430] hover:bg-[#ebd9cb]/50"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
