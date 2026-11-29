-- Phase 17, PR C: drop the leftover 7-argument update_task. Since 20261127000000_more_groomers.sql it only asks the
-- caller to refresh the page; the app has sent 9 arguments since 20261205000000_booked_jobs.sql, and the 8-argument
-- wrapper stays (an open tab on an older app, and the admin pgTAP checks). Nothing else calls the 7-argument form, so a
-- 7-argument call now gets "function not found". Dropping it takes its grants with it.
set local lock_timeout = '5s';

drop function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz);
