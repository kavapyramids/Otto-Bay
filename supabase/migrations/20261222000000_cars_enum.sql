-- Phase 35, slice 1: the new car history actions (docs/handoffs/phase-35.md). In its own file, so the values are
-- committed before 20261222000100_cars.sql uses them (Postgres refuses a new enum value in the transaction that added
-- it). Nothing here uses them yet.
-- car_flag: Sold or Unavailable switched on or off. car_picked_up: a sold car left the yard. car_registered: a stock
-- car got its rego. colour_added: a new colour in the shared list.
-- Rollback: nothing to do. An unused enum value is harmless, and Postgres can't drop one.
alter type public.log_action add value if not exists 'car_flag';
alter type public.log_action add value if not exists 'car_picked_up';
alter type public.log_action add value if not exists 'car_registered';
alter type public.log_action add value if not exists 'colour_added';
