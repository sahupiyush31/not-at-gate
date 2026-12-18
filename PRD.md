# Product Requirements Document (PRD) — Not At Gate

## 1. Overview
**Not At Gate** is a free, real-time parcel intake and last-mile room handoff web application for hostels, PGs, and residential campuses. Instead of residents missing classes or work to wait at a main gate or security desk for couriers, parcels are logged at the intake desk and delivered to the recipient's room during an evening window or an urgent on-demand drop, verified by a 4-digit PIN.

## 2. Problem Statement
- Couriers arrive during the day while hostel and PG residents are in class, labs, or at work.
- Packages pile up unattended at main gates or reception desks with no structured tracking, slot scheduling, or proof of handoff.
- Residents have no real-time visibility into whether a parcel has arrived or when a runner is bringing it to their room.

## 3. Target Users & Roles
Not At Gate is open to anyone with a valid email address and enforces strict role-based separation:
1. **Residents / Recipients (`/dashboard`):** Any user who signs in with an email address. Receives parcel arrival alerts, views encrypted 4-digit handoff PINs, books 1-hour evening delivery windows (5 PM–10 PM IST), or triggers an urgent **Deliver Now!** request.
2. **Warehouse Caretakers (`/hub`):** Staff assigned to one or more hostel/PG hubs. Logs incoming parcels by recipient email, monitors >48h unattended packages, and batch-dispatches parcels to delivery runners.
3. **Delivery Runners (`/dispatch`):** Staff assigned to hostels. Views live prioritized delivery queues (urgent requests pinned at the top), sees booked time windows, and completes handoffs by verifying the recipient's 4-digit PIN.
4. **Super Admins (`/staff`):** Creates and manages hostel/PG hubs, approves staff roles (`caretaker` / `delivery_runner`), assigns staff to hubs, and views aggregate operational health without accessing private student parcel rows or PINs.
5. **Pending Staff (`/pending`):** Holding screen for revoked or unapproved staff accounts.

## 4. Core Features
- **Passwordless Authentication:** Magic-link + 6-digit OTP email sign-in via Supabase Auth (`/login` + `/auth/callback`).
- **Real-Time Live Queues:** Instant Supabase Realtime updates across `/dashboard`, `/hub`, and `/dispatch`.
- **Encrypted 4-Digit Handoff PINs:** Generated server-side (`crypto.randomInt`), encrypted at rest with AES-256-GCM (`PIN_ENCRYPTION_KEY`), decrypted only for the authenticated recipient (`GET /api/parcels/[id]/pin`), and locked for 15 minutes after 5 failed verification attempts (`verify_delivery_pin` RPC).
- **Evening Delivery Windows & Urgent Requests:** 1-hour IST slots (17:00–22:00) or **Deliver Now!** prioritization.
- **Unattended-Package Radar:** Automatically highlights parcels open for more than 48 hours on `/hub`.
- **Search & Queue Filtering:** Live filtering by tracking number, email, room, or carrier on `/hub` and `/dispatch`.
- **Legal & DPDP Act (2023) Compliance:** `/privacy`, `/terms`, `/cookies`, persistent consent banner/preferences modal (`ConsentBanner`), strict cookie inventory, and zero third-party analytics trackers.
