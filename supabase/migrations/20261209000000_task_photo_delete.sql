-- A manager, general manager or the admin deletes a photo from a job (a blurry one, or the wrong car). Until now nothing
-- could delete a task_photos row. The storage delete policy ("managers delete job photos") already lets the same roles
-- delete the file, so the app calls this, then deletes the file with the path it gets back. Not written to run twice.
--
-- No task_log row: the add-photo path logs 'photo_added', but there is no log kind for a removed photo, and adding one
-- changes the app's history types. Other devices see the change on their next reload.
--
-- A deleted photo frees its place: the groomer can add another while the upload window is open (photo_upload_ok).

set local lock_timeout = '5s';

-- Deletes one job photo's row and returns its path (the file's name in the job-photos bucket). The delete locks the
-- row, so two deletes of the same photo at once take turns, and the second finds it gone: "Unknown photo."
create function public.delete_task_photo(p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_path text;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  delete from public.task_photos where path = p_path returning path into v_path;
  if v_path is null then raise exception 'Unknown photo.'; end if;
  return v_path;
end $$;

-- The service role too: this is for signed-in staff only.
revoke execute on function public.delete_task_photo(text) from public, anon, service_role;
grant execute on function public.delete_task_photo(text) to authenticated;
