# Product Requirements Document (PRD) — Not At Gate

## 1. Overview
**Not At Gate** is a free, real-time parcel intake and last-mile room handoff web application for hostels, PGs, and residential campuses. Packages are logged at the intake desk and delivered to the recipient's room during an evening window or urgent on-demand drop, verified by a 4-digit PIN. It includes **Gatey**, a draggable, multilingual (**English & Kannada**) voice AI assistant powered by Voqalize and Google Gemini.

## 2. Problem Statement
- Couriers arrive during the day while hostel and PG residents are in class, labs, or at work.
- Packages pile up unattended at main gates or reception desks with no structured tracking, slot scheduling, or proof of handoff.
- Residents have no real-time visibility into whether a parcel has arrived or when a runner is bringing it to their room.

## 3. Target Users & Roles
Every new user starts with access restricted (**Approval Pending**) until the Super Admin verifies their uploaded documents and approves their role:
1. **Landing Visitors / Guests (`/`):** Can explore Not At Gate and talk to **Gatey** (safe guest mode, rate-limited per IP, zero private data access).
2. **Students (`/dashboard`):** Receives in-app & optional browser warehouse reminder notifications, views encrypted 4-digit handoff PINs, books 1-hour evening delivery windows (5 PM–10 PM IST), or triggers an urgent **Deliver Now!** request.
3. **Warehouse Caretakers (`/hub`):** Staff (18+) assigned to one or more hostel/PG hubs. Logs incoming parcels by recipient email, monitors >48h unattended packages, and batch-dispatches parcels to delivery runners.
4. **Delivery Runners (`/dispatch`):** Staff (18+) assigned to hostels. Views live prioritized delivery queues (urgent requests pinned at the top), sees booked time windows, and completes handoffs by verifying the recipient's 4-digit PIN.
5. **Super Admins (`/staff`):** Reviews uploaded KYC documents, approves or revokes accounts, assigns roles (logged in `role_audit_log`), creates hostel/PG hubs, assigns staff to hubs, and views aggregate operational health.
6. **Approval Pending (`/pending`):** Strict holding gate shown to all unapproved or 7-day-expired users until approved by the Super Admin.

## 4. Core Features
- **Google OAuth Sign-In:** Passwordless Google sign-in with 4 role options on `/login` and `/auth/confirmed` confirmation screen.
- **Warehouse Reminder Notifications:** Real-time reminder bell dropdown, unread counter, warehouse reminder banner, and optional opt-in browser pop-up alerts on `/dashboard` reminding students about parcels kept in their hostel/PG warehouse (prioritizing urgent, 48h+, 24h+, and new arrivals; never exposing PINs).
- **Strict KYC Verification & 180-Day (Semester) Renewal:**
  - **Institutional Auto-Approval:** Authenticated Google OAuth emails ending in `@stud.snpsu.edu.in` are automatically approved as `student`.
  - **Other Students:** Mandatory **Student ID Card**; optional **Current Course Fee Receipt** and **Aadhaar Card** (JPEG/PDF, max 5 MB).
  - **Runners & Caretakers:** Must be **18+** (DOB + confirmation) with mandatory **PAN Card** and **Aadhaar Card** (JPEG/PDF, max 5 MB).
  - **180-Day Cycle:** Non-admin verification stays valid for 180 days (one academic semester).
- **Real-Time Live Queues:** Instant Supabase Realtime updates across `/dashboard`, `/hub`, and `/dispatch`.
- **Encrypted 4-Digit Handoff PINs:** Generated server-side (`crypto.randomInt`), encrypted at rest with versioned AES-256-GCM (`v1:<iv>:<tag>:<ciphertext>` supporting zero-downtime key rotation), decrypted only for the authenticated recipient (`GET /api/parcels/[id]/pin`), locked for 15 minutes after 5 failed attempts, and failed attempts logged as `delivery_attempted`.
- **Flexible Custom Scheduling:** Students pick any available date and 1-hour delivery window in 15-minute increments (IST) within configurable per-hostel operating hours and runner capacity, with live alternatives when full and seamless rescheduling.
- **Parcel Photos, Self-Confirmation & 30-Min Reminders:** Optional caretaker parcel/AWB photo stored privately in Supabase Storage (60s signed thumbnail URLs), student **I collected it** confirmation button, and secret-verified 30-minute Telegram pre-delivery reminders with 1-tap inline action.
- **Legal & DPDP Act (2023) Compliance:** `/privacy`, `/terms`, `/cookies`, consent banner/preferences modal (`ConsentBanner`), and zero third-party analytics trackers.
- **Hardened Security & Auditability:** 7-day KYC enforced in API routes and PostgreSQL RLS/RPCs, DB-verified notifications (zero open relay), immutable `role_audit_log`, per-user/IP rate limiting, and strict HTTP security headers. See [SECURITY.md](./SECURITY.md).
- **Gatey Voice AI Assistant:** Global, draggable floating icon featuring **Priya**'s official Voqalize portrait & live lip-synced WebGL 2 avatar (`@voqalize/avatar`), supporting **English (`en-IN`)** and **Kannada (`kn-IN`)** end-to-end (`audira-multi` STT + `aurivox-1/priya` TTS) with a **scrollable live chat/transcript bar** across the landing page and all dashboards. Powered by self-hosted `gatey-brain/` (`v0.3.0`) on **Google Gemini** (`GeminiBrain`).
