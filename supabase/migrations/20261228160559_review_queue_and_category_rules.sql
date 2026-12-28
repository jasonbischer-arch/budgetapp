-- "To review": new transactions wait for a quick look (right category?
-- counts the right way?). Everything already in the app counts as reviewed.
alter table public.transactions add column if not exists reviewed boolean not null default false;
update public.transactions set reviewed = true where not reviewed;
grant update (reviewed) on public.transactions to authenticated;
create index if not exists transactions_to_review on public.transactions (household_id) where not reviewed;

-- Rules: "always put <place> in <category>", for past and future transactions.
create table if not exists public.category_rules (
  household_id uuid not null references public.households(id) on delete cascade,
  payee_key text not null check (char_length(payee_key) between 1 and 200),
  name text not null check (char_length(name) between 1 and 120),
  category_id uuid not null references public.categories(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (household_id, payee_key)
);
alter table public.category_rules enable row level security;
create policy "members read category rules" on public.category_rules
  for select using (public.is_household_member(household_id));
grant select on public.category_rules to authenticated;
grant select on public.category_rules to service_role;

-- New transactions follow your rules (runs after the bank's category is
-- assigned, before "leave out this place" and bill matching).
create or replace function public.transactions_category_rules()
returns trigger language plpgsql security definer set search_path to '' as $$
declare cat uuid;
begin
  select r.category_id into cat from public.category_rules r
  where r.household_id = new.household_id
    and r.payee_key = public.payee_key(new.merchant, new.description);
  if cat is not null then new.category_id := cat; end if;
  return new;
end;
$$;
drop trigger if exists transactions_category_rules on public.transactions;
create trigger transactions_category_rules before insert on public.transactions
  for each row execute function public.transactions_category_rules();
revoke all on function public.transactions_category_rules() from public, anon, authenticated;

-- Make a rule from a transaction and apply it to every transaction from the same place.
create or replace function public.apply_category_rule(p_transaction_id text, p_category uuid)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  t record;
  k text;
  n integer;
begin
  select household_id, merchant, description into t from public.transactions where id = p_transaction_id;
  if t is null or not public.is_household_member(t.household_id) then raise exception 'Transaction not found'; end if;
  if not exists (select 1 from public.categories where id = p_category and household_id = t.household_id) then
    raise exception 'Category not found';
  end if;
  k := public.payee_key(t.merchant, t.description);
  if coalesce(k, '') = '' then raise exception 'This transaction has no place to match'; end if;
  insert into public.category_rules (household_id, payee_key, name, category_id)
  values (t.household_id, k, left(coalesce(nullif(trim(t.merchant), ''), t.description), 120), p_category)
  on conflict (household_id, payee_key) do update set category_id = excluded.category_id;
  update public.transactions set category_id = p_category
  where household_id = t.household_id and category_id is distinct from p_category
    and public.payee_key(merchant, description) = k;
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.delete_category_rule(p_household uuid, p_payee_key text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_household_member(p_household) then raise exception 'Not allowed'; end if;
  delete from public.category_rules where household_id = p_household and payee_key = p_payee_key;
end;
$$;

revoke all on function public.apply_category_rule(text, uuid) from public, anon;
revoke all on function public.delete_category_rule(uuid, text) from public, anon;
grant execute on function public.apply_category_rule(text, uuid) to authenticated;
grant execute on function public.delete_category_rule(uuid, text) to authenticated;
