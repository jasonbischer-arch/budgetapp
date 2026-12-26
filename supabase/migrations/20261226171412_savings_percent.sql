-- What you save from each paycheck: a % of it (this column) or a flat amount
-- (savings_per_check). The pay-period plan takes it off every paycheck.
alter table public.households
  add column if not exists savings_percent numeric(5,2)
    check (savings_percent is null or (savings_percent > 0 and savings_percent <= 100));
grant update (savings_percent) on public.households to authenticated;
