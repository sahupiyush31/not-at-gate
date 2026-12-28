"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Sparkles, X } from "lucide-react";
import { PipecatClient } from "@pipecat-ai/client-js";
import {
  VoqalizeMediaManager,
  createVoqalizeTransport,
} from "@voqalize/client-transport";

type CallState = "idle" | "connecting" | "connected" | "error";
type Lang = "en-IN" | "kn-IN";

interface ConnectParams {
  webrtc_request_params?: {
    endpoint?: string;
    headers?: Record<string, string>;
  };
  [key: string]: unknown;
}

function withRealHeaders(params: ConnectParams) {
  if (!params.webrtc_request_params) return params;
  return {
    ...params,
    webrtc_request_params: {
      ...params.webrtc_request_params,
      headers: new Headers(params.webrtc_request_params.headers ?? {}),
    },
  };
}

export function GateyVoiceWidget({
  initialLanguage = "en-IN",
}: {
  initialLanguage?: Lang;
}) {
  const [open, setOpen] = useState(false);
  const [callState, setCallState] = useState<CallState>("idle");
  const [micMuted, setMicMuted] = useState(false);
  const [language, setLanguage] = useState<Lang>(initialLanguage);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [healthHint, setHealthHint] = useState<string | null>(null);

  const clientRef = useRef<PipecatClient | null>(null);
  const mediaStopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      mediaStopRef.current?.();
      const c = clientRef.current;
      if (c) {
        c.disconnectBot();
        void c.disconnect();
      }
    };
  }, []);

  async function saveLanguage(nextLang: Lang) {
    setLanguage(nextLang);
    try {
      await fetch("/api/voqalize/language", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: nextLang }),
      });
    } catch {
      // Non-blocking preference save
    }
  }

  async function startCall() {
    setErrorMsg(null);
    setHealthHint(null);
    setCallState("connecting");

    try {
      const res = await fetch("/api/voqalize/connect", {
        method: "POST",
        credentials: "include",
      });

      const data = (await res.json().catch(() => ({}))) as ConnectParams & {
        error?: string | { message?: string; code?: string };
        info?: string;
      };

      if (!res.ok) {
        const message =
          data.info ??
          (typeof data.error === "string"
            ? data.error
            : data.error?.message) ??
          "Gatey is unavailable right now. Please try again in a moment.";
        setErrorMsg(message);
        setCallState("error");
        return;
      }

      const mediaManager = new VoqalizeMediaManager();
      mediaStopRef.current?.();
      mediaStopRef.current = mediaManager.onCallHealthChanged(
        ({ mic, connection }) => {
          if (mic.state === "failed") {
            setHealthHint("Microphone access is blocked. Allow mic access in your browser settings.");
          } else if (
            connection.state === "disconnected" &&
            connection.reason === "unreachable"
          ) {
            setHealthHint("Voice connection was interrupted. Please check your internet connection.");
          } else {
            setHealthHint(null);
          }
        }
      );

      const transport = createVoqalizeTransport({ mediaManager });
      const client = new PipecatClient({
        transport,
        enableMic: true,
      });

      clientRef.current = client;
      setMicMuted(false);

      await client.connect(withRealHeaders(data));
      setCallState("connected");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not start voice call with Gatey."
      );
      setCallState("error");
    }
  }

  async function endCall() {
    mediaStopRef.current?.();
    mediaStopRef.current = null;
    const client = clientRef.current;
    clientRef.current = null;
    if (client) {
      client.disconnectBot();
      await client.disconnect().catch(() => undefined);
    }
    setCallState("idle");
    setMicMuted(false);
    setHealthHint(null);
  }

  function toggleMute() {
    const client = clientRef.current;
    if (!client) return;
    const nextMuted = !micMuted;
    client.enableMic(!nextMuted);
    setMicMuted(nextMuted);
  }

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <div
          role="dialog"
          aria-label="Gatey Voice Assistant"
          className="w-[310px] rounded-2xl border border-[#ebd9cb] bg-[#fdfbf3] p-4 text-[#3b2114] shadow-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#7a3e22]/10 text-[#7a3e22]">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[#3b2114]">Gatey</p>
                <p className="text-[11px] text-[#6b4430]">
                  {callState === "connected"
                    ? "Listening live"
                    : callState === "connecting"
                      ? "Connecting..."
                      : "Voice assistant · EN / KN"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Gatey panel"
              className="rounded-full p-1 text-[#6b4430] transition hover:bg-[#ebd9cb]/50 hover:text-[#3b2114]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-[#ebd9cb] bg-[#f7f2ea] p-1">
            <button
              type="button"
              onClick={() => void saveLanguage("en-IN")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition ${
                language === "en-IN"
                  ? "bg-[#7a3e22] text-[#fdfbf3]"
                  : "text-[#5c3a28] hover:bg-white/70"
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => void saveLanguage("kn-IN")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition ${
                language === "kn-IN"
                  ? "bg-[#7a3e22] text-[#fdfbf3]"
                  : "text-[#5c3a28] hover:bg-white/70"
              }`}
            >
              ಕನ್ನಡ
            </button>
          </div>

          {errorMsg && (
            <p className="mt-3 rounded-lg border border-[#b42318]/25 bg-[#b42318]/5 px-3 py-2 text-[11px] text-[#b42318]">
              {errorMsg}
            </p>
          )}

          {healthHint && (
            <p className="mt-2 rounded-lg border border-[#7a3e22]/20 bg-[#f7f2ea] px-3 py-2 text-[11px] text-[#5c3a28]">
              {healthHint}
            </p>
          )}

          <div className="mt-3 flex items-center gap-2">
            {callState === "connected" ? (
              <>
                <button
                  type="button"
                  onClick={toggleMute}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2.5 text-xs font-medium text-[#3b2114] transition hover:bg-white"
                >
                  {micMuted ? (
                    <>
                      <MicOff className="h-3.5 w-3.5 text-[#b42318]" />
                      Unmute
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5 text-[#7a3e22]" />
                      Mute
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void endCall()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#b42318] px-3 py-2.5 text-xs font-medium text-white transition hover:bg-[#912018]"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  End Call
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void startCall()}
                disabled={callState === "connecting"}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#7a3e22] px-4 py-2.5 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#5c3a28] disabled:opacity-60"
              >
                <Mic className="h-3.5 w-3.5" />
                {callState === "connecting" ? "Connecting..." : "Start Voice Chat"}
              </button>
            )}
          </div>

          <p className="mt-3 text-[10px] leading-relaxed text-[#834b30]">
            For your security, never share passwords, OTPs, or 4-digit handoff
            PINs by voice. Calls are not recorded.
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2 rounded-full border border-[#d2bcae] bg-[#7a3e22] px-4 py-3 text-xs font-semibold text-[#fdfbf3] shadow-lg transition hover:bg-[#5c3a28] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22] focus-visible:ring-offset-2"
        aria-expanded={open}
        aria-label="Talk to Gatey voice assistant"
      >
        <Mic className="h-4 w-4" />
        <span>
          {callState === "connected" ? "Gatey Live" : "Talk to Gatey"}
        </span>
      </button>
    </div>
  );
}
