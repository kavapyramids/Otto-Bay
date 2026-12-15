-- Phase 34, slice 3: two new sign-in changes in the staff history (docs/handoffs/phase-34.md, decisions 2, 7, 9, 14).
-- In its own file, as 20261220000100_car_moved_enum.sql, so the values are committed before
-- 20261221000200_reset_and_own_email.sql. Pure ASCII.
--   password_reset: a password reset by emailed code (the person's own), or a manager's Reset password, which now
--     takes the password away (PIN kept).
--   email_changed: a person changed their own work email by a code sent to the new address.
-- Rollback: nothing to do. An unused enum value is harmless, and Postgres can't drop one.
alter type public.log_action add value if not exists 'password_reset';
alter type public.log_action add value if not exists 'email_changed';
