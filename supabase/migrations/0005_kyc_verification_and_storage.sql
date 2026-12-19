-- KYC verification flow for Students, Delivery Runners, and Warehouse Caretakers
-- 1. Everyone starts as pending_staff until Super Admin reviews documents and approves.
-- 2. Private Supabase Storage bucket for JPEG/PDF documents.
-- 3. Strict RLS so only the owner and super_admin can inspect verification documents.

-- Profile verification columns
alter table public.profiles
  add column if not exists requested_role text
    check (requested_role in ('student', 'delivery_runner', 'caretaker')),
  add column if not exists date_of_birth date,
  add column if not exists is_adult_confirmed boolean not null default false,
  add column if not exists verification_status text not null default 'pending'
    check (verification_status in ('pending', 'approved', 'rejected'));

-- New sign-ups always start pending approval (never auto-granted student role).
create or replace function public.sync_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  identifier text;
begin
  identifier := coalesce(nullif(lower(trim(new.email)), ''), nullif(trim(new.phone), ''));
  if identifier is null then
    raise exception 'An email address or phone number is required for Not At Gate accounts';
  end if;

  if tg_op = 'INSERT' then
    insert into public.profiles (id, email, display_name, role, verification_status)
    values (
      new.id,
      identifier,
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      'pending_staff'::public.user_role,
      'pending'
    )
    on conflict (id) do update
      set email = excluded.email,
          updated_at = now();
  else
    update public.profiles
       set email = identifier,
           updated_at = now()
     where id = new.id;
  end if;

  return new;
end;
$$;

-- Verification document metadata table
create table if not exists public.verification_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  doc_type text not null check (doc_type in ('aadhaar', 'fee_receipt', 'id_card', 'pan')),
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'application/pdf')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  created_at timestamptz not null default now(),
  unique (user_id, doc_type)
);

create index if not exists idx_verification_documents_user
  on public.verification_documents (user_id, created_at desc);

alter table public.verification_documents enable row level security;

revoke all on table public.verification_documents from anon, authenticated;
grant select, insert, update, delete on table public.verification_documents to authenticated;
grant select, insert, update, delete on table public.verification_documents to service_role;
grant update on table public.profiles to service_role;

-- Update profiles policy so super_admin can also see approved/pending student KYC applicants.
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
      'caretaker'::public.user_role,
      'student'::public.user_role
    )
  )
);

-- RLS for verification_documents
drop policy if exists verification_docs_select_own_or_admin on public.verification_documents;
create policy verification_docs_select_own_or_admin
on public.verification_documents for select to authenticated
using (
  user_id = (select auth.uid())
  or (select private.is_super_admin())
);

drop policy if exists verification_docs_insert_own on public.verification_documents;
create policy verification_docs_insert_own
on public.verification_documents for insert to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists verification_docs_update_own on public.verification_documents;
create policy verification_docs_update_own
on public.verification_documents for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Allow super_admin to approve users as student, delivery_runner, caretaker, or revoke to pending_staff.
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
    'caretaker'::public.user_role
  ) then
    raise exception 'Invalid target role';
  end if;

  update public.profiles
     set role = p_role,
         verification_status = case
           when p_role = 'pending_staff'::public.user_role then 'rejected'
           else 'approved'
         end,
         updated_at = now()
   where id = p_user_id
     and role <> 'super_admin'::public.user_role;

  if not found then
    raise exception 'User profile not found or cannot be modified';
  end if;

  if p_role in ('pending_staff'::public.user_role, 'student'::public.user_role) then
    delete from public.hostel_staff_assignments where user_id = p_user_id;
  end if;
end;
$$;

-- Private storage bucket for KYC documents (5 MB max, JPEG & PDF only).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'verification-documents',
  'verification-documents',
  false,
  5242880,
  array['image/jpeg', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'application/pdf'];

-- Storage RLS policies
drop policy if exists kyc_storage_upload_own on storage.objects;
create policy kyc_storage_upload_own
on storage.objects for insert to authenticated
with check (
  bucket_id = 'verification-documents'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists kyc_storage_read_own_or_admin on storage.objects;
create policy kyc_storage_read_own_or_admin
on storage.objects for select to authenticated
using (
  bucket_id = 'verification-documents'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or (select private.is_super_admin())
  )
);
