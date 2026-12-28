# Architecture — Not At Gate

## 1. Technology Stack
- **Runtime:** Node.js `>=26.15.1` (pinned via `package.json`, `.node-version`, `.nvmrc`)
- **Framework:** Next.js 15 (`App Router`, React 19, TypeScript)
- **Styling & Animation:** Tailwind CSS v4 (iOS 26–inspired Liquid Glass over fixed `/logo.png` backdrop), `sakura-rain`, Framer Motion
- **Backend & Database:** Supabase (Google & Outlook OAuth, PostgreSQL, Row-Level Security, Private Storage, Realtime, Security-Definer RPCs)
- **Validation & Security:** Zod, Node `crypto` AES-256-GCM (PIN encryption), magic-byte JPEG/PDF validation, 60s signed Storage URLs
- **Notifications:** Resend (transactional email), Telegram Bot API (optional staff hub alerts)
- **Testing & Tooling:** Node built-in test runner (`node --test`), `tsc --noEmit`, ESLint (`next lint`)

## 2. Folder & File Structure
```text
src/
├── app/
│   ├── layout.tsx                        # Root layout, fixed logo backdrop, SakuraCanvas, ConsentBanner
│   ├── page.tsx                          # Public landing page
│   ├── not-found.tsx                     # Custom 404 page
│   ├── (auth)/login/                     # Role selector + Google & Outlook OAuth sign-in
│   ├── auth/callback/route.ts            # Public-origin-aware OAuth callback & role/KYC router
│   ├── auth/confirmed/page.tsx           # "Email confirmed. You can login now" screen
│   ├── (student)/dashboard/              # Resident parcel dashboard, PIN reveal, slot & urgent actions
│   ├── (caretaker)/hub/                  # Caretaker intake form, >48h radar, runner batch dispatch
│   ├── (runner)/dispatch/                # Runner prioritized queue & 4-digit PIN keypad modal
│   ├── (admin)/staff/                    # Super Admin KYC review, approvals, hubs, aggregate KPIs
│   ├── pending/                          # Strict "Approval Pending" & 7-day KYC upload gate
│   ├── privacy/ terms/ cookies/          # Legal & DPDP Act 2023 compliance pages
│   └── api/
│       ├── hub/intake/route.ts           # Caretaker intake API (generates & encrypts PIN)
│       ├── parcels/[id]/pin/             # Recipient-only PIN decryption endpoint
│       ├── verification/submit/route.ts  # Validates JPEG/PDF + 18+, deletes old docs, uploads new
│       ├── verification/document/route.ts# Issues 60s signed URLs for owner or super_admin
│       └── notifications/route.ts        # Role-gated Resend + Telegram notification dispatcher
├── components/
│   ├── dashboards/                       # Client consoles for Student, Caretaker, Runner, Admin, Pending
│   ├── layout/                           # BrandMark (clickable logo), AppShell, SiteFooter
│   ├── legal/                            # ConsentBanner & LegalPageShell
│   └── ui/                               # SakuraCanvas, StatusBadge, ToastProvider
├── lib/
│   ├── auth/require-role.ts              # Server-side role, approval & 7-day KYC guard
│   ├── data/hostels.ts                   # Cached active hostels lookup (unstable_cache)
│   ├── notifications/                    # resend.ts & telegram.ts helpers
│   ├── security/                         # pin.ts, kyc.ts, rate-limit.ts + *.test.mjs
│   └── supabase/                         # Browser, Server, and Service-Role clients
├── middleware.ts                         # Refreshes Supabase session cookies when auth cookie exists
└── types/database.ts                     # Shared TypeScript interfaces for tables & RPCs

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
1. **Auth & Approval Gate:** User selects role at `/login` and signs in via Google or Outlook -> `/auth/callback` exchanges code -> `requireRole()` checks `isAccountApprovedAndCurrent(profile)` (`verification_status === 'approved'` and `documents_submitted_at` within 7 days). Anyone unapproved or expired is routed to `/pending` (**Approval Pending**).
2. **KYC Upload & Cleanup:** User uploads JPEG/PDF documents on `/pending` -> `POST /api/verification/submit` deletes all prior files and DB rows for `user_id`, validates magic bytes and 18+ age (for staff), stores new files in private bucket `verification-documents`, and sets `verification_status = 'pending'`.
3. **Admin Review:** Super Admin views `/staff` -> clicks private signed document links (`GET /api/verification/document`) -> clicks **Approve** (or assigns **Student**, **Runner**, **Caretaker**, **Super Admin**) or **Revoke** (instantly removes from list).
4. **Parcel Handoff:** Caretaker logs parcel (`POST /api/hub/intake`) and dispatches to runner -> Student books slot or taps **Deliver Now!** -> Runner verifies 4-digit PIN (`verify_delivery_pin` RPC).

## 4. Planned Voice AI Architecture (Gatey — Self-Hosted Voqalize Agent)
- **Voqalize Agent:** `Gatey` (`06b3171e-034f-7ab4-8000-f9fe4c8c00e4`), Organization `hq8OZfCR`, languages `en-IN` and `kn-IN`, character `priya`, recording `false`.
- **Trust Boundary:** Authenticated Browser → Next.js `POST /api/voqalize/connect` (validates Supabase user + `isAccountApprovedAndCurrent`, calls `sessions.connect` with server-only `sk_`) → Voqalize Runtime → Self-hosted Python brain (`voqalize-agent-sdk`) → Least-privilege user-scoped APIs/RPCs.
- **Zero-Secret Rule:** Gatey never holds `SUPABASE_SERVICE_ROLE_KEY`, never decrypts or reads PINs aloud, and never trusts spoken identity claims. See [SECURITY.md](./SECURITY.md).
