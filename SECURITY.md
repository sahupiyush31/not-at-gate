# Security Posture & Hardening — Not At Gate

This document records the security architecture, audit findings from the pre-Gatey review, remediations implemented in **Phase 9**, and the security rules governing the upcoming **Gatey** voice AI integration.

## Security Architecture Summary

- **Authentication:** Passwordless Google OAuth via Supabase Auth (`@supabase/ssr`). Session cookies are refreshed in `src/middleware.ts` and validated server-side with `supabase.auth.getUser()`.
- **Authorization & 180-Day KYC Gate:** Enforced in **three layers**:
  1. Server Component page guards (`requireRole()` in `src/lib/auth/require-role.ts`).
  2. API Route handlers (`isAccountApprovedAndCurrent(profile)` in `/api/hub/intake`, `/api/hub/recipients`, `/api/hub/pickup/verify`, `/api/parcels/[id]/pin`, `/api/parcels/consolidate`, `/api/notifications`, `/api/verification/document`).
  3. PostgreSQL Row-Level Security helpers (`private.current_role()` and `private.is_staff_assigned_to_hostel()` updated to `180 days` in `supabase/migrations/0009_semester_enhancements.sql`) and `SECURITY DEFINER` RPCs (`request_deliver_now`, `request_self_pickup`, `book_delivery_slot`, `verify_delivery_pin`, `verify_desk_pickup_pin`, `intake_parcel`, `assign_parcel_to_runner`).
- **PIN Protection:** 4-digit handoff PINs are generated with `crypto.randomInt(0, 10000)`, stored as both a bcrypt hash (`pin_hash`) and **versioned** AES-256-GCM ciphertext (`v1:<iv>:<tag>:<ciphertext>`, backward-compatible with legacy dot-delimited payloads and supporting `PIN_ENCRYPTION_KEYS` rotation) in `public.parcel_secrets` (zero `anon`/`authenticated` grants), decrypted only for the owning student via `GET /api/parcels/[id]/pin`, and locked for 15 minutes after 5 failed attempts. Failed attempts are logged as `delivery_attempted` events in `public.parcel_events`.
- **KYC Document Storage:** Private Supabase Storage bucket `verification-documents` (5 MB max, JPEG/PDF magic-byte validated). Direct `authenticated` writes to `public.verification_documents` are revoked; uploads/replacements go exclusively through `POST /api/verification/submit`. Signed view URLs expire in 60 seconds and are issued only after verifying DB record existence and ownership/admin role.
- **Role Auditability:** `public.role_audit_log` records every role change made via `admin_set_staff_role` (`actor_id`, `target_user_id`, `old_role`, `new_role`, `created_at`). Routine admin actions cannot demote an existing `super_admin` or promote an unverified `pending_staff` user without documents on file.
- **Rate Limiting & Security Headers:** Per-user sliding-window rate limiting (`src/lib/security/rate-limit.ts`) protects sensitive API routes, and `next.config.ts` sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`, and `Permissions-Policy` (`camera=(self), microphone=(self)` for AWB scanning and Gatey).

## Audit Findings & Remediation Status

| ID | Severity | Finding | Status | Fix Location |
|---|---|---|---|---|
| **SEC-01** | HIGH | 7-day KYC expiry & approval status missing from API routes, RLS helpers, and `request_deliver_now` | **Fixed** | `0007_security_hardening.sql`, `/api/hub/intake`, `/api/parcels/[id]/pin`, `/api/notifications`, `/api/verification/document` |
| **SEC-02** | HIGH | Arbitrary email relay & unvalidated Telegram alerts in `/api/notifications` | **Fixed** | `src/app/api/notifications/route.ts` (strict DB ownership & metadata lookup) |
| **SEC-03** | MEDIUM | `super_admin` demotion & unverified promotion in `admin_set_staff_role`, no role audit log | **Fixed** | `0007_security_hardening.sql` (`role_audit_log` + RPC guards) |
| **SEC-04** | MEDIUM | Super Admin `profiles` SELECT expanded to students in migration `0005` | **Documented / Guarded for Gatey** | `parcels`, `delivery_slots`, `parcel_events`, `parcel_secrets` remain blocked from `super_admin`; Gatey admin tools must remain aggregate-only (`admin_system_health`). |
| **SEC-05** | MEDIUM | Non-atomic KYC document deletion before new uploads succeeded | **Fixed** | `src/app/api/verification/submit/route.ts` (upload new first, rollback on error, delete old last) |
| **SEC-06** | LOW | Document signed-URL route relied on path string splitting only | **Fixed** | `src/app/api/verification/document/route.ts` (strict regex, backslash block, RLS DB lookup) |
| **SEC-07** | LOW | Missing HTTP security headers & API rate limiting | **Fixed** | `next.config.ts`, `src/lib/security/rate-limit.ts` |
| **INFO-01** | INFO | Failed PIN attempts did not emit `delivery_attempted` events | **Fixed** | `0007_security_hardening.sql` (`verify_delivery_pin`) |
| **INFO-02** | INFO | Encrypted PIN payload has no key-version prefix for zero-downtime key rotation | **Fixed** | `src/lib/security/pin.ts` (`v1:<iv>:<tag>:<ciphertext>` + `PIN_ENCRYPTION_KEYS`) |

## Gatey Voice AI Security Rules (Implemented Architecture)

The **self-hosted** Voqalize agent (`Gatey`, `en-IN` / `kn-IN`, powered by **Google Gemini** in `gatey-brain/brain.py`) enforces:
1. Never holds `SUPABASE_SERVICE_ROLE_KEY` or `PIN_ENCRYPTION_KEY`.
2. Sessions start exclusively via server-side `POST /api/voqalize/connect` using `VOQALIZE_SECRET_KEY` (`sk_`), setting `config.record: false`.
3. Landing-page unauthenticated visitors receive a restricted `guest` session (`user_id: null, role: "guest", approved: false`) rate-limited per IP (5 connects/min); signed-in users get server-verified opaque IDs (`user_id`, `role`, `approved`, `preferred_language`) rate-limited per user (10 connects/min).
4. Never trusts a spoken user ID, email, or role claim.
5. Scrubs spoken 4+ digit runs (English & Kannada digit words) in `on_user_message` before the LLM sees them; never asks for, reads aloud, or accepts spoken passwords, OTPs, or 4-digit handoff PINs.
6. Keeps `verify_delivery_pin` strictly inside the web UI keypad modal.
7. Migration `0007_security_hardening.sql` has been executed and verified in the live Supabase SQL Editor (2026-12-29).
