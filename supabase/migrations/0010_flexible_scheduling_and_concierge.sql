-- Phase 19: Flexible Custom Delivery Scheduling (replaces fixed 5 PM-10 PM slots)
-- Adds configurable per-hostel operating hours & slot capacity, 15-minute increments,
-- rescheduling support, overlap/capacity enforcement, and runner availability check.
-- Idempotent and safe to run in Supabase SQL Editor.

alter table public.hostels
  add column if not exists delivery_open_time time not null default time '09:00',
  add column if not exists delivery_close_time time not null default time '22:00',
  add column if not exists max_slot_capacity integer not null default 10;

do $$ begin
  alter table public.hostels
    add constraint hostels_valid_delivery_hours
    check (delivery_close_time > delivery_open_time);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.hostels
    add constraint hostels_positive_slot_capacity
    check (max_slot_capacity >= 1);
exception when duplicate_object then null;
end $$;

-- Replace hardcoded 17:00-21:00 IST booking RPC with configurable operating hours,
-- 15-minute increments, capacity checks, and clean rescheduling.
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
  v_local_end timestamp;
  v_open_time time;
  v_close_time time;
  v_max_capacity integer;
  v_active_runners integer;
  v_effective_capacity integer;
  v_overlapping_count integer;
begin
  if auth.uid() is null or private.current_role() <> 'student'::public.user_role then
    raise exception 'Student authentication required' using errcode = '42501';
  end if;

  if p_ends_at - p_starts_at <> interval '1 hour' then
    raise exception 'Delivery windows must be exactly 1 hour long';
  end if;

  if p_starts_at <= now() then
    raise exception 'Delivery window must be in the future';
  end if;

  v_local_start := p_starts_at at time zone 'Asia/Kolkata';
  v_local_end := p_ends_at at time zone 'Asia/Kolkata';

  -- Enforce 15-minute increments consistently in IST.
  if (extract(minute from v_local_start)::integer % 15) <> 0
     or extract(second from v_local_start)::integer <> 0 then
    raise exception 'Start time must be in 15-minute increments (e.g. :00, :15, :30, :45)';
  end if;

  -- Prevent windows spanning across midnight IST.
  if v_local_start::date <> v_local_end::date then
    raise exception 'Delivery window must start and end on the same day (IST)';
  end if;

  select student_id, hostel_id
    into v_student_id, v_hostel_id
    from public.parcels
   where id = p_parcel_id
     and student_id = auth.uid()
     and status in ('received', 'ready_for_dispatch', 'in_transit');

  if v_student_id is null then
    raise exception 'Parcel not found or not eligible for scheduling';
  end if;

  select delivery_open_time, delivery_close_time, max_slot_capacity
    into v_open_time, v_close_time, v_max_capacity
    from public.hostels
   where id = v_hostel_id;

  if v_open_time is null then
    v_open_time := time '09:00';
    v_close_time := time '22:00';
    v_max_capacity := 10;
  end if;

  if v_local_start::time < v_open_time or v_local_end::time > v_close_time then
    raise exception 'Selected time is outside hostel delivery hours (% to % IST)',
      to_char(v_open_time, 'HH24:MI'),
      to_char(v_close_time, 'HH24:MI');
  end if;

  -- Respect runner availability if approved runners are assigned; never allow 0-runner deadlock
  -- when a hostel is newly configured (falls back to hostel max_slot_capacity).
  select count(*)
    into v_active_runners
    from public.hostel_staff_assignments a
    join public.profiles p on p.id = a.user_id
   where a.hostel_id = v_hostel_id
     and a.assignment_role = 'delivery_runner'::public.user_role
     and p.role = 'delivery_runner'::public.user_role
     and p.verification_status = 'approved';

  v_effective_capacity := case
    when v_active_runners > 0 then least(v_max_capacity, v_active_runners * 6)
    else v_max_capacity
  end;

  -- Check overlapping booked slots in the same hostel (excluding this parcel when rescheduling).
  select count(*)
    into v_overlapping_count
    from public.delivery_slots ds
   where ds.hostel_id = v_hostel_id
     and ds.status = 'booked'::public.slot_status
     and ds.parcel_id <> p_parcel_id
     and ds.starts_at < p_ends_at
     and ds.ends_at > p_starts_at;

  if v_overlapping_count >= v_effective_capacity then
    raise exception 'Selected delivery window is full (%/% booked). Please pick another time.',
      v_overlapping_count, v_effective_capacity;
  end if;

  -- Cancel any existing active slot for this parcel so rescheduling works seamlessly.
  update public.delivery_slots
     set status = 'cancelled'::public.slot_status
   where parcel_id = p_parcel_id
     and status = 'booked'::public.slot_status;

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

revoke all on function public.book_delivery_slot(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.book_delivery_slot(uuid, timestamptz, timestamptz) to authenticated;

-- Super Admin helper to configure hostel delivery operating hours and slot capacity.
create or replace function public.admin_update_hostel_hours(
  p_hostel_id uuid,
  p_open_time time,
  p_close_time time,
  p_max_slot_capacity integer
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
begin
  if auth.uid() is null or private.current_role() <> 'super_admin'::public.user_role then
    raise exception 'Super admin authorization required' using errcode = '42501';
  end if;

  if p_close_time <= p_open_time then
    raise exception 'Closing time must be after opening time';
  end if;

  if p_max_slot_capacity < 1 then
    raise exception 'Slot capacity must be at least 1';
  end if;

  update public.hostels
     set delivery_open_time = p_open_time,
         delivery_close_time = p_close_time,
         max_slot_capacity = p_max_slot_capacity,
         updated_at = now()
   where id = p_hostel_id;
end;
$$;

revoke all on function public.admin_update_hostel_hours(uuid, time, time, integer) from public, anon;
grant execute on function public.admin_update_hostel_hours(uuid, time, time, integer) to authenticated;
