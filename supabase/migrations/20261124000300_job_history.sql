-- Phase 6, task 3: job history. One row per finished, cancelled or "sorted it myself" job, so the history page can
-- read it a page at a time (newest first, 50 rows). Mirrors historyRows() in src/domain/history.ts.
-- security_invoker: the view reads as the signed-in person, so the staff-only policies on tasks and task_log apply.

create view public.job_history with (security_invoker = true) as
  select
    t.id::text as id,
    (case t.status when 'done' then 'done' else 'cancelled' end)::text as kind,
    case
      when t.status = 'done' then t.finished_at
      else coalesce((select max(l.at) from public.task_log l where l.task_id = t.id and l.action = 'cancelled'), t.created_at)
    end as at,
    t.type,
    t.rego,
    t.created_by as asked_by,
    t.flagged,
    t.details,
    t.finish_note as note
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
    null
  from public.task_log l
  where l.action = 'sorted_myself';

revoke all on public.job_history from anon, public;
grant select on public.job_history to authenticated;

-- Car history reads a rego's status changes; history filters by finish time.
create index if not exists task_log_rego_action on public.task_log (rego, action);
create index if not exists tasks_finished_at on public.tasks (finished_at desc) where status in ('done', 'cancelled');
