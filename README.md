# Not At Gate

A free, real-time parcel intake and room handoff web app for hostels, PGs, and residential campuses — featuring **Gatey**, a draggable, multilingual (**English & Kannada**) voice AI assistant powered by **Voqalize** and **Google Gemini**.

## Roles & Verification

- **Landing / Guests (`/`):** Can browse Not At Gate and talk to **Gatey** (`guest` mode, zero private data access, rate-limited per IP).
- **Student (`/dashboard`):** View incoming parcels, optional **exterior parcel/AWB photo thumbnail** (60s signed URL from private storage), receive in-app & optional browser/Telegram **warehouse reminders** (plus 30-min pre-delivery reminders with 1-tap button), save **default Hostel & Room settings**, reveal 4-digit handoff PIN, schedule **any custom date & 1-hour window (15-min increments, IST)**, tap **I collected it**, request **Collect at Hub / Reception** self-pickup, or request an urgent drop. **`@stud.snpsu.edu.in` Google accounts are auto-approved as Students immediately**; other students require **Student ID Card** (mandatory) and optional **Fee Receipt** / **Aadhaar Card**.
- **Warehouse Caretaker (`/hub`):** Dual intake with **manual lookup/autocomplete** (phone, roll no., room, name, or email — auto-filling saved hostel & room defaults), **zero-cost web camera AWB/QR scanner** (`BarcodeDetector` + `@zxing/library` fallback), and optional **parcel/AWB photo capture** stored in private Supabase Storage. Verify **Desk Self-Pickup** 4-digit PINs directly, monitor parcels open for >48h, and batch-dispatch to runners. Must be **18+** with mandatory **PAN Card** and **Aadhaar Card**.
- **Delivery Runner (`/dispatch`):** View active drops clustered hierarchically by **Hostel Building → Floor → Room Number** (urgent requests pinned first; **Batch PIN** badges on consolidated drops) and complete handoffs by verifying the recipient's 4-digit PIN. Must be **18+** with mandatory **PAN Card** and **Aadhaar Card**.
- **Super Admin (`/staff`):** Review uploaded KYC documents via 60s private signed URLs, approve or revoke users, assign roles (audited in `role_audit_log`), and manage hostel hubs.
- **Approval Gate (`/pending`):** Non-admin users without auto-approval see **Approval Pending** until approved by the Super Admin, and must re-upload verification documents every **180 days (one academic semester)**.

## Gatey Voice AI Assistant

- **Character & Face:** **Priya** — official portrait & live lip-synced WebGL 2 avatar loaded directly from Voqalize CDN via `@voqalize/avatar`.
- **Global & Draggable:** Floating button visible on **every page** (including the landing page). Drag anywhere on screen; position persists in `localStorage`.
- **Languages:** Bilingual **English (`en-IN`) and Kannada (`kn-IN`)** on both listening (`audira-multi` STT supporting live code-switching) and speaking (`aurivox-1/priya` native voice), with a **scrollable live transcript bar** showing exact English/Kannada text for both user and Gatey turns, saved to `profiles.preferred_language`.
- **Self-Hosted Brain (`gatey-brain/`):** Python service using `voqalize-agent-sdk[gemini]==0.18.0` (**Google Gemini** free tier) connected over Voqalize **Cortex**, with a built-in HTTP health server for free Render Web Service hosting.

## Tech Stack

- Node.js `>=26.15.1` & Python `3.12+` (for `gatey-brain/`)
- Next.js 15 (App Router, React 19, TypeScript)
- Tailwind CSS v4 + `sakura-rain` + Framer Motion
- Supabase (Google OAuth, PostgreSQL, Row-Level Security, Private Storage, Realtime)
- Voqalize (`@voqalize/client-transport`, `@voqalize/avatar`, `voqalize-agent-sdk[gemini]`)
- Telegram Bot API (free per-student 1-tap parcel alerts + optional staff alerts) + in-app / optional browser warehouse reminders

## Local Setup

1. Install web dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your Supabase, Voqalize, and 32-byte base64 `PIN_ENCRYPTION_KEY`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
3. Run the SQL migrations in `supabase/migrations/` (`0001` through `0007`) in your Supabase SQL Editor.
4. Start the web app:
   ```bash
   npm run dev
   ```
5. *(Optional)* Run Gatey's brain locally:
   ```bash
   cd gatey-brain
   pip install -r requirements.txt
   copy .env.example .env
   python brain.py
   ```
6. Run verification checks:
   ```bash
   npm test && npm run typecheck && npm run lint && npm run build
   ```

## Deploying on Render (Free Tier)

### 1. Main Web Service (`not-at-gate`)
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm run start`
- **Env Vars:** All variables from `.env.example` (including `VOQALIZE_AGENT_ID`, `VOQALIZE_SECRET_KEY`, `VOQALIZE_CORTEX_URL`).
- **Supabase OAuth:** Set **Site URL** to your Render URL and add `<your-render-url>/auth/callback` under **Redirect URLs**. Enable the **Google** provider.

### 2. Gatey Brain Free Web Service (`gatey-brain`)
- **Root Directory:** `gatey-brain`
- **Runtime:** `Python 3`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `python brain.py`
- **Instance Type:** Free
- **Env Vars:** `VOQALIZE_AGENT_SECRET`, `VOQALIZE_CORTEX_URL`, `GEMINI_API_KEY` (free from [aistudio.google.com/apikey](https://aistudio.google.com/apikey)).

## Documentation

- [PRD.md](./PRD.md) — Product requirements, roles, and Gatey UX
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System flow, folder structure, and Gatey architecture
- [DESIGN.md](./DESIGN.md) — Visual palette, UI guidelines, and floating widget design
- [SECURITY.md](./SECURITY.md) — Security posture, audit remediations, and Gatey security rules
- [MEMORY.md](./MEMORY.md) — Full project changelog (Phases 1–20)
- [gatey-brain/README.md](./gatey-brain/README.md) — Gatey Python brain setup and deployment
