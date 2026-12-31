# Architecture — Not At Gate

## 1. Technology Stack
- **Runtime:** Node.js `>=26.15.1` (pinned via `package.json`, `.node-version`, `.nvmrc`) + Python `3.12+` (`gatey-brain/`)
- **Framework:** Next.js 15 (`App Router`, React 19, TypeScript)
- **Styling & Animation:** Tailwind CSS v4 (iOS 26–inspired Liquid Glass over fixed `/logo.png` backdrop), `sakura-rain`, Framer Motion
- **Backend & Database:** Supabase (Google OAuth, PostgreSQL, Row-Level Security, Private Storage, Realtime, Security-Definer RPCs)
- **Voice AI:** Voqalize self-hosted Cortex agent (`Gatey`, character `priya`) using `@voqalize/client-transport`, `@voqalize/avatar`, and `voqalize-agent-sdk[gemini]==0.18.0` (**Google Gemini**)
- **Validation & Security:** Zod, Node `crypto` AES-256-GCM (PIN encryption), magic-byte JPEG/PDF validation, 60s signed Storage URLs, sliding-window rate limiter, HTTP security headers
- **Notifications:** In-app & optional browser warehouse reminders (`student-reminders.ts` + `StudentReminderBell.tsx`), Telegram Bot API (optional staff hub alerts)
- **Testing & Tooling:** Node built-in test runner (`node --test`), `tsc --noEmit`, ESLint (`next lint`), `python -m py_compile`

## 2. Folder & File Structure
```text
gatey-brain/
├── brain.py                              # Self-hosted GeminiBrain + Cortex relay + HTTP health server
├── requirements.txt                      # Pinned voqalize-agent-sdk[gemini]==0.18.0 + python-dotenv
├── .env.example                          # VOQALIZE_AGENT_SECRET, VOQALIZE_CORTEX_URL, GEMINI_API_KEY
├── .gitignore                            # Ignores .env, .venv/, __pycache__/
└── README.md                             # Local run & Render Free Web Service deploy guide

src/
├── app/
│   ├── layout.tsx                        # Root layout, logo backdrop, SakuraCanvas, ConsentBanner, GateyVoiceWidget
│   ├── page.tsx                          # Public landing page
│   ├── not-found.tsx                     # Custom 404 page
│   ├── (auth)/login/                     # Role selector + Google OAuth sign-in
│   ├── auth/callback/route.ts            # Public-origin-aware OAuth callback & role/KYC router
│   ├── auth/confirmed/page.tsx           # "Email confirmed. You can login now" screen
│   ├── (student)/dashboard/              # Resident parcel dashboard, PIN reveal, slot & urgent actions
│   ├── (caretaker)/hub/                  # Caretaker intake form, >48h radar, runner batch dispatch
│   ├── (runner)/dispatch/                # Runner prioritized queue & 4-digit PIN keypad modal
│   ├── (admin)/staff/                    # Super Admin KYC review, approvals, hubs, aggregate KPIs
│   ├── pending/                          # Strict "Approval Pending" & 7-day KYC upload gate
│   ├── privacy/ terms/ cookies/          # Legal & DPDP Act 2023 compliance pages
│   └── api/
│       ├── hub/intake/route.ts           # Caretaker intake API (approved+7d check, rate limit, PIN encrypt)
│       ├── parcels/[id]/pin/route.ts     # Recipient-only PIN decryption (approved+7d check, rate limit)
│       ├── verification/submit/route.ts  # Atomic upload -> metadata -> delete old files (rate limited)
│       ├── verification/document/route.ts# Strict regex + RLS DB check + 60s signed URLs
│       ├── notifications/route.ts        # DB-verified Telegram staff alert dispatcher (no open relay)
│       ├── telegram/
│       │   ├── connect/route.ts          # 1-tap deep-link token generator & status API for students
│       │   └── webhook/route.ts          # Secret-verified Telegram webhook (/start <token>, /stop)
│       └── voqalize/
│           ├── connect/route.ts          # Guest + authenticated sessions.connect proxy (sk_ server-only)
│           └── language/route.ts         # Persists preferred_language (en-IN / kn-IN)
├── components/
│   ├── dashboards/                       # Client consoles for Student, Caretaker, Runner, Admin, Pending
│   ├── layout/                           # BrandMark (clickable logo), AppShell, SiteFooter
│   ├── legal/                            # ConsentBanner & LegalPageShell
│   ├── notifications/
│   │   └── StudentReminderBell.tsx       # Header reminder bell dropdown + optional browser alert opt-in
│   ├── ui/                               # SakuraCanvas, StatusBadge, ToastProvider
│   └── voice/
│       └── GateyVoiceWidget.tsx          # Global draggable Priya avatar widget (all pages + roles)
├── lib/
│   ├── auth/require-role.ts              # Server-side role, approval & 7-day KYC guard
│   ├── data/hostels.ts                   # Cached active hostels lookup (unstable_cache)
│   ├── notifications/                    # student-reminders.ts (+ test) & telegram.ts helpers
│   ├── security/                         # pin.ts, kyc.ts, rate-limit.ts + *.test.mjs
│   └── supabase/                         # Browser, Server, and Service-Role clients
├── middleware.ts                         # Refreshes Supabase session cookies when auth cookie exists
└── types/database.ts                     # Shared TypeScript interfaces for tables, RPCs & RoleAuditLog

supabase/migrations/
├── 0001_campus_drop.sql                  # Schema, enums, triggers, RPCs, RLS policies
├── 0002_service_role_grants.sql          # SELECT grants for service_role server queries
├── 0003_open_to_all.sql                  # Initial open-access trigger update
├── 0004_edu_in_and_indexes.sql           # Commercial DB indexes across high-traffic tables
├── 0005_kyc_verification_and_storage.sql # verification_documents table, private bucket & RLS
├── 0006_kyc_7day_and_super_admin.sql     # 7-day documents_submitted_at & super_admin assignment
└── 0007_security_hardening.sql           # RLS 7-day KYC check, role_audit_log, PIN audit, preferred_language
```

