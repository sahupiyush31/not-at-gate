-- Campus Drop baseline schema. PostgreSQL 15-compatible.
-- Run in the Supabase SQL Editor as the project database owner.

create extension if not exists pgcrypto;
create schema if not exists private;

-- -------------------------------------------------------------------
-- ENUMS
-- -------------------------------------------------------------------

do $$ begin
  create type public.user_role as enum (
    'student',
    'pending_staff',
    'delivery_runner',
    'caretaker',
    'super_admin'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.parcel_status as enum (
    'received',
    'ready_for_dispatch',
    'in_transit',
    'delivered',
    'exception',
    'cancelled'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.slot_status as enum (
    'booked',
    'completed',
    'cancelled'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.parcel_event_type as enum (
    'intake',
    'slot_booked',
    'urgent_requested',
    'runner_assigned',
    'delivery_attempted',
    'delivered',
    'exception',
    'cancelled'
  );
exception when duplicate_object then null;
end $$;

-- -------------------------------------------------------------------
-- TABLES
-- -------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text,
  role public.user_role not null default 'pending_staff',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hostels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  building_code text not null unique,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hostel_staff_assignments (
  user_id uuid not null references public.profiles(id) on delete cascade,
  hostel_id uuid not null references public.hostels(id) on delete cascade,
  assignment_role public.user_role not null
    check (assignment_role in ('delivery_runner', 'caretaker')),
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, hostel_id, assignment_role)
);

create table if not exists public.parcels (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id),
  recipient_email text not null,
  hostel_id uuid not null references public.hostels(id),
  room_label text not null,
  tracking_number text not null,
  carrier text,
  status public.parcel_status not null default 'received',
  runner_id uuid references public.profiles(id) on delete set null,
  urgent_requested_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  dispatched_at timestamptz,
  delivered_at timestamptz,
  constraint parcels_tracking_not_blank check (length(trim(tracking_number)) > 0),
  constraint parcels_room_not_blank check (length(trim(room_label)) > 0)
);

create table if not exists public.delivery_slots (
  id uuid primary key default gen_random_uuid(),
  parcel_id uuid not null references public.parcels(id) on delete cascade,
  student_id uuid not null references public.profiles(id),
  hostel_id uuid not null references public.hostels(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.slot_status not null default 'booked',
  created_at timestamptz not null default now(),
  constraint delivery_slots_one_hour check (ends_at - starts_at = interval '1 hour'),
  constraint delivery_slots_positive_time check (ends_at > starts_at)
);

create table if not exists public.parcel_events (
  id uuid primary key default gen_random_uuid(),
  parcel_id uuid not null references public.parcels(id) on delete cascade,
  student_id uuid not null references public.profiles(id),
  hostel_id uuid not null references public.hostels(id),
  actor_id uuid references public.profiles(id) on delete set null,
  event_type public.parcel_event_type not null,
  created_at timestamptz not null default now()
);

-- Only server-side code and SECURITY DEFINER functions may access this table.
-- pin_hash is a one-way bcrypt hash (pgcrypto crypt); pin_ciphertext is
-- AES-256-GCM ciphertext created by the Next.js server using a secret key.
create table if not exists public.parcel_secrets (
  parcel_id uuid primary key references public.parcels(id) on delete cascade,
  pin_hash text not null,
  pin_ciphertext text not null,
  pin_expires_at timestamptz not null,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  locked_until timestamptz,
  rotated_at timestamptz not null default now()
);

-- -------------------------------------------------------------------
-- INDEXES
-- -------------------------------------------------------------------

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_assignments_hostel_role
  on public.hostel_staff_assignments(hostel_id, assignment_role);
create index if not exists idx_parcels_student_created
  on public.parcels(student_id, created_at desc);
create index if not exists idx_parcels_hostel_status
  on public.parcels(hostel_id, status, created_at desc);
create index if not exists idx_parcels_runner_status
  on public.parcels(runner_id, status);
create index if not exists idx_parcels_urgent
  on public.parcels(hostel_id, urgent_requested_at desc)
  where urgent_requested_at is not null;
create index if not exists idx_delivery_slots_student
  on public.delivery_slots(student_id, starts_at desc);
create index if not exists idx_delivery_slots_hostel_status
  on public.delivery_slots(hostel_id, status, starts_at);
create unique index if not exists uq_one_active_slot_per_parcel
  on public.delivery_slots(parcel_id)
  where status = 'booked';
create index if not exists idx_parcel_events_student_created
  on public.parcel_events(student_id, created_at desc);
create index if not exists idx_parcel_events_parcel_created
  on public.parcel_events(parcel_id, created_at desc);

-- -------------------------------------------------------------------
-- UPDATED_AT TRIGGER
-- -------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists hostels_set_updated_at on public.hostels;
create trigger hostels_set_updated_at
before update on public.hostels
for each row execute function public.set_updated_at();

drop trigger if exists parcels_set_updated_at on public.parcels;
create trigger parcels_set_updated_at
before update on public.parcels
for each row execute function public.set_updated_at();

-- -------------------------------------------------------------------
-- AUTOMATIC AUTH PROFILE + DOMAIN ROLE ASSIGNMENT
-- -------------------------------------------------------------------

create or replace function public.sync_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  inferred_role public.user_role;
begin
  if new.email is null then
    raise exception 'An email address is required for Campus Drop accounts';
  end if;

  if new.email ~* '^[^@]+@stud\.snpsu\.edu\.in$' then
    inferred_role := 'student'::public.user_role;
  else
    inferred_role := 'pending_staff'::public.user_role;
  end if;

  if tg_op = 'INSERT' then
    insert into public.profiles (id, email, display_name, role)
    values (
      new.id,
      lower(new.email),
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      inferred_role
    )
    on conflict (id) do update
      set email = excluded.email,
          updated_at = now();
  else
    update public.profiles
       set email = lower(new.email),
           role = case
             when role in ('student', 'pending_staff') then inferred_role
             else role
           end,
           updated_at = now()
     where id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists campus_drop_auth_user_insert on auth.users;
create trigger campus_drop_auth_user_insert
after insert on auth.users
for each row execute function public.sync_profile_from_auth();

drop trigger if exists campus_drop_auth_email_update on auth.users;
create trigger campus_drop_auth_email_update
after update of email on auth.users
for each row execute function public.sync_profile_from_auth();

-- -------------------------------------------------------------------
-- PRIVATE AUTHORIZATION HELPERS
-- -------------------------------------------------------------------

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.current_role()
returns public.user_role
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
  limit 1;
$$;

create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, private
as $$
  select coalesce(private.current_role() = 'super_admin'::public.user_role, false);
$$;

create or replace function private.is_staff_assigned_to_hostel(
  p_hostel_id uuid,
  p_assignment_role public.user_role default null
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1
      from public.hostel_staff_assignments a
      join public.profiles p on p.id = a.user_id
     where a.user_id = (select auth.uid())
       and a.hostel_id = p_hostel_id
       and p.role = a.assignment_role
       and (p_assignment_role is null or a.assignment_role = p_assignment_role)
  );
$$;

revoke all on function private.current_role() from public, anon;
revoke all on function private.is_super_admin() from public, anon;
revoke all on function private.is_staff_assigned_to_hostel(uuid, public.user_role) from public, anon;
grant execute on function private.current_role() to authenticated;
grant execute on function private.is_super_admin() to authenticated;
grant execute on function private.is_staff_assigned_to_hostel(uuid, public.user_role) to authenticated;

-- -------------------------------------------------------------------
-- NARROW, ROLE-CHECKED RPC FUNCTIONS
-- -------------------------------------------------------------------

-- Super admin can approve an external account as runner/caretaker, or revoke it
-- back to pending_staff. This function cannot create another super admin.
create or replace function public.admin_set_staff_role(
  p_user_id uuid,
  p_role public.user_role
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
begin
  if not private.is_super_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if p_role not in (
    'pending_staff'::public.user_role,
    'delivery_runner'::public.user_role,
    'caretaker'::public.user_role
  ) then
    raise exception 'Only pending_staff, delivery_runner, or caretaker can be assigned here';
  end if;

  update public.profiles
     set role = p_role
   where id = p_user_id
     and role in (
       'pending_staff'::public.user_role,
       'delivery_runner'::public.user_role,
       'caretaker'::public.user_role
     );

  if not found then
    raise exception 'Staff profile not found or role is not eligible';
  end if;

  if p_role = 'pending_staff'::public.user_role then
    delete from public.hostel_staff_assignments where user_id = p_user_id;
  end if;
end;
$$;

-- Link an already-approved runner/caretaker to a hostel building.
create or replace function public.admin_assign_staff_to_hostel(
  p_user_id uuid,
  p_hostel_id uuid,
  p_assignment_role public.user_role
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
begin
  if not private.is_super_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if p_assignment_role not in (
    'delivery_runner'::public.user_role,
    'caretaker'::public.user_role
  ) then
    raise exception 'Only runners and caretakers can be assigned to a hostel';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_user_id and role = p_assignment_role
  ) then
    raise exception 'The staff account must be approved for the selected role first';
  end if;

  if not exists (select 1 from public.hostels where id = p_hostel_id and is_active) then
    raise exception 'Hostel not found or inactive';
  end if;

  insert into public.hostel_staff_assignments
    (user_id, hostel_id, assignment_role, assigned_by)
  values
    (p_user_id, p_hostel_id, p_assignment_role, auth.uid())
  on conflict (user_id, hostel_id, assignment_role) do nothing;
end;
$$;

-- Caretaker intake: match a student by verified profile email, create the parcel,
-- create a short-lived PIN verifier, and store encrypted PIN ciphertext.
-- The Next.js server generates the random PIN and AES-256-GCM ciphertext.
create or replace function public.intake_parcel(
  p_student_email text,
  p_hostel_id uuid,
  p_room_label text,
  p_tracking_number text,
  p_carrier text,
  p_pin text,
  p_pin_ciphertext text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth, extensions
as $$
declare
  v_student_id uuid;
  v_student_email text;
  v_parcel_id uuid;
begin
  if not private.is_staff_assigned_to_hostel(
    p_hostel_id, 'caretaker'::public.user_role
  ) then
    raise exception 'Caretaker is not assigned to this hostel' using errcode = '42501';
  end if;

  if p_pin !~ '^[0-9]{4}$' or coalesce(length(p_pin_ciphertext), 0) < 20 then
    raise exception 'Invalid PIN material';
  end if;

  if coalesce(length(trim(p_tracking_number)), 0) = 0
     or coalesce(length(trim(p_room_label)), 0) = 0 then
    raise exception 'Tracking number and room are required';
  end if;

  select p.id, p.email
    into v_student_id, v_student_email
    from public.profiles p
   where p.email = lower(trim(p_student_email))
     and p.role = 'student'::public.user_role
   limit 1;

  if v_student_id is null then
    raise exception 'No active student account matches that email address';
  end if;

  insert into public.parcels (
    student_id, recipient_email, hostel_id, room_label,
    tracking_number, carrier, status, created_by
  ) values (
    v_student_id, v_student_email, p_hostel_id, trim(p_room_label),
    trim(p_tracking_number), nullif(trim(p_carrier), ''),
    'ready_for_dispatch'::public.parcel_status, auth.uid()
  ) returning id into v_parcel_id;

  insert into public.parcel_secrets (
    parcel_id, pin_hash, pin_ciphertext, pin_expires_at
  ) values (
    v_parcel_id,
    crypt(p_pin, gen_salt('bf')),
    p_pin_ciphertext,
    now() + interval '72 hours'
  );

  insert into public.parcel_events (
    parcel_id, student_id, hostel_id, actor_id, event_type
  ) values (
    v_parcel_id, v_student_id, p_hostel_id, auth.uid(),
    'intake'::public.parcel_event_type
  );

  return v_parcel_id;
end;
$$;

-- Student booking: only future, one-hour evening windows in India time.
create or replace function public.book_delivery_slot(
  p_parcel_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_student_id uuid;
  v_hostel_id uuid;
  v_slot_id uuid;
  v_local_start timestamp;
begin
  if auth.uid() is null or private.current_role() <> 'student'::public.user_role then
    raise exception 'Student authentication required' using errcode = '42501';
  end if;

  if p_ends_at - p_starts_at <> interval '1 hour' or p_starts_at <= now() then
    raise exception 'Choose a future one-hour delivery window';
  end if;

  v_local_start := p_starts_at at time zone 'Asia/Kolkata';
  if v_local_start::time < time '17:00' or v_local_start::time > time '21:00' then
    raise exception 'Delivery slots must begin between 17:00 and 21:00 IST';
  end if;

  select student_id, hostel_id
    into v_student_id, v_hostel_id
    from public.parcels
   where id = p_parcel_id and student_id = auth.uid()
     and status in ('ready_for_dispatch', 'in_transit');

  if v_student_id is null then
    raise exception 'Parcel not found or not eligible for scheduling';
  end if;

  insert into public.delivery_slots (
    parcel_id, student_id, hostel_id, starts_at, ends_at, status
  ) values (
    p_parcel_id, v_student_id, v_hostel_id, p_starts_at, p_ends_at,
    'booked'::public.slot_status
  ) returning id into v_slot_id;

  insert into public.parcel_events (
    parcel_id, student_id, hostel_id, actor_id, event_type
  ) values (
    p_parcel_id, v_student_id, v_hostel_id, auth.uid(),
    'slot_booked'::public.parcel_event_type
  );

  return v_slot_id;
end;
$$;

-- Student urgent handoff. Realtime subscribers receive the parcel UPDATE.
create or replace function public.request_deliver_now(p_parcel_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_hostel_id uuid;
begin
  update public.parcels
     set urgent_requested_at = now()
   where id = p_parcel_id
     and student_id = auth.uid()
     and status in ('ready_for_dispatch', 'in_transit')
  returning hostel_id into v_hostel_id;

  if v_hostel_id is null then
    raise exception 'Parcel not found or urgent delivery is unavailable';
  end if;

  insert into public.parcel_events (
    parcel_id, student_id, hostel_id, actor_id, event_type
  ) values (
    p_parcel_id, auth.uid(), v_hostel_id, auth.uid(),
    'urgent_requested'::public.parcel_event_type
  );
end;
$$;

-- Caretaker dispatches an eligible parcel to a runner assigned to the same hub.
create or replace function public.assign_parcel_to_runner(
  p_parcel_id uuid,
  p_runner_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_hostel_id uuid;
  v_student_id uuid;
begin
  select hostel_id, student_id
    into v_hostel_id, v_student_id
    from public.parcels
   where id = p_parcel_id
     and status in ('ready_for_dispatch', 'in_transit')
   for update;

  if v_hostel_id is null
     or not private.is_staff_assigned_to_hostel(v_hostel_id, 'caretaker'::public.user_role) then
    raise exception 'Caretaker is not authorized for this parcel' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles p
    join public.hostel_staff_assignments a on a.user_id = p.id
    where p.id = p_runner_id
      and p.role = 'delivery_runner'::public.user_role
      and a.hostel_id = v_hostel_id
      and a.assignment_role = 'delivery_runner'::public.user_role
  ) then
    raise exception 'Runner is not approved for this hostel';
  end if;

  update public.parcels
     set runner_id = p_runner_id,
         status = 'in_transit'::public.parcel_status,
         dispatched_at = coalesce(dispatched_at, now())
   where id = p_parcel_id;

  insert into public.parcel_events (
    parcel_id, student_id, hostel_id, actor_id, event_type
  ) values (
    p_parcel_id, v_student_id, v_hostel_id, auth.uid(),
    'runner_assigned'::public.parcel_event_type
  );
end;
$$;

-- Runner PIN verification. The plaintext PIN is compared to a one-way hash;
-- failed attempts are throttled and successful verification is one-time.
create or replace function public.verify_delivery_pin(
  p_parcel_id uuid,
  p_pin text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth, extensions
as $$
declare
  v_parcel public.parcels%rowtype;
  v_secret public.parcel_secrets%rowtype;
begin
  if auth.uid() is null or private.current_role() <> 'delivery_runner'::public.user_role then
    raise exception 'Runner authentication required' using errcode = '42501';
  end if;

  select * into v_parcel
    from public.parcels
   where id = p_parcel_id
   for update;

  if not found
     or v_parcel.runner_id <> auth.uid()
     or not private.is_staff_assigned_to_hostel(
       v_parcel.hostel_id, 'delivery_runner'::public.user_role
     ) then
    raise exception 'Runner is not assigned to this delivery' using errcode = '42501';
  end if;

  if v_parcel.status = 'delivered'::public.parcel_status then
    return false;
  end if;

  select * into v_secret
    from public.parcel_secrets
   where parcel_id = p_parcel_id
   for update;

  if not found or v_secret.pin_expires_at <= now()
     or (v_secret.locked_until is not null and v_secret.locked_until > now()) then
    return false;
  end if;

  if p_pin !~ '^[0-9]{4}$' or crypt(p_pin, v_secret.pin_hash) <> v_secret.pin_hash then
    update public.parcel_secrets
       set attempt_count = attempt_count + 1,
           locked_until = case
             when attempt_count + 1 >= 5 then now() + interval '15 minutes'
             else locked_until
           end
     where parcel_id = p_parcel_id;
    return false;
  end if;

  update public.parcel_secrets
     set attempt_count = 0,
         locked_until = null,
         pin_expires_at = now()
   where parcel_id = p_parcel_id;

  update public.parcels
     set status = 'delivered'::public.parcel_status,
         delivered_at = now()
   where id = p_parcel_id;

  update public.delivery_slots
     set status = 'completed'::public.slot_status
   where parcel_id = p_parcel_id and status = 'booked'::public.slot_status;

  insert into public.parcel_events (
    parcel_id, student_id, hostel_id, actor_id, event_type
  ) values (
    p_parcel_id, v_parcel.student_id, v_parcel.hostel_id, auth.uid(),
    'delivered'::public.parcel_event_type
  );

  return true;
end;
$$;

-- Aggregate-only admin health. No parcel identifiers, recipient emails,
-- room labels, PINs, or student timelines are returned.
create or replace function public.admin_system_health()
returns table (
  active_hostels bigint,
  approved_staff bigint,
  open_parcels bigint,
  urgent_open_parcels bigint
)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  if not private.is_super_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.hostels h where h.is_active),
    (select count(*) from public.profiles p where p.role in (
      'delivery_runner'::public.user_role, 'caretaker'::public.user_role
    )),
    (select count(*) from public.parcels p where p.status not in (
      'delivered'::public.parcel_status, 'cancelled'::public.parcel_status
    )),
    (select count(*) from public.parcels p
      where p.urgent_requested_at is not null
        and p.status not in ('delivered'::public.parcel_status, 'cancelled'::public.parcel_status));
end;
$$;

-- Do not make privileged RPCs callable by anonymous users or PUBLIC.
revoke all on function public.admin_set_staff_role(uuid, public.user_role) from public, anon;
revoke all on function public.admin_assign_staff_to_hostel(uuid, uuid, public.user_role) from public, anon;
revoke all on function public.intake_parcel(text, uuid, text, text, text, text, text) from public, anon;
revoke all on function public.book_delivery_slot(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.request_deliver_now(uuid) from public, anon;
revoke all on function public.assign_parcel_to_runner(uuid, uuid) from public, anon;
revoke all on function public.verify_delivery_pin(uuid, text) from public, anon;
revoke all on function public.admin_system_health() from public, anon;

grant execute on function public.admin_set_staff_role(uuid, public.user_role) to authenticated;
grant execute on function public.admin_assign_staff_to_hostel(uuid, uuid, public.user_role) to authenticated;
grant execute on function public.intake_parcel(text, uuid, text, text, text, text, text) to authenticated;
grant execute on function public.book_delivery_slot(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.request_deliver_now(uuid) to authenticated;
grant execute on function public.assign_parcel_to_runner(uuid, uuid) to authenticated;
grant execute on function public.verify_delivery_pin(uuid, text) to authenticated;
grant execute on function public.admin_system_health() to authenticated;

-- -------------------------------------------------------------------
-- ROW LEVEL SECURITY & GRANTS
-- -------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.hostels enable row level security;
alter table public.hostel_staff_assignments enable row level security;
alter table public.parcels enable row level security;
alter table public.delivery_slots enable row level security;
alter table public.parcel_events enable row level security;
alter table public.parcel_secrets enable row level security;

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.hostels from anon, authenticated;
revoke all on table public.hostel_staff_assignments from anon, authenticated;
revoke all on table public.parcels from anon, authenticated;
revoke all on table public.delivery_slots from anon, authenticated;
revoke all on table public.parcel_events from anon, authenticated;
revoke all on table public.parcel_secrets from anon, authenticated;
grant select on table public.parcel_secrets to service_role;

grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.hostels to authenticated;
grant select on public.hostel_staff_assignments to authenticated;
grant select on public.parcels to authenticated;
grant select on public.delivery_slots to authenticated;
grant select on public.parcel_events to authenticated;

-- PROFILES: self profile, plus staff profiles for super-admin approval screens.
-- Student profiles are never visible to the super admin as a directory.
drop policy if exists profiles_read_self_or_staff_for_admin on public.profiles;
create policy profiles_read_self_or_staff_for_admin
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or (
    (select private.is_super_admin())
    and role in (
      'pending_staff'::public.user_role,
      'delivery_runner'::public.user_role,
      'caretaker'::public.user_role
    )
  )
);

-- HOSTELS: active buildings are visible to campus roles; admin can manage all.
drop policy if exists hostels_read_active_for_campus_roles on public.hostels;
create policy hostels_read_active_for_campus_roles
on public.hostels for select to authenticated
using (
  is_active
  and (select private.current_role()) in (
    'student'::public.user_role,
    'delivery_runner'::public.user_role,
    'caretaker'::public.user_role,
    'super_admin'::public.user_role
  )
);

drop policy if exists hostels_admin_manage on public.hostels;
create policy hostels_admin_manage
on public.hostels for all to authenticated
using ((select private.is_super_admin()))
with check ((select private.is_super_admin()));

-- ASSIGNMENTS: staff can see their own assignments; super admin manages all.
drop policy if exists assignments_read_self_or_admin on public.hostel_staff_assignments;
create policy assignments_read_self_or_admin
on public.hostel_staff_assignments for select to authenticated
using (
  user_id = (select auth.uid())
  or (select private.is_super_admin())
);

drop policy if exists assignments_admin_manage on public.hostel_staff_assignments;
create policy assignments_admin_manage
on public.hostel_staff_assignments for all to authenticated
using ((select private.is_super_admin()))
with check ((select private.is_super_admin()));

-- PARCELS: student owner; assigned caretaker; assigned runner for their
-- parcels or the unassigned ready-for-dispatch queue. No super-admin branch.
drop policy if exists parcels_read_owner_or_assigned_operations on public.parcels;
create policy parcels_read_owner_or_assigned_operations
on public.parcels for select to authenticated
using (
  student_id = (select auth.uid())
  or private.is_staff_assigned_to_hostel(
    hostel_id, 'caretaker'::public.user_role
  )
  or (
    private.is_staff_assigned_to_hostel(
      hostel_id, 'delivery_runner'::public.user_role
    )
    and (
      runner_id = (select auth.uid())
      or (
        runner_id is null
        and status = 'ready_for_dispatch'::public.parcel_status
      )
    )
  )
);

-- DELIVERY SLOTS: student owner; caretaker for assigned hub; runner sees
-- booked slots for their assigned hub only.
drop policy if exists slots_read_owner_or_assigned_operations on public.delivery_slots;
create policy slots_read_owner_or_assigned_operations
on public.delivery_slots for select to authenticated
using (
  student_id = (select auth.uid())
  or private.is_staff_assigned_to_hostel(
    hostel_id, 'caretaker'::public.user_role
  )
  or (
    private.is_staff_assigned_to_hostel(
      hostel_id, 'delivery_runner'::public.user_role
    )
    and status = 'booked'::public.slot_status
  )
);

-- EVENTS: student sees their full timeline; caretaker sees assigned-hub events;
-- runner sees events only for a parcel currently assigned to that runner.
drop policy if exists events_read_owner_or_assigned_operations on public.parcel_events;
create policy events_read_owner_or_assigned_operations
on public.parcel_events for select to authenticated
using (
  student_id = (select auth.uid())
  or private.is_staff_assigned_to_hostel(
    hostel_id, 'caretaker'::public.user_role
  )
  or (
    private.is_staff_assigned_to_hostel(
      hostel_id, 'delivery_runner'::public.user_role
    )
    and exists (
      select 1
      from public.parcels p
      where p.id = parcel_events.parcel_id
        and p.runner_id = (select auth.uid())
    )
  )
);

-- -------------------------------------------------------------------
-- REALTIME PUBLICATION
-- -------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'parcels'
    ) then
      execute 'alter publication supabase_realtime add table public.parcels';
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'delivery_slots'
    ) then
      execute 'alter publication supabase_realtime add table public.delivery_slots';
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'parcel_events'
    ) then
      execute 'alter publication supabase_realtime add table public.parcel_events';
    end if;
  end if;
end $$;
