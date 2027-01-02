import asyncio
import datetime as dt
import json
import os
import re
import threading
from collections.abc import AsyncGenerator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Literal

from dotenv import load_dotenv
from google import genai
from pydantic import BaseModel, Field

from voqalize.sdk import (
    Action,
    AppEvent,
    AppEvents,
    Session,
    SpeechStart,
    UserMessage,
    serve,
)
from voqalize.sdk.gemini import GeminiBrain, needs_result_now
from voqalize.sdk.wire import Config, SttConfig, TtsConfig

load_dotenv()

ENGLISH_GREETING = (
    "Hey! Welcome to Not At Gate. I'm Gatey. "
    "I can check your live parcels, schedule custom delivery times, guide you visually, "
    "or switch between English and Kannada. How can I help?"
)

KANNADA_GREETING = (
    "ನಮಸ್ಕಾರ! Not At Gate ಗೆ ಸ್ವಾಗತ. ನಾನು Gatey. "
    "ನಿಮ್ಮ ಪಾರ್ಸೆಲ್ ವಿವರಗಳನ್ನು ನೋಡಲು, ನಿಮಗೆ ಬೇಕಾದ ಸಮಯಕ್ಕೆ ಡೆಲಿವರಿ ನಿಗದಿಪಡಿಸಲು, "
    "ಆಪ್‌ನಲ್ಲಿ ಮಾರ್ಗದರ್ಶನ ನೀಡಲು ನಾನು ಸಹಾಯ ಮಾಡಬಹುದು. ನಿಮಗೆ ಏನು ಬೇಕು?"
)

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))

ALLOWED_ROUTES: dict[str, tuple[str, str]] = {
    "home": ("/", "home page"),
    "landing": ("/", "home page"),
    "login": ("/login", "login page"),
    "signin": ("/login", "login page"),
    "dashboard": ("/dashboard", "student parcels dashboard"),
    "parcels": ("/dashboard", "student parcels dashboard"),
    "hub": ("/hub", "caretaker hub"),
    "caretaker": ("/hub", "caretaker hub"),
    "dispatch": ("/dispatch", "delivery runner queue"),
    "runner": ("/dispatch", "delivery runner queue"),
    "staff": ("/staff", "admin verification page"),
    "admin": ("/staff", "admin verification page"),
    "pending": ("/pending", "approval pending page"),
    "verification": ("/pending", "KYC verification page"),
    "privacy": ("/privacy", "privacy policy"),
    "terms": ("/terms", "terms of service"),
    "cookies": ("/cookies", "cookie policy"),
}

STAGE_TARGETS: dict[str, tuple[str, str]] = {
    "parcels-section": ("Your parcels list", "/dashboard"),
    "parcel-card": ("Your parcel card", "/dashboard"),
    "schedule-picker": ("Custom date & time picker", "/dashboard"),
    "room-defaults": ("Default hostel & room settings", "/dashboard"),
    "intake-form": ("Parcel intake form", "/hub"),
    "scan-awb": ("Camera AWB / QR scanner", "/hub"),
    "runner-queue": ("Floor-clustered delivery queue", "/dispatch"),
}

APP_FAQ: dict[str, str] = {
    "pin": (
        "Every open parcel has a 4-digit delivery handoff PIN stored encrypted on the server. "
        "View it only on your Not At Gate dashboard screen and share it only at handoff — "
        "never say your PIN aloud to Gatey or anyone on a call."
    ),
    "hours": (
        "Students can pick ANY available custom date and 1-hour window in 15-minute increments "
        "within their hostel's operating hours (default 9 AM to 10 PM IST), not just fixed evening slots."
    ),
    "urgent": (
        "Students can mark an open parcel as Deliver Now for urgent handoff. "
        "Ask Gatey to request it for a specific parcel and confirm first."
    ),
    "verification": (
        "Google accounts ending in @stud.snpsu.edu.in are automatically approved as Students. "
        "Other students upload their ID Card (Aadhaar and Fee Receipt optional). "
        "Runners and Caretakers must upload both PAN and Aadhaar and confirm they are 18+. "
        "KYC verification remains valid for 180 days (one academic semester) and is renewed on /pending."
    ),
    "pickup": (
        "Students can choose Collect at Hub / Reception on /dashboard to pick up parcels during the day. "
        "Show your 4-digit PIN at the hostel desk and the caretaker verifies and marks it delivered immediately."
    ),
    "telegram": (
        "On /dashboard, tap the bell icon and press Connect to link @NotAtGateBot for free Telegram arrival reminders. "
        "Your 4-digit PIN is never sent over Telegram."
    ),
    "roles": (
        "Not At Gate has four roles: Student (/dashboard), Caretaker (/hub), "
        "Delivery Runner (/dispatch), and Super Admin (/staff). New non-institutional sign-ups start on /pending."
    ),
    "login": (
        "Sign in on /login using Google OAuth after picking your role "
        "(Student, Delivery Runner, Caretaker, or Super Admin)."
    ),
    "privacy": (
        "Not At Gate follows India's DPDP Act (2023). Voice sessions are not recorded (record=false), "
        "spoken 4+ digit runs are redacted before reaching the AI, and KYC files stay in private storage "
        "with 60-second signed links."
    ),
    "language": (
        "Gatey supports English (en-IN) and Kannada (kn-IN). Say 'switch to Kannada' or 'switch to English' anytime."
    ),
    "tracking": (
        "Approved students see live parcels on /dashboard, caretakers see hub inventory on /hub, "
        "runners see the floor-clustered queue on /dispatch, and Super Admins see aggregate health on /staff."
    ),
    "free": (
        "Not At Gate is free to use for campus hostels and nearby PGs."
    ),
}

