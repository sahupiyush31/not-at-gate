-- 7-day KYC document cycle, Super Admin role assignment, and clean revoke filtering

alter table public.profiles
  add column if not exists documents_submitted_at timestamptz;

-- Backfill existing approved users so they get a 7-day window from their approval time.
update public.profiles
   set documents_submitted_at = coalesce(documents_submitted_at, updated_at, now())
 where verification_status = 'approved'
   and documents_submitted_at is null;

-- Allow super_admin to assign student, delivery_runner, caretaker, super_admin,
-- or revoke (pending_staff + verification_status = 'rejected').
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
    'student'::public.user_role,
    'pending_staff'::public.user_role,
    'delivery_runner'::public.user_role,
    'caretaker'::public.user_role,
    'super_admin'::public.user_role
  ) then
    raise exception 'Invalid target role';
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
   where id = p_user_id
     and id <> auth.uid();

  if not found then
    raise exception 'User profile not found or cannot modify your own account';
  end if;

  if p_role in (
    'pending_staff'::public.user_role,
    'student'::public.user_role,
    'super_admin'::public.user_role
  ) then
    delete from public.hostel_staff_assignments where user_id = p_user_id;
  end if;
end;
$$;
