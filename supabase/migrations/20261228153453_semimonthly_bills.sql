-- Bills paid twice a month (e.g. daycare: half on the 1st, half on the 16th).
-- amount is each payment; due_day and due_day2 are the two days.
alter table public.bills add column if not exists due_day2 int check (due_day2 is null or due_day2 between 1 and 31);
alter table public.bills drop constraint if exists bills_frequency_check;
alter table public.bills add constraint bills_frequency_check
  check (frequency in ('monthly', 'semimonthly', 'quarterly', 'yearly'));
alter table public.bills drop constraint if exists bills_check;
alter table public.bills add constraint bills_check
  check (frequency in ('monthly', 'semimonthly') or due_month is not null);
alter table public.bills add constraint bills_semimonthly_days
  check (frequency <> 'semimonthly' or (due_day2 is not null and due_day2 <> due_day));
grant insert (due_day2), update (due_day2) on public.bills to authenticated;