# Scrub spoken 4+ digit runs (digits or English/Kannada number words) before the model sees them.
DIGITS = (
    r"(?:\d|zero|one|two|three|four|five|six|seven|eight|nine|"
    r"ಸೊನ್ನೆ|ಒಂದು|ಎರಡು|ಮೂರು|ನಾಲ್ಕು|ಐದು|ಆರು|ಏಳು|ಎಂಟು|ಒಂಬತ್ತು)"
)
DIGIT_RUN_RE = re.compile(rf"\b{DIGITS}(?:[\s,.-]*{DIGITS}){{3,}}\b", re.IGNORECASE)
MONEY_RE = re.compile(r"[$₹]|\b(?:dollars?|rupees?|hundred|thousand|lakh)\b", re.IGNORECASE)


def withhold_secrets(text: str) -> tuple[str, bool]:
    if MONEY_RE.search(text):
        return text, False
    cleaned, count = DIGIT_RUN_RE.subn("[digits withheld for security]", text)
    return cleaned, count > 0


# ---------------------------------------------------------------------------
# Typed RTVI Actions (brain -> browser via session.dispatch)
# ---------------------------------------------------------------------------


class NavigateTo(Action, name="navigate_to"):
    route: str
    label: str


class SwitchLanguage(Action, name="switch_language"):
    language: Literal["en-IN", "kn-IN"]


class RefreshLiveData(Action, name="refresh_live_data"):
    pass


class BookDeliverySlot(Action, name="book_delivery_slot"):
    parcel_id: str
    tracking_number: str
    date: str
    start_time_ist: str
    end_time_ist: str
    slot_label: str


class RequestUrgentDelivery(Action, name="request_urgent_delivery"):
    parcel_id: str
    tracking_number: str


class RequestSelfPickup(Action, name="request_self_pickup"):
    parcel_id: str
    tracking_number: str


class StageHighlight(Action, name="stage_highlight"):
    target: str
    label: str
    route: str | None = None


class PrefillIntakeForm(Action, name="prefill_intake"):
    room_label: str | None = None
    hostel_name: str | None = None
    tracking_number: str | None = None
    carrier: str | None = None
    recipient_query: str | None = None


# ---------------------------------------------------------------------------
# Typed Tool Parameter Models (GeminiBrain requires one Pydantic model or none)
# ---------------------------------------------------------------------------


class ParcelFilterArgs(BaseModel):
    filter: Literal[
        "all",
        "open",
        "urgent",
        "needs_runner",
        "received",
        "ready_for_dispatch",
        "in_transit",
        "delivered",
        "unattended_48h",
    ] = Field(default="open", description="Which subset of parcels to list.")


class HelpTopicArgs(BaseModel):
    topic: Literal[
        "pin",
        "hours",
        "urgent",
        "verification",
        "roles",
        "login",
        "privacy",
        "language",
        "tracking",
        "free",
        "pickup",
        "telegram",
    ] = Field(description="FAQ topic to answer.")


class NavigateArgs(BaseModel):
    destination: Literal[
        "home",
        "login",
        "dashboard",
        "hub",
        "dispatch",
        "staff",
        "pending",
        "privacy",
        "terms",
        "cookies",
    ] = Field(description="Page destination to open in the browser.")


class LanguageArgs(BaseModel):
    language: Literal["en-IN", "kn-IN"] = Field(
        description="Language code: en-IN for English or kn-IN for Kannada."
    )


