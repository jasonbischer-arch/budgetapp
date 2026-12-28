-- Turn a whole category off: its transactions don't count as income or
-- spending anywhere (charts, reports, budgets, yearly totals).
alter table public.categories add column if not exists counted boolean not null default true;
grant update (counted) on public.categories to authenticated;

create or replace view public.transaction_flows with (security_invoker = true) as
 SELECT t.id,
    t.household_id,
    t.account_id,
    t.date,
    date_trunc('month'::text, t.date::timestamp with time zone)::date AS month,
    t.amount,
    t.category_id,
        CASE
            WHEN (a.type <> ALL (ARRAY['depository'::text, 'credit'::text])) OR a.hidden THEN 'ignored'::text
            WHEN t.status = 'pending'::text AND (EXISTS ( SELECT 1
               FROM transactions p
              WHERE p.pending_transaction_id = t.id)) THEN 'ignored'::text
            WHEN (EXISTS ( SELECT 1
               FROM accounts a2
                 JOIN bank_items i2 ON i2.id = a2.item_id
                 JOIN bank_items i1 ON i1.id = a.item_id
              WHERE a2.household_id = a.household_id AND a2.id <> a.id AND a2.item_id <> a.item_id AND a2.last_four IS NOT NULL AND a2.last_four = a.last_four AND a2.type = a.type AND COALESCE(a2.subtype, ''::text) = COALESCE(a.subtype, ''::text) AND NOT a2.institution_name IS DISTINCT FROM a.institution_name AND ((ROW(i2.created_at, i2.id) < ROW(i1.created_at, i1.id))))) THEN 'ignored'::text
            WHEN t.excluded THEN 'excluded'::text
            WHEN c.counted = false THEN 'excluded'::text
            WHEN t.amount > 0::numeric AND t.category_primary = 'LOAN_DISBURSEMENTS'::text
                 AND COALESCE(c.kind, '') <> 'income' THEN 'excluded'::text
            WHEN c.kind = 'savings'::text THEN
            CASE
                WHEN t.amount < 0::numeric THEN 'saved'::text
                ELSE 'excluded'::text
            END
            WHEN c.kind = 'transfer'::text THEN 'excluded'::text
            WHEN c.kind = 'income'::text THEN 'income'::text
            WHEN t.amount < 0::numeric THEN 'spending'::text
            WHEN c.id IS NULL OR t.category_primary = 'OTHER'::text AND c.provider_categories && '{OTHER}'::text[] THEN 'income'::text
            ELSE 'refund'::text
        END AS flow,
    t.description,
    t.merchant,
    t.category_detailed,
    t.bill_id
   FROM transactions t
     JOIN accounts a ON a.id = t.account_id
     LEFT JOIN categories c ON c.id = t.category_id;
