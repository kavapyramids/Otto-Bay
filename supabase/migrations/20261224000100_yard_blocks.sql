-- Phase 37, slice 4a: blocks on a yard's layout (docs/handoffs/phase-37.md). Needs 20261223000200_departments.sql
-- applied first. Pure ASCII. Not written to run twice. Only adds: no car, yard, section or bay row changes.
--
-- 1. public.yard_blocks: roads, footpaths, buildings and fences, drawing only. Each is a box (no turning) inside the
--    square -10000 to 10000 that sections start in, at least 4 wide and 4 high, with an optional name of 1 to 20
--    characters from the bay names' set (A to Z, the Maori macron vowels, 0 to 9, spaces and hyphens). Nothing stops
--    two blocks, or a block and a bay, overlapping. Staff read it; only save_yard_layout writes it. Not in the
--    Realtime publication: screens reload on the save's yard_edited row, as they do for bays.
-- 2. save_yard_layout(p_yard, p_name, p_sections, p_slots, p_blocks) saves the yard and replaces its blocks with
--    p_blocks: [{id, kind, name, x, y, w, h}], at most 200. It calls the 4-argument save_yard_layout for everything
--    else, so every rule and refusal of that one holds. The 4-argument one is not changed: the app from before this
--    release still saves through it and never touches a block. p_blocks has no default, so a call names one function
--    or the other and is never ambiguous; null p_blocks is refused (it must never wipe a yard's blocks).
--    Refused, all P0001: 'That layout is not valid.' (not a list, over 65536 bytes, a missing or repeated id, another
--    yard's block, an unknown kind, a missing number), 'A yard can have at most 200 blocks.', 'A block is too small.',
--    'A block is too far out.', 'A block name can be at most 20 characters.', 'Block names can only have letters,
--    numbers, spaces and hyphens.'.
-- 3. private.yard_snapshot (the layout history) adds "blocks": [{id, kind, name, x, y, w, h}, ...] by id. A history row
--    from before this has no "blocks" key: read that as none. A full yard's 200 blocks add at most about 35 kB to a
--    snapshot.
--
-- Step 0 (read-only, before applying; all four must be true):
--   select to_regclass('public.yard_blocks') is null as free,
--     (select count(*) from pg_proc where proname = 'save_yard_layout' and pronamespace = 'public'::regnamespace) = 1 as one_save,
--     (select prosrc like '%''mechanic''%' from pg_proc where oid = 'public.save_yard_layout(text,text,jsonb,jsonb)'::regprocedure) as mechanic,
--     to_regprocedure('private.yard_snapshot(text)') is not null as snapshot;
--
-- Rollback (one transaction, after rolling back the app; every block is lost, and history rows keep a "blocks" key
-- that the old app ignores):
--   drop function public.save_yard_layout(text, text, jsonb, jsonb, jsonb);
--   run the create function private.yard_snapshot from 20261216000000_bay_names.sql as create or replace;
--   drop table public.yard_blocks;
--   delete from supabase_migrations.schema_migrations where version = '20261224000100';

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- 1. The table. It refuses what breaks the rules even if a later function forgets them. ------------------------------
create table public.yard_blocks (
  id uuid primary key,
  yard_id text not null references public.yards (id) on delete cascade,
  kind text not null check (kind in ('road', 'footpath', 'building', 'fence')),
  name text check (length(name) between 1 and 20 and name = trim(name)
                   and name ~ ('^[A-Za-z0-9 ' || chr(256) || chr(274) || chr(298) || chr(332) || chr(362)
                               || chr(257) || chr(275) || chr(299) || chr(333) || chr(363) || '-]+$')),
  x integer not null check (x >= -10000),
  y integer not null check (y >= -10000),
  w integer not null check (w >= 4),
  h integer not null check (h >= 4),
  constraint yard_blocks_inside check (x::bigint + w <= 10000 and y::bigint + h <= 10000)
);
create index yard_blocks_yard_id on public.yard_blocks (yard_id);
comment on table public.yard_blocks is
  'Phase 37: roads, footpaths, buildings and fences drawn under the bays. Written only by save_yard_layout.';
alter table public.yard_blocks enable row level security;
create policy "staff can read" on public.yard_blocks for select to authenticated using ((select private.is_staff()));
revoke all on public.yard_blocks from public, anon, authenticated, service_role;
grant select on public.yard_blocks to authenticated;

-- 2. The snapshot, as 20261216000000_bay_names.sql plus "blocks". create or replace keeps it without grants. ---------
create or replace function private.yard_snapshot(p_yard text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'yard', (select y.name from public.yards y where y.id = p_yard),
    'sections', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'letter', s.prefix,
                                             'rows', s.row_count, 'perRow', s.bays_per_row, 'facing', s.facing,
                                             'x', s.x, 'y', s.y) order by s.id)
                          from public.sections s where s.yard_id = p_yard), '[]'::jsonb),
    'bays', coalesce((select jsonb_object_agg(b.code, b.name) from public.slots b where b.yard_id = p_yard), '{}'::jsonb),
    'blocks', coalesce((select jsonb_agg(to_jsonb(k) - 'yard_id' order by k.id)
                        from public.yard_blocks k where k.yard_id = p_yard), '[]'::jsonb));
