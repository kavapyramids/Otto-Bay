-- Groomers Bay schema (plan section 4). Rules mirror src/domain/permissions.ts and src/domain/queue.ts.
-- Reads: anyone signed in. Writes: only through the functions below, which check the caller's role,
-- run in one transaction and write the task_log row. Nobody can insert, update or delete tables directly.

create schema if not exists private;

create type public.staff_role as enum ('groomer', 'sales', 'manager', 'gm');
create type public.task_type as enum (
  'Groom car', 'Move to main yard', 'Move to storage yard', 'Drop off for work',
  'Airport pickup', 'Customer pickup prep', 'Other'
);
create type public.task_priority as enum ('low', 'medium', 'high');
create type public.task_status as enum ('queued', 'in_progress', 'done', 'cancelled');
create type public.log_action as enum (
  'created', 'sorted_myself', 'started', 'finished', 'cancelled', 'car_saved', 'car_removed'
);

-- One row per login. id is the Supabase Auth user id.
create table public.staff (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  role public.staff_role not null,
  -- 3 GM, 2 manager, 1 sales, 0 groomer. Breaks priority ties in the queue.
  rank smallint not null check (rank between 0 and 3)
);

create table public.yards (
  id text primary key,
  name text not null,
  sort smallint not null
);

create table public.slots (
  yard_id text not null references public.yards (id) on delete cascade,
  code text not null,
  x integer not null,
  y integer not null,
  vertical boolean not null,
  primary key (yard_id, code)
);

create table public.cars (
  rego text primary key check (rego ~ '^[A-Z0-9]{1,8}$'),
  make text not null check (length(make) between 1 and 60),
  colour text not null check (length(colour) between 1 and 30),
  yard_id text,
  slot text,
  check ((yard_id is null) = (slot is null)),
  foreign key (yard_id, slot) references public.slots (yard_id, code),
  unique (yard_id, slot)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  type public.task_type not null,
  details text not null default '' check (length(details) <= 200),
  -- Not a foreign key: the office can type a rego that isn't in a yard.
  rego text check (rego ~ '^[A-Z0-9]{1,8}$'),
  priority public.task_priority,
  start_by timestamptz,
  done_by timestamptz,
  created_by uuid not null references public.staff (id),
  created_at timestamptz not null default now(),
  status public.task_status not null default 'queued',
  started_at timestamptz,
  finished_at timestamptz,
  finish_note text check (length(finish_note) <= 500),
  flagged boolean not null default false
);
-- The one-job lock as a constraint: at most one task in progress, ever.
create unique index tasks_one_in_progress on public.tasks ((true)) where status = 'in_progress';
create index tasks_created_by on public.tasks (created_by);

create table public.task_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  staff_id uuid not null references public.staff (id),
  action public.log_action not null,
  task_id uuid references public.tasks (id) on delete set null,
  rego text
);
create index task_log_staff_id on public.task_log (staff_id);
create index task_log_task_id on public.task_log (task_id);

-- Row-level security: read for anyone signed in, no direct writes.
alter table public.staff enable row level security;
alter table public.yards enable row level security;
alter table public.slots enable row level security;
alter table public.cars enable row level security;
alter table public.tasks enable row level security;
alter table public.task_log enable row level security;

create policy "signed in can read" on public.staff for select to authenticated using (true);
create policy "signed in can read" on public.yards for select to authenticated using (true);
create policy "signed in can read" on public.slots for select to authenticated using (true);
create policy "signed in can read" on public.cars for select to authenticated using (true);
create policy "signed in can read" on public.tasks for select to authenticated using (true);
create policy "signed in can read" on public.task_log for select to authenticated using (true);

-- Helpers (private schema: not exposed through the API).

create function private.caller() returns public.staff
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.staff;
begin
  select * into me from public.staff where id = (select auth.uid());
  if not found then
    raise exception 'You are not signed in as a staff member.' using errcode = '42501';
  end if;
  return me;
end $$;

create function private.deny() returns void
language plpgsql set search_path = '' as $$
begin
  raise exception 'You are not allowed to do that.' using errcode = '42501';
end $$;

-- create_task and start_task both lock the groomer's row first, so they take turns:
-- a task can't slip in as "Eyad is free" while Eyad is starting another one.
create function private.lock_groomer() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.staff where role = 'groomer' for update;
end $$;

-- Public functions: the only way to write.

create function public.create_task(
  p_type public.task_type,
  p_details text default '',
  p_rego text default null,
  p_priority public.task_priority default null,
  p_start_by timestamptz default null,
  p_done_by timestamptz default null,
  p_choice text default null
) returns uuid  -- the new task id, or null for "I'll sort it myself"
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := nullif(upper(trim(p_rego)), '');
  v_id uuid;