## 3. Data & Request Flow
1. **Auth & Approval Gate:** User signs in via Google -> `/auth/callback` exchanges code -> `requireRole()`, API routes, **and** PostgreSQL RLS helpers enforce `isAccountApprovedAndCurrent` (`verification_status === 'approved'` and within 7 days). Unapproved/expired users are routed to `/pending`.
2. **KYC Upload & Atomic Cleanup:** User uploads JPEG/PDF documents on `/pending` -> `POST /api/verification/submit` validates magic bytes & 18+ age (staff), uploads new files first (rolls back on error), updates DB, and deletes old files only after success.
3. **Admin Review & Audit:** Super Admin reviews `/staff` via 60s signed URLs (`GET /api/verification/document`), approves/revokes roles (recorded in `public.role_audit_log`), and views aggregate health (`admin_system_health`).
4. **Parcel Handoff:** Caretaker logs parcel (`POST /api/hub/intake`) and dispatches to runner -> Student books slot or taps **Deliver Now!** -> Runner verifies 4-digit PIN (`verify_delivery_pin` RPC logs failed attempts as `delivery_attempted`).

## 4. Gatey Voice AI Architecture (Self-Hosted Voqalize + Google Gemini)
- **Voqalize Agent:** `Gatey` (`06b3171e-034f-7ab4-8000-f9fe4c8c00e4`), Org `hq8OZfCR`, character `priya`, languages `en-IN` / `kn-IN`, `recording: false`.
- **Flow:** Browser (`GateyVoiceWidget` in `layout.tsx`) -> `POST /api/voqalize/connect` (rate-limited per user or per IP for guests; sets `init` strictly from server session) -> Voqalize Runtime -> Cortex WSS relay -> `gatey-brain/brain.py` (`GeminiBrain`, HTTP health server on `$PORT`).
- **Zero-Secret Rule:** `gatey-brain` never holds `SUPABASE_SERVICE_ROLE_KEY` or `PIN_ENCRYPTION_KEY`, scrubs spoken 4+ digit runs (English & Kannada), and never reads or accepts PINs/OTPs/passwords. See [SECURITY.md](./SECURITY.md).
