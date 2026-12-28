# Not At Gate

A real-time parcel intake and room handoff web app for hostels, PGs, and residential campuses. Residents have packages logged at the desk and delivered to their room in the evening or on urgent request, verified with a 4-digit PIN.

## Roles & Verification

- **Student (`/dashboard`):** View incoming parcels, reveal 4-digit handoff PIN, book a 1-hour evening delivery window (5 PM–10 PM IST), or request an urgent drop. Requires **Student ID Card** (mandatory) and optional **Fee Receipt** / **Aadhaar Card**.
- **Warehouse Caretaker (`/hub`):** Log incoming packages by recipient email, monitor parcels open for more than 48 hours, and batch-dispatch to runners. Must be **18+** with mandatory **PAN Card** and **Aadhaar Card**.
- **Delivery Runner (`/dispatch`):** View assigned drops (urgent requests pinned at the top) and complete handoffs by verifying the recipient's 4-digit PIN. Must be **18+** with mandatory **PAN Card** and **Aadhaar Card**.
- **Super Admin (`/staff`):** Review uploaded KYC documents via 60s private signed URLs, approve or revoke users, assign roles (including Super Admin), and manage hostel hubs.
- **Approval Gate (`/pending`):** All non-admin users see **Approval Pending** until approved by the Super Admin, and must re-upload verification documents every 7 days (previous files are deleted automatically).

## Tech Stack

- Node.js `>=26.15.1`
- Next.js 15 (App Router, TypeScript)
- Tailwind CSS v4 + `sakura-rain`
- Supabase (Google & Outlook OAuth, PostgreSQL, Row-Level Security, Private Storage, Realtime)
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
3. Run the SQL migrations in `supabase/migrations/` (`0001` through `0007`) in your Supabase SQL Editor.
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
5. Enable **Google** and **Azure (Outlook)** OAuth providers in **Supabase → Authentication → Providers**.

## Documentation

- [PRD.md](./PRD.md) — Product requirements and user roles
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System flow and folder structure
- [DESIGN.md](./DESIGN.md) — Visual palette and UI guidelines
- [SECURITY.md](./SECURITY.md) — Security posture, audit remediations, and Gatey rules
- [MEMORY.md](./MEMORY.md) — Project changelog
