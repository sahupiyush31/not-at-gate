# Not At Gate

A real-time parcel intake and room handoff web app for hostels, PGs, and residential campuses. Instead of waiting at the main gate for couriers, residents have packages logged at the desk and delivered to their room in the evening or on urgent request, verified with a 4-digit PIN.

## Roles

- **Resident (`/dashboard`):** View incoming parcels, reveal your 4-digit handoff PIN, book a 1-hour evening delivery window (5 PM–10 PM IST), or request an urgent drop.
- **Warehouse Caretaker (`/hub`):** Log incoming packages by recipient email, monitor parcels open for more than 48 hours, and batch-dispatch to runners.
- **Delivery Runner (`/dispatch`):** View assigned drops (urgent requests pinned at the top) and complete handoffs by verifying the recipient's 4-digit PIN.
- **Super Admin (`/staff`):** Manage hostel hubs, approve caretaker/runner accounts, and view aggregate counts without accessing private parcel timelines or PINs.

## Tech Stack

- Next.js 15 (App Router, TypeScript)
- Tailwind CSS v4 + `sakura-rain`
- Supabase (Auth OTP/Magic Link, PostgreSQL, Row-Level Security, Realtime)
- Resend (transactional email) & Telegram Bot API (optional staff alerts)

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your Supabase keys and a 32-byte base64 `PIN_ENCRYPTION_KEY`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
3. Run the SQL migrations in `supabase/migrations/` (`0001_campus_drop.sql`, `0002_service_role_grants.sql`, `0003_open_to_all.sql`) in your Supabase SQL Editor.
4. Start the dev server:
   ```bash
   npm run dev
   ```
5. Run checks:
   ```bash
   npm test && npm run typecheck && npm run lint && npm run build
   ```

## Deploying on Render

1. Create a **Web Service** on Render connected to this repository.
2. Set **Build Command** to `npm install && npm run build` and **Start Command** to `npm run start`.
3. Add the environment variables from `.env.example` in Render's **Environment** tab (generate a fresh `PIN_ENCRYPTION_KEY` and set `NEXT_PUBLIC_SITE_URL` to your Render URL).
4. In **Supabase → Authentication → URL Configuration**, set **Site URL** to your Render URL and add `<your-render-url>/auth/callback` under **Redirect URLs**.

## Documentation

- [PRD.md](./PRD.md) — Product requirements and user roles
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System flow and folder structure
- [DESIGN.md](./DESIGN.md) — Visual palette and UI guidelines
- [MEMORY.md](./MEMORY.md) — Project changelog
