-- Phase 6, task 1: the yard layout editor. Sections (a group of bays such as "Left fence") hold what the editor
-- changes; slots stay the table the map and cars read. Tracy and RJ save a yard as one batch with save_yard_layout.
-- Rules mirror canEditYards() in src/domain/permissions.ts and layoutProblem() in src/domain/yards.ts.

alter type public.log_action add value if not exists 'yard_edited';

create type public.facing as enum ('gate', 'left', 'right');

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  yard_id text not null references public.yards (id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  prefix text not null check (prefix ~ '^[A-Z]$'),
  row_count smallint not null check (row_count between 1 and 20),
  bays_per_row smallint not null check (bays_per_row between 1 and 40),
  facing public.facing not null,
  x integer not null check (x between -10000 and 10000),
  y integer not null check (y between -10000 and 10000),
  -- Deferred, so two sections can swap letters in one save.
  unique (yard_id, prefix) deferrable initially deferred
);

alter table public.sections enable row level security;
create policy "staff can read" on public.sections for select to authenticated using ((select private.is_staff()));

alter table public.slots add column section_id uuid references public.sections (id) on delete set null;
create index slots_section_id on public.slots (section_id);
-- Writes only go through save_yard_layout.
revoke insert, update, delete on public.sections from anon, authenticated;

-- The stand-in layouts as sections, from the slots already there (the same as SECTIONS in src/data/seed.ts).
insert into public.sections (yard_id, name, prefix, row_count, bays_per_row, facing, x, y)
select
  yard_id,
  case p when 'L' then 'Left fence' when 'M' then 'Middle rows' else 'Right rows' end,
  p,
  count(distinct split_part(code, '-', 1)),
  max(split_part(code, '-', 2)::int),
  (case p when 'L' then 'left' when 'M' then 'gate' else 'right' end)::public.facing,
  min(x),
  min(y)
from (select yard_id, left(code, 1) as p, code, x, y from public.slots) s
group by yard_id, p;

update public.slots sl set section_id = se.id
from public.sections se
where se.yard_id = sl.yard_id and se.prefix = left(sl.code, 1);

-- Saves one yard's name, sections and bays in one transaction, so the map never shows half a layout.
-- p_sections: [{id, name, prefix, row_count, bays_per_row, facing, x, y}]; p_slots: [{code, x, y, vertical, section_id}].
-- Sections and bays left out are removed; a bay with a car in it can't be removed.
create function public.save_yard_layout(p_yard text, p_name text, p_sections jsonb, p_slots jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_name text := trim(p_name);
  stranded record;
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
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
    select * from jsonb_to_recordset(p_slots) as b(code text, x integer, y integer, vertical boolean, section_id uuid);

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

  select c.rego, c.slot into stranded
  from public.cars c
  where c.yard_id = p_yard and c.slot not in (select code from pg_temp.new_slots)
  order by c.slot
  limit 1;
  if found then raise exception 'Move % out of bay % first.', stranded.rego, stranded.slot; end if;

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
  insert into public.slots (yard_id, code, x, y, vertical, section_id)
  select p_yard, code, x, y, vertical, section_id from pg_temp.new_slots
  on conflict (yard_id, code) do update
  set x = excluded.x, y = excluded.y, vertical = excluded.vertical, section_id = excluded.section_id;

  update public.yards set name = v_name where id = p_yard;
  insert into public.task_log (staff_id, action) values (me.id, 'yard_edited');
end $$;

revoke execute on function public.save_yard_layout(text, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_yard_layout(text, text, jsonb, jsonb) to authenticated;

-- The map updates live on other devices when a layout is saved.
alter publication supabase_realtime add table public.sections, public.slots, public.yards;

-- RJ's demo reset keeps the yard layouts (real yard sizes are entered once, in the editor). A sample car whose
-- bay is no longer in its yard comes back "Not in a yard" instead of failing the reset. Same cars as CARS in
-- src/data/seed.ts (a test checks they match).
create or replace function private.seed_cars() returns void
language sql security definer set search_path = '' as $$
  insert into public.cars (rego, make, colour, yard_id, slot, status)
  select v.rego, v.make, v.colour, s.yard_id, s.code, v.status::public.car_status
  from (values
    ('GBA101', 'Toyota RAV4', 'White', 'main', 'L-1', 'ready'),
    ('GBA202', 'Toyota Corolla', 'Red', 'main', 'M1-2', 'needs_groom'),
    ('GBA303', 'Toyota Hilux', 'Black', 'main', 'R2-4', 'sold'),
    ('GBA414', 'Toyota C-HR', 'White', 'main', 'L-3', 'ready'),
    ('GBA525', 'Toyota Highlander', 'Grey', 'main', 'M2-3', 'on_hold'),
    ('GBB404', 'Toyota Yaris', 'Blue', 'moorhouse', 'M1-1', 'needs_groom'),
    ('GBB505', 'Toyota Land Cruiser', 'Silver', 'moorhouse', 'R1-3', 'ready'),
    ('GBB616', 'Toyota Prius', 'Silver', 'moorhouse', 'R2-2', 'needs_groom'),
    ('GBC606', 'Toyota Camry', 'Grey', 'st-david', 'R1-2', 'ready'),
    ('GBC727', 'Toyota Hiace', 'White', 'st-david', 'M1-1', 'sold'),
    ('GBC838', 'Toyota bZ4X', 'Blue', 'st-david', 'R1-5', 'needs_groom')
  ) v (rego, make, colour, yard_id, slot, status)
  left join public.slots s on s.yard_id = v.yard_id and s.code = v.slot;
$$;
revoke execute on function private.seed_cars() from public, anon, authenticated;
