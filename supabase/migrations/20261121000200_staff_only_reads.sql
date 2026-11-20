-- Reads are for staff only, not for any signed-in account. Supabase allows open sign-ups by default, so without
-- this a stranger could make an account with the public key and read the board. (Turning sign-ups off in the
-- dashboard is a second guard; the logins script uses the admin API, so it doesn't need them.)

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where id = (select auth.uid()));
$$;

-- Policies run as the signed-in user, so they need to reach this one helper (the private schema is still not in the API).
grant usage on schema private to authenticated;
revoke execute on function private.is_staff() from public, anon;
grant execute on function private.is_staff() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['staff', 'yards', 'slots', 'cars', 'tasks', 'task_log'] loop
    execute format('drop policy "signed in can read" on public.%I', t);
    execute format('create policy "staff can read" on public.%I for select to authenticated using ((select private.is_staff()))', t);
  end loop;
end $$;
