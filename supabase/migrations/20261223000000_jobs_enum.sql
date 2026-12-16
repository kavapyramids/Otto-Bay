-- Phase 36, slice 1: the new job types, the Needs service status and the mechanic role (docs/handoffs/phase-36.md).
-- In its own file, so the values are committed before 20261223000100_jobs.sql uses them (Postgres refuses a new enum value in the
-- transaction that added it). Nothing here uses them yet. Pure ASCII.
-- Fill tank, Move car and Service join Groom car and Other as the jobs people send. needs_service is a car's third
-- stored status. Being groomed, Being serviced, Being filled and On the move are never stored: they come from the job
-- in progress. The Service department is the existing staff_team value 'service'.
-- mechanic is a new role (owner, 16 Dec 2026): at a groomer's level, in the Service department only, doing Service jobs
-- and any Move car, Fill tank or Other job sent to the mechanics.
-- Rollback: nothing to do. An unused enum value is harmless, and Postgres can't drop one.
alter type public.task_type add value if not exists 'Fill tank';
alter type public.task_type add value if not exists 'Move car';
alter type public.task_type add value if not exists 'Service';
alter type public.car_status add value if not exists 'needs_service';
alter type public.staff_role add value if not exists 'mechanic';
