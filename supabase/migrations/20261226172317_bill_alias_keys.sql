-- A bill can be paid under more than one name (a daycare that changed its
-- name on statements: "TLE Sewell" -> "The Learning Experience").
alter table public.bills add column if not exists alias_keys text[] not null default '{}';
grant insert (alias_keys), update (alias_keys) on public.bills to authenticated;

create or replace function public.match_bill(p_household uuid, p_key text, p_amount numeric)
returns uuid language sql stable security definer set search_path to '' as $function$
  select b.id from public.bills b
  where b.household_id = p_household and not b.dismissed and p_key <> ''
    and (b.match_key = p_key or p_key = any(b.alias_keys))
    and (b.detection_key is null or b.detection_key !~ '#\d+$' or b.amount is null
         or abs(-p_amount - b.amount) <= 0.35 * b.amount)
  order by abs(-p_amount - coalesce(b.amount, -p_amount))
  limit 1;
$function$;

-- Re-link payments when a bill's aliases change too.
drop trigger if exists bills_relink on public.bills;
create trigger bills_relink after insert or update of match_key, alias_keys, amount, dismissed, detection_key or delete on public.bills
  for each row execute function public.bills_relink();
