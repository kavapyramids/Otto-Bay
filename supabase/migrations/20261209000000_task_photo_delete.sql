-- A manager, general manager or the admin deletes a photo from a job (a blurry one, or the wrong car). Until now nothing
-- could delete a task_photos row. The storage delete policy ("managers delete job photos") already lets the same roles
-- delete the file, so the app calls this, then deletes the file with the path it gets back. Not written to run twice.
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

-- Deletes one job photo's row, logs it, and returns its path (the file's name in the job-photos bucket). The delete
-- locks the row, so two deletes of the same photo at once take turns, and the second finds it gone: "Unknown photo."
create function public.delete_task_photo(p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_path text;
  v_task uuid;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  delete from public.task_photos where path = p_path returning path, task_id into v_path, v_task;
  if v_path is null then raise exception 'Unknown photo.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'photo_removed', v_task);
  return v_path;
end $$;

-- The service role too: this is for signed-in staff only.
revoke execute on function public.delete_task_photo(text) from public, anon, service_role;
grant execute on function public.delete_task_photo(text) to authenticated;
