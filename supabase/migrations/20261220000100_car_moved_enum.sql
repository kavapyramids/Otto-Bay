-- Phase 33: a new task_log action, 'car_moved', for a car going into a different bay or yard (written by save_car in
-- 20261220000200_alert_grid.sql). In its own file because a new enum value can't be used in the transaction that adds
-- it. Pure ASCII.
--
-- Rollback: none needed. An unused enum value is harmless, and Postgres can't drop one. Rolling back
-- 20261220000200_alert_grid.sql stops anything writing it.
alter type public.log_action add value if not exists 'car_moved';
