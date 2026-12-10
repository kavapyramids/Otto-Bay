-- Phase 30: save_yard_layout is only for a signed-in person (it reads auth.uid()), never the service role.
-- Supabase's per-schema defaults gave service_role execute on it when it was made. No Edge Function, script or
-- test calls it as service_role, so take that away. Signature as last defined in 20261216000000_bay_names.sql.
revoke execute on function public.save_yard_layout(text, text, jsonb, jsonb) from service_role;
