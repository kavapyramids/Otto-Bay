-- A manager, general manager or the admin deletes a photo from a job (a blurry one, or the wrong car). Until now nothing
-- could delete a task_photos row. The storage delete policy ("managers delete job photos") already lets the same roles
-- delete the file, so the app calls this, then deletes every file it gets back. Not written to run twice.
--
-- Each delete logs 'photo_removed' (who, which job), like 'photo_added': removing a photo from a job leaves a trace, and
-- the log row is what tells other devices to reload. private.push_alert only pushes a fixed list of actions, so this
-- one sends no push and no email.
--
-- Added in this same file: the value is only used inside a function body at run time, which Postgres allows in the
-- transaction that adds it (as 20261204000000_email_sign_in_code.sql). Nothing in this migration calls the function.
--
-- A deleted photo frees its place: the groomer can add another while the upload window is open (photo_upload_ok).

set local lock_timeout = '5s';

alter type public.log_action add value if not exists 'photo_removed';

-- Deletes one job photo's row, logs it, and returns the files (names in the job-photos bucket) for the app to delete:
-- the deleted photo's file first, then any leftovers in that job's folder, oldest first, like delete_car_note. A
-- leftover is a file on no photo row that is more than 5 minutes old: a file whose earlier delete never reached storage
-- (the tab closed, the network dropped) or an upload whose add_task_photo failed. So each later delete on the job
-- sweeps them, and they don't stay readable, count toward the upload cap or get listed on the job again. The 5 minutes
-- keep an upload that is still being listed out of it: the app calls add_task_photo straight after the upload, and a
-- retry uploads a new file.
-- Locks the job first, as add_task_photo does and as a job delete (reset_demo) does before it reaches the photo rows,
-- so this can't deadlock with either, and an add_task_photo in progress is finished before the folder is read.
create function public.delete_task_photo(p_path text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_task uuid;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  select task_id into v_task from public.task_photos where path = p_path;
  perform 1 from public.tasks where id = v_task for update;
  if not found then raise exception 'Unknown photo.'; end if;
  -- Gone since the lookup (another delete of it, or a job delete): the same plain refusal.
  delete from public.task_photos where path = p_path and task_id = v_task;
  if not found then raise exception 'Unknown photo.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'photo_removed', v_task);
  return array[p_path] || array(
    select o.name from storage.objects o
    where o.bucket_id = 'job-photos' and o.name like v_task::text || '/%' and o.name <> p_path
      and o.created_at < now() - interval '5 minutes'
      and not exists (select 1 from public.task_photos p where p.path = o.name)
    order by o.created_at, o.name);
end $$;

-- The service role too: this is for signed-in staff only.
revoke execute on function public.delete_task_photo(text) from public, anon, service_role;
grant execute on function public.delete_task_photo(text) to authenticated;
