-- Phase 6, task 2: photos on jobs. Eyad adds up to 3 when he finishes or flags a job. The files sit in a private
-- bucket; staff read them through signed URLs; only Eyad uploads; only Tracy and RJ delete.
-- Rules mirror photoProblem() in src/domain/photos.ts.

-- The signed-in staff member's role, or null. For storage policies, which can't call private.caller() (it raises).
create function private.my_role() returns public.staff_role
language sql stable security definer set search_path = '' as $$
  select role from public.staff where id = (select auth.uid());
$$;
revoke execute on function private.my_role() from public, anon;
grant execute on function private.my_role() to authenticated;

-- Private, JPEG only (the app shrinks photos to about 1600px first), 5 MB at most.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

create policy "staff read job photos" on storage.objects for select to authenticated
  using (bucket_id = 'job-photos' and (select private.is_staff()));
create policy "the groomer uploads job photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and (select private.my_role()) = 'groomer' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');
create policy "managers delete job photos" on storage.objects for delete to authenticated
  using (bucket_id = 'job-photos' and (select private.my_role()) in ('manager', 'gm'));
-- No update policy: a photo can't be swapped for another once it's up.

create table public.task_photos (
  -- <task id>/<random id>.jpg, the file's name in the bucket.
  path text primary key check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'),
  task_id uuid not null references public.tasks (id) on delete cascade,
  uploaded_by uuid not null references public.staff (id),
  uploaded_at timestamptz not null default now()
);
create index task_photos_task_id on public.task_photos (task_id);
create index task_photos_uploaded_by on public.task_photos (uploaded_by);
-- Rows are only added through add_task_photo.
revoke insert, update, delete on public.task_photos from anon, authenticated;

alter table public.task_photos enable row level security;
create policy "staff can read" on public.task_photos for select to authenticated using ((select private.is_staff()));

-- Lists an uploaded photo on a job. Only the groomer, only on a finished job, at most 3 a job, and only a file
-- that is really in the bucket under that job's folder.
create function public.add_task_photo(p_task uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  -- The row lock makes two uploads at once take turns, so the count below can't be beaten.
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.status <> 'done' then raise exception 'Photos go on a finished job.'; end if;
  if p_path is null or left(p_path, 37) <> p_task::text || '/' then raise exception 'That photo is not valid.'; end if;
  if (select count(*) from public.task_photos where task_id = p_task) >= 3 then raise exception 'Up to 3 photos a job.'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'job-photos' and name = p_path) then
    raise exception 'That photo is not valid.';
  end if;
  insert into public.task_photos (path, task_id, uploaded_by) values (p_path, p_task, me.id);
end $$;

revoke execute on function public.add_task_photo(uuid, text) from public, anon;
grant execute on function public.add_task_photo(uuid, text) to authenticated;

-- New photos show on other devices straight away.
alter publication supabase_realtime add table public.task_photos;
