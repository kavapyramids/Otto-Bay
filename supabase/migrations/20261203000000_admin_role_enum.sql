-- Phase 13: the admin role (KP's own login, over everything). On its own because the Supabase CLI runs each migration
-- file in one transaction, and a new enum value can't be used until the transaction that added it has committed.
-- 20261203000100_admin_role.sql gives the role its rules.
alter type public.staff_role add value if not exists 'admin';
