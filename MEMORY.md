# Project Memory & Changelog — Not At Gate

This file tracks all major architectural, database, security, legal, and UI changes made to the project so both human contributors and AI agents have full context.

## Timeline of Changes

### Phase 1 — Initial Build & Core Supabase Setup
- Scaffolded Next.js 15 App Router project with TypeScript and Tailwind CSS v4.
- Implemented Supabase Auth (passwordless Magic Link + 6-digit OTP), `/auth/callback`, `middleware.ts`, and role-based routing (`requireRole`, `getRoleHomePath`).
- Created `supabase/migrations/0001_campus_drop.sql` with `profiles`, `hostels`, `hostel_staff_assignments`, `parcels`, `delivery_slots`, `parcel_events`, `parcel_secrets`, RLS policies, and security-definer RPCs (`intake_parcel`, `book_delivery_slot`, `request_deliver_now`, `assign_parcel_to_runner`, `verify_delivery_pin`, `admin_system_health`).
- Implemented AES-256-GCM 4-digit PIN encryption (`src/lib/security/pin.ts`), `/api/hub/intake`, `/api/parcels/[id]/pin`, and `/api/notifications` (Resend + Telegram).
- Built role dashboards: Resident (`/dashboard`), Caretaker (`/hub`), Delivery Runner (`/dispatch`), Super Admin (`/staff`), and Pending (`/pending`).
- Cleaned landing and login copy to remove sample/fake statistics and unnecessary technical jargon.

### Phase 2 — Database Permissions & Operational Fixes
- **Fixed missing `service_role` grants:** Added `supabase/migrations/0002_service_role_grants.sql` granting `SELECT` on `profiles`, `hostels`, `hostel_staff_assignments`, `parcels`, `delivery_slots`, and `parcel_events` to `service_role` (resolving empty runner dropdown in `/hub`).
- Added `{ error }` logging across Server Components (`dashboard/page.tsx`, `hub/page.tsx`, `dispatch/page.tsx`, `staff/page.tsx`).
- Added live queue search filters to `/hub` and `/dispatch`, plus a **Refresh** button in `/hub` to sync newly assigned runners.
- Added `suppressHydrationWarning` on `<html>` and `<body>` in `src/app/layout.tsx`.
- Added unit tests for PIN helpers (`src/lib/security/pin.test.mjs`) and `"test"` script in `package.json`.

### Phase 3 — Legal & DPDP Act (2023) Compliance
- Added `/privacy` (`src/app/privacy/page.tsx`), `/terms` (`src/app/terms/page.tsx`, noting Refund Policy is on hold while free), and `/cookies` (`src/app/cookies/page.tsx`).
- Added `ConsentBanner` (`src/components/legal/ConsentBanner.tsx`) with persistent `localStorage` + `cd_consent` cookie storage and a **Cookie Settings** preferences modal.
- Added shared `SiteFooter` (`src/components/layout/SiteFooter.tsx`) with copyright notice and legal/cookie links across all pages.

### Phase 4 — Sakura Theme Redesign, Rebrand to "Not At Gate" & Open Access
- Installed `sakura-rain` and integrated `SakuraCanvas` (`src/components/ui/SakuraCanvas.tsx`) into `src/app/layout.tsx`.
- Removed background grid (`.bg-ops-grid`), gradients, `GlassCard` component, and decorative icon boxes; standardized on `#0e0c0f` dark background, hairline dividers, and single sakura pink (`pink-300` / `#f9a8d4`) accent.
- Added clickable logo component (`BrandMark.tsx`), custom 404 page (`src/app/not-found.tsx`), per-route metadata titles/descriptions, and mobile overflow/header improvements (`AppShell.tsx`).
- Renamed project branding from **Campus Drop** to **Not At Gate** across UI, metadata, email templates, and `package.json`.
- Removed SNPSU / `@stud.snpsu.edu.in` domain restrictions in `src/app/api/hub/intake/route.ts`, `src/app/(auth)/login/page.tsx`, UI copy, legal pages, and added `supabase/migrations/0003_open_to_all.sql` so any valid email receives resident access.
- Added `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md`, and `MEMORY.md`.

