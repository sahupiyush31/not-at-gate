# Security Posture & Hardening — Not At Gate

This document records the security architecture, audit findings from the pre-Gatey review, remediations implemented in **Phase 9**, and the security rules governing the upcoming **Gatey** voice AI integration.

## Security Architecture Summary

- **Authentication:** Passwordless Google & Outlook OAuth via Supabase Auth (`@supabase/ssr`). Session cookies are refreshed in `src/middleware.ts` and validated server-side with `supabase.auth.getUser()`.
- **Authorization & 7-Day KYC Gate:** Enforced in **three layers**:
  1. Server Component page guards (`requireRole()` in `src/lib/auth/require-role.ts`).
  2. API Route handlers (`isAccountApprovedAndCurrent(profile)` in `/api/hub/intake`, `/api/parcels/[id]/pin`, `/api/notifications`, `/api/verification/document`).
  3. PostgreSQL Row-Level Security helpers (`private.current_role()` and `private.is_staff_assigned_to_hostel()` in `supabase/migrations/0007_security_hardening.sql`) and `SECURITY DEFINER` RPCs (`request_deliver_now`, `book_delivery_slot`, `verify_delivery_pin`, `intake_parcel`, `assign_parcel_to_runner`).
- **PIN Protection:** 4-digit handoff PINs are generated with `crypto.randomInt(0, 10000)`, stored as both a bcrypt hash (`pin_hash`) and AES-256-GCM ciphertext (`pin_ciphertext`) in `public.parcel_secrets` (zero `anon`/`authenticated` grants), decrypted only for the owning student via `GET /api/parcels/[id]/pin`, and locked for 15 minutes after 5 failed attempts. Failed attempts are logged as `delivery_attempted` events in `public.parcel_events`.
- **KYC Document Storage:** Private Supabase Storage bucket `verification-documents` (5 MB max, JPEG/PDF magic-byte validated). Direct `authenticated` writes to `public.verification_documents` are revoked; uploads/replacements go exclusively through `POST /api/verification/submit`. Signed view URLs expire in 60 seconds and are issued only after verifying DB record existence and ownership/admin role.
- **Role Auditability:** `public.role_audit_log` records every role change made via `admin_set_staff_role` (`actor_id`, `target_user_id`, `old_role`, `new_role`, `created_at`). Routine admin actions cannot demote an existing `super_admin` or promote an unverified `pending_staff` user without documents on file.
- **Rate Limiting & Security Headers:** Per-user sliding-window rate limiting (`src/lib/security/rate-limit.ts`) protects sensitive API routes, and `next.config.ts` sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`, and `Permissions-Policy` (allowing `microphone=(self)` for Gatey).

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
| **INFO-02** | INFO | Encrypted PIN payload has no key-version prefix for zero-downtime key rotation | **Open (Backlog)** | Planned when PIN key rotation is needed |

## Gatey Voice AI Security Rules (Target Architecture)

When connecting the **self-hosted** Voqalize agent (`Gatey`, `en-IN` / `kn-IN`):
1. Never give Gatey `SUPABASE_SERVICE_ROLE_KEY` or `PIN_ENCRYPTION_KEY`.
2. Start sessions only from an authenticated server route using Voqalize `sk_` key and pass only opaque IDs (`user_id`, `role`, `preferred_language`) in `session.init`.
3. Never trust a spoken user ID, email, or role claim.
4. Never ask for, read aloud, or accept spoken passwords, OTPs, or 4-digit handoff PINs.
5. Keep `verify_delivery_pin` strictly inside the web UI keypad modal.
6. Confirm before consequential actions (`book_delivery_slot`, `request_deliver_now`) and report success only after the authorized backend confirms it.
7. Run migration `0007_security_hardening.sql` in Supabase SQL Editor before enabling live public Gatey traffic.
