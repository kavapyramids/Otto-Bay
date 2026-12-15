-- Phase 34, slice 1: the team manager role and the four teams (docs/handoffs/phase-34.md).
-- In its own file, so the new role value is committed before 20261221000100_teams.sql uses it (Postgres refuses a new
-- enum value in the transaction that added it). Nothing here uses either type yet.
-- Rollback: nothing to do. An unused enum value is harmless, and Postgres can't drop one; drop type public.staff_team
-- only after 20261221000100_teams.sql is rolled back.
alter type public.staff_role add value if not exists 'team_manager';

create type public.staff_team as enum ('new_cars', 'used_cars', 'service', 'groomers');
