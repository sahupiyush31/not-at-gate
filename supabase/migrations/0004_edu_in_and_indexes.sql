-- 1. Allow any .edu.in email to receive instant student/resident access,
--    and support phone-based accounts.
-- 2. Add commercial-scale indexes for high-concurrency queries.

create or replace function public.sync_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  inferred_role public.user_role;
  identifier text;
begin
  identifier := coalesce(nullif(lower(trim(new.email)), ''), nullif(trim(new.phone), ''));
  if identifier is null then
    raise exception 'An email address or phone number is required for Not At Gate accounts';
  end if;

  if new.email is not null and new.email ~* '^[^@]+@([a-z0-9-]+\.)*edu\.in$' then
    inferred_role := 'student'::public.user_role;
  elsif new.email is null and new.phone is not null then
    inferred_role := 'student'::public.user_role;
  else
    inferred_role := 'pending_staff'::public.user_role;
  end if;

  if tg_op = 'INSERT' then
    insert into public.profiles (id, email, display_name, role)
    values (
      new.id,
      identifier,
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      inferred_role
    )
    on conflict (id) do update
      set email = excluded.email,
          updated_at = now();
  else
    update public.profiles
       set email = identifier,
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

-- Commercial-scale indexes for concurrent multi-user traffic
create index if not exists idx_parcels_student_created
  on public.parcels (student_id, created_at desc);

create index if not exists idx_parcels_hostel_status_created
  on public.parcels (hostel_id, status, created_at desc);

create index if not exists idx_parcels_runner_status_urgent
  on public.parcels (runner_id, status, urgent_requested_at desc);

create index if not exists idx_parcels_open_created
  on public.parcels (created_at)
  where status in ('received', 'ready_for_dispatch', 'in_transit');

create index if not exists idx_delivery_slots_parcel_status
  on public.delivery_slots (parcel_id, status);

create index if not exists idx_parcel_events_parcel_created
  on public.parcel_events (parcel_id, created_at desc);

create index if not exists idx_hostel_staff_hostel_role
  on public.hostel_staff_assignments (hostel_id, assignment_role);

create index if not exists idx_profiles_email_lower
  on public.profiles (lower(email));

create index if not exists idx_profiles_role
  on public.profiles (role);
