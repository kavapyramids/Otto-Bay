-- Phase 28: bay names, every staff role may edit the yard layout, and a quiet layout history (Karlos, 8 Dec 2026).
-- 1. A bay may have a name: a label only. slots.code stays the bay's identity and what cars point at.
--    The rules (the app's bayNameProblem in src/domain/yards.ts says the same words):
--    - NFKC first, then spaces trimmed from the ends; empty means no name (null). NFKC joins a vowel typed with a
--      combining macron into the one macron vowel.
--    - At most 10 characters (characters, not bytes).
--    - Only A to Z, a to z, the Maori macron vowels (A, E, I, O and U with a macron, upper and lower case: chr(256),
--      274, 298, 332, 362 and chr(257), 275, 299, 333, 363), 0 to 9, spaces and hyphens, so no control, invisible
--      or look-alike characters (a Cyrillic M can't pass for the code M1-2). Other accented letters are refused.
--      Stored as that plain text. This file stays pure ASCII: the macron vowels are built with chr().
--    - At least one letter (a macron vowel counts). The map shows a bay's name in place of its code, so a bay named
--      "3" would read as bay 3.
--    - No two bays in one yard share a name, in any case. Another yard may use it. Case is folded with lower() after
--      translate() takes each upper macron vowel to its lower one, so the fold never depends on the database's
--      locale; the table rule and the function fold the same way, and so does the app (toLowerCase).
--    - A name can't be the code of another bay in the same yard, in any case (its own code is fine).
-- 2. save_yard_layout saves the name and lets sales save too: every active staff role now (it was groomer, manager,
--    gm and admin). Who may add or move cars changes in 20261217000000_everyone_moves_cars.sql. A bay sent with no
--    "name" key (an app tab opened before this release) keeps its saved name, so an old tab can't wipe them;
--    "name": null or "" clears it. Names are matched by code, so until every open tab has reloaded, an old tab that
--    changes a section letter drops that section's names.
-- 3. Layout history: every save still writes its yard_edited row to task_log, as before (the board ping and
--    everything else that follows that row are unchanged). A save that changed something also keeps a before and
--    after snapshot of the yard, read from the database's own tables (never from what the app sent), in
--    yard_layout_changes, one row per log row. Every staff role reads them through yard_layout_history, newest first,
--    with the admin named "Office" to everyone but an admin (as car_notes_for). The table has row-level security on,
--    no policies and no grants, and is not in the Realtime publication. Its rows go when their log row goes (reset_demo).
--    A snapshot: {"yard": name, "sections": [{"id", "name", "letter", "rows", "perRow", "facing", "x", "y"}, ...]
--    (by id), "bays": {code: name or null, ...}}. A save is capped at 50 sections and 1000 bays, a section name at 40
--    characters, a bay name at 10 and the yard name at 30, so a snapshot is at most about 45 kB of JSON (a macron
--    vowel is 2 bytes) and a row about 90 kB before compression.
-- Rollback, in this order: roll the app deployment back first. Then in ONE transaction: drop function
-- public.yard_layout_history(bigint, integer), drop table public.yard_layout_changes, run the save_yard_layout
-- definition from 20261203000100_admin_role.sql again, drop function private.yard_snapshot(text), alter table
-- public.slots drop constraint slots_name_unique, alter table public.slots drop column name, and delete version
-- 20261216000000 from supabase_migrations.schema_migrations. Lost: every bay name, the layout history, and sales can
-- no longer save a layout.
set local lock_timeout = '5s';

-- 1. The column. The table refuses a name that breaks the rules even if a later function forgets them. -------------
alter table public.slots add column name text
  check (name is null or (length(name) between 1 and 10 and name = trim(name)
                          and name ~ ('^[A-Za-z0-9 ' || chr(256) || chr(274) || chr(298) || chr(332) || chr(362)
                                      || chr(257) || chr(275) || chr(299) || chr(333) || chr(363) || '-]+$')
                          and name ~ ('[A-Za-z' || chr(256) || chr(274) || chr(298) || chr(332) || chr(362)
                                      || chr(257) || chr(275) || chr(299) || chr(333) || chr(363) || ']')));
comment on column public.slots.name is
  'Phase 28: an optional label for the bay (code stays its identity). Rules in save_yard_layout and the check above.';

-- One name per yard, in any case (an upper macron vowel is the same as its lower one). Checked at the end of the
-- transaction, so two bays can swap names in one save (like sections_yard_id_prefix_key). save_yard_layout refuses
-- duplicates first, in plain words, folding case the same way. Compared in the "C" collation (same equality), so an
-- OS locale upgrade can't change how the index orders space and hyphen.
alter table public.slots add constraint slots_name_unique
  exclude using btree (yard_id with =,
    (lower(translate(name, chr(256) || chr(274) || chr(298) || chr(332) || chr(362),
                           chr(257) || chr(275) || chr(299) || chr(333) || chr(363))) collate "C") with =)
  where (name is not null)
  deferrable initially deferred;

-- 3a. A yard as the layout history keeps it, from the tables. Only save_yard_layout (its owner) calls it: new
-- functions have no execute rights (20261201000000_audit_hardening.sql), and none are granted.
create function private.yard_snapshot(p_yard text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'yard', (select y.name from public.yards y where y.id = p_yard),
    'sections', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'letter', s.prefix,
                                             'rows', s.row_count, 'perRow', s.bays_per_row, 'facing', s.facing,
                                             'x', s.x, 'y', s.y) order by s.id)
                          from public.sections s where s.yard_id = p_yard), '[]'::jsonb),
    'bays', coalesce((select jsonb_object_agg(b.code, b.name) from public.slots b where b.yard_id = p_yard), '{}'::jsonb));
