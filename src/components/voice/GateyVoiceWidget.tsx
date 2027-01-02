"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { GripHorizontal, Mic, MicOff, PhoneOff, Sparkles, Volume2, X } from "lucide-react";
import { PipecatClient, type UICommandData } from "@pipecat-ai/client-js";
import {
  VoqalizeMediaManager,
  createVoqalizeTransport,
} from "@voqalize/client-transport";
import { listCharacters } from "@voqalize/avatar";
import { Avatar } from "@voqalize/avatar/react";
import { createClient as createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/ToastProvider";
import {
  StageSpotlight,
  type StageSpotlightState,
} from "@/components/stage/StageSpotlight";

const ROLE_SUGGESTIONS: Record<string, string[]> = {
  student: [
    "Where is my parcel?",
    "Schedule my delivery for tomorrow.",
    "Show my pending parcels.",
    "Switch to Kannada.",
  ],
  caretaker: [
    "Show unattended parcels.",
    "Which parcels need runner assignment?",
    "Help me register a parcel.",
  ],
  delivery_runner: [
    "Show my next delivery.",
    "Which deliveries are urgent?",
    "Show my pending deliveries.",
  ],
  super_admin: [
    "Show system health summary.",
    "Switch to Kannada.",
  ],
  guest: [
    "How does Not At Gate work?",
    "Take me to login.",
    "Switch to Kannada.",
  ],
};

type CallState = "idle" | "connecting" | "connected" | "error";
type Lang = "en-IN" | "kn-IN";

const ALLOWED_ROUTES = new Set([
  "/",
  "/login",
  "/dashboard",
  "/hub",
  "/dispatch",
  "/staff",
  "/pending",
  "/privacy",
  "/terms",
  "/cookies",
]);

interface Position {
  x: number;
  y: number;
}

const STORAGE_KEY = "nag_gatey_pos";
const CHARACTER = "priya";
const WIDGET_BTN_SIZE = 60;
const MARGIN = 16;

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

function clampPosition(pos: Position): Position {
  if (typeof window === "undefined") return pos;
  const maxX = Math.max(MARGIN, window.innerWidth - WIDGET_BTN_SIZE - MARGIN);
  const maxY = Math.max(MARGIN, window.innerHeight - WIDGET_BTN_SIZE - MARGIN);
  return {
    x: Math.min(Math.max(MARGIN, pos.x), maxX),
    y: Math.min(Math.max(MARGIN, pos.y), maxY),
  };
}

export function GateyVoiceWidget({
  initialLanguage = "en-IN",
}: {
  initialLanguage?: Lang;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [callState, setCallState] = useState<CallState>("idle");
  const [slowConnect, setSlowConnect] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerBlocked, setSpeakerBlocked] = useState(false);
  const [language, setLanguage] = useState<Lang>(initialLanguage);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [healthHint, setHealthHint] = useState<string | null>(null);
interface TranscriptMessage {
  id: string;
  role: "user" | "bot";
  text: string;
}

  const [priyaStill, setPriyaStill] = useState<string | null>(null);
  const [liveClient, setLiveClient] = useState<PipecatClient | null>(null);
  const [pos, setPos] = useState<Position | null>(null);
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [interimUserText, setInterimUserText] = useState("");
  const [userRole, setUserRole] = useState<string>("guest");
  const [spotlight, setSpotlight] = useState<StageSpotlightState | null>(null);

  const clientRef = useRef<PipecatClient | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioDetachRef = useRef<(() => void) | null>(null);
  const mediaStopRef = useRef<(() => void) | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  // Load Priya's official portrait directly from Voqalize CDN.
  useEffect(() => {
    let active = true;
    listCharacters()
      .then((roster) => {
        if (!active) return;
        const priya = roster.find(
          (c) => c.name.toLowerCase() === CHARACTER
        );
        if (priya?.still) {
          setPriyaStill(priya.still);
        }
      })
      .catch(() => {
        // Fallback icon remains visible if CDN is unreachable.
      });
    return () => {
      active = false;
    };
  }, []);

  // Initialize & persist draggable position anywhere on the viewport.
  useEffect(() => {
    const defaultPos = () =>
      clampPosition({
        x: window.innerWidth - WIDGET_BTN_SIZE - 20,
        y: window.innerHeight - WIDGET_BTN_SIZE - 24,
      });

    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<Position>;
        if (
          typeof parsed.x === "number" &&
          typeof parsed.y === "number"
        ) {
          setPos(clampPosition({ x: parsed.x, y: parsed.y }));
        } else {
          setPos(defaultPos());
        }
      } else {
        setPos(defaultPos());
      }
    } catch {
      setPos(defaultPos());
    }

    const onResize = () => {
      setPos((prev) => (prev ? clampPosition(prev) : defaultPos()));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Auto-scroll the transcript bar when new messages arrive.
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, interimUserText]);

  // Fetch current user role for role-specific "Try asking Gatey..." suggestions when opened.
  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/voqalize/snapshot", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((snap: { role?: string } | null) => {
        if (active && snap?.role) {
          setUserRole(snap.role);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open]);

  // Show non-intrusive status micro-copy if WebRTC negotiation exceeds 3 seconds.
  useEffect(() => {
    if (callState !== "connecting") {
      setSlowConnect(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSlowConnect(true);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [callState]);

  // Cleanup active call on unmount.
  useEffect(() => {
    const audioEl = audioRef.current;
    return () => {
      mediaStopRef.current?.();
      audioDetachRef.current?.();
      audioDetachRef.current = null;
      if (audioEl) {
        audioEl.srcObject = null;
      }
      const c = clientRef.current;
      if (c) {
        c.disconnectBot();
        void c.disconnect();
      }
    };
  }, []);

  function attachBotAudioTrack(track: MediaStreamTrack) {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    const currentStream = audioEl.srcObject;
    if (
      currentStream instanceof MediaStream &&
      currentStream.getAudioTracks().some((t) => t.id === track.id)
    ) {
      return;
    }

    audioEl.srcObject = new MediaStream([track]);
    audioEl.muted = false;
    void audioEl
      .play()
      .then(() => {
        setSpeakerBlocked(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "NotAllowedError") {
          setSpeakerBlocked(true);
        }
      });
  }

  function clearBotAudioTrack(trackId?: string) {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    if (trackId) {
      const currentStream = audioEl.srcObject;
      if (
        !(currentStream instanceof MediaStream) ||
        !currentStream.getAudioTracks().some((t) => t.id === trackId)
      ) {
        return;
      }
    }
    audioEl.srcObject = null;
    setSpeakerBlocked(false);
  }

  function unlockAudioPlayback() {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    audioEl.muted = false;
    void audioEl
      .play()
      .then(() => {
        setSpeakerBlocked(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "NotAllowedError") {
          setSpeakerBlocked(true);
        }
      });
  }

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (!pos) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
    };
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 5) {
      drag.moved = true;
    }
    if (drag.moved) {
      setPos(clampPosition({ x: drag.originX + dx, y: drag.originY + dy }));
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);

    if (drag.moved && pos) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pos));
      } catch {
        // Ignore storage errors
      }
      return;
    }
    setOpen((prev) => !prev);
  }

  async function refreshSnapshotAndNotify(client: PipecatClient | null) {
    try {
      const res = await fetch("/api/voqalize/snapshot", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) return;
      const snap = (await res.json()) as {
        summary?: string;
        counts?: Record<string, number>;
        parcels?: unknown[];
        hostels?: string[];
        role?: string;
        approved?: boolean;
      };
      if (client) {
        client.sendUIEvent("snapshot_updated", {
          summary: snap.summary ?? "",
          counts: snap.counts ?? {},
          parcels: Array.isArray(snap.parcels) ? snap.parcels : [],
          hostels: Array.isArray(snap.hostels) ? snap.hostels : [],
          role: snap.role ?? null,
          approved: typeof snap.approved === "boolean" ? snap.approved : null,
        });
      }
    } catch {
      // Ignore refresh failure cleanly.
    }
  }

  async function handleUiCommand(data: UICommandData) {
    const client = clientRef.current;
    const payload =
      data.payload && typeof data.payload === "object"
        ? (data.payload as Record<string, unknown>)
        : {};

    if (data.command === "navigate_to") {
      const route = typeof payload.route === "string" ? payload.route : "";
      const label = typeof payload.label === "string" ? payload.label : route;
      if (ALLOWED_ROUTES.has(route)) {
        router.push(route);
        toast({
          variant: "info",
          title: "Navigating",
          description: `Opening ${label}.`,
        });
        client?.sendUIEvent("action_result", {
          action: "navigate_to",
          ok: true,
          message: `Opened ${route}.`,
        });
      } else {
        client?.sendUIEvent("action_result", {
          action: "navigate_to",
          ok: false,
          message: `Route ${route} is not allowed.`,
        });
      }
      return;
    }

    if (data.command === "switch_language") {
      const nextLang: Lang = payload.language === "kn-IN" ? "kn-IN" : "en-IN";
      await saveLanguage(nextLang);
      client?.sendUIEvent("action_result", {
        action: "switch_language",
        ok: true,
        message: `Language updated to ${nextLang}.`,
      });
      return;
    }

    if (data.command === "refresh_live_data") {
      router.refresh();
      await refreshSnapshotAndNotify(client);
      return;
    }

    if (data.command === "stage_highlight") {
      const target = typeof payload.target === "string" ? payload.target : "";
      const label =
        typeof payload.label === "string" ? payload.label : "Look here";
      const route = typeof payload.route === "string" ? payload.route : "";
      if (route && ALLOWED_ROUTES.has(route)) {
        router.push(route);
      }
      if (target) {
        setSpotlight({ target, label });
      }
      client?.sendUIEvent("action_result", {
        action: "stage_highlight",
        ok: Boolean(target),
        message: target ? `Highlighted ${target}.` : "No target provided.",
      });
      return;
    }

    if (data.command === "prefill_intake") {
      router.push("/hub");
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent("nag:stage-prefill-intake", {
            detail: {
              roomLabel:
                typeof payload.room_label === "string"
                  ? payload.room_label
                  : undefined,
              hostelName:
                typeof payload.hostel_name === "string"
                  ? payload.hostel_name
                  : undefined,
              trackingNumber:
                typeof payload.tracking_number === "string"
                  ? payload.tracking_number
                  : undefined,
              carrier:
                typeof payload.carrier === "string"
                  ? payload.carrier
                  : undefined,
              recipientQuery:
                typeof payload.recipient_query === "string"
                  ? payload.recipient_query
                  : undefined,
            },
          })
        );
      }, 350);
      client?.sendUIEvent("action_result", {
        action: "prefill_intake",
        ok: true,
        message: "Pre-filled intake form for caretaker review.",
      });
      return;
    }

    if (data.command === "request_self_pickup") {
      const parcelId =
        typeof payload.parcel_id === "string" ? payload.parcel_id : "";
      const tracking =
        typeof payload.tracking_number === "string"
          ? payload.tracking_number
          : "parcel";
      if (!parcelId) {
        client?.sendUIEvent("action_result", {
          action: "request_self_pickup",
          ok: false,
          message: "Missing parcel ID.",
        });
        return;
      }
      try {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.rpc("request_self_pickup", {
          p_parcel_id: parcelId,
        });
        if (error) {
          toast({
            variant: "error",
            title: "Self-pickup failed",
            description: error.message,
          });
          client?.sendUIEvent("action_result", {
            action: "request_self_pickup",
            ok: false,
            message: error.message,
          });
          return;
        }
        toast({
          variant: "success",
          title: "Collect at Hub / Reception",
          description: `Show your 4-digit PIN at the desk to pick up ${tracking}.`,
        });
        client?.sendUIEvent("action_result", {
          action: "request_self_pickup",
          ok: true,
          message: `Self-pickup arranged for ${tracking}.`,
        });
        router.refresh();
        await refreshSnapshotAndNotify(client);
      } catch (err) {
        client?.sendUIEvent("action_result", {
          action: "request_self_pickup",
          ok: false,
          message: err instanceof Error ? err.message : "Self-pickup failed.",
        });
      }
      return;
    }

    if (data.command === "book_delivery_slot") {
      const parcelId =
        typeof payload.parcel_id === "string" ? payload.parcel_id : "";
      const date = typeof payload.date === "string" ? payload.date : "";
      const startTimeIst =
        typeof payload.start_time_ist === "string"
          ? payload.start_time_ist
          : "";
      const endTimeIst =
        typeof payload.end_time_ist === "string"
          ? payload.end_time_ist
          : undefined;
      const slotLabel =
        typeof payload.slot_label === "string" ? payload.slot_label : "slot";
      const tracking =
        typeof payload.tracking_number === "string"
          ? payload.tracking_number
          : "parcel";

      if (!parcelId || !date || !startTimeIst) {
        client?.sendUIEvent("action_result", {
          action: "book_delivery_slot",
          ok: false,
          message: "Missing parcel, date, or time details.",
        });
        return;
      }

      try {
        const res = await fetch("/api/scheduling/book", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            parcelId,
            date,
            startTimeIst,
            endTimeIst,
          }),
        });
        const result = (await res.json()) as {
          ok?: boolean;
          startsAt?: string;
          label?: string;
          error?: string;
        };
        if (!res.ok || !result.ok) {
          toast({
            variant: "error",
            title: "Slot booking failed",
            description: result.error ?? "Slot unavailable.",
          });
          client?.sendUIEvent("action_result", {
            action: "book_delivery_slot",
            ok: false,
            message: result.error ?? "Slot unavailable.",
          });
          return;
        }
        const confirmedLabel = result.label ?? slotLabel;
        if (result.startsAt) {
          void fetch("/api/parcels/consolidate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ parcelId, startsAt: result.startsAt }),
          });
        }
        toast({
          variant: "success",
          title: "Delivery slot confirmed",
          description: `${tracking} scheduled for ${date} • ${confirmedLabel}.`,
        });
        client?.sendUIEvent("action_result", {
          action: "book_delivery_slot",
          ok: true,
          message: `${tracking} booked for ${date} • ${confirmedLabel}.`,
        });
        router.refresh();
        await refreshSnapshotAndNotify(client);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Could not book slot.";
        client?.sendUIEvent("action_result", {
          action: "book_delivery_slot",
          ok: false,
          message,
        });
      }
      return;
    }

    if (data.command === "request_urgent_delivery") {
      const parcelId =
        typeof payload.parcel_id === "string" ? payload.parcel_id : "";
      const tracking =
        typeof payload.tracking_number === "string"
          ? payload.tracking_number
          : "parcel";

      if (!parcelId) {
        client?.sendUIEvent("action_result", {
          action: "request_urgent_delivery",
          ok: false,
          message: "Missing parcel ID.",
        });
        return;
      }

      try {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.rpc("request_deliver_now", {
          p_parcel_id: parcelId,
        });
        if (error) {
          toast({
            variant: "error",
            title: "Urgent request failed",
            description: error.message,
          });
          client?.sendUIEvent("action_result", {
            action: "request_urgent_delivery",
            ok: false,
            message: error.message,
          });
          return;
        }
        toast({
          variant: "success",
          title: "Urgent handoff requested",
          description: `${tracking} is marked Deliver Now.`,
        });
        client?.sendUIEvent("action_result", {
          action: "request_urgent_delivery",
          ok: true,
          message: `${tracking} is now marked urgent Deliver Now.`,
        });
        router.refresh();
        await refreshSnapshotAndNotify(client);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Could not request urgent handoff.";
        client?.sendUIEvent("action_result", {
          action: "request_urgent_delivery",
          ok: false,
          message,
        });
      }
    }
  }

  async function saveLanguage(nextLang: Lang) {
    setLanguage(nextLang);
    try {
      clientRef.current?.sendUIEvent("language_changed", { language: nextLang });
    } catch {
      // Ignore if call is not ready yet.
    }
    try {
      await fetch("/api/voqalize/language", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: nextLang }),
      });
    } catch {
      // Guests on landing page won't persist server-side; ignore cleanly.
    }
  }

  async function startCall() {
    setErrorMsg(null);
    setHealthHint(null);
    setSpeakerBlocked(false);
    setMessages([]);
    setInterimUserText("");
    setCallState("connecting");

    // Prime playback inside the user gesture so mobile/desktop browsers allow remote audio.
    if (audioRef.current) {
      audioRef.current.muted = false;
      void audioRef.current.play().catch(() => undefined);
    }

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
      audioDetachRef.current?.();
      audioDetachRef.current = audioRef.current
        ? mediaManager.bindOutputElement(audioRef.current)
        : null;

      mediaStopRef.current?.();
      mediaStopRef.current = mediaManager.onCallHealthChanged(
        ({ mic, speaker, connection }) => {
          if (speaker.state === "blocked") {
            setSpeakerBlocked(true);
          } else if (speaker.state === "playing" || speaker.state === "idle") {
            setSpeakerBlocked(false);
          }

          if (mic.state === "failed") {
            setHealthHint(
              "Microphone access is blocked. Allow mic access in your browser settings."
            );
          } else if (
            connection.state === "disconnected" &&
            connection.reason === "unreachable"
          ) {
            setHealthHint(
              "Voice connection was interrupted. Please check your internet connection."
            );
          } else {
            setHealthHint(null);
          }
        }
      );

      const transport = createVoqalizeTransport({ mediaManager });
      const client = new PipecatClient({
        transport,
        enableMic: true,
        callbacks: {
          onTrackStarted: (track, participant) => {
            if (track.kind === "audio" && !participant?.local) {
              attachBotAudioTrack(track);
            }
          },
          onTrackStopped: (track, participant) => {
            if (track.kind === "audio" && !participant?.local) {
              clearBotAudioTrack(track.id);
            }
          },
          onUICommand: (data) => {
            void handleUiCommand(data);
          },
          onUserTranscript: (data) => {
            const text = (data.text ?? "").trim();
            if (!text) return;
            if (data.final) {
              setInterimUserText("");
              setMessages((prev) => [
                ...prev,
                {
                  id: `u-${Date.now()}-${prev.length}`,
                  role: "user",
                  text,
                },
              ]);
            } else {
              setInterimUserText(text);
            }
          },
          onBotOutput: (data) => {
            const chunk = (data.text ?? "").trim();
            if (!chunk) return;
            setMessages((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.role === "bot") {
                const separator =
                  last.text.endsWith(" ") || chunk.startsWith(" ") ? "" : " ";
                return [
                  ...prev.slice(0, -1),
                  { ...last, text: `${last.text}${separator}${chunk}` },
                ];
              }
              return [
                ...prev,
                {
                  id: `b-${Date.now()}-${prev.length}`,
                  role: "bot",
                  text: chunk,
                },
              ];
            });
          },
        },
      });

      clientRef.current = client;
      setMicMuted(false);

      await client.connect(withRealHeaders(data));
      const existingBotAudio = client.tracks()?.bot?.audio;
      if (existingBotAudio) {
        attachBotAudioTrack(existingBotAudio);
      }
      setLiveClient(client);
      setCallState("connected");
    } catch (err) {
      mediaStopRef.current?.();
      mediaStopRef.current = null;
      audioDetachRef.current?.();
      audioDetachRef.current = null;
      clearBotAudioTrack();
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
    audioDetachRef.current?.();
    audioDetachRef.current = null;
    clearBotAudioTrack();
    const client = clientRef.current;
    clientRef.current = null;
    setLiveClient(null);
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

  if (!pos) return null;

  // Keep the expanded panel inside the viewport relative to the dragged button.
  const openLeft =
    typeof window !== "undefined" && pos.x > window.innerWidth / 2;
  const openAbove =
    typeof window !== "undefined" && pos.y > window.innerHeight / 2;

  return (
    <>
      <StageSpotlight spotlight={spotlight} onClear={() => setSpotlight(null)} />
      <div
        style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
        className="fixed z-50 touch-none select-none"
      >
      <audio ref={audioRef} autoPlay playsInline className="hidden" />
      {open && (
        <div
          role="dialog"
          aria-label="Gatey Voice Assistant"
          className={`absolute w-[310px] rounded-2xl border border-[#ebd9cb] bg-[#fdfbf3] p-4 text-[#3b2114] shadow-2xl ${
            openLeft ? "right-0" : "left-0"
          } ${openAbove ? "bottom-[72px]" : "top-[72px]"}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border border-[#d2bcae] bg-[#f7f2ea]">
                {priyaStill ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={priyaStill}
                    alt="Gatey (Priya)"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-[#7a3e22]">
                    <Sparkles className="h-4 w-4" />
                  </span>
                )}
              </div>
              <div>
                <p className="text-sm font-semibold text-[#3b2114]">
                  Gatey <span className="text-[11px] font-normal text-[#834b30]">· Priya</span>
                </p>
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

          {callState === "connected" && liveClient && (
            <div className="mt-3 h-40 w-full overflow-hidden rounded-xl border border-[#ebd9cb] bg-[#f7f2ea]">
              <Avatar
                client={liveClient}
                character={CHARACTER}
                className="h-full w-full"
              />
            </div>
          )}

          {(messages.length > 0 || interimUserText || callState === "connected") && (
            <div
              role="log"
              aria-live="polite"
              aria-label="Gatey live conversation transcript"
              className="mt-3 max-h-36 overflow-y-auto overscroll-contain rounded-xl border border-[#ebd9cb] bg-[#f7f2ea]/85 p-2.5 text-xs touch-auto select-text"
            >
              {messages.length === 0 && !interimUserText ? (
                <p className="text-center text-[11px] text-[#834b30]">
                  {language === "kn-IN"
                    ? "ನಿಮ್ಮ ಮಾತು ಮತ್ತು Gatey ಉತ್ತರಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ..."
                    : "What you say and Gatey's replies will appear here..."}
                </p>
              ) : (
                <div className="space-y-2">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${
                        msg.role === "user" ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div
                        className={`max-w-[88%] rounded-xl px-2.5 py-1.5 leading-relaxed ${
                          msg.role === "user"
                            ? "bg-[#7a3e22] text-[#fdfbf3]"
                            : "border border-[#ebd9cb] bg-[#fdfbf3] text-[#3b2114]"
                        }`}
                      >
                        <span className="mb-0.5 block text-[9px] font-semibold uppercase tracking-wider opacity-70">
                          {msg.role === "user" ? "You" : "Gatey"}
                        </span>
                        <span className="break-words">{msg.text}</span>
                      </div>
                    </div>
                  ))}
                  {interimUserText ? (
                    <div className="flex justify-end">
                      <div className="max-w-[88%] rounded-xl bg-[#7a3e22]/75 px-2.5 py-1.5 italic leading-relaxed text-[#fdfbf3]">
                        <span className="break-words">{interimUserText}</span>
                      </div>
                    </div>
                  ) : null}
                  <div ref={transcriptEndRef} />
                </div>
              )}
            </div>
          )}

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

          {callState === "connecting" && slowConnect && (
            <div
              role="status"
              aria-live="polite"
              className="mt-2.5 flex items-center gap-2 rounded-lg border border-[#7a3e22]/20 bg-[#f7f2ea] px-3 py-2 text-[11px] font-medium text-[#5c3a28]"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#7a3e22]"
              />
              <span>Establishing secure voice connection...</span>
            </div>
          )}

          {errorMsg && (
            <p className="mt-3 rounded-lg border border-[#b42318]/25 bg-[#b42318]/5 px-3 py-2 text-[11px] text-[#b42318]">
              {errorMsg}
            </p>
          )}

          {callState === "connected" && speakerBlocked && (
            <button
              type="button"
              onClick={unlockAudioPlayback}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#7a3e22]/30 bg-[#7a3e22]/10 px-3 py-2 text-[11px] font-medium text-[#7a3e22] transition hover:bg-[#7a3e22]/15"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Tap to hear Gatey
            </button>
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
                {callState === "connecting"
                  ? "Connecting..."
                  : "Start Voice Chat"}
              </button>
            )}
          </div>

          {/* Role-specific "Try asking Gatey..." suggestions */}
          <div className="mt-2.5">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#834b30]">
              Try asking Gatey...
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(ROLE_SUGGESTIONS[userRole] ?? ROLE_SUGGESTIONS.guest).map(
                (prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      if (callState === "connected" && clientRef.current) {
                        clientRef.current.sendText(prompt);
                        setMessages((prev) => [
                          ...prev,
                          {
                            id: `u-${Date.now()}-${prev.length}`,
                            role: "user",
                            text: prompt,
                          },
                        ]);
                      } else if (callState !== "connecting") {
                        void startCall();
                      }
                    }}
                    className="rounded-full border border-[#d2bcae] bg-[#f7f2ea] px-2.5 py-1 text-[10px] font-medium text-[#5c3a28] transition hover:border-[#7a3e22]/50 hover:bg-white"
                  >
                    {prompt}
                  </button>
                )
              )}
            </div>
          </div>

          <p className="mt-2.5 flex items-center justify-between text-[10px] leading-relaxed text-[#834b30]">
            <span>Never share OTPs or PINs by voice.</span>
            <span className="inline-flex items-center gap-0.5 text-[#6b4430]">
              <GripHorizontal className="h-3 w-3" /> Drag icon
            </span>
          </p>
        </div>
      )}

      <button
        type="button"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        title="Talk to Gatey (drag to move anywhere)"
        aria-expanded={open}
        aria-label="Talk to Gatey voice assistant — drag to move"
        className={`group relative flex h-[60px] w-[60px] cursor-grab items-center justify-center overflow-hidden rounded-full border-2 shadow-xl transition-transform active:cursor-grabbing active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22] focus-visible:ring-offset-2 ${
          callState === "connected"
            ? "border-[#16a34a] ring-4 ring-[#16a34a]/25"
            : "border-[#fdfbf3] bg-[#7a3e22]"
        }`}
      >
        {priyaStill ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={priyaStill}
            alt="Gatey (Priya)"
            draggable={false}
            className="h-full w-full object-cover"
          />
        ) : (
          <Mic className="h-5 w-5 text-[#fdfbf3]" />
        )}
        <span
          aria-hidden="true"
          className={`absolute bottom-1 right-1 h-3 w-3 rounded-full border-2 border-[#fdfbf3] ${
            callState === "connected" ? "bg-[#16a34a]" : "bg-[#7a3e22]"
          }`}
        />
      </button>
      </div>
    </>
  );
}
