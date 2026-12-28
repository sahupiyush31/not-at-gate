# Product Requirements Document (PRD) — Not At Gate

## 1. Overview
**Not At Gate** is a real-time parcel intake and last-mile room handoff web application for hostels, PGs, and residential campuses. Instead of residents waiting at a main gate or security desk for couriers, parcels are logged at the intake desk and delivered to the recipient's room during an evening window or an urgent on-demand drop, verified by a 4-digit PIN.

## 2. Problem Statement
- Couriers arrive during the day while hostel and PG residents are in class, labs, or at work.
- Packages pile up unattended at main gates or reception desks with no structured tracking, slot scheduling, or proof of handoff.
- Residents have no real-time visibility into whether a parcel has arrived or when a runner is bringing it to their room.

## 3. Target Users & Roles
Every new user starts with access restricted (**Approval Pending**) until the Super Admin verifies their uploaded documents and approves their role:
1. **Students (`/dashboard`):** Receives parcel arrival alerts, views encrypted 4-digit handoff PINs, books 1-hour evening delivery windows (5 PM–10 PM IST), or triggers an urgent **Deliver Now!** request.
2. **Warehouse Caretakers (`/hub`):** Staff (18+) assigned to one or more hostel/PG hubs. Logs incoming parcels by recipient email, monitors >48h unattended packages, and batch-dispatches parcels to delivery runners.
3. **Delivery Runners (`/dispatch`):** Staff (18+) assigned to hostels. Views live prioritized delivery queues (urgent requests pinned at the top), sees booked time windows, and completes handoffs by verifying the recipient's 4-digit PIN.
4. **Super Admins (`/staff`):** Reviews uploaded KYC documents, approves or revokes accounts, assigns roles (including `super_admin`), creates hostel/PG hubs, assigns staff to hubs, and views aggregate operational health.
5. **Approval Pending (`/pending`):** Strict holding gate shown to all unapproved or 7-day-expired users until approved by the Super Admin.

## 4. Core Features
- **Google & Outlook OAuth Sign-In:** Passwordless sign-in with 4 role options on `/login` (Student, Delivery Runner, Warehouse Caretaker, Super Admin) and `/auth/confirmed` email confirmation screen.
- **Strict KYC Verification & 7-Day Renewal:**
  - **Students:** Mandatory **Student ID Card**; optional **Current Course Fee Receipt** and **Aadhaar Card** (JPEG/PDF, max 5 MB).
  - **Runners & Caretakers:** Must be **18+** (DOB + confirmation) with mandatory **PAN Card** and **Aadhaar Card** (JPEG/PDF, max 5 MB).
  - **7-Day Cycle:** All non-admin users must re-upload documents every 7 days; uploading new files automatically removes old files and metadata.
- **Real-Time Live Queues:** Instant Supabase Realtime updates across `/dashboard`, `/hub`, and `/dispatch`.
- **Encrypted 4-Digit Handoff PINs:** Generated server-side (`crypto.randomInt`), encrypted at rest with AES-256-GCM (`PIN_ENCRYPTION_KEY`), decrypted only for the authenticated recipient (`GET /api/parcels/[id]/pin`), and locked for 15 minutes after 5 failed attempts (`verify_delivery_pin` RPC).
- **Legal & DPDP Act (2023) Compliance:** `/privacy`, `/terms`, `/cookies`, consent banner/preferences modal (`ConsentBanner`), and zero third-party analytics trackers.
- **Hardened Security & Auditability:** 7-day KYC enforced in both API routes and PostgreSQL RLS/RPCs, DB-verified notifications, immutable `role_audit_log`, failed PIN attempt logging (`delivery_attempted`), atomic KYC uploads, per-user API rate limiting, and strict HTTP security headers. See [SECURITY.md](./SECURITY.md).
- **Upcoming — Gatey Voice AI Assistant:** Warm, multilingual (`en-IN` / `kn-IN`) self-hosted Voqalize voice assistant scoped to each user's authenticated role with explicit confirmation before actions and strict PIN/privacy isolation.