### Phase 5 — Custom Logo Integration & Palette Alignment
- Added `public/logo.png` (`1440×1144`) and wired it into `BrandMark.tsx` (clickable header logo) and `src/app/layout.tsx` (favicon/apple icon).
- Extracted exact hex colors from `public/logo.png` (`#fdfbf3` background, `#f7f2ea` surface, `#ebd9cb` / `#d2bcae` borders, `#7a3e22` primary espresso accent, `#3b2114` / `#5c3a28` / `#6b4430` / `#834b30` text, `#b42318` urgent/error) and applied them across `globals.css`, `SakuraCanvas.tsx`, `AppShell.tsx`, `SiteFooter.tsx`, `ConsentBanner.tsx`, `LegalPageShell.tsx`, `StatusBadge.tsx`, `ToastProvider.tsx`, all pages, and `resend.ts` email templates.
- Updated `DESIGN.md` to match the final logo-derived palette.

### Phase 6 — Two-Step Password + OTP Auth, .edu.in Support, Performance & Scale
- Replaced magic-link auth with two-step **Email/Phone + Password -> 6-digit OTP** (`src/app/api/auth/password-step/route.ts` + `src/app/(auth)/login/page.tsx`) so session cookies are only issued after OTP verification.
- Updated `supabase/migrations/0004_edu_in_and_indexes.sql` to grant instant `student` access to any `.edu.in` email (and phone-based sign-ups) and added commercial-scale PostgreSQL indexes across `parcels`, `delivery_slots`, `parcel_events`, `hostel_staff_assignments`, and `profiles`.
- Reduced latency/ping by skipping Supabase Auth network calls on unauthenticated requests in `src/middleware.ts` and `src/lib/auth/require-role.ts`, adding `unstable_cache` for active hostels (`src/lib/data/hostels.ts`), and setting static asset cache headers in `next.config.ts`.
- Removed the top-right `Live` status badge from `AppShell.tsx` and replaced the frosted-glass Cookie Preferences modal in `ConsentBanner.tsx` with a solid, clear `#fdfbf3` dialog.
- Pinned Node.js `>=26.15.1` in `package.json`, `.node-version`, and `.nvmrc`.

### Phase 7 — Google/Outlook + Mobile Auth, Role Selection & Secure KYC Documents
- Removed OTP/password login flow and `src/app/api/auth/password-step/route.ts`.
- Rebuilt `/login` (`src/app/(auth)/login/page.tsx`) with 3 explicit role choices (**Login as a Student**, **Login as a Delivery Runner**, **Login as a Warehouse Caretaker**), Google & Outlook (`azure`) OAuth sign-in, and passwordless mobile number sign-in for students without a student email ID.
- Added `/auth/confirmed` (`src/app/auth/confirmed/page.tsx`) displaying **"Email confirmed. You can login now"** and updated `/auth/callback/route.ts` to route confirmation links there instead of auto-redirecting to the landing page.
- Added `supabase/migrations/0005_kyc_verification_and_storage.sql` requiring all new sign-ups to start as `pending_staff`, creating `public.verification_documents` with strict RLS, and creating a private `verification-documents` Supabase Storage bucket (5 MB max, JPEG/PDF only).
- Added `src/lib/security/kyc.ts` (magic-bytes validation for JPEG/PDF, 18+ age verification), `POST /api/verification/submit`, and `GET /api/verification/document` (60-second signed URLs for owner or `super_admin` only).
- Updated `/pending` (`PendingVerificationClient.tsx`) for document uploads (Student: Aadhaar, Fee Receipt, ID Card; Runner/Caretaker: 18+ DOB check, PAN, Aadhaar) and `/staff` (`AdminDashboardClient.tsx`) so Super Admin sees and verifies all uploaded documents before approving Student, Runner, or Caretaker roles.

