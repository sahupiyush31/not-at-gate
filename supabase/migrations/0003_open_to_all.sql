-- Open Not At Gate to everyone (any valid email address), removing the
-- @stud.snpsu.edu.in domain restriction in sync_profile_from_auth().

create or replace function public.sync_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.email is null then
    raise exception 'An email address is required for Not At Gate accounts';
  end if;

  if tg_op = 'INSERT' then
    insert into public.profiles (id, email, display_name, role)
    values (
      new.id,
      lower(new.email),
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      'student'::public.user_role
    )
    on conflict (id) do update
      set email = excluded.email,
          updated_at = now();
  else
    update public.profiles
       set email = lower(new.email),
           updated_at = now()
     where id = new.id;
  end if;

  return new;
end;
$$;
