-- Phase 20: Parcel photo at intake (private storage), student "I collected it"
-- confirmation RPC, and Telegram 30-min reminder tracking.
-- Idempotent and safe to run in Supabase SQL Editor.

alter table public.parcels
  add column if not exists photo_storage_path text;

alter table public.delivery_slots
  add column if not exists reminder_sent_at timestamptz;

create index if not exists idx_delivery_slots_reminder_pending
  on public.delivery_slots (starts_at)
  where status = 'booked' and reminder_sent_at is null;

-- Private Supabase Storage bucket for optional exterior parcel/AWB photos (max 5 MB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'parcel-photos',
  'parcel-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Student self-confirmation: "I collected it" (marks parcel delivered and closes active slot).
create or replace function public.confirm_parcel_collected(p_parcel_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_parcel public.parcels%rowtype;
begin
  if auth.uid() is null or private.current_role() <> 'student'::public.user_role then
    raise exception 'Only approved students can confirm parcel collection' using errcode = '42501';
  end if;

  select * into v_parcel
    from public.parcels
   where id = p_parcel_id
     and student_id = auth.uid()
   for update;

  if not found then
    raise exception 'Parcel not found';
  end if;

  if v_parcel.status in ('delivered', 'cancelled') then
    return true;
  end if;

  update public.parcels
     set status = 'delivered'::public.parcel_status,
         delivered_at = now(),
         updated_at = now()
   where id = p_parcel_id
      or (
        v_parcel.consolidation_group_id is not null
        and consolidation_group_id = v_parcel.consolidation_group_id
        and student_id = auth.uid()
        and status not in ('delivered', 'cancelled')
      );

  update public.delivery_slots
     set status = 'completed'::public.slot_status
   where parcel_id = p_parcel_id
     and status = 'booked'::public.slot_status;

  insert into public.parcel_events (
    parcel_id, student_id, hostel_id, actor_id, event_type
  ) values (
    v_parcel.id, v_parcel.student_id, v_parcel.hostel_id, auth.uid(),
    'delivered'::public.parcel_event_type
  );

  return true;
end;
$$;

revoke all on function public.confirm_parcel_collected(uuid) from public, anon;
grant execute on function public.confirm_parcel_collected(uuid) to authenticated;