### Phase 8 — Strict Approval Pending Gate, 7-Day KYC Renewal & Admin Polish
- Fixed Render reverse-proxy OAuth redirect (`localhost:10000`) in `src/app/auth/callback/route.ts` using `NEXT_PUBLIC_SITE_URL` and `x-forwarded-host`/`x-forwarded-proto`.
- Removed phone login from `/login` (Google & Outlook email OAuth only) and added **Login as a Super Admin**.
- Updated mandatory/optional KYC rules (`src/lib/security/kyc.ts`): Students require ID Card (Fee Receipt & Aadhaar optional); Runners/Caretakers require both PAN & Aadhaar + 18+ DOB.
- Added 7-day document expiration (`KYC_VALIDITY_DAYS = 7`) and automatic deletion of old Storage files & metadata rows in `POST /api/verification/submit`.
- Enforced strict **Approval Pending** gating in `src/lib/auth/require-role.ts`, `src/app/pending/page.tsx`, and `src/app/page.tsx` so no unapproved or expired non-admin user can access the portal.
- Added `supabase/migrations/0006_kyc_7day_and_super_admin.sql` and updated `AdminDashboardClient.tsx` with one-click **Approve**, **Super Admin** role assignment, and instant list removal on **Revoke**.
- Updated `PRD.md`, `ARCHITECTURE.md`, `README.md`, and `MEMORY.md`.

### Phase 9 — Security Audit, Hardening & Gatey Agent Prep
- Configured Voqalize draft agent **Gatey** (`06b3171e-034f-7ab4-8000-f9fe4c8c00e4`, org `hq8OZfCR`) with `start_build_from_code` and `update_agent` (`en-IN`, `kn-IN`, character `priya`, `recording: false`, self-hosted path required for authenticated parcel data).
- Added `supabase/migrations/0007_security_hardening.sql`:
  - Enforced `verification_status = 'approved'` and 7-day `documents_submitted_at` window inside `private.current_role()`, `private.is_staff_assigned_to_hostel()`, and `request_deliver_now`.
  - Added immutable `public.role_audit_log` table and hardened `admin_set_staff_role` (blocks routine `super_admin` demotion, requires KYC documents before promoting `pending_staff` to `super_admin`, logs every change).
  - Logged failed PIN attempts as `delivery_attempted` events in `verify_delivery_pin`.
  - Revoked direct `insert`/`update`/`delete` grants on `public.verification_documents` from `authenticated` (server API only).
  - Added `preferred_language` (`en-IN` / `kn-IN`) column on `public.profiles` for Gatey.
- Hardened API routes:
  - Added `isAccountApprovedAndCurrent(profile)` + rate limiting to `/api/hub/intake`, `/api/parcels/[id]/pin`, and `/api/notifications`.
  - Fixed `/api/notifications` to verify parcel ownership/assignment and derive `recipientEmail`, `trackingNumber`, `hostelName`, and `staffRoleLabel` exclusively from PostgreSQL (eliminating arbitrary email relay & Telegram spoofing).
  - Fixed `/api/verification/document` with strict path regex, backslash rejection, admin expiry check, and RLS-scoped `verification_documents` lookup before creating 60s signed URLs.
  - Fixed `/api/verification/submit` to upload new files atomically (rollback on error) and delete old files only after new uploads and metadata writes succeed, plus rate limiting.
