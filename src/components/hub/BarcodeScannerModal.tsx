"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (value: string) => void;
}

interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: {
      formats?: string[];
    }) => NativeBarcodeDetector;
  }
}

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState("Starting camera...");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let zxingControls: { reset: () => void } | null = null;

    const cleanup = () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      try {
        zxingControls?.reset();
      } catch {
        // Ignore scanner reset errors
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
    };

    async function start() {
      setError(null);
      setStatus("Requesting camera access...");

      const videoEl = videoRef.current;
      if (!videoEl) return;

      // Prefer native BarcodeDetector API when supported (Chrome/Android/Edge).
      if (typeof window !== "undefined" && "BarcodeDetector" in window && window.BarcodeDetector) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: false,
          });
          if (cancelled) {
            cleanup();
            return;
          }
          videoEl.srcObject = stream;
          await videoEl.play();

          const detector = new window.BarcodeDetector({
            formats: [
              "code_128",
              "code_39",
              "ean_13",
              "ean_8",
              "qr_code",
              "upc_a",
              "upc_e",
              "itf",
            ],
          });

          setStatus("Point camera at the shipping barcode or QR code...");

          const scanLoop = async () => {
            if (cancelled || !videoRef.current) return;
            try {
              const results = await detector.detect(videoRef.current);
              const hit = results.find((r) => r.rawValue && r.rawValue.trim().length > 0);
              if (hit?.rawValue) {
                onDetected(hit.rawValue.trim());
                onClose();
                return;
              }
            } catch {
              // Ignore transient frame decode errors.
            }
            rafId = requestAnimationFrame(() => void scanLoop());
          };

          rafId = requestAnimationFrame(() => void scanLoop());
          return;
        } catch (err) {
          if (
            err instanceof DOMException &&
            (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")
          ) {
            setError("Camera permission denied. Allow camera access or type the AWB manually.");
            return;
          }
          // Fall through to @zxing/library fallback if native detector fails.
        }
      }

      // Fallback: @zxing/library (iOS Safari, Firefox, older browsers).
      try {
        setStatus("Loading scanner fallback...");
        const { BrowserMultiFormatReader } = await import("@zxing/library");
        if (cancelled || !videoRef.current) return;

        const reader = new BrowserMultiFormatReader();
        zxingControls = reader;
        setStatus("Point camera at the shipping barcode or QR code...");

        await reader.decodeFromVideoDevice(
          null,
          videoRef.current,
          (result) => {
            if (cancelled) return;
            const text = result?.getText()?.trim();
            if (text) {
              onDetected(text);
              onClose();
            }
          }
        );
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not start camera scanner. Enter the tracking number manually."
          );
        }
      }
    }

    void start();
    return cleanup;
  }, [open, onClose, onDetected]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan shipping barcode or QR code"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#3b2114]/60 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#ebd9cb] bg-[#fdfbf3] p-5 text-[#3b2114] shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-[#7a3e22]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#3b2114]">
              Scan AWB / QR Label
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="rounded-full p-1.5 text-[#6b4430] transition hover:bg-[#ebd9cb]/50 hover:text-[#3b2114]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative mt-4 aspect-video w-full overflow-hidden rounded-2xl border border-[#d2bcae] bg-[#1a120d]">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-6 rounded-xl border-2 border-[#fdfbf3]/70"
          />
        </div>

        {error ? (
          <p className="mt-3 rounded-xl border border-[#b42318]/30 bg-[#fef3f2] px-3 py-2 text-xs text-[#b42318]">
            {error}
          </p>
        ) : (
          <p className="mt-3 text-center text-xs text-[#6b4430]">{status}</p>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-full border border-[#d2bcae] bg-[#f7f2ea] px-4 py-2 text-xs font-semibold text-[#3b2114] transition hover:bg-white"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