begin
  if me.role = 'groomer' then perform private.deny(); end if;
  if p_choice is not null and p_choice not in ('queue', 'self') then
    raise exception 'Unknown choice: %', p_choice;
  end if;

  perform private.lock_groomer();
  if p_choice is null and exists (select 1 from public.tasks where status = 'in_progress') then
    raise exception 'The groomer is busy: choose "Add to queue" or "I''ll sort it myself".';
  end if;

  if p_choice = 'self' then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'sorted_myself', v_rego);
    return null;
  end if;

  insert into public.tasks (type, details, rego, priority, start_by, done_by, created_by)
  values (p_type, coalesce(trim(p_details), ''), v_rego, p_priority, p_start_by, p_done_by, me.id)
  returning id into v_id;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'created', v_id, v_rego);
  return v_id;
end $$;

create function public.start_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  perform private.lock_groomer();
  if exists (select 1 from public.tasks where status = 'in_progress') then
    raise exception 'The groomer is busy: finish the current task first.';
  end if;
  update public.tasks set status = 'in_progress', started_at = now() where id = p_task and status = 'queued';
  if not found then raise exception 'Only a queued task can be started.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'started', p_task);
end $$;

create function public.finish_task(p_task uuid, p_note text default null, p_flagged boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  update public.tasks
  set status = 'done', finished_at = now(), finish_note = nullif(trim(p_note), ''), flagged = coalesce(p_flagged, false)
  where id = p_task and status = 'in_progress';
  if not found then raise exception 'Only the task in progress can be finished.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'finished', p_task);
end $$;

-- Anyone cancels their own queued task; Tracy (manager) and RJ (GM) cancel any unfinished task.
create function public.cancel_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.status in ('done', 'cancelled') then raise exception 'This task is already over.'; end if;
  if not (me.role in ('manager', 'gm') or (t.created_by = me.id and t.status = 'queued')) then
    perform private.deny();
  end if;
  update public.tasks set status = 'cancelled' where id = p_task;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'cancelled', p_task);
end $$;

-- Add (p_is_new refuses a rego that already exists), edit or move a car. Null yard and slot = not parked.
create function public.save_car(
  p_rego text, p_make text, p_colour text, p_yard text default null, p_slot text default null, p_is_new boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  other text;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  if p_is_new and exists (select 1 from public.cars where rego = v_rego) then
    raise exception 'Rego already exists';
  end if;
  if (p_yard is null) <> (p_slot is null) then raise exception 'A parked car needs both a yard and a slot.'; end if;
  if p_yard is not null then
    if not exists (select 1 from public.slots where yard_id = p_yard and code = p_slot) then
      raise exception 'No slot % in yard %.', p_slot, p_yard;
    end if;
    select rego into other from public.cars where yard_id = p_yard and slot = p_slot and rego <> v_rego;
    if found then raise exception 'Slot % is taken by %.', p_slot, other; end if;
  end if;
  insert into public.cars (rego, make, colour, yard_id, slot)
  values (v_rego, trim(p_make), p_colour, p_yard, p_slot)
  on conflict (rego) do update set make = excluded.make, colour = excluded.colour, yard_id = excluded.yard_id, slot = excluded.slot;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_saved', v_rego);
end $$;

create function public.remove_car(p_rego text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  delete from public.cars where rego = p_rego;
  if not found then raise exception 'Unknown car: %', p_rego; end if;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_removed', p_rego);
end $$;

-- The starting cars, shared by the seed and reset_demo. Made-up regos only.
create function private.seed_cars() returns void
language sql security definer set search_path = '' as $$
  insert into public.cars (rego, make, colour, yard_id, slot) values
    ('GBA101', 'Toyota RAV4', 'White', 'main', 'L-1'),
    ('GBA202', 'Toyota Corolla', 'Red', 'main', 'M1-2'),
    ('GBA303', 'Toyota Hilux', 'Black', 'main', 'R2-4'),
    ('GBB404', 'Toyota Yaris', 'Blue', 'moorhouse', 'M1-1'),
    ('GBB505', 'Toyota Land Cruiser', 'Silver', 'moorhouse', 'R1-3'),
    ('GBC606', 'Toyota Camry', 'Grey', 'st-david', 'R1-2');
$$;

-- RJ only: clear every task and the log, and put the starting cars back.
create function public.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'gm' then perform private.deny(); end if;
  delete from public.task_log where true;
  delete from public.tasks where true;
  delete from public.cars where true;
  perform private.seed_cars();
end $$;

-- Only signed-in users may call the write functions; helpers are not callable from the API at all.
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke usage on schema private from public, anon, authenticated;
grant execute on function
  public.create_task, public.start_task, public.finish_task, public.cancel_task,
  public.save_car, public.remove_car, public.reset_demo
to authenticated;

-- Live updates for the dashboards.
alter publication supabase_realtime add table public.tasks, public.cars, public.task_log;
