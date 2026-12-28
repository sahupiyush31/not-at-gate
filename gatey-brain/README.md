# Gatey Brain (Self-Hosted Voqalize Agent — Google Gemini)

This is the self-hosted Python voice brain for **Gatey** (`06b3171e-034f-7ab4-8000-f9fe4c8c00e4`), powered by **Google Gemini** (`GeminiBrain`) and connected to Voqalize over the **Cortex** outbound WebSocket relay.

## Security Model
- Receives verified `user_id`, `role`, `approved`, and `preferred_language` strictly from `session.init` (set by Not At Gate's authenticated `POST /api/voqalize/connect` route).
- Never holds `SUPABASE_SERVICE_ROLE_KEY` or `PIN_ENCRYPTION_KEY`.
- Scrubs spoken 4+ digit runs (English & Kannada) before the LLM sees them.
- Supports English (`en-IN`) and Kannada (`kn-IN`) with fixed greetings.

## Run Locally

```bash
cd gatey-brain
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
# Fill in VOQALIZE_AGENT_SECRET and GEMINI_API_KEY in .env
python brain.py
```

Leave `brain.py` running while talking to Gatey from Not At Gate or the Voqalize Playground.

## Deploying on Render (Free Web Service)
`brain.py` runs a tiny built-in HTTP health server on `$PORT` (default `10000`) returning `{"status":"ok","agent":"gatey"}`, so you can deploy it on Render's **Free Web Service** tier (no paid Background Worker needed).

1. Create a **Web Service** (Free plan) pointing to this repo with Root Directory `gatey-brain`.
2. **Runtime:** `Python 3`
3. **Build Command:** `pip install -r requirements.txt`
4. **Start Command:** `python brain.py`
5. Add environment variables: `VOQALIZE_AGENT_SECRET`, `VOQALIZE_CORTEX_URL`, and `GEMINI_API_KEY`.