$$;
revoke execute on function private.yard_snapshot(text) from public, anon, authenticated, service_role;

-- 3b. One row per layout save that changed something, keyed to its yard_edited log row. Read only through
-- yard_layout_history.
create table public.yard_layout_changes (
  log_id bigint primary key references public.task_log (id) on delete cascade,
  yard_id text not null references public.yards (id) on delete cascade,
  before jsonb not null,
  after jsonb not null
);
alter table public.yard_layout_changes enable row level security;
revoke all on public.yard_layout_changes from public, anon, authenticated;

-- 2. As 20261203000100_admin_role.sql (the newest definition), plus: sales may save, each bay's name is cleaned,
-- checked and saved, and a save that changed something keeps its before and after (3 above). Same signature, so
-- create or replace keeps its grants (authenticated only).
create or replace function public.save_yard_layout(p_yard text, p_name text, p_sections jsonb, p_slots jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_name text := trim(p_name);
  v_upper text := chr(256) || chr(274) || chr(298) || chr(332) || chr(362);
  v_lower text := chr(257) || chr(275) || chr(299) || chr(333) || chr(363);
  v_bay text;
  stranded record;
  v_before jsonb;
  v_after jsonb;
  v_log bigint;
begin
  if me.role not in ('groomer', 'sales', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  -- One save per yard at a time.
  perform 1 from public.yards where id = p_yard for update;
  if not found then raise exception 'Unknown yard: %', p_yard; end if;
  if v_name is null or length(v_name) not between 1 and 30 then raise exception 'Give the yard a name.'; end if;
  if jsonb_typeof(p_sections) is distinct from 'array' or jsonb_typeof(p_slots) is distinct from 'array'
     or jsonb_array_length(p_sections) > 50 or jsonb_array_length(p_slots) > 1000 then
    raise exception 'That layout is not valid.';
  end if;

  create temp table pg_temp.new_sections on commit drop as
    select * from jsonb_to_recordset(p_sections)
      as s(id uuid, name text, prefix text, row_count smallint, bays_per_row smallint, facing public.facing, x integer, y integer);
  create temp table pg_temp.new_slots on commit drop as
    select b.*, e ? 'name' as has_name
    from jsonb_array_elements(p_slots) e,
         jsonb_to_record(e) as b(code text, x integer, y integer, vertical boolean, section_id uuid, name text);

  if exists (select 1 from pg_temp.new_sections where id is null)
     or exists (select 1 from pg_temp.new_slots where code is null or code !~ '^[A-Z][0-9]{0,2}-[0-9]{1,2}$' or x is null or y is null or vertical is null) then
    raise exception 'That layout is not valid.';
  end if;
  if (select count(*) <> count(distinct code) from pg_temp.new_slots) then raise exception 'Two bays have the same code.'; end if;
  if (select count(*) <> count(distinct prefix) from pg_temp.new_sections) then
    raise exception 'Two sections use the same letter. Give each section its own letter.';
  end if;
  -- A section id from another yard, or a bay pointing at a section that isn't in this save.
  if exists (select 1 from pg_temp.new_sections n join public.sections s on s.id = n.id where s.yard_id <> p_yard)
     or exists (select 1 from pg_temp.new_slots b where b.section_id is not null and b.section_id not in (select id from pg_temp.new_sections)) then
    raise exception 'That layout is not valid.';
  end if;

  -- Bay names: a bay with no "name" key keeps its saved one; then NFKC, spaces trimmed, empty is none; then the rules
  -- in the header, in the app's order, over every name the yard will have (kept ones too).
  update pg_temp.new_slots n set name = s.name
  from public.slots s
  where not n.has_name and s.yard_id = p_yard and s.code = n.code;
  update pg_temp.new_slots set name = nullif(trim(normalize(name, NFKC)), '') where name is not null;
  if exists (select 1 from pg_temp.new_slots where length(name) > 10) then
    raise exception 'A bay name can be at most 10 characters.';
  end if;
  if exists (select 1 from pg_temp.new_slots where name !~ ('^[A-Za-z0-9 ' || v_upper || v_lower || '-]+$')) then
    raise exception 'Bay names can only have letters, numbers, spaces and hyphens.';
  end if;
  if exists (select 1 from pg_temp.new_slots where name !~ ('[A-Za-z' || v_upper || v_lower || ']')) then
    raise exception 'A bay name needs at least one letter.';
  end if;
  select a.name into v_bay
  from pg_temp.new_slots a join pg_temp.new_slots b
    on b.code > a.code and lower(translate(b.name, v_upper, v_lower)) = lower(translate(a.name, v_upper, v_lower))
  order by a.code, b.code limit 1;
  if found then raise exception 'Another bay in this yard is already called %.', v_bay; end if;
  select o.code into v_bay
  from pg_temp.new_slots n join pg_temp.new_slots o on o.code <> n.code and lower(o.code) = lower(translate(n.name, v_upper, v_lower))
  order by n.code limit 1;
  if found then raise exception 'Another bay in this yard has the code %. Pick another name.', v_bay; end if;

  select c.rego, c.slot into stranded
  from public.cars c
  where c.yard_id = p_yard and c.slot not in (select code from pg_temp.new_slots)
  order by c.slot
  limit 1;
  if found then raise exception 'Move % out of bay % first.', stranded.rego, stranded.slot; end if;

  -- The yard as it was, from the tables, under the lock taken above.
  v_before := private.yard_snapshot(p_yard);

  delete from public.sections where yard_id = p_yard and id not in (select id from pg_temp.new_sections);
  insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y)
  select id, p_yard, trim(name), prefix, row_count, bays_per_row, facing, x, y from pg_temp.new_sections
  on conflict (id) do update
  set name = excluded.name, prefix = excluded.prefix, row_count = excluded.row_count, bays_per_row = excluded.bays_per_row,
      facing = excluded.facing, x = excluded.x, y = excluded.y
  -- Never another yard's section, even if one slipped past the check above in a save running at the same time.
  where public.sections.yard_id = excluded.yard_id;

  -- The cars foreign key is a second guard: a bay a car moved into during this save still can't be deleted.
  delete from public.slots where yard_id = p_yard and code not in (select code from pg_temp.new_slots);
  insert into public.slots (yard_id, code, x, y, vertical, section_id, name)
  select p_yard, code, x, y, vertical, section_id, name from pg_temp.new_slots
  on conflict (yard_id, code) do update
  set x = excluded.x, y = excluded.y, vertical = excluded.vertical, section_id = excluded.section_id, name = excluded.name;

  update public.yards set name = v_name where id = p_yard;
  insert into public.task_log (staff_id, action) values (me.id, 'yard_edited') returning id into v_log;
  -- The layout history keeps only a save that changed something, as the tables now have it.
  v_after := private.yard_snapshot(p_yard);
  if v_after is distinct from v_before then
    insert into public.yard_layout_changes (log_id, yard_id, before, after) values (v_log, p_yard, v_before, v_after);
  end if;
end $$;

-- 3c. The layout history, newest first: p_limit rows (1 to 50, 20 by default) older than the log row p_before (all
-- when null). Every active staff role may read it; private.caller refuses a caller with no staff row, an ended
-- session or a turned-off login. The admin's saves read "Office" to everyone but an admin, who sees "<name> (KP)",
-- the rule car_notes_for uses. Who saved is given by name only, never by id.
create function public.yard_layout_history(p_before bigint default null, p_limit integer default 20)
returns table (id bigint, at timestamptz, who text, yard_id text, before jsonb, after jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me public.staff := private.caller();
begin
  return query
  select l.id, l.at,
         case when s.role <> 'admin' then s.name
              when me.role = 'admin' then s.name || ' (KP)'
              else 'Office' end,
         c.yard_id, c.before, c.after
  from public.yard_layout_changes c
  join public.task_log l on l.id = c.log_id
  join public.staff s on s.id = l.staff_id
  where p_before is null or l.id < p_before
  order by l.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;
revoke execute on function public.yard_layout_history(bigint, integer) from public, anon, service_role;
grant execute on function public.yard_layout_history(bigint, integer) to authenticated;
