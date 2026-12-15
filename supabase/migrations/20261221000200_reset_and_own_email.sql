-- Phase 34, slice 3 (docs/handoffs/phase-34.md). Pure ASCII. Not written to run twice.

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- Slice 1 review fix: add_staff and set_staff_team read auth.uid(), so they are for a signed-in person only. Supabase's
-- per-schema defaults gave service_role execute on them when they were made; no Edge Function, script or test calls
-- them as service_role (manage-staff calls add_staff as the signed-in manager).
revoke execute on function public.add_staff(uuid, text, text, public.staff_role, public.staff_team) from service_role;
revoke execute on function public.set_staff_team(uuid, public.staff_team) from service_role;