- Added sliding-window rate limiter (`src/lib/security/rate-limit.ts` + `rate-limit.test.mjs`) and HTTP security headers in `next.config.ts` (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy` with `microphone=(self)`).
- Added `SECURITY.md` and updated `README.md`, `ARCHITECTURE.md`, `PRD.md`, and `MEMORY.md`.

### Phase 10 — Gatey Voice AI Integration (Self-Hosted Voqalize)
- Minted Voqalize Cortex credentials for **Gatey** (`06b3171e-034f-7ab4-8000-f9fe4c8c00e4`, org `hq8OZfCR`) and stored the server-only secret strictly in `.env.local` (never committed).
- Installed `@pipecat-ai/client-js` and `@voqalize/client-transport@0.5.0`.
- Added authenticated Next.js routes:
  - `POST /api/voqalize/connect` — verifies Supabase session and `isAccountApprovedAndCurrent`, passes only opaque server-derived `init` (`user_id`, `role`, `approved`, `preferred_language`), enforces `record: false`, and relays `sessions.connect`.
  - `POST /api/voqalize/language` — persists `en-IN` / `kn-IN` language preference to `public.profiles.preferred_language` for the signed-in user.
- Added `GateyVoiceWidget` (`src/components/voice/GateyVoiceWidget.tsx`) to `AppShell.tsx` with English/Kannada toggle, mic mute/unmute, call health hints, and voice privacy notice.
- Added self-hosted Python brain service in `gatey-brain/` (`brain.py`, `requirements.txt`, `.env.example`, `.gitignore`, `README.md`) switched to **Google Gemini** (`GeminiBrain`, `voqalize-agent-sdk[gemini]==0.18.0`) with fixed English & Kannada greetings, spoken-digit redaction (EN/KN), strict security prompt, and Cortex relay support.

### Phase 11 — Free Render Hosting & Self-Contained Migration 0007
- Made `supabase/migrations/0007_security_hardening.sql` self-contained by ensuring `documents_submitted_at` exists and backfilling approved users before updating RLS helpers (confirmed executed cleanly in live Supabase SQL Editor).
- Added built-in stdlib HTTP health-check server (`{"status":"ok","agent":"gatey"}` on `$PORT`, default `10000`) in `gatey-brain/brain.py` so Gatey runs on Render's **Free Web Service** tier instead of a paid Background Worker.

### Phase 12 — Global Draggable Gatey Widget, Official Priya Avatar & Guest Mode
- Installed `@voqalize/avatar` to load **Priya**'s official portrait (`listCharacters()` -> `c.still`) on the floating icon and header, and mount the live lip-synced WebGL 2 `<Avatar client={liveClient} character="priya" />` during active calls.
- Moved `<GateyVoiceWidget />` into `src/app/layout.tsx` so it appears on every page including `/` (landing page), `/login`, `/pending`, `/dashboard`, `/dispatch`, `/hub`, `/staff`, and legal pages.
- Made the floating icon smoothly draggable anywhere across the viewport with boundary clamping, smart inward panel placement, and `localStorage` position persistence (`nag_gatey_pos`).
- Updated `POST /api/voqalize/connect` to allow rate-limited unauthenticated `guest` sessions (5/min per IP, zero private data access) alongside verified sessions for Students, Caretakers, Delivery Runners, and Super Admins (10/min per user).
- Updated all project documentation (`README.md`, `ARCHITECTURE.md`, `PRD.md`, `DESIGN.md`, `SECURITY.md`, `MEMORY.md`, `gatey-brain/README.md`) as of 2026-12-29.

### Phase 13 — Gatey Remote Audio Playback Fix
- Fixed silent voice calls on mobile and desktop in `src/components/voice/GateyVoiceWidget.tsx`: added a persistent hidden `<audio ref={audioRef} autoPlay playsInline />` element, bound it to `VoqalizeMediaManager` via `bindOutputElement()` (with cleanup on call end, error, and unmount), wired `onTrackStarted` / `onTrackStopped` on `PipecatClient` to attach/detach the remote bot audio track (with a post-connect fallback on `client.tracks()?.bot?.audio`), primed playback inside the `startCall()` user gesture, and added `speaker.state === "blocked"` handling with a **Tap to hear Gatey** fallback button.

### Phase 14 — Gatey Live Snapshots, Voice Actions, Navigation & Latency Tuning
- Added `src/lib/voqalize/snapshot.ts` (`buildGateySnapshot`) and `GET /api/voqalize/snapshot` (rate-limited, `no-store`) to prefetch compact, strictly RLS-scoped live parcel/inventory/queue/admin-health snapshots from Supabase (never exposing PINs, secrets, storage paths, or cross-user data).
- Updated `POST /api/voqalize/connect` to include `snapshot` inside `session.init` so `gatey-brain/brain.py` answers live queries from memory in `<1 ms` (well under Voqalize's 20 ms tool budget) with zero extra secrets required in the Python container.
- Upgraded `gatey-brain/brain.py` (`v0.2.0`) with `@needs_result_now` read tools (`get_live_summary`, `list_parcels`, `get_available_delivery_slots`, `get_app_help`), fast typed `Action` tools (`navigate_to_page`, `set_language`, `refresh_live_data`, `book_delivery_slot`, `request_urgent_delivery`), `on_rtvi` handlers for `snapshot_updated` / `action_result`, silent-turn spoken fallback in `respond()`, and optional `GEMINI_MODEL` env override (also documented in `gatey-brain/.env.example`).
- Updated `src/components/voice/GateyVoiceWidget.tsx` to handle `RTVIEvent.UICommand` actions (`router.push` on allowlisted routes without dropping the call, language toggle, live snapshot refresh, and RLS-enforced Supabase RPCs for `book_delivery_slot` and `request_deliver_now` with toast & `action_result` feedback).

### Phase 15 — Student Warehouse Reminder Notifications, Remove Outlook & Remove Resend
- Added student warehouse reminder notifications:
  - `src/lib/notifications/student-reminders.ts` + unit tests `src/lib/notifications/student-reminders.test.mjs` prioritizing urgent, 48h+, 24h+, and new active parcels kept in the student's hostel/PG warehouse (zero PINs exposed).
  - `src/components/notifications/StudentReminderBell.tsx` mounted via a new `headerSlot` prop in `AppShell.tsx` with unread badge, persistent `localStorage` read state (`nag_read_reminders_<userId>`), mark-read actions, and optional opt-in browser `Notification` alerts.
  - Added a prominent warehouse reminder banner and real-time arrival toast/browser alert inside `StudentDashboardClient.tsx`.
- Removed Microsoft / Outlook (`azure`) OAuth sign-in from `src/app/(auth)/login/page.tsx`, `src/app/(auth)/login/layout.tsx`, and Gatey's login FAQ in `gatey-brain/brain.py`; Google OAuth is now the sole sign-in provider.
- Removed **Resend** completely: uninstalled `resend` from `package.json`/`package-lock.json`, deleted `src/lib/notifications/resend.ts`, removed `sendNotificationEmail` calls from `src/app/api/hub/intake/route.ts` and `src/app/api/notifications/route.ts`, removed `RESEND_API_KEY` from `.env.example`, and updated `src/app/privacy/page.tsx` and project docs (`README.md`, `ARCHITECTURE.md`, `PRD.md`, `SECURITY.md`, `MEMORY.md`). Telegram Bot API remains available for optional staff hub alerts.

### Phase 16 — Free Per-Student Telegram Bot Alerts (1-Tap Deep Link)
- Added `supabase/migrations/0008_student_telegram_alerts.sql` adding `telegram_chat_id`, `telegram_connect_token` (unique partial index), and `telegram_connect_expires_at` to `public.profiles`, and revoking direct `authenticated`/`anon` updates on those columns.
- Extended `src/lib/notifications/telegram.ts` with `sendTelegramMessage({ chatId, message })`.
- Added `src/app/api/telegram/connect/route.ts` (`GET` status, `POST` CSPRNG 1-time 30-min deep link `https://t.me/<bot>?start=<token>`, `DELETE` disconnect) and `src/app/api/telegram/webhook/route.ts` (timing-safe `x-telegram-bot-api-secret-token` check, handles `/start <token>` and `/stop`).
- Updated `src/app/api/hub/intake/route.ts` to send a free Telegram parcel arrival alert directly to the recipient student when linked (never includes the 4-digit PIN).
- Added 1-tap **Connect** / **Disconnect** Telegram controls inside `StudentReminderBell.tsx` and `StudentDashboardClient.tsx`, and added `TELEGRAM_BOT_USERNAME` / `TELEGRAM_WEBHOOK_SECRET` to `.env.example`.

### Phase 17 — Semester KYC (180d), SNPSU Auto-Approval, Dual Intake, Self-Pickup, Consolidation, Floor Clustering, Key Versioning & PWA
- Extended KYC validity from 7 days to **180 days** (1 academic semester) and added automatic Google OAuth approval for `@stud.snpsu.edu.in` student emails (`src/lib/security/kyc.ts`, `src/app/auth/callback/route.ts`, `supabase/migrations/0009_semester_enhancements.sql`).
- Added Caretaker **Dual Parcel Intake**: recipient autocomplete API (`GET /api/hub/recipients` by phone, roll no., room, name, or email with hostel/room pre-fill) + zero-cost mobile camera scanner (`src/components/hub/BarcodeScannerModal.tsx` using native `BarcodeDetector` with `@zxing/library` fallback; enabled `camera=(self)` in `next.config.ts`).
- Added Student **Default Hostel & Room Settings** modal + API (`src/app/api/profile/defaults/route.ts`) and **Collect at Hub / Reception** self-pickup flow (`request_self_pickup` RPC, `POST /api/hub/pickup/verify`, `verify_desk_pickup_pin` RPC, Caretaker Desk Pickup modal).
- Added **Multi-Parcel Delivery Consolidation** (`src/lib/parcels/consolidation.ts`, `POST /api/parcels/consolidate`) sharing one 4-digit PIN across parcels booked in the same delivery window.
- Added **Runner Delivery Queue Floor-Clustering** (`src/lib/parcels/floor-cluster.ts`) grouping and sorting active drops by `Hostel Building → Floor → Room Number` (urgent stops first, **Batch PIN** badges).
- Added 3-second WebRTC negotiation status micro-copy (`"Establishing secure voice connection..."`) in `GateyVoiceWidget.tsx`.
- Upgraded `src/lib/security/pin.ts` to versioned AES-256-GCM ciphertexts (`v1:<iv>:<tag>:<ciphertext>`) with legacy dot-format decryption and `PIN_ENCRYPTION_KEYS` zero-downtime rotation.
- Added native Next.js 15 PWA support (`src/app/manifest.ts`, `public/sw.js`, `src/components/pwa/ServiceWorkerRegistrar.tsx` wired into `src/app/layout.tsx`).
- Verified `npm.cmd test` (`19/19` passed), `typecheck` (`0`), `lint` (`No ESLint warnings or errors`), and ran `0009_semester_enhancements.sql` in Supabase (preserving `p_assignment_role default null` to match `0007_security_hardening.sql`).

### Phase 18 — Full Bilingual Kannada Voice (`audira-multi` + `aurivox-1/priya`) & Scrollable Live Transcript Bar
- Configured both Voqalize audio legs in `src/app/api/voqalize/connect/route.ts` and `gatey-brain/brain.py` (`v0.3.0`): `stt: audira-multi` (`["kn", "en"]` / `["en", "kn"]`) and `tts: aurivox-1/priya` (`kn-IN` / `en-IN`), enabling Kannada + English speech recognition, live code-switching, and mid-call switching via `session.configure(...)`.
- Added Kannada command examples to `SYSTEM_INSTRUCTION` so Gatey invokes the same live tools when instructed in Kannada, and refreshed `APP_FAQ` for 180-day semester KYC, `@stud.snpsu.edu.in` auto-approval, desk self-pickup, and Telegram alerts (`@NotAtGateBot`).
- Added a compact, **scrollable live transcript/chat bar** inside `src/components/voice/GateyVoiceWidget.tsx` (`onUserTranscript` + `onBotOutput`) displaying exact English or Kannada script for earlier user turns and Gatey's live replies, with `language_changed` mid-call sync to the brain.
- Updated `README.md`, `ARCHITECTURE.md`, `PRD.md`, and `MEMORY.md`.

### Phase 19 — Flexible Custom Scheduling, AI Delivery Concierge, Proactive 48h Rescue, Stage Spotlights & Role Suggestions
- Replaced fixed 5 PM–10 PM dropdown with **flexible custom IST scheduling** (`supabase/migrations/0010_flexible_scheduling_and_concierge.sql`, `src/lib/scheduling/slots.ts` + `slots.test.mjs`, `GET /api/scheduling/availability`, `POST /api/scheduling/book`, `src/components/scheduling/FlexibleSlotPicker.tsx`): configurable per-hostel operating hours (default `09:00–22:00` IST) and capacity, 15-minute increments, runner availability checks, past-time guard, rescheduling ("Change Timing"), and alternative timing suggestions.
- Upgraded `gatey-brain/brain.py` (`v0.4.0`) and `src/lib/voqalize/snapshot.ts` into a **role-aware AI Delivery Concierge**: multi-turn custom scheduling (`check_delivery_availability` + confirmation-gated `book_delivery_slot`), proactive 48h+ forgotten-parcel rescue greeting, `request_self_pickup`, caretaker voice-assisted intake pre-fill (`prefill_intake_form`), runner next-stop tool (`get_next_delivery`), `needs_runner` filter, and zero PIN exposure.
- Added **Voqalize Stage-compatible visual spotlights** (`src/components/stage/StageSpotlight.tsx`) using `data-stage-thing="..."` markup across Student, Caretaker, and Runner dashboards, driven by Gatey's existing `session.dispatch` / `onUICommand` (preserving `voqalize-agent-sdk==0.18.0` and `@voqalize/client-transport@0.5.0` with zero duplicate voice sessions).
- Added minimal, role-specific **"Try asking Gatey..."** suggestion chips inside `GateyVoiceWidget.tsx`.

### Phase 20 — CI/CD, Dependabot, Landing UX, Parcel Photos, "I collected it" & 30-Min Telegram Reminders ($0 Tier)
- Added `.github/workflows/ci.yml` (`npm ci`, `typecheck`, `lint`, `build`, `test`) and `.github/dependabot.yml` (weekly npm updates).
- Fixed `src/app/privacy/page.tsx` §4 hosting provider from **Vercel** to **Render**.
- Updated `src/app/page.tsx` with a subtle Render free-tier cold-start note and a 4-item FAQ (forgotten PIN, free pricing, caretaker unavailable, package contents privacy), and added visible contact email (`piyushsahu4629@gmail.com`) in `src/components/layout/SiteFooter.tsx`.
- Added `supabase/migrations/0011_parcel_photos_and_reminders.sql`: private `parcel-photos` storage bucket (5 MB, JPEG/PNG/WebP), `parcels.photo_storage_path`, `delivery_slots.reminder_sent_at`, and `confirm_parcel_collected(uuid)` RPC.
- Added `POST/GET /api/parcels/[id]/photo` (magic-byte check + 60s signed URLs), `POST /api/parcels/[id]/collected` ("I collected it" + optional staff Telegram alert), and `GET/POST /api/telegram/reminders` (secret-verified 30-min reminder with 1-tap inline Telegram button, designed for free UptimeRobot/cron-job.org triggers).
- Wired optional parcel photo capture in `CaretakerDashboardClient.tsx` and photo thumbnail + **I collected it** button in `StudentDashboardClient.tsx`.