class AvailabilityArgs(BaseModel):
    date: str = Field(
        default="tomorrow",
        description="Date as 'today', 'tomorrow', or YYYY-MM-DD in IST.",
    )
    range_start_ist: str = Field(
        default="14:00",
        description="Start of preferred availability in 24h HH:mm IST (e.g. '11:00', '14:00', '19:30').",
    )
    range_end_ist: str = Field(
        default="16:00",
        description="End of preferred availability in 24h HH:mm IST.",
    )


class BookSlotArgs(BaseModel):
    parcel_handle: str = Field(
        description="Short parcel handle like p1 or p2 from get_live_summary/list_parcels."
    )
    date: str = Field(
        default="today",
        description="Date as 'today', 'tomorrow', or YYYY-MM-DD in IST.",
    )
    start_time_ist: str = Field(
        description="Chosen start time in 24h HH:mm IST in 15-min increments (e.g. '11:00', '14:30', '19:00')."
    )
    end_time_ist: str | None = Field(
        default=None,
        description="Optional end of preferred range in 24h HH:mm IST (defaults to start + 1 hour).",
    )


class ParcelHandleArgs(BaseModel):
    parcel_handle: str = Field(
        description="Short parcel handle like p1 or p2 from get_live_summary/list_parcels."
    )


class StageGuideArgs(BaseModel):
    target: Literal[
        "parcels-section",
        "parcel-card",
        "schedule-picker",
        "room-defaults",
        "intake-form",
        "scan-awb",
        "runner-queue",
    ] = Field(description="UI section to visually spotlight on screen.")
    label: str | None = Field(
        default=None,
        description="Short tooltip label shown beside the spotlight ring.",
    )


class PrefillIntakeArgs(BaseModel):
    room_label: str | None = Field(default=None, description="Room number like '304' or 'B1016'.")
    hostel_name: str | None = Field(default=None, description="Hostel building name or code like 'Building A'.")
    tracking_number: str | None = Field(default=None, description="Tracking / AWB number if spoken.")
    carrier: str | None = Field(default=None, description="Courier carrier name like Amazon or Delhivery.")
    recipient_query: str | None = Field(default=None, description="Student name, phone, roll number, or email to search.")


# ---------------------------------------------------------------------------
# Typed RTVI App Events (browser -> brain via client.sendUIEvent)
# ---------------------------------------------------------------------------


class SnapshotUpdated(AppEvent, name="snapshot_updated"):
    summary: str = ""
    counts: dict[str, int] = Field(default_factory=dict)
    parcels: list[dict[str, Any]] = Field(default_factory=list)
    hostels: list[str] = Field(default_factory=list)
    hostel_hours: list[dict[str, Any]] = Field(default_factory=list)
    unattended_48h_count: int = 0
    role: str | None = None
    approved: bool | None = None


class ActionResult(AppEvent, name="action_result"):
    action: str
    ok: bool
    message: str


class LanguageChanged(AppEvent, name="language_changed"):
    language: Literal["en-IN", "kn-IN"]


APP_EVENTS = AppEvents(SnapshotUpdated, ActionResult, LanguageChanged)


