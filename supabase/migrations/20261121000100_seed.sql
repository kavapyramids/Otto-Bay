-- Demo data: the three yards with the same stand-in bays as src/data/seed.ts, and the six starting cars.
-- No tasks. Staff rows are added by scripts/create-logins.mjs, because each one needs its Auth user first.
-- ponytail: stand-in yard sizes until Karlos measures the real yards; real counts are a data change only.

insert into public.yards (id, name, sort) values
  ('main', 'Main', 1),
  ('moorhouse', 'Moorhouse', 2),
  ('st-david', 'St David St', 3);

-- Same scheme as standInSlots() in src/data/seed.ts: left fence L-n (side-on), middle rows Mr-n (nose-in),
-- right rows Rr-n (side-on), positions in the v0.1.0 demo's pixel grid.
with sizes (yard_id, fence, mid_rows, mid_cols, right_rows, right_cols) as (
  values ('main', 6, 3, 4, 3, 6), ('moorhouse', 4, 2, 4, 2, 5), ('st-david', 0, 2, 3, 1, 6)
)
insert into public.slots (yard_id, code, x, y, vertical)
select yard_id, 'L-' || (i + 1), 14, 30 + i * 62, false
from sizes, generate_series(0, fence - 1) i
union all
select yard_id, 'M' || (r + 1) || '-' || (c + 1), 110 + c * 40, 60 + r * 150, true
from sizes, generate_series(0, mid_rows - 1) r, generate_series(0, mid_cols - 1) c
union all
select yard_id, 'R' || (r + 1) || '-' || (c + 1), 310 + r * 80, 30 + c * 62, false
from sizes, generate_series(0, right_rows - 1) r, generate_series(0, right_cols - 1) c;

select private.seed_cars();
