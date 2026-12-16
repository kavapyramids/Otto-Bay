-- Phase 38, "Build decisions" 2: a yard layout save says which version it started from (docs/handoffs/phase-38.md). Pure
-- ASCII. Not written to run twice. No layout changes.
--
-- yards.layout_version is the history entry (yard_layout_changes.log_id) of the last save that changed the yard, 0 before
-- the first one after this release. A trigger keeps it, so saves from older apps count too, and a save that changed
-- nothing doesn't.
-- public.save_yard_layout(p_yard, p_name, p_sections, p_slots, p_blocks, p_version) is the 5-argument save with the
-- version the editor opened. If the yard was saved since, nothing is written:
--   'Someone else saved this yard after you opened it. Look again, or save yours anyway.'   P0001
-- p_version null saves anyway (on purpose: the person was told and chose to). The 4 and 5-argument saves stay as they
-- are for older apps, which still replace without asking. Every argument, no defaults, so each call reaches its own.
--
-- Step 0 (read-only, before applying; all must be true):
--   select to_regprocedure('public.save_yard_layout(text,text,jsonb,jsonb,jsonb,bigint)') is null as free,
--     to_regprocedure('public.save_yard_layout(text,text,jsonb,jsonb,jsonb)') is not null as five,
--     not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'yards'
--                 and column_name = 'layout_version') as column_free;
--
-- Rollback (one transaction, after rolling back the app):
--   drop function public.save_yard_layout(text, text, jsonb, jsonb, jsonb, bigint);
--   drop trigger yard_layout_changes_version on public.yard_layout_changes;
--   drop function private.set_layout_version();
--   alter table public.yards drop column layout_version;
--   delete from supabase_migrations.schema_migrations where name = 'layout_version';

set local lock_timeout = '5s';

alter table public.yards add column layout_version bigint not null default 0;
comment on column public.yards.layout_version is
  'Phase 38: yard_layout_changes.log_id of the last save that changed this yard. 0: none since the release.';

-- The save holds the yard's row already (for update), so this never waits.
create function private.set_layout_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.yards set layout_version = new.log_id where id = new.yard_id;
  return new;
end $$;
revoke all on function private.set_layout_version() from public, anon, authenticated, service_role;
create trigger yard_layout_changes_version after insert on public.yard_layout_changes
  for each row execute function private.set_layout_version();

create function public.save_yard_layout(p_yard text, p_name text, p_sections jsonb, p_slots jsonb, p_blocks jsonb,
  p_version bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_version bigint;
begin
  if me.role not in ('groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm', 'admin') then
    perform private.deny();
  end if;
  -- The saves' own lock, so two people saving at once are told apart: the second one reads the first one's version.
  select layout_version into v_version from public.yards where id = p_yard for update;
  if p_version <> v_version then
    raise exception 'Someone else saved this yard after you opened it. Look again, or save yours anyway.';
  end if;
  perform public.save_yard_layout(p_yard, p_name, p_sections, p_slots, p_blocks);
end $$;
revoke execute on function public.save_yard_layout(text, text, jsonb, jsonb, jsonb, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.save_yard_layout(text, text, jsonb, jsonb, jsonb, bigint) to authenticated;
