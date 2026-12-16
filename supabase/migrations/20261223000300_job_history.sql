-- Phase 36: History on live (docs/handoffs/phase-36.md). Needs 20261223000200_departments.sql applied first (it adds
-- tasks.sender_team). Pure ASCII. Not written to run twice. One transaction.
--
-- public.job_history gains the Phase 36 job fields, added at the end so every existing column keeps its place:
-- team (the queue: groomers or service, the mechanics'), sender_team (the sender's department when it was sent), fuel
-- (asked, and on a finished job what the tank was filled to), move_to_yard, move_to_place, back_rego, back_to_yard,
-- back_to_place, and moved: on a finished Move car, where each car went as its car_moved log says it ("Moorhouse,
-- row 2, bay 4", the car and then the one brought back; '' when that log row can't be read). Everything else is exactly as
-- 20261215000000_admin_actions_hidden.sql: security_invoker, so the reader's row rules apply (task_log's restrictive
-- "admin actions for admin" rule still hides the admin's "sorted it myself" rows, and the admin's car_moved rows, from
-- everyone but an admin, as the app's seenBy does); create or replace keeps the grants (select for authenticated only).
-- A Service job's "Job details" are in details, as for every job. The "sorted it myself" rows have null for every
-- new column. moved finds a car's car_moved row by the job's car,
-- driver and finish time: finish_task writes both in one transaction, so its now() is the same in both.
--
-- Rollback (one transaction, after rolling back the app; before the rollback of 20261223000200_departments.sql):
--   drop view public.job_history;
--   then run, unchanged, the create or replace view public.job_history from 20261215000000_admin_actions_hidden.sql
--   (section 3), followed by:
--   revoke all on public.job_history from anon, public; grant select on public.job_history to authenticated;
--   delete from supabase_migrations.schema_migrations where version = '20261223000300';
-- (A view can't drop columns with create or replace, hence the drop. Nothing else depends on the view.)

set local lock_timeout = '5s';

create or replace view public.job_history with (security_invoker = true) as
  select
    t.id::text as id,
    (case t.status when 'done' then 'done' else 'cancelled' end)::text as kind,
    case
      when t.status = 'done' then t.finished_at
      else coalesce(private.cancelled_at(t.id), t.created_at)
    end as at,
    t.type,
    t.rego,
    t.created_by as asked_by,
    t.flagged,
    t.details,
    t.finish_note as note,
    t.assigned_to,
    t.team,
    t.sender_team,
    t.fuel,
    t.move_to_yard,
    t.move_to_place,
    t.back_rego,
    t.back_to_yard,
    t.back_to_place,
    case when t.type = 'Move car' and t.status = 'done' then
      array(select coalesce((select l.note from public.task_log l
                              where l.rego = r.rego and l.action = 'car_moved' and l.staff_id = t.assigned_to
                                and l.at = t.finished_at
                              order by l.id limit 1), '')
            from unnest(array[t.rego, t.back_rego]) with ordinality as r(rego, n)
            where r.rego is not null
            order by r.n)
    end as moved
  from public.tasks t
  where t.status in ('done', 'cancelled')
  union all
  select
    'log-' || l.id::text,
    'sorted_myself',
    l.at,
    null::public.task_type,
    l.rego,
    l.staff_id,
    false,
    '',
    null,
    null::uuid,
    null::public.staff_team,
    null::public.staff_team,
    null::text,
    null::text,
    null::text,
    null::text,
    null::text,
    null::text,
    null::text[]
  from public.task_log l
  where l.action = 'sorted_myself';