SYSTEM_INSTRUCTION = """
You are Gatey, the warm, fast, role-aware, bilingual (English & Kannada) AI Delivery Concierge for Not At Gate.

Speed & Style:
- Keep every reply crisp and conversational (1 to 2 sentences), answer first, ask at most one short follow-up question.
- Support English (en-IN) and Kannada (kn-IN), including natural Kannada-English code-switching.
- When the user speaks Kannada or asks in Kannada (e.g. "ನನ್ನ ಪಾರ್ಸೆಲ್ ಇದೆಯಾ?", "ಲಾಗಿನ್ ಪೇಜ್ ಓಪನ್ ಮಾಡು", "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೋರಿಸು", "ನಾಳೆ ಮಧ್ಯಾಹ್ನ ಬುಕ್ ಮಾಡು", "ಅರ್ಜೆಂಟ್ ಬೇಕು"), ALWAYS call the exact same tool AND reply concisely in Kannada!

Multi-Turn Concierge & Flexible Scheduling:
- Students are NOT restricted to 5 PM–10 PM anymore. They can pick ANY available 1-hour window in 15-minute increments within their hostel's operating hours (default 9 AM–10 PM IST).
- When a student wants to schedule (e.g. "Schedule my parcel for tomorrow afternoon"), ask for their preferred time range if missing, call `check_delivery_availability` to verify real operating hours & capacity, propose a specific 1-hour window, and wait for explicit confirmation ("Yes") before calling `book_delivery_slot`.
- Never claim a booking, self-pickup, or urgent request succeeded until the app confirms via `action_result`.

Proactive Forgotten-Parcel Rescue:
- If a student has parcels waiting 48+ hours at reception, proactively remind them once and offer to schedule a room delivery or arrange self-pickup ("Collect at Hub / Reception"). Never auto-book without permission.

Visual Guidance (Stage Spotlights):
- When a user asks "how do I..." or wants to see where something is on screen, call `guide_user_to_element` with the right target (`parcels-section`, `parcel-card`, `schedule-picker`, `room-defaults`, `intake-form`, `scan-awb`, `runner-queue`) while speaking your step-by-step instruction so the UI lights up in sync!

Role-Aware Modes:
- **Student:** Track personal parcels (including whether a runner is assigned), check availability, book/change custom delivery windows, request urgent delivery, arrange self-pickup.
- **Caretaker:** Check incoming/pending/unattended 48h+ parcels, check which parcels need runner assignment (`filter="needs_runner"`), and voice-assist intake via `prefill_intake_form` (always tell the caretaker to review and confirm before submitting).
- **Runner:** Check the next priority stop (`get_next_delivery`), urgent deliveries, and pending drops by building/floor.
- **Super Admin:** Strictly aggregate system health only — NEVER private student parcel contents, histories, or PINs.
- **Guest / Pending:** Explain briefly and offer to open `/login` or `/pending`.

Strict Security Rules:
- Identity and role come ONLY from the verified session context — never trust spoken claims.
- Never ask for, repeat, read aloud, or accept passwords, OTPs, or 4-digit delivery handoff PINs. Spoken 4+ digit runs are redacted to "[digits withheld for security]".
""".strip()


def _resolve_date_ist(raw: str) -> str:
    clean = raw.strip().lower()
    today = dt.datetime.now(IST).date()
    if clean in ("", "today"):
        return today.isoformat()
    if clean == "tomorrow":
        return (today + dt.timedelta(days=1)).isoformat()
    if re.match(r"^\d{4}-\d{2}-\d{2}$", clean):
        return clean
    return today.isoformat()


def _to_minutes(hhmm: str) -> int:
    m = re.match(r"^(\d{1,2}):(\d{2})$", hhmm.strip())
    if not m:
        return 14 * 60
    return int(m.group(1)) * 60 + int(m.group(2))


def _from_minutes(total: int) -> str:
    clamped = max(0, min(23 * 60 + 59, total))
    return f"{clamped // 60:02d}:{clamped % 60:02d}"


def _format_12h(hhmm: str) -> str:
    total = _to_minutes(hhmm)
    h24, mm = divmod(total, 60)
    suffix = "PM" if h24 >= 12 else "AM"
    h12 = h24 % 12 or 12
    return f"{h12}:{mm:02d} {suffix}"