$$;

-- 3. Saving a yard with its blocks. -----------------------------------------------------------------------------------
create function public.save_yard_layout(p_yard text, p_name text, p_sections jsonb, p_slots jsonb, p_blocks jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_chars text := '^[A-Za-z0-9 ' || chr(256) || chr(274) || chr(298) || chr(332) || chr(362)
                  || chr(257) || chr(275) || chr(299) || chr(333) || chr(363) || '-]+$';
  v_before jsonb;
  v_after jsonb;
  v_log bigint;
  b record;
begin
  if me.role not in ('groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm', 'admin') then
    perform private.deny();
  end if;
  -- The request's size first, before anything in it is parsed (200 blocks within the rules are about 35 kB).
  if jsonb_typeof(p_blocks) is distinct from 'array' or octet_length(p_blocks::text) > 65536 then
    raise exception 'That layout is not valid.';
  end if;
  if jsonb_array_length(p_blocks) > 200 then raise exception 'A yard can have at most 200 blocks.'; end if;

  -- The 4-argument save's own lock, taken now so the "before" is read under it.
  perform 1 from public.yards where id = p_yard for update;
  v_before := private.yard_snapshot(p_yard);
  -- The yard, its sections and its bays, with every check, and the save's one yard_edited row. The sequence's last
  -- value in this session is that row: nothing that runs on a task_log insert writes another.
  perform public.save_yard_layout(p_yard, p_name, p_sections, p_slots);
  v_log := currval(pg_get_serial_sequence('public.task_log', 'id'));

  delete from public.yard_blocks where yard_id = p_yard;
  for b in
    select s.id, s.kind, nullif(trim(normalize(s.name, NFKC)), '') as name, s.x, s.y, s.w, s.h
    from jsonb_to_recordset(p_blocks) as s(id uuid, kind text, name text, x integer, y integer, w integer, h integer)
  loop
    -- An id already there is one sent twice, or another yard's block.
    if b.id is null or b.kind is null or b.kind not in ('road', 'footpath', 'building', 'fence')
       or b.x is null or b.y is null or b.w is null or b.h is null
       or exists (select 1 from public.yard_blocks where id = b.id) then
      raise exception 'That layout is not valid.';
    end if;
    if b.w < 4 or b.h < 4 then raise exception 'A block is too small.'; end if;
    if b.x < -10000 or b.y < -10000 or b.x::bigint + b.w > 10000 or b.y::bigint + b.h > 10000 then
      raise exception 'A block is too far out.';
    end if;
    if length(b.name) > 20 then raise exception 'A block name can be at most 20 characters.'; end if;
    if b.name !~ v_chars then
      raise exception 'Block names can only have letters, numbers, spaces and hyphens.';
    end if;
    insert into public.yard_blocks (id, yard_id, kind, name, x, y, w, h)
    values (b.id, p_yard, b.kind, b.name, b.x, b.y, b.w, b.h);
  end loop;

  -- One history entry per save: finish the one the 4-argument save made, or make it when only blocks changed.
  v_after := private.yard_snapshot(p_yard);
  if v_after is distinct from v_before then
    insert into public.yard_layout_changes (log_id, yard_id, before, after) values (v_log, p_yard, v_before, v_after)
    on conflict (log_id) do update set after = excluded.after;
    -- Keep this yard's newest 200, as the 4-argument save does.
    delete from public.yard_layout_changes c
    where c.yard_id = p_yard
      and c.log_id < (select k.log_id from public.yard_layout_changes k where k.yard_id = p_yard
                      order by k.log_id desc offset 199 limit 1);
  end if;
end $$;

revoke execute on function public.save_yard_layout(text, text, jsonb, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.save_yard_layout(text, text, jsonb, jsonb, jsonb) to authenticated;
