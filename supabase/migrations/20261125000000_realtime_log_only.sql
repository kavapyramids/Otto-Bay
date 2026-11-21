-- Phase 7, task 3: Realtime carries task_log rows only.
-- Supabase Realtime sends DELETE events (the row's primary key) to every listener, signed in or not, because
-- row-level security can't check a row that's gone. Cars are keyed by rego, so a signed-out listener could see
-- real regos when a car is removed. Now only task_log is published: its key is a plain number, inserts are
-- checked against the staff-only read policy, and every write already logs a row, which is all the app needs
-- to know it should reload.

alter type public.log_action add value if not exists 'photo_added';

alter publication supabase_realtime drop table
  public.tasks, public.cars, public.staff, public.sections, public.slots, public.yards, public.task_photos;

-- A new photo is the one write that didn't log a row. Same rules as before, plus the log row.
create or replace function public.add_task_photo(p_task uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.status <> 'done' then raise exception 'Photos go on a finished job.'; end if;
  if p_path is null or left(p_path, 37) <> p_task::text || '/' then raise exception 'That photo is not valid.'; end if;
  if (select count(*) from public.task_photos where task_id = p_task) >= 3 then raise exception 'Up to 3 photos a job.'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'job-photos' and name = p_path) then
    raise exception 'That photo is not valid.';
  end if;
  insert into public.task_photos (path, task_id, uploaded_by) values (p_path, p_task, me.id);
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'photo_added', p_task);
end $$;
