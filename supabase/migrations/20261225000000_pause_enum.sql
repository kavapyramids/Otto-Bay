-- Phase 38: the new history entries (docs/handoffs/phase-38.md). In its own file, so the values are committed before the
-- next files use them (Postgres refuses a new enum value in the transaction that added it). Pure ASCII.
-- paused, resumed and handed_over are about a job; already_groomed is about a car. An app from before this release
-- leaves entries it doesn't know out of its lists, and an older send-alerts sends nothing for them.
-- Step 0 (read-only, before applying; must return no rows):
--   select enumlabel from pg_enum where enumtypid = 'public.log_action'::regtype
--     and enumlabel in ('paused', 'resumed', 'handed_over', 'already_groomed');
-- Rollback: nothing to do. An unused enum value is harmless, and Postgres can't drop one.
alter type public.log_action add value if not exists 'paused';
alter type public.log_action add value if not exists 'resumed';
alter type public.log_action add value if not exists 'handed_over';
alter type public.log_action add value if not exists 'already_groomed';
