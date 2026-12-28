-- Phase 9: Comprehensive Security Hardening & Gatey Readiness
-- 1. Enforce KYC approval & 7-day expiry inside RLS helpers and RPCs (SEC-01).
-- 2. Add immutable role_audit_log and harden admin_set_staff_role (SEC-03).
-- 3. Record delivery_attempted events on failed PIN checks (INFO-01).
-- 4. Add preferred_language column for multilingual Gatey support (en-IN, kn-IN).

-- -------------------------------------------------------------------
-- 1. ENSURE REQUIRED COLUMNS EXIST (safe if 0006 was skipped)
-- -------------------------------------------------------------------
alter table public.profiles
  add column if not exists documents_submitted_at timestamptz;

update public.profiles
   set documents_submitted_at = coalesce(documents_submitted_at, updated_at, now())
 where verification_status = 'approved'
   and documents_submitted_at is null;

-- User language preference for Gatey voice assistant
alter table public.profiles
  add column if not exists preferred_language text not null default 'en-IN'
    check (preferred_language in ('en-IN', 'kn-IN'));

-- -------------------------------------------------------------------
-- 2. HARDEN PRIVATE AUTH HELPERS (enforce approval + 7-day KYC window)
-- -------------------------------------------------------------------
create or replace function private.current_role()
returns public.user_role
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select case
    when p.role = 'super_admin'::public.user_role then p.role
    when p.role = 'pending_staff'::public.user_role then 'pending_staff'::public.user_role
    when p.verification_status = 'approved'
         and coalesce(p.documents_submitted_at, p.updated_at) >= now() - interval '7 days'
      then p.role
    else 'pending_staff'::public.user_role
  end
  from public.profiles p
  where p.id = (select auth.uid())
  limit 1;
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
       and p.verification_status = 'approved'
       and coalesce(p.documents_submitted_at, p.updated_at) >= now() - interval '7 days'
       and (p_assignment_role is null or a.assignment_role = p_assignment_role)
  );
$$;

revoke all on function private.current_role() from public, anon;
revoke all on function private.is_staff_assigned_to_hostel(uuid, public.user_role) from public, anon;
grant execute on function private.current_role() to authenticated;
grant execute on function private.is_staff_assigned_to_hostel(uuid, public.user_role) to authenticated;

-- -------------------------------------------------------------------
-- 3. IMMUTABLE ROLE AUDIT LOG (SEC-03)
-- -------------------------------------------------------------------
create table if not exists public.role_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  old_role public.user_role not null,
  new_role public.user_role not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_role_audit_log_target_created
  on public.role_audit_log (target_user_id, created_at desc);

alter table public.role_audit_log enable row level security;

revoke all on table public.role_audit_log from anon, authenticated;
grant select on table public.role_audit_log to authenticated;
grant select, insert on table public.role_audit_log to service_role;

drop policy if exists role_audit_log_read_admin on public.role_audit_log;
create policy role_audit_log_read_admin
on public.role_audit_log for select to authenticated
using ((select private.is_super_admin()));

-- -------------------------------------------------------------------
-- 4. HARDEN admin_set_staff_role (prevent super_admin demotion & audit)
-- -------------------------------------------------------------------
create or replace function public.admin_set_staff_role(
  p_user_id uuid,
  p_role public.user_role
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_old_role public.user_role;
  v_has_docs boolean;
begin
  if not private.is_super_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if p_role not in (
    'student'::public.user_role,
    'pending_staff'::public.user_role,
    'delivery_runner'::public.user_role,
    'caretaker'::public.user_role,
    'super_admin'::public.user_role
  ) then
    raise exception 'Invalid target role';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'Cannot modify your own account role';
  end if;

  select role into v_old_role
    from public.profiles
   where id = p_user_id
   for update;

  if not found then
    raise exception 'User profile not found';
  end if;

  -- Prevent routine staff-management RPC from demoting another super_admin.
  if v_old_role = 'super_admin'::public.user_role
     and p_role <> 'super_admin'::public.user_role then
    raise exception 'Existing super_admin accounts cannot be demoted through this action'
      using errcode = '42501';
  end if;

  -- Require verification documents on file or prior approval before granting super_admin.
  if p_role = 'super_admin'::public.user_role then
    select exists (
      select 1 from public.verification_documents vd where vd.user_id = p_user_id
    ) into v_has_docs;

    if not v_has_docs and v_old_role = 'pending_staff'::public.user_role then
      raise exception 'Target account must have submitted verification documents before super_admin promotion';
    end if;
  end if;

  update public.profiles
     set role = p_role,
         verification_status = case
           when p_role = 'pending_staff'::public.user_role then 'rejected'
           else 'approved'
         end,
         documents_submitted_at = case
           when p_role = 'pending_staff'::public.user_role then null
           else coalesce(documents_submitted_at, now())
         end,
         updated_at = now()
   where id = p_user_id;

  if p_role in (
    'pending_staff'::public.user_role,
    'student'::public.user_role,
    'super_admin'::public.user_role
  ) then
    delete from public.hostel_staff_assignments where user_id = p_user_id;
  end if;

  insert into public.role_audit_log (actor_id, target_user_id, old_role, new_role)
  values (auth.uid(), p_user_id, v_old_role, p_role);
end;
$$;

revoke all on function public.admin_set_staff_role(uuid, public.user_role) from public, anon;
grant execute on function public.admin_set_staff_role(uuid, public.user_role) to authenticated;

-- -------------------------------------------------------------------
-- 5. HARDEN request_deliver_now (enforce active verified student role)
-- -------------------------------------------------------------------
create or replace function public.request_deliver_now(p_parcel_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_hostel_id uuid;
begin
  if auth.uid() is null or private.current_role() <> 'student'::public.user_role then
    raise exception 'Verified student authentication required' using errcode = '42501';
  end if;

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

revoke all on function public.request_deliver_now(uuid) from public, anon;
grant execute on function public.request_deliver_now(uuid) to authenticated;

-- -------------------------------------------------------------------
-- 6. LOG FAILED PIN ATTEMPTS IN parcel_events (INFO-01)
-- -------------------------------------------------------------------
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

    insert into public.parcel_events (
      parcel_id, student_id, hostel_id, actor_id, event_type
    ) values (
      p_parcel_id, v_parcel.student_id, v_parcel.hostel_id, auth.uid(),
      'delivery_attempted'::public.parcel_event_type
    );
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

revoke all on function public.verify_delivery_pin(uuid, text) from public, anon;
grant execute on function public.verify_delivery_pin(uuid, text) to authenticated;

-- -------------------------------------------------------------------
-- 7. HARDEN verification_documents GRANTS (writes go through server API)
-- -------------------------------------------------------------------
revoke insert, update, delete on table public.verification_documents from authenticated;
