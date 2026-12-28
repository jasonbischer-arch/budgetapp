-- Which checking account is for everyday spending and which pays the bills.
alter table public.accounts
  add column if not exists role text check (role is null or role in ('spending', 'bills'));
grant update (role) on public.accounts to authenticated;

-- Savings goals ("Emergency fund", "Vacation"): a target, and transactions
-- you mark as going toward it, plus anything you add by hand.
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  emoji text check (emoji is null or char_length(emoji) <= 8),
  target numeric(12,2) not null check (target > 0 and target < 100000000),
  target_date date,
  -- Saved before you started tracking, or saved outside your accounts.
  starting_amount numeric(12,2) not null default 0 check (starting_amount >= 0),
  created_at timestamptz not null default now()
);
create index if not exists goals_household on public.goals (household_id);
alter table public.goals enable row level security;
create policy "members manage goals" on public.goals
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
grant select, insert, update, delete on public.goals to authenticated;

alter table public.transactions
  add column if not exists goal_id uuid references public.goals(id) on delete set null;
create index if not exists transactions_goal on public.transactions (goal_id) where goal_id is not null;
grant update (goal_id) on public.transactions to authenticated;

-- A transaction can only go toward a goal of its own household.
create or replace function public.transactions_check_goal()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.goal_id is not null and not exists (
    select 1 from public.goals g where g.id = new.goal_id and g.household_id = new.household_id
  ) then
    raise exception 'Goal not found';
  end if;
  return new;
end;
$$;
drop trigger if exists transactions_check_goal on public.transactions;
create trigger transactions_check_goal before insert or update of goal_id on public.transactions
  for each row execute function public.transactions_check_goal();
revoke all on function public.transactions_check_goal() from public, anon, authenticated;

-- Money moved between two of your own bank accounts (checking -> savings,
-- checking -> checking) is a transfer, not income and spending, even when
-- the bank didn't label it: same amount out of one and into the other
-- within 3 days. Card payments are already labeled by the bank.
create or replace function public.mark_internal_transfers(p_household uuid)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  cat uuid;
  n integer;
begin
  select id into cat from public.categories
  where household_id = p_household and kind = 'transfer' order by created_at limit 1;
  if cat is null then return 0; end if;
  with pairs as (
    select distinct on (o.id) o.id as out_id, i.id as in_id
    from public.transactions o
    join public.accounts oa on oa.id = o.account_id and oa.type = 'depository'
    join public.transactions i
      on i.household_id = o.household_id and i.account_id <> o.account_id
     and i.amount = -o.amount and abs(i.date - o.date) <= 3
    join public.accounts ia on ia.id = i.account_id and ia.type = 'depository'
    left join public.categories oc on oc.id = o.category_id
    left join public.categories ic on ic.id = i.category_id
    where o.household_id = p_household and o.amount <= -50
      and coalesce(oc.kind, '') not in ('transfer', 'savings')
      and coalesce(ic.kind, '') not in ('transfer', 'savings')
      and not o.excluded and not i.excluded
    order by o.id, abs(i.date - o.date)
  )
  update public.transactions t set category_id = cat
  from pairs p where t.id in (p.out_id, p.in_id) and t.category_id is distinct from cat;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.mark_internal_transfers(uuid) from public, anon, authenticated;
grant execute on function public.mark_internal_transfers(uuid) to service_role;

-- Run it as new transactions arrive (once per sync batch).
create or replace function public.transactions_mark_transfers()
returns trigger language plpgsql security definer set search_path to '' as $$
declare h uuid;
begin
  for h in select distinct household_id from new_rows loop
    perform public.mark_internal_transfers(h);
  end loop;
  return null;
end;
$$;
drop trigger if exists transactions_mark_transfers on public.transactions;
create trigger transactions_mark_transfers after insert on public.transactions
  referencing new table as new_rows
  for each statement execute function public.transactions_mark_transfers();
revoke all on function public.transactions_mark_transfers() from public, anon, authenticated;