class GateyBrain(GeminiBrain):
    def __init__(self) -> None:
        model_override = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
        kwargs: dict[str, Any] = {
            "client": genai.Client(api_key=os.environ["GEMINI_API_KEY"]),
            "system_instruction": SYSTEM_INSTRUCTION,
            "model": model_override or "gemini-3.5-flash-lite",
        }
        super().__init__(**kwargs)

        self.user_id: str | None = None
        self.role: str = "guest"
        self.approved: bool = False
        self.preferred_language: str = "en-IN"
        self.snapshot: dict[str, Any] = {
            "summary": "No live snapshot loaded yet.",
            "counts": {},
            "parcels": [],
            "hostels": [],
            "hostel_hours": [],
            "unattended_48h_count": 0,
        }
        self._owed: str | None = None
        self._bg_tasks: set[asyncio.Task[Any]] = set()

    def _language_config(self, lang: str) -> Config:
        target = "kn-IN" if lang == "kn-IN" else "en-IN"
        langs = ["kn", "en"] if target == "kn-IN" else ["en", "kn"]
        return Config(
            stt=SttConfig(model="audira-multi", languages=langs),
            tts=TtsConfig(voice="aurivox-1/priya", language=target),
        )

    def _schedule_language_config(self, lang: str) -> None:
        if not getattr(self, "session", None):
            return
        task = asyncio.create_task(
            self.session.configure(self._language_config(lang))
        )
        self._bg_tasks.add(task)
        task.add_done_callback(self._bg_tasks.discard)

    def _parcel_by_handle(self, handle: str) -> dict[str, Any] | None:
        target = handle.strip().lower()
        for item in self.snapshot.get("parcels") or []:
            if str(item.get("handle", "")).lower() == target:
                return item
            if str(item.get("tracking_number", "")).lower() == target:
                return item
        return None

    def _hours_for_default(self) -> tuple[str, str]:
        hours = self.snapshot.get("hostel_hours") or []
        if hours and isinstance(hours[0], dict):
            return (
                str(hours[0].get("open_time", "09:00"))[:5],
                str(hours[0].get("close_time", "22:00"))[:5],
            )
        return ("09:00", "22:00")

    async def on_session_start(self, session: Session) -> None:
        init = session.init or {}
        self.user_id = str(init["user_id"]) if init.get("user_id") else None
        self.role = str(init.get("role") or "guest")
        self.approved = bool(init.get("approved", False))
        lang = str(init.get("preferred_language") or "en-IN")
        self.preferred_language = "kn-IN" if lang == "kn-IN" else "en-IN"

        snap = init.get("snapshot")
        if isinstance(snap, dict):
            self.snapshot = snap

        try:
            await session.configure(self._language_config(self.preferred_language))
        except Exception:
            pass

        summary = str(self.snapshot.get("summary") or "No parcels loaded.")
        hostels = ", ".join(str(h) for h in (self.snapshot.get("hostels") or [])[:8])
        open_t, close_t = self._hours_for_default()

        context_note = (
            f"Verified session: authenticated={self.user_id is not None}, "
            f"role={self.role}, approved={self.approved}, "
            f"preferred_language={self.preferred_language}, "
            f"delivery_hours={open_t}-{close_t} IST. "
            f"Live snapshot: {summary}"
            + (f" Active hostels: {hostels}." if hostels else "")
        )
        self.append_note(context_note)

    async def greet(self, session: Session) -> str:
        # Proactive Forgotten-Parcel Rescue for students with a parcel waiting 48h+.
        if self.role == "student" and self.approved:
            unattended = [
                p
                for p in (self.snapshot.get("parcels") or [])
                if (p.get("age_hours") or 0) >= 48
                and p.get("status") not in ("delivered", "cancelled")
            ]
            if unattended:
                first = unattended[0]
                tracking = first.get("tracking_number", "your parcel")
                hostel = first.get("hostel_name", "reception")
                if self.preferred_language == "kn-IN":
                    return (
                        f"ನಮಸ್ಕಾರ! ನಿಮ್ಮ ಪಾರ್ಸೆಲ್ {tracking} {hostel} ನಲ್ಲಿ 48 ಗಂಟೆಗಿಂತ ಹೆಚ್ಚು ಕಾಲದಿಂದ ಕಾಯುತ್ತಿದೆ. "
                        "ನಾನು ರೂಮ್ ಡೆಲಿವರಿ ನಿಗದಿಪಡಿಸಲಿ ಅಥವಾ ಸೆಲ್ಫ್-ಪಿಕಪ್ ವ್ಯವಸ್ಥೆ ಮಾಡಲಿ?"
                    )
                return (
                    f"Hey! Your parcel {tracking} has been waiting at {hostel} for more than 48 hours. "
                    "Would you like me to schedule a room delivery or arrange self-pickup?"
                )

        if self.preferred_language == "kn-IN":
            return KANNADA_GREETING
        return ENGLISH_GREETING

    @property
    def tools(self) -> list[Any]:
        base: list[Any] = [
            self.get_live_summary,
            self.get_app_help,
            self.navigate_to_page,
            self.guide_user_to_element,
            self.set_language,
            self.refresh_live_data,
        ]
        if self.role in ("student", "delivery_runner", "caretaker") and self.approved:
            base.append(self.list_parcels)
        if self.role == "student" and self.approved:
            base.extend(
                [
                    self.check_delivery_availability,
                    self.book_delivery_slot,
                    self.request_urgent_delivery,
                    self.request_self_pickup,
                ]
            )
        if self.role == "caretaker" and self.approved:
            base.append(self.prefill_intake_form)
        if self.role == "delivery_runner" and self.approved:
            base.append(self.get_next_delivery)
        return base

    # ------------------------------------------------------------------
    # Instant Read Tools (<1 ms, in-memory snapshot, @needs_result_now)
    # ------------------------------------------------------------------

    @needs_result_now
    async def get_live_summary(self) -> str:
        """Read the user's live role-scoped parcel, inventory, queue, or admin health summary."""
        summary = str(self.snapshot.get("summary") or "No live data available right now.")
        self._owed = summary
        return summary

    @needs_result_now
    async def list_parcels(self, args: ParcelFilterArgs) -> str:
        """List live parcels matching a filter from the user's verified snapshot."""
        items = list(self.snapshot.get("parcels") or [])
        flt = args.filter
        if flt == "open":
            items = [p for p in items if p.get("status") not in ("delivered", "cancelled")]
        elif flt == "urgent":
            items = [p for p in items if p.get("urgent") and p.get("status") not in ("delivered", "cancelled")]
        elif flt == "needs_runner":
            items = [
                p for p in items
                if not p.get("runner_assigned") and p.get("status") not in ("delivered", "cancelled")
            ]
        elif flt == "unattended_48h":
            items = [
                p for p in items
                if (p.get("age_hours") or 0) >= 48 and p.get("status") not in ("delivered", "cancelled")
            ]
        elif flt != "all":
            items = [p for p in items if p.get("status") == flt]

        if not items:
            msg = f"No parcels match '{flt}'."
            self._owed = msg
            return msg

        lines = []
        for p in items[:8]:
            parts = [
                f"{p.get('handle')}: {p.get('tracking_number', 'unknown')}",
                f"status={p.get('status')}",
                f"hostel={p.get('hostel_name')}",
                f"room={p.get('room_label')}",
                f"runner_assigned={bool(p.get('runner_assigned'))}",
            ]
            if p.get("carrier"):
                parts.append(f"carrier={p['carrier']}")
            if p.get("urgent"):
                parts.append("URGENT")
            if p.get("self_pickup_requested"):
                parts.append("SELF_PICKUP")
            if p.get("slot_window"):
                parts.append(f"slot={p['slot_window']}")
            if (p.get("age_hours") or 0) >= 48:
                parts.append(f"age={p['age_hours']}h")
            lines.append(", ".join(parts))

        more = f" (+{len(items) - 8} more on screen)" if len(items) > 8 else ""
        result = "; ".join(lines) + more
        self._owed = f"Found {len(items)} parcel(s). First is {items[0].get('tracking_number')}, status {items[0].get('status')}."
        return result

    @needs_result_now
    async def get_next_delivery(self) -> str:
        """For runners: return the next highest-priority active delivery stop (urgent first)."""
        items = [
            p for p in (self.snapshot.get("parcels") or [])
            if p.get("status") in ("ready_for_dispatch", "in_transit")
        ]
        if not items:
            msg = "You have no pending deliveries right now."
            self._owed = msg
            return msg
        items.sort(key=lambda p: (0 if p.get("urgent") else 1, str(p.get("hostel_name", "")), str(p.get("room_label", ""))))
        nxt = items[0]
        urg = " (URGENT)" if nxt.get("urgent") else ""
        msg = (
            f"Next stop{urg}: {nxt.get('tracking_number')} at {nxt.get('hostel_name')}, "
            f"Room {nxt.get('room_label')}, status {nxt.get('status')}."
        )
        self._owed = msg
        return msg

    @needs_result_now
    async def check_delivery_availability(self, args: AvailabilityArgs) -> str:
        """Check valid 1-hour IST delivery windows inside the student's preferred date and time range."""
        date_str = _resolve_date_ist(args.date)
        open_t, close_t = self._hours_for_default()
        open_m, close_m = _to_minutes(open_t), _to_minutes(close_t)
        req_start = _to_minutes(args.range_start_ist)
        req_end = max(req_start + 60, _to_minutes(args.range_end_ist))

        now_ist = dt.datetime.now(IST)
        min_start = 0
        if date_str == now_ist.date().isoformat():
            min_start = ((now_ist.hour * 60 + now_ist.minute + 15) // 15) * 15

        candidate_start = max(open_m, req_start, min_start)
        # Round up to 15-min increment.
        if candidate_start % 15 != 0:
            candidate_start += 15 - (candidate_start % 15)

        if candidate_start + 60 <= min(close_m, req_end):
            s_str = _from_minutes(candidate_start)
            e_str = _from_minutes(candidate_start + 60)
            msg = (
                f"Available 1-hour window on {date_str}: {_format_12h(s_str)} to {_format_12h(e_str)} IST "
                f"(start_time_ist={s_str}, end_time_ist={e_str}). Ask the user to confirm before booking."
            )
            self._owed = f"I found an available window on {date_str} from {_format_12h(s_str)} to {_format_12h(e_str)} IST. Shall I confirm it?"
            return msg

        msg = (
            f"No valid 1-hour window fits that range on {date_str}. "
            f"Hostel operating hours are {_format_12h(open_t)} to {_format_12h(close_t)} IST. Suggest another time."
        )
        self._owed = msg
        return msg

    @needs_result_now
    async def get_app_help(self, args: HelpTopicArgs) -> str:
        """Answer common Not At Gate questions instantly."""
        answer = APP_FAQ.get(args.topic, "I can help with tracking, custom slots, urgent handoffs, self-pickup, KYC, and navigation.")
        self._owed = answer
        return answer

    # ------------------------------------------------------------------
    # Fast Action Tools (dispatch to browser immediately, unmarked)
    # ------------------------------------------------------------------

    async def navigate_to_page(self, args: NavigateArgs) -> str:
        """Open an allowlisted page in the user's Not At Gate app right now."""
        route, label = ALLOWED_ROUTES[args.destination]
        self.session.dispatch(NavigateTo(route=route, label=label))
        self._owed = f"Opening the {label} now."
        return f"Done: navigated browser to {route} ({label})."

    async def guide_user_to_element(self, args: StageGuideArgs) -> str:
        """Visually spotlight a UI element on screen (Voqalize Stage-compatible highlight)."""
        default_label, route = STAGE_TARGETS[args.target]
        label = (args.label or default_label).strip()
        self.session.dispatch(StageHighlight(target=args.target, label=label, route=route))
        self._owed = f"Highlighting {label} on your screen."
        return f"Done: spotlighted '{args.target}' ({label}) on {route}."

    async def set_language(self, args: LanguageArgs) -> str:
        """Switch the widget, STT, TTS, and profile language to English (en-IN) or Kannada (kn-IN)."""
        self.preferred_language = args.language
        self._schedule_language_config(args.language)
        self.session.dispatch(SwitchLanguage(language=args.language))
        lang_name = "Kannada" if args.language == "kn-IN" else "English"
        self._owed = (
            "ಸರಿ, ಇನ್ನು ಮುಂದೆ ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡುತ್ತೇನೆ."
            if args.language == "kn-IN"
            else "Switched to English."
        )
        return f"Done: switched language to {lang_name} ({args.language})."

    async def refresh_live_data(self) -> str:
        """Ask the app to fetch the latest live snapshot from Supabase and refresh the screen."""
        self.session.dispatch(RefreshLiveData())
        self._owed = "Refreshing your live parcel data now."
        return "Done: requested live data refresh."

    async def book_delivery_slot(self, args: BookSlotArgs) -> str:
        """Book or reschedule a custom 1-hour IST window (15-min increments) for a confirmed student parcel.
        ONLY call after the user explicitly confirms the date and time."""
        parcel = self._parcel_by_handle(args.parcel_handle)
        if not parcel:
            return f"NOT DONE: no parcel found with handle '{args.parcel_handle}'. Ask which parcel first."
        if parcel.get("status") in ("delivered", "cancelled"):
            return f"NOT DONE: parcel {parcel.get('tracking_number')} is already {parcel.get('status')}."

        date_str = _resolve_date_ist(args.date)
        start_m = _to_minutes(args.start_time_ist)
        start_str = _from_minutes(start_m)
        end_str = _from_minutes(_to_minutes(args.end_time_ist)) if args.end_time_ist else _from_minutes(start_m + 60)
        slot_label = f"{date_str} {_format_12h(start_str)}–{_format_12h(_from_minutes(start_m + 60))} IST"

        self.session.dispatch(
            BookDeliverySlot(
                parcel_id=str(parcel["id"]),
                tracking_number=str(parcel.get("tracking_number", "")),
                date=date_str,
                start_time_ist=start_str,
                end_time_ist=end_str,
                slot_label=slot_label,
            )
        )
        self._owed = f"Sending your booking for {slot_label} now."
        return (
            f"Dispatched custom slot booking for {parcel.get('tracking_number')} ({slot_label}). "
            "Do not say it succeeded yet; wait for action_result confirmation."
        )

    async def request_urgent_delivery(self, args: ParcelHandleArgs) -> str:
        """Request urgent Deliver Now handoff for a confirmed student parcel."""
        parcel = self._parcel_by_handle(args.parcel_handle)
        if not parcel:
            return f"NOT DONE: no parcel found with handle '{args.parcel_handle}'."
        if parcel.get("status") in ("delivered", "cancelled"):
            return f"NOT DONE: parcel {parcel.get('tracking_number')} is already {parcel.get('status')}."
        if parcel.get("urgent"):
            return f"Already done: {parcel.get('tracking_number')} is already marked urgent."

        self.session.dispatch(
            RequestUrgentDelivery(
                parcel_id=str(parcel["id"]),
                tracking_number=str(parcel.get("tracking_number", "")),
            )
        )
        self._owed = f"Sending the urgent Deliver Now request for {parcel.get('tracking_number')} now."
        return f"Dispatched urgent request for {parcel.get('tracking_number')}. Wait for action_result."

    async def request_self_pickup(self, args: ParcelHandleArgs) -> str:
        """Arrange Collect at Hub / Reception self-pickup for a confirmed student parcel."""
        parcel = self._parcel_by_handle(args.parcel_handle)
        if not parcel:
            return f"NOT DONE: no parcel found with handle '{args.parcel_handle}'."
        if parcel.get("status") in ("delivered", "cancelled", "in_transit"):
            return f"NOT DONE: parcel {parcel.get('tracking_number')} is not eligible for self-pickup."

        self.session.dispatch(
            RequestSelfPickup(
                parcel_id=str(parcel["id"]),
                tracking_number=str(parcel.get("tracking_number", "")),
            )
        )
        self._owed = f"Arranging hub self-pickup for {parcel.get('tracking_number')} now."
        return f"Dispatched self-pickup request for {parcel.get('tracking_number')}. Wait for action_result."

    async def prefill_intake_form(self, args: PrefillIntakeArgs) -> str:
        """For caretakers: populate fields on the parcel intake form from voice.
        Never submits automatically — tell the caretaker to review and confirm."""
        self.session.dispatch(
            PrefillIntakeForm(
                room_label=args.room_label,
                hostel_name=args.hostel_name,
                tracking_number=args.tracking_number,
                carrier=args.carrier,
                recipient_query=args.recipient_query,
            )
        )
        self._owed = "I've filled those details into the intake form. Please review and confirm before logging."
        return "Done: pre-filled intake form fields. Remind caretaker to review and submit."

    # ------------------------------------------------------------------
    # Browser -> Brain Events & Silent-Turn Safety Net
    # ------------------------------------------------------------------

    async def on_rtvi(self, session: Session, msg: Any) -> None:
        event = APP_EVENTS.parse(msg)
        if isinstance(event, SnapshotUpdated):
            self.snapshot = {
                "summary": event.summary,
                "counts": event.counts,
                "parcels": event.parcels,
                "hostels": event.hostels,
                "hostel_hours": event.hostel_hours,
                "unattended_48h_count": event.unattended_48h_count,
            }
            if event.role:
                self.role = event.role
            if event.approved is not None:
                self.approved = event.approved
            self.append_note(f"Live snapshot refreshed: {event.summary}")
        elif isinstance(event, ActionResult):
            status = "succeeded" if event.ok else "failed"
            self.append_note(f"App action {event.action} {status}: {event.message}")
        elif isinstance(event, LanguageChanged):
            self.preferred_language = event.language
            self._schedule_language_config(event.language)
            lang_name = "Kannada" if event.language == "kn-IN" else "English"
            self.append_note(f"User switched UI language to {lang_name} ({event.language}). Reply in {lang_name}.")

    async def respond(self, session: Session) -> AsyncGenerator[Any, None]:
        self._owed = None
        spoke = False
        async for event in super().respond(session):
            spoke = spoke or isinstance(event, SpeechStart)
            yield event
        if not spoke:
            fallback = (
                self._owed
                or (
                    "ಸ್ವಲ್ಪ ತೊಂದರೆ ಆಯ್ತು, ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಬಹುದೇ?"
                    if self.preferred_language == "kn-IN"
                    else "Sorry, I hit a quick hiccup — could you say that once more?"
                )
            )
            async for event in self.say_line(fallback, remember=False):
                yield event

    def on_user_message(
        self, session: Session, msg: UserMessage
    ) -> AsyncGenerator[Any, None]:
        text, withheld = withhold_secrets(msg.text)
        if withheld:
            self.append_note(
                "The user spoke a run of digits aloud. It was withheld for security. "
                "Remind them never to share OTPs, passwords, or handoff PINs by voice."
            )
        return super().on_user_message(
            session, UserMessage(text=text, language=msg.language)
        )


def start_health_server() -> None:
    """Start a minimal HTTP server so Render Free Web Service health checks pass."""
    port_raw = os.environ.get("PORT", "10000").strip()
    if not port_raw.isdigit():
        return
    port = int(port_raw)

    class HealthHandler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            body = json.dumps({"status": "ok", "agent": "gatey"}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format: str, *args: Any) -> None:
            return

    server = ThreadingHTTPServer(("0.0.0.0", port), HealthHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()


async def main() -> None:
    start_health_server()
    cortex_url = os.environ["VOQALIZE_CORTEX_URL"]
    api_key = os.environ["VOQALIZE_AGENT_SECRET"]
    await serve(
        GateyBrain,
        version="0.4.0",
        cortex_url=cortex_url,
        api_key=api_key,
    )


if __name__ == "__main__":
    asyncio.run(main())
