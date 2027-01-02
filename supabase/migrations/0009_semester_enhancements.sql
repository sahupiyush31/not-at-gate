-- Phase 17: Semester KYC validity (180 days), @stud.snpsu.edu.in auto-approval,
-- student profile defaults, reception desk self-pickup, and parcel consolidation.
-- Idempotent and safe to run in Supabase SQL Editor.

-- -------------------------------------------------------------------
-- 1. Profile defaults & parcel self-pickup / consolidation columns
-- -------------------------------------------------------------------
alter table public.profiles
  add column if not exists phone_number text,
  add column if not exists roll_number text,
  add column if not exists default_hostel_id uuid references public.hostels(id) on delete set null,
  add column if not exists default_room_label text;

create index if not exists idx_profiles_phone_number
  on public.profiles (phone_number)
  where phone_number is not null;

create index if not exists idx_profiles_roll_number
  on public.profiles (roll_number)
  where roll_number is not null;

alter table public.parcels
  add column if not exists self_pickup_requested_at timestamptz,
  add column if not exists consolidation_group_id text;

create index if not exists idx_parcels_consolidation_group
  on public.parcels (consolidation_group_id)
  where consolidation_group_id is not null;

-- -------------------------------------------------------------------
-- 2. Extend KYC validity window in RLS helpers from 7 days to 180 days
-- -------------------------------------------------------------------
create or replace function private.current_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and (
      p.role = 'super_admin'
      or (
        p.role <> 'pending_staff'
        and p.verification_status = 'approved'
        and coalesce(p.documents_submitted_at, p.updated_at) >= now() - interval '180 days'
      )
    )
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
       and coalesce(p.documents_submitted_at, p.updated_at) >= now() - interval '180 days'
       and (p_assignment_role is null or a.assignment_role = p_assignment_role)
  );
$$;

-- -------------------------------------------------------------------
-- 3. Auto-approve @stud.snpsu.edu.in institutional students on sign-up
-- -------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_is_snpsu boolean;
begin
  v_email := lower(coalesce(new.email, ''));
  v_is_snpsu := v_email like '%@stud.snpsu.edu.in';

  insert into public.profiles (
    id,
    email,
    display_name,
    role,
    verification_status,
    documents_submitted_at
  )
  values (
    new.id,
    v_email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    case when v_is_snpsu then 'student'::public.user_role else 'pending_staff'::public.user_role end,
    case when v_is_snpsu then 'approved' else 'pending' end,
    case when v_is_snpsu then now() else null end
  )
  on conflict (id) do update
    set email = excluded.email,
        role = case
          when excluded.email like '%@stud.snpsu.edu.in' and public.profiles.role = 'pending_staff'
            then 'student'::public.user_role
          else public.profiles.role
        end,
        verification_status = case
          when excluded.email like '%@stud.snpsu.edu.in' and public.profiles.verification_status = 'pending'
            then 'approved'
          else public.profiles.verification_status
        end,
        documents_submitted_at = case
          when excluded.email like '%@stud.snpsu.edu.in' and public.profiles.documents_submitted_at is null
            then now()
          else public.profiles.documents_submitted_at
        end,
        updated_at = now();

  return new;
end;
$$;

-- -------------------------------------------------------------------
-- 4. Student self-pickup request RPC ("Collect at Hub / Reception")
-- -------------------------------------------------------------------
create or replace function public.request_self_pickup(p_parcel_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parcel public.parcels%rowtype;
begin
  if private.current_role() <> 'student' then
    raise exception 'Only approved students can request self-pickup';
  end if;

  select * into v_parcel
  from public.parcels
  where id = p_parcel_id
    and student_id = auth.uid()
  for update;

  if not found then
    raise exception 'Parcel not found';
  end if;

  if v_parcel.status in ('delivered', 'cancelled', 'in_transit') then
    raise exception 'Parcel is not eligible for hub self-pickup';
  end if;

  update public.parcels
  set self_pickup_requested_at = coalesce(self_pickup_requested_at, now()),
      updated_at = now()
  where id = p_parcel_id;

  return true;
end;
$$;

grant execute on function public.request_self_pickup(uuid) to authenticated;

-- -------------------------------------------------------------------
-- 5. Caretaker reception desk 4-digit PIN verification RPC
-- -------------------------------------------------------------------
create or replace function public.verify_desk_pickup_pin(
  p_parcel_id uuid,
  p_pin text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth, extensions
as $$
declare
  v_parcel public.parcels%rowtype;
  v_secret public.parcel_secrets%rowtype;
  v_attempts integer;
begin
  if private.current_role() <> 'caretaker' then
    raise exception 'Only approved caretakers can verify desk pickup PINs';
  end if;

  if p_pin is null or p_pin !~ '^\d{4}$' then
    raise exception 'PIN must be exactly 4 digits';
  end if;

  select * into v_parcel
  from public.parcels
  where id = p_parcel_id
  for update;

  if not found then
    raise exception 'Parcel not found';
  end if;

  if not private.is_staff_assigned_to_hostel(v_parcel.hostel_id, 'caretaker') then
    raise exception 'Caretaker is not assigned to this hostel hub';
  end if;

  if v_parcel.status in ('delivered', 'cancelled') then
    raise exception 'Parcel is already closed';
  end if;

  select * into v_secret
  from public.parcel_secrets
  where parcel_id = p_parcel_id
  for update;

  if not found then
    raise exception 'Parcel PIN record not found';
  end if;

  if v_secret.locked_until is not null and v_secret.locked_until > now() then
    return false;
  end if;

  if v_secret.pin_expires_at <= now() then
    raise exception 'Parcel PIN has expired';
  end if;

  if extensions.crypt(p_pin, v_secret.pin_hash) = v_secret.pin_hash then
    -- Mark all consolidated parcels in the same run (or just this parcel) as delivered.
    update public.parcels
    set status = 'delivered',
        delivered_at = now(),
        updated_at = now()
    where id = p_parcel_id
       or (
         v_parcel.consolidation_group_id is not null
         and consolidation_group_id = v_parcel.consolidation_group_id
         and student_id = v_parcel.student_id
         and status not in ('delivered', 'cancelled')
       );

    update public.delivery_slots
    set status = 'completed'
    where parcel_id = p_parcel_id
      and status = 'booked';

    update public.parcel_secrets
    set failed_attempts = 0,
        locked_until = null
    where parcel_id = p_parcel_id;

    insert into public.parcel_events (parcel_id, student_id, hostel_id, actor_id, event_type)
    values (v_parcel.id, v_parcel.student_id, v_parcel.hostel_id, auth.uid(), 'delivered');

    return true;
  else
    v_attempts := coalesce(v_secret.failed_attempts, 0) + 1;
    update public.parcel_secrets
    set failed_attempts = v_attempts,
        locked_until = case when v_attempts >= 5 then now() + interval '15 minutes' else null end
    where parcel_id = p_parcel_id;

    insert into public.parcel_events (parcel_id, student_id, hostel_id, actor_id, event_type)
    values (v_parcel.id, v_parcel.student_id, v_parcel.hostel_id, auth.uid(), 'delivery_attempted');

    return false;
  end if;
end;
$$;

grant execute on function public.verify_desk_pickup_pin(uuid, text) to authenticated;
