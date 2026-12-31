-- Phase 16: Free per-student Telegram Bot alerts (1-tap deep-link connection).
-- Safe to run multiple times (idempotent).

alter table public.profiles
  add column if not exists telegram_chat_id text,
  add column if not exists telegram_connect_token text,
  add column if not exists telegram_connect_expires_at timestamptz;

create unique index if not exists idx_profiles_telegram_connect_token
  on public.profiles (telegram_connect_token)
  where telegram_connect_token is not null;

-- Prevent clients from directly editing Telegram binding columns; updates happen
-- exclusively through authenticated server API routes and the verified webhook.
revoke update (telegram_chat_id, telegram_connect_token, telegram_connect_expires_at)
  on public.profiles from authenticated, anon;
