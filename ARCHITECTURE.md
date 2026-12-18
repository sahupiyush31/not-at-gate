# Architecture — Not At Gate

## 1. Technology Stack
- **Framework:** Next.js 15 (`App Router`, React 19, TypeScript)
- **Styling & Animation:** Tailwind CSS v4, `sakura-rain` (interactive falling petal canvas), Framer Motion (toast transitions)
- **Backend & Database:** Supabase (PostgreSQL, Row-Level Security, Realtime, Auth OTP/Magic Link, Security-Definer RPCs)
- **Validation & Security:** Zod (API payload schemas), Node `crypto` AES-256-GCM (PIN encryption)
- **Notifications:** Resend (transactional email), Telegram Bot API (optional staff hub alerts)
- **Testing & Tooling:** Node built-in test runner (`node --test`), `tsc --noEmit`, ESLint (`next lint`)

## 2. Folder & File Structure
```text
src/
├── app/
│   ├── layout.tsx                  # Root layout, SakuraCanvas, ToastProvider, ConsentBanner
│   ├── page.tsx                    # Public landing page
│   ├── not-found.tsx               # Custom 404 page
│   ├── (auth)/login/               # Passwordless email + 6-digit OTP sign-in
│   ├── auth/callback/route.ts      # Supabase PKCE code exchange & role redirect
│   ├── (student)/dashboard/        # Resident parcel dashboard, PIN reveal, slot & urgent actions
│   ├── (caretaker)/hub/            # Caretaker intake form, >48h radar, runner batch dispatch
│   ├── (runner)/dispatch/          # Runner prioritized queue & 4-digit PIN keypad modal
│   ├── (admin)/staff/              # Super Admin staff approvals, hostel hubs, aggregate KPIs
│   ├── pending/                    # Holding page for pending_staff accounts
│   ├── privacy/ terms/ cookies/    # Legal & DPDP Act 2023 compliance pages
│   └── api/
│       ├── hub/intake/route.ts     # Caretaker intake API (generates & encrypts PIN)
│       ├── parcels/[id]/pin/       # Recipient-only PIN decryption endpoint
│       └── notifications/route.ts  # Role-gated Resend + Telegram notification dispatcher
├── components/
│   ├── dashboards/                 # Client interactive consoles per role
│   ├── layout/                     # BrandMark (clickable logo), AppShell, SiteFooter
│   ├── legal/                      # ConsentBanner & LegalPageShell
│   └── ui/                         # SakuraCanvas, StatusBadge, ToastProvider
├── lib/
│   ├── auth/require-role.ts        # Server-side role guard & home path resolver
│   ├── notifications/              # resend.ts & telegram.ts helpers
│   ├── security/                   # pin.ts (AES-256-GCM) & pin.test.mjs
│   └── supabase/                   # Browser, Server, and Service-Role clients
├── middleware.ts                   # Refreshes Supabase Auth session cookies per request
└── types/database.ts               # Shared TypeScript interfaces for tables & RPCs

supabase/migrations/
├── 0001_campus_drop.sql            # Schema, enums, triggers, RPCs, RLS policies
├── 0002_service_role_grants.sql    # SELECT grants for service_role server queries
└── 0003_open_to_all.sql            # Opens default sign-up role to any valid email
```

## 3. Data & Request Flow
1. **Auth & Session:** User signs in at `/login` via Supabase OTP/Magic Link -> `/auth/callback` exchanges code -> `middleware.ts` refreshes cookies -> `requireRole()` checks `public.profiles.role` and routes to `/dashboard`, `/hub`, `/dispatch`, `/staff`, or `/pending`.
2. **Parcel Intake:** Caretaker submits form on `/hub` -> `POST /api/hub/intake` validates with Zod, generates/encrypts 4-digit PIN (`PIN_ENCRYPTION_KEY`), calls `intake_parcel` RPC, and sends email/Telegram alerts.
3. **Scheduling & Priority:** Resident books a 1-hour slot (`book_delivery_slot` RPC) or triggers **Deliver Now!** (`request_deliver_now` RPC). Caretaker batch-assigns parcels (`assign_parcel_to_runner` RPC).
4. **Handoff Verification:** Runner enters the 4-digit PIN on `/dispatch` -> `verify_delivery_pin` RPC checks expiry/lockout, marks parcel `delivered`, and logs `parcel_events`.
5. **Security Boundary:** RLS restricts residents to their own parcels, runners/caretakers to assigned hostels, and `super_admin` to staff/hostel metadata only (never student parcel timelines or PINs).
